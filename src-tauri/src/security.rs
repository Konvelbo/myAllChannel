use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use url::Url;

pub const MAX_MANIFEST_BYTES: usize = 5 * 1024 * 1024; // 5 MiB
pub const MAX_PLAYLIST_BYTES: usize = 15 * 1024 * 1024; // 15 MiB
pub const MAX_HEADER_LEN: usize = 512;

/// Constant-time comparison to avoid timing side channels on local session tokens.
pub fn constant_time_eq(a: &str, b: &str) -> bool {
    let ab = a.as_bytes();
    let bb = b.as_bytes();
    if ab.len() != bb.len() {
        return false;
    }
    let mut diff: u8 = 0;
    for (x, y) in ab.iter().zip(bb.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

pub fn generate_session_token() -> String {
    format!("{}{}", uuid::Uuid::new_v4().simple(), uuid::Uuid::new_v4().simple())
}

pub fn is_blocked_ipv4(ip: Ipv4Addr) -> bool {
    let octets = ip.octets();
    ip.is_private()
        || ip.is_loopback()
        || ip.is_link_local()
        || ip.is_broadcast()
        || ip.is_documentation()
        || ip.is_unspecified()
        || ip.is_multicast()
        // CGNAT 100.64.0.0/10
        || (octets[0] == 100 && (octets[1] & 0b1100_0000) == 64)
        // Reserved / benchmarking 198.18.0.0/15
        || (octets[0] == 198 && (octets[1] == 18 || octets[1] == 19))
        // Future use 240.0.0.0/4
        || octets[0] >= 240
}

pub fn is_blocked_ipv6(ip: Ipv6Addr) -> bool {
    if let Some(v4) = ip.to_ipv4_mapped() {
        return is_blocked_ipv4(v4);
    }
    let segments = ip.segments();
    ip.is_loopback()
        || ip.is_unspecified()
        || ip.is_multicast()
        // Unique local addresses fc00::/7
        || (segments[0] & 0xfe00) == 0xfc00
        // Link-local fe80::/10
        || (segments[0] & 0xffc0) == 0xfe80
        // Documentation 2001:db8::/32
        || (segments[0] == 0x2001 && segments[1] == 0x0db8)
}

pub fn is_blocked_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_blocked_ipv4(v4),
        IpAddr::V6(v6) => is_blocked_ipv6(v6),
    }
}

/// Validates URL syntax, scheme, credentials, and host against SSRF targets.
pub fn validate_public_url_syntax(raw: &str) -> Result<Url, String> {
    if raw.len() > 4096 {
        return Err("URL trop longue.".into());
    }
    let parsed = Url::parse(raw).map_err(|_| "URL invalide.".to_string())?;
    let scheme = parsed.scheme();
    if scheme != "http" && scheme != "https" {
        return Err("Protocole non autorisé (uniquement HTTP/HTTPS).".into());
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("Les identifiants intégrés dans l'URL sont interdits.".into());
    }

    let host = parsed
        .host_str()
        .ok_or_else(|| "Hôte manquant dans l'URL.".to_string())?;
    let host_lower = host.trim_end_matches('.').to_ascii_lowercase();

    if host_lower.is_empty()
        || host_lower == "localhost"
        || host_lower.ends_with(".localhost")
        || host_lower.ends_with(".local")
        || host_lower.ends_with(".internal")
        || host_lower == "metadata.google.internal"
    {
        return Err("Accès aux hôtes locaux bloqué par sécurité.".into());
    }

    // Handle bracketed IPv6 or literal IPv4
    let ip_candidate = host_lower.trim_start_matches('[').trim_end_matches(']');
    if let Ok(ip) = ip_candidate.parse::<IpAddr>() {
        if is_blocked_ip(ip) {
            return Err("Accès aux adresses IP privées/locales bloqué par sécurité.".into());
        }
    }

    Ok(parsed)
}

/// Performs syntax validation AND DNS resolution check to block DNS-rebinding SSRF.
pub async fn validate_public_url_resolved(raw: &str) -> Result<Url, String> {
    let parsed = validate_public_url_syntax(raw)?;
    let host = parsed
        .host_str()
        .ok_or_else(|| "Hôte manquant dans l'URL.".to_string())?;
    let port = parsed.port_or_known_default().unwrap_or(80);

    let addrs = tokio::net::lookup_host((host, port))
        .await
        .map_err(|_| "Impossible de résoudre l'hôte distant.".to_string())?;

    let mut found_any = false;
    for socket_addr in addrs {
        found_any = true;
        if is_blocked_ip(socket_addr.ip()) {
            return Err("L'hôte résout vers une adresse réseau privée/locale bloquée.".into());
        }
    }

    if !found_any {
        return Err("Aucune adresse réseau valide trouvée pour cet hôte.".into());
    }

    Ok(parsed)
}

/// Sanitizes optional User-Agent / Referer headers against CRLF header injection.
pub fn sanitize_header_value(raw: Option<&str>) -> Option<String> {
    let val = raw?.trim();
    if val.is_empty() || val.len() > MAX_HEADER_LEN {
        return None;
    }
    if val
        .bytes()
        .any(|b| b == b'\r' || b == b'\n' || b == 0 || b < 0x20 || b == 0x7f)
    {
        return None;
    }
    Some(val.to_string())
}

/// Strict allowlist for URLs opened in the OS default browser by the OAuth flow.
pub fn validate_oauth_browser_url(raw: &str) -> Result<Url, String> {
    let parsed = Url::parse(raw).map_err(|_| "URL OAuth invalide.".to_string())?;
    if parsed.scheme() != "https" {
        return Err("Seules les URL HTTPS sont autorisées pour OAuth.".into());
    }
    let host = parsed
        .host_str()
        .ok_or_else(|| "Hôte OAuth manquant.".to_string())?
        .to_ascii_lowercase();

    let allowed = host == "accounts.google.com" || host.ends_with(".convex.site");
    if !allowed {
        return Err("Domaine OAuth non autorisé.".into());
    }
    Ok(parsed)
}

/// Strict CORS allowlist for the local desktop stream proxy.
pub fn is_allowed_local_origin(origin: &str) -> bool {
    matches!(
        origin,
        "http://tauri.localhost"
            | "https://tauri.localhost"
            | "tauri://localhost"
            | "http://localhost:1420"
            | "http://127.0.0.1:1420"
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_ssrf_local_and_private_targets() {
        let blocked = [
            "http://127.0.0.1/admin",
            "http://127.0.0.1:43123/oauth/callback",
            "http://localhost:3000/secret",
            "http://sub.localhost/test",
            "http://169.254.169.254/latest/meta-data/",
            "http://10.0.0.1/router",
            "http://192.168.1.1/",
            "http://172.16.0.10/internal",
            "http://100.64.0.1/cgnat",
            "http://0.0.0.0/",
            "http://[::1]:8080/",
            "http://[::ffff:127.0.0.1]/",
            "http://[fe80::1]/",
            "http://[fc00::1]/",
            "http://printer.local/status",
            "http://metadata.google.internal/computeMetadata/v1/",
            "file:///C:/Windows/System32/drivers/etc/hosts",
            "javascript:alert(1)",
            "data:text/html,<script>alert(1)</script>",
            "https://user:pass@example.com/stream.m3u8",
        ];

        for target in blocked {
            assert!(
                validate_public_url_syntax(target).is_err(),
                "Expected SSRF/unsafe URL to be blocked: {target}"
            );
        }
    }

    #[test]
    fn allows_legitimate_public_stream_urls() {
        let allowed = [
            "https://live.france24.com/hls/live/2037218-b/F24_FR_HI_HLS/master_5000.m3u8",
            "http://example.com:8080/live/channel.ts",
            "https://iptv-org.github.io/iptv/index.m3u",
        ];
        for target in allowed {
            assert!(
                validate_public_url_syntax(target).is_ok(),
                "Expected public URL to be allowed: {target}"
            );
        }
    }

    #[test]
    fn rejects_crlf_header_injection() {
        assert!(sanitize_header_value(Some("Mozilla/5.0\r\nX-Evil: 1")).is_none());
        assert!(sanitize_header_value(Some("bad\nheader")).is_none());
        assert!(sanitize_header_value(Some("null\0byte")).is_none());
        assert!(sanitize_header_value(Some("   ")).is_none());
        assert_eq!(
            sanitize_header_value(Some("Mozilla/5.0 TVPlayer/1.0")).as_deref(),
            Some("Mozilla/5.0 TVPlayer/1.0")
        );
    }

    #[test]
    fn restricts_oauth_browser_urls() {
        assert!(validate_oauth_browser_url("https://accounts.google.com/o/oauth2/v2/auth?client_id=123").is_ok());
        assert!(validate_oauth_browser_url("https://example-app.convex.site/oauth/google/callback").is_ok());
        assert!(validate_oauth_browser_url("http://accounts.google.com/o/oauth2/v2/auth").is_err());
        assert!(validate_oauth_browser_url("https://evil-google.com/phish").is_err());
        assert!(validate_oauth_browser_url("file:///C:/Windows/notepad.exe").is_err());
    }

    #[test]
    fn validates_session_tokens_and_origins() {
        let token = generate_session_token();
        assert_eq!(token.len(), 64);
        assert!(constant_time_eq(&token, &token));
        assert!(!constant_time_eq(&token, "wrong"));
        assert!(is_allowed_local_origin("http://tauri.localhost"));
        assert!(is_allowed_local_origin("tauri://localhost"));
        assert!(!is_allowed_local_origin("https://evil.com"));
        assert!(!is_allowed_local_origin("*"));
    }
}
