use crate::security::{
    constant_time_eq, generate_session_token, is_allowed_local_origin, sanitize_header_value,
    validate_public_url_resolved, validate_public_url_syntax, MAX_MANIFEST_BYTES,
};
use axum::{
    body::Body,
    extract::{Query, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    routing::get,
    Router,
};
use futures_util::StreamExt;
use reqwest::Client;
use serde::Deserialize;
use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;
use url::Url;

#[derive(Clone)]
pub struct ProxyInfo {
    pub port: u16,
    pub token: String,
}

#[derive(Clone)]
struct ProxyState {
    client: Client,
    port: u16,
    token: String,
}

#[derive(Deserialize)]
struct ProxyQuery {
    url: String,
    token: Option<String>,
    ua: Option<String>,
    #[serde(rename = "ref")]
    referrer: Option<String>,
}

const DEFAULT_UA: &str =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

pub async fn start_local_proxy() -> Result<ProxyInfo, String> {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| format!("Failed to bind local proxy: {e}"))?;

    let addr: SocketAddr = listener
        .local_addr()
        .map_err(|e| format!("Failed to read proxy addr: {e}"))?;
    let port = addr.port();
    let token = generate_session_token();

    // Custom redirect policy: validate every redirect hop against SSRF rules
    let redirect_policy = reqwest::redirect::Policy::custom(|attempt| {
        if attempt.previous().len() >= 8 {
            return attempt.error("Trop de redirections.");
        }
        if let Err(reason) = validate_public_url_syntax(attempt.url().as_str()) {
            return attempt.error(reason);
        }
        attempt.follow()
    });

    let client = Client::builder()
        .cookie_store(true)
        .danger_accept_invalid_certs(true)
        .connect_timeout(Duration::from_secs(12))
        .redirect(redirect_policy)
        .build()
        .map_err(|e| format!("Failed to build reqwest client: {e}"))?;

    let state = Arc::new(ProxyState {
        client,
        port,
        token: token.clone(),
    });

    let app = Router::new()
        .route("/proxy", get(handle_proxy).options(handle_options))
        .with_state(state);

    tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });

    Ok(ProxyInfo { port, token })
}

fn apply_strict_cors_headers(req_headers: &HeaderMap, res_headers: &mut HeaderMap) {
    if let Some(origin) = req_headers
        .get(header::ORIGIN)
        .and_then(|v| v.to_str().ok())
    {
        if is_allowed_local_origin(origin) {
            if let Ok(val) = HeaderValue::from_str(origin) {
                res_headers.insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, val);
                res_headers.insert(header::VARY, HeaderValue::from_static("Origin"));
            }
        }
    }
    res_headers.insert(
        header::ACCESS_CONTROL_ALLOW_METHODS,
        HeaderValue::from_static("GET, HEAD, OPTIONS"),
    );
    res_headers.insert(
        header::ACCESS_CONTROL_ALLOW_HEADERS,
        HeaderValue::from_static("Range, Accept, Content-Type"),
    );
    res_headers.insert(
        header::ACCESS_CONTROL_EXPOSE_HEADERS,
        HeaderValue::from_static("Content-Length, Content-Range, Content-Type"),
    );
}

async fn handle_options(req_headers: HeaderMap) -> Response {
    let mut headers = HeaderMap::new();
    apply_strict_cors_headers(&req_headers, &mut headers);
    (StatusCode::NO_CONTENT, headers).into_response()
}

fn build_proxy_url(
    port: u16,
    token: &str,
    target: &str,
    ua: &Option<String>,
    referrer: &Option<String>,
) -> String {
    let mut out = format!(
        "http://127.0.0.1:{}/proxy?token={}&url={}",
        port,
        urlencoding::encode(token),
        urlencoding::encode(target)
    );
    if let Some(u) = ua.as_deref().filter(|s| !s.is_empty()) {
        out.push_str("&ua=");
        out.push_str(&urlencoding::encode(u));
    }
    if let Some(r) = referrer.as_deref().filter(|s| !s.is_empty()) {
        out.push_str("&ref=");
        out.push_str(&urlencoding::encode(r));
    }
    out
}

fn rewrite_uri_attributes_for_quote(
    line: &str,
    quote: char,
    base: &Url,
    port: u16,
    token: &str,
    ua: &Option<String>,
    referrer: &Option<String>,
) -> String {
    let needle = format!("URI={quote}");
    let mut result = String::with_capacity(line.len() + 64);
    let mut rest = line;

    while let Some(idx) = rest.find(&needle) {
        let prefix_end = idx + needle.len();
        result.push_str(&rest[..prefix_end]);
        let after_quote = &rest[prefix_end..];
        if let Some(end_quote) = after_quote.find(quote) {
            let raw_uri = &after_quote[..end_quote];
            if let Ok(resolved) = base.join(raw_uri) {
                if validate_public_url_syntax(resolved.as_str()).is_ok() {
                    let proxied = build_proxy_url(port, token, resolved.as_str(), ua, referrer);
                    result.push_str(&proxied);
                }
            }
            result.push(quote);
            rest = &after_quote[end_quote + 1..];
        } else {
            result.push_str(after_quote);
            return result;
        }
    }

    result.push_str(rest);
    result
}

fn rewrite_uri_attributes(
    line: &str,
    base: &Url,
    port: u16,
    token: &str,
    ua: &Option<String>,
    referrer: &Option<String>,
) -> String {
    let step1 = if line.contains("URI=\"") {
        rewrite_uri_attributes_for_quote(line, '"', base, port, token, ua, referrer)
    } else {
        line.to_string()
    };
    if step1.contains("URI='") {
        rewrite_uri_attributes_for_quote(&step1, '\'', base, port, token, ua, referrer)
    } else {
        step1
    }
}

fn rewrite_hls_manifest(
    body: &str,
    base: &Url,
    port: u16,
    token: &str,
    ua: &Option<String>,
    referrer: &Option<String>,
) -> String {
    let mut output = String::with_capacity(body.len() * 2);

    for raw_line in body.lines() {
        let line = raw_line.trim().trim_start_matches('\u{feff}');
        if line.is_empty() {
            output.push('\n');
            continue;
        }
        if line.starts_with('#') {
            if line.contains("URI=\"") || line.contains("URI='") {
                output.push_str(&rewrite_uri_attributes(
                    line, base, port, token, ua, referrer,
                ));
            } else {
                output.push_str(line);
            }
            output.push('\n');
            continue;
        }

        if let Ok(resolved) = base.join(line) {
            if validate_public_url_syntax(resolved.as_str()).is_ok() {
                output.push_str(&build_proxy_url(
                    port,
                    token,
                    resolved.as_str(),
                    ua,
                    referrer,
                ));
            }
        }
        output.push('\n');
    }

    output
}

fn starts_with_extm3u(bytes: &[u8]) -> bool {
    let slice = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes);
    let trimmed = slice
        .iter()
        .position(|b| !b.is_ascii_whitespace())
        .map(|i| &slice[i..])
        .unwrap_or(&[]);
    trimmed.starts_with(b"#EXTM3U")
}

fn is_probably_binary_media(content_type: &str, path_lower: &str) -> bool {
    if content_type.starts_with("video/")
        || content_type.starts_with("audio/")
        || content_type.starts_with("image/")
        || content_type.contains("dash+xml")
    {
        return true;
    }
    [
        ".ts", ".m4s", ".m4v", ".m4a", ".mp4", ".aac", ".mp3", ".webm", ".key", ".mpd", ".jpg",
        ".jpeg", ".png", ".webp",
    ]
    .iter()
    .any(|ext| path_lower.ends_with(ext))
}

async fn handle_proxy(
    State(state): State<Arc<ProxyState>>,
    req_headers: HeaderMap,
    Query(query): Query<ProxyQuery>,
) -> Response {
    let mut headers = HeaderMap::new();
    apply_strict_cors_headers(&req_headers, &mut headers);

    // 1. Verify per-session secret token (blocks external websites on localhost)
    let presented = query.token.as_deref().unwrap_or("");
    if !constant_time_eq(presented, &state.token) {
        return (StatusCode::FORBIDDEN, headers, "Accès refusé.").into_response();
    }

    // 2. Validate URL syntax + resolved IP against SSRF targets
    let parsed = match validate_public_url_resolved(&query.url).await {
        Ok(u) => u,
        Err(msg) => {
            return (StatusCode::BAD_REQUEST, headers, msg).into_response();
        }
    };

    // 3. Sanitize optional User-Agent / Referer headers
    let safe_ua = sanitize_header_value(query.ua.as_deref());
    let safe_ref = sanitize_header_value(query.referrer.as_deref())
        .filter(|r| validate_public_url_syntax(r).is_ok());

    let ua_to_send = safe_ua.as_deref().unwrap_or(DEFAULT_UA);
    let mut request = state
        .client
        .get(parsed.clone())
        .header(header::USER_AGENT, ua_to_send)
        .header(header::ACCEPT, "*/*")
        .header(header::ACCEPT_LANGUAGE, "fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7");

    if let Some(ref_val) = safe_ref.as_deref() {
        request = request.header(header::REFERER, ref_val);
        if let Ok(ref_url) = Url::parse(ref_val) {
            if let Some(host) = ref_url.host_str() {
                let origin = match ref_url.port() {
                    Some(p) => format!("{}://{}:{}", ref_url.scheme(), host, p),
                    None => format!("{}://{}", ref_url.scheme(), host),
                };
                request = request.header(header::ORIGIN, origin);
            }
        }
    }

    if let Some(range) = req_headers.get(header::RANGE) {
        request = request.header(header::RANGE, range);
    }

    let upstream = match request.send().await {
        Ok(resp) => resp,
        Err(_) => {
            return (StatusCode::BAD_GATEWAY, headers, "Flux distant injoignable.").into_response();
        }
    };

    // Verify final post-redirect URL as well
    let final_url = upstream.url().clone();
    if validate_public_url_syntax(final_url.as_str()).is_err() {
        return (
            StatusCode::FORBIDDEN,
            headers,
            "Redirection vers une adresse non autorisée bloquée.",
        )
            .into_response();
    }

    let status = StatusCode::from_u16(upstream.status().as_u16()).unwrap_or(StatusCode::OK);
    let content_type = upstream
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_lowercase();

    let path_lower = final_url.path().to_lowercase();
    let query_lower = final_url.query().unwrap_or("").to_lowercase();
    let is_obvious_hls = content_type.contains("mpegurl")
        || content_type.contains("application/x-mpegurl")
        || path_lower.ends_with(".m3u8")
        || path_lower.ends_with(".m3u")
        || query_lower.contains(".m3u8");

    if is_obvious_hls && status.is_success() {
        if let Some(len) = upstream.content_length() {
            if len as usize > MAX_MANIFEST_BYTES {
                return (
                    StatusCode::PAYLOAD_TOO_LARGE,
                    headers,
                    "Manifeste vidéo trop volumineux.",
                )
                    .into_response();
            }
        }

        let upstream_ct = upstream.headers().get(header::CONTENT_TYPE).cloned();
        match upstream.bytes().await {
            Ok(bytes) => {
                if bytes.len() > MAX_MANIFEST_BYTES {
                    return (
                        StatusCode::PAYLOAD_TOO_LARGE,
                        headers,
                        "Manifeste vidéo trop volumineux.",
                    )
                        .into_response();
                }
                if starts_with_extm3u(&bytes) {
                    let text = String::from_utf8_lossy(&bytes);
                    let rewritten = rewrite_hls_manifest(
                        &text,
                        &final_url,
                        state.port,
                        &state.token,
                        &safe_ua,
                        &safe_ref,
                    );
                    headers.insert(
                        header::CONTENT_TYPE,
                        HeaderValue::from_static("application/vnd.apple.mpegurl; charset=utf-8"),
                    );
                    headers.insert(
                        header::CACHE_CONTROL,
                        HeaderValue::from_static("no-cache, no-store"),
                    );
                    return (status, headers, rewritten).into_response();
                } else {
                    if let Some(ct) = upstream_ct {
                        headers.insert(header::CONTENT_TYPE, ct);
                    }
                    return (status, headers, bytes).into_response();
                }
            }
            Err(_) => {
                return (
                    StatusCode::BAD_GATEWAY,
                    headers,
                    "Erreur de lecture du manifeste.",
                )
                    .into_response();
            }
        }
    }

    if let Some(ct) = upstream.headers().get(header::CONTENT_TYPE) {
        headers.insert(header::CONTENT_TYPE, ct.clone());
    }
    if let Some(cl) = upstream.headers().get(header::CONTENT_LENGTH) {
        headers.insert(header::CONTENT_LENGTH, cl.clone());
    }
    if let Some(cr) = upstream.headers().get(header::CONTENT_RANGE) {
        headers.insert(header::CONTENT_RANGE, cr.clone());
    }

    // Smart HLS sniff for extensionless/text/plain manifests without buffering video streams
    let should_sniff_hls = status.is_success()
        && !is_probably_binary_media(&content_type, &path_lower)
        && upstream
            .content_length()
            .map_or(true, |len| len <= MAX_MANIFEST_BYTES as u64);

    if should_sniff_hls {
        let mut upstream_stream = upstream.bytes_stream();
        if let Some(first_res) = upstream_stream.next().await {
            match first_res {
                Ok(first_chunk) => {
                    if starts_with_extm3u(&first_chunk) {
                        let mut buf = Vec::with_capacity(first_chunk.len().min(MAX_MANIFEST_BYTES));
                        buf.extend_from_slice(&first_chunk);
                        if buf.len() > MAX_MANIFEST_BYTES {
                            return (
                                StatusCode::PAYLOAD_TOO_LARGE,
                                headers,
                                "Manifeste vidéo trop volumineux.",
                            )
                                .into_response();
                        }
                        while let Some(next_res) = upstream_stream.next().await {
                            match next_res {
                                Ok(chunk) => {
                                    if buf.len() + chunk.len() > MAX_MANIFEST_BYTES {
                                        return (
                                            StatusCode::PAYLOAD_TOO_LARGE,
                                            headers,
                                            "Manifeste vidéo trop volumineux.",
                                        )
                                            .into_response();
                                    }
                                    buf.extend_from_slice(&chunk);
                                }
                                Err(_) => {
                                    return (
                                        StatusCode::BAD_GATEWAY,
                                        headers,
                                        "Erreur de lecture du manifeste.",
                                    )
                                        .into_response();
                                }
                            }
                        }

                        let text = String::from_utf8_lossy(&buf);
                        let rewritten = rewrite_hls_manifest(
                            &text,
                            &final_url,
                            state.port,
                            &state.token,
                            &safe_ua,
                            &safe_ref,
                        );
                        headers.remove(header::CONTENT_LENGTH);
                        headers.insert(
                            header::CONTENT_TYPE,
                            HeaderValue::from_static("application/vnd.apple.mpegurl; charset=utf-8"),
                        );
                        headers.insert(
                            header::CACHE_CONTROL,
                            HeaderValue::from_static("no-cache, no-store"),
                        );
                        return (status, headers, rewritten).into_response();
                    }

                    // Not an HLS manifest: stream the peeked chunk followed by the rest zero-copy
                    let combined = futures_util::stream::once(async move {
                        Ok::<_, reqwest::Error>(first_chunk)
                    })
                    .chain(upstream_stream);
                    return (status, headers, Body::from_stream(combined)).into_response();
                }
                Err(_) => {
                    return (
                        StatusCode::BAD_GATEWAY,
                        headers,
                        "Erreur de lecture du flux distant.",
                    )
                        .into_response();
                }
            }
        }
        return (status, headers, Body::empty()).into_response();
    }

    let stream = upstream.bytes_stream();
    let body = Body::from_stream(stream);
    (status, headers, body).into_response()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_extm3u_with_or_without_bom() {
        assert!(starts_with_extm3u(b"#EXTM3U\n#EXT-X-VERSION:3\n"));
        assert!(starts_with_extm3u(b"\xEF\xBB\xBF  #EXTM3U\r\n"));
        assert!(!starts_with_extm3u(b"\x47\x40\x11\x10MPEGTS"));
    }

    #[test]
    fn rewrites_hls_manifest_safely_and_drops_ssrf_targets() {
        let base = Url::parse("https://cdn.example.com/live/master.m3u8").unwrap();
        let input = "#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI=\"keys/k1.key\"\n#EXT-X-MEDIA:TYPE=AUDIO,URI='audio/fr.m3u8'\nchunk_1.ts\nhttp://127.0.0.1/secret.ts\n";
        let out = rewrite_hls_manifest(input, &base, 9999, "tok123", &None, &None);
        assert!(out.contains("http://127.0.0.1:9999/proxy?token=tok123&url=https%3A%2F%2Fcdn.example.com%2Flive%2Fkeys%2Fk1.key"));
        assert!(out.contains("URI='http://127.0.0.1:9999/proxy?token=tok123&url=https%3A%2F%2Fcdn.example.com%2Flive%2Faudio%2Ffr.m3u8'"));
        assert!(out.contains("http://127.0.0.1:9999/proxy?token=tok123&url=https%3A%2F%2Fcdn.example.com%2Flive%2Fchunk_1.ts"));
        assert!(!out.contains("secret.ts"));
    }
}
