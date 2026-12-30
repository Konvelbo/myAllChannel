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

fn rewrite_uri_attributes(
    line: &str,
    base: &Url,
    port: u16,
    token: &str,
    ua: &Option<String>,
    referrer: &Option<String>,
) -> String {
    let mut result = String::with_capacity(line.len() + 64);
    let mut rest = line;

    while let Some(idx) = rest.find("URI=\"") {
        let prefix_end = idx + 5;
        result.push_str(&rest[..prefix_end]);
        let after_quote = &rest[prefix_end..];
        if let Some(end_quote) = after_quote.find('"') {
            let raw_uri = &after_quote[..end_quote];
            if let Ok(resolved) = base.join(raw_uri) {
                if validate_public_url_syntax(resolved.as_str()).is_ok() {
                    let proxied = build_proxy_url(port, token, resolved.as_str(), ua, referrer);
                    result.push_str(&proxied);
                }
            }
            result.push('"');
            rest = &after_quote[end_quote + 1..];
        } else {
            result.push_str(after_quote);
            return result;
        }
    }

    result.push_str(rest);
    result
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
        let line = raw_line.trim();
        if line.is_empty() {
            output.push('\n');
            continue;
        }
        if line.starts_with('#') {
            if line.contains("URI=\"") {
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
        .header(header::USER_AGENT, ua_to_send);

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
    let is_hls_manifest = content_type.contains("mpegurl")
        || content_type.contains("application/x-mpegurl")
        || path_lower.ends_with(".m3u8")
        || path_lower.ends_with(".m3u");

    if is_hls_manifest && status.is_success() {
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
                let text = String::from_utf8_lossy(&bytes);
                if text.trim_start().starts_with("#EXTM3U") {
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
                    headers.insert(
                        header::CONTENT_TYPE,
                        HeaderValue::from_static("text/plain; charset=utf-8"),
                    );
                    return (status, headers, text.into_owned()).into_response();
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

    let stream = upstream.bytes_stream();
    let body = Body::from_stream(stream);
    (status, headers, body).into_response()
}
