mod oauth;
mod proxy;
mod security;

use serde::Serialize;
use std::sync::Mutex;
use std::time::Duration;
use tauri::State;

struct AppState {
    proxy_info: Mutex<Option<proxy::ProxyInfo>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ProxyConfigResponse {
    base_url: String,
    token: String,
}

#[tauri::command]
fn get_proxy_config(state: State<'_, AppState>) -> Option<ProxyConfigResponse> {
    let guard = state.proxy_info.lock().ok()?;
    guard.as_ref().map(|info| ProxyConfigResponse {
        base_url: format!("http://127.0.0.1:{}", info.port),
        token: info.token.clone(),
    })
}

#[tauri::command]
fn get_oauth_redirect_url() -> String {
    oauth::OAUTH_REDIRECT_URL.to_string()
}

#[tauri::command]
async fn start_google_oauth_loopback(auth_url: String) -> Result<String, String> {
    oauth::run_google_oauth_loopback(auth_url).await
}

#[tauri::command]
async fn fetch_text_url(url: String) -> Result<String, String> {
    let parsed = security::validate_public_url_resolved(&url).await?;

    let redirect_policy = reqwest::redirect::Policy::custom(|attempt| {
        if attempt.previous().len() >= 5 {
            return attempt.error("Trop de redirections.");
        }
        if let Err(reason) = security::validate_public_url_syntax(attempt.url().as_str()) {
            return attempt.error(reason);
        }
        attempt.follow()
    });

    let client = reqwest::Client::builder()
        .danger_accept_invalid_certs(true)
        .timeout(Duration::from_secs(20))
        .redirect(redirect_policy)
        .build()
        .map_err(|_| "Erreur client HTTP.".to_string())?;

    let mut resp = client
        .get(parsed)
        .header(
            reqwest::header::USER_AGENT,
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) myAllChannel/0.1",
        )
        .send()
        .await
        .map_err(|_| "Impossible de récupérer la playlist.".to_string())?;

    if !resp.status().is_success() {
        return Err(format!("Erreur HTTP {}", resp.status()));
    }

    if let Some(len) = resp.content_length() {
        if len as usize > security::MAX_PLAYLIST_BYTES {
            return Err("Playlist trop volumineuse (limite : 15 Mo).".into());
        }
    }

    let mut buffer = Vec::new();
    while let Some(chunk) = resp
        .chunk()
        .await
        .map_err(|_| "Erreur pendant la lecture de la playlist.".to_string())?
    {
        if buffer.len() + chunk.len() > security::MAX_PLAYLIST_BYTES {
            return Err("Playlist trop volumineuse (limite : 15 Mo).".into());
        }
        buffer.extend_from_slice(&chunk);
    }

    String::from_utf8(buffer).map_err(|_| "Encodage UTF-8 invalide dans la playlist.".to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let proxy_info = tauri::async_runtime::block_on(async {
        match proxy::start_local_proxy().await {
            Ok(info) => Some(info),
            Err(err) => {
                eprintln!("[myAllChannel proxy] {err}");
                None
            }
        }
    });

    tauri::Builder::default()
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(AppState {
            proxy_info: Mutex::new(proxy_info),
        })
        .invoke_handler(tauri::generate_handler![
            get_proxy_config,
            get_oauth_redirect_url,
            start_google_oauth_loopback,
            fetch_text_url
        ])
        .run(tauri::generate_context!())
        .expect("error while running myAllChannel Tauri application");
}
