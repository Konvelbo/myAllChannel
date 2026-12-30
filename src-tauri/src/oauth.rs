use crate::security::validate_oauth_browser_url;
use axum::{
    extract::{Query, State},
    response::Html,
    routing::get,
    Router,
};
use serde::Deserialize;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::{oneshot, Mutex};

pub const OAUTH_LOOPBACK_PORT: u16 = 43123;
pub const OAUTH_REDIRECT_URL: &str = "http://127.0.0.1:43123/oauth/callback";

#[derive(Deserialize)]
struct OAuthCallbackQuery {
    #[serde(rename = "convexAuthCode")]
    code: Option<String>,
    #[serde(rename = "convexAuthError")]
    error: Option<String>,
}

struct OAuthState {
    tx: Mutex<Option<oneshot::Sender<Result<String, String>>>>,
}

fn open_system_browser(url: &str) -> Result<(), String> {
    let parsed = validate_oauth_browser_url(url)?;

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("powershell")
            .args([
                "-NoProfile",
                "-WindowStyle",
                "Hidden",
                "-Command",
                "Start-Process $env:MYALLCHANNEL_OAUTH_URL",
            ])
            .env("MYALLCHANNEL_OAUTH_URL", parsed.as_str())
            .spawn()
            .map_err(|e| format!("Impossible d'ouvrir le navigateur : {e}"))?;
        return Ok(());
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(parsed.as_str())
            .spawn()
            .map_err(|e| format!("Impossible d'ouvrir le navigateur : {e}"))?;
        return Ok(());
    }

    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("xdg-open")
            .arg(parsed.as_str())
            .spawn()
            .map_err(|e| format!("Impossible d'ouvrir le navigateur : {e}"))?;
        return Ok(());
    }
}

async fn handle_oauth_callback(
    State(state): State<Arc<OAuthState>>,
    Query(query): Query<OAuthCallbackQuery>,
) -> Html<&'static str> {
    let result = if let Some(code) = query.code.filter(|c| !c.is_empty()) {
        Ok(code)
    } else if let Some(err) = query.error {
        Err(format!("Erreur Google OAuth : {err}"))
    } else {
        Err("Code de connexion Google manquant.".into())
    };

    let ok = result.is_ok();
    if let Some(tx) = state.tx.lock().await.take() {
        let _ = tx.send(result);
    }

    if ok {
        Html(
            r#"<!doctype html>
<html lang="fr">
<head><meta charset="utf-8"><title>myAllChannel — Connexion réussie</title>
<style>
  body { margin: 0; font-family: Inter, system-ui, sans-serif; background: #0a0b0d; color: #eef0f4; display: grid; place-items: center; height: 100vh; }
  .box { max-width: 380px; text-align: center; padding: 28px; border-radius: 12px; border: 1px solid #2a2e39; background: #101216; }
  h1 { font-size: 17px; margin: 0 0 8px; }
  p { font-size: 13px; color: #98a0ae; margin: 0; line-height: 1.5; }
</style></head>
<body><div class="box"><h1>Connexion réussie</h1><p>Tu peux fermer cet onglet et revenir dans <strong>myAllChannel</strong>.</p></div></body>
</html>"#,
        )
    } else {
        Html(
            r#"<!doctype html>
<html lang="fr">
<head><meta charset="utf-8"><title>myAllChannel — Connexion annulée</title>
<style>
  body { margin: 0; font-family: Inter, system-ui, sans-serif; background: #0a0b0d; color: #eef0f4; display: grid; place-items: center; height: 100vh; }
  .box { max-width: 380px; text-align: center; padding: 28px; border-radius: 12px; border: 1px solid #2a2e39; background: #101216; }
  h1 { font-size: 17px; margin: 0 0 8px; }
  p { font-size: 13px; color: #98a0ae; margin: 0; line-height: 1.5; }
</style></head>
<body><div class="box"><h1>Connexion interrompue</h1><p>Tu peux fermer cet onglet et réessayer dans <strong>myAllChannel</strong>.</p></div></body>
</html>"#,
        )
    }
}

pub async fn run_google_oauth_loopback(auth_url: String) -> Result<String, String> {
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", OAUTH_LOOPBACK_PORT))
        .await
        .map_err(|e| format!("Port OAuth local occupé : {e}"))?;

    let (tx, rx) = oneshot::channel::<Result<String, String>>();
    let (shutdown_tx, shutdown_rx) = oneshot::channel::<()>();

    let state = Arc::new(OAuthState {
        tx: Mutex::new(Some(tx)),
    });

    let app = Router::new()
        .route("/oauth/callback", get(handle_oauth_callback))
        .with_state(state);

    let server_handle = tokio::spawn(async move {
        let _ = axum::serve(listener, app)
            .with_graceful_shutdown(async move {
                let _ = shutdown_rx.await;
            })
            .await;
    });

    if let Err(err) = open_system_browser(&auth_url) {
        let _ = shutdown_tx.send(());
        return Err(err);
    }

    let outcome = match tokio::time::timeout(Duration::from_secs(180), rx).await {
        Ok(Ok(res)) => res,
        Ok(Err(_)) => Err("Connexion Google annulée.".into()),
        Err(_) => Err("Délai dépassé : termine la connexion Google dans ton navigateur.".into()),
    };

    let _ = shutdown_tx.send(());
    let _ = server_handle.await;

    outcome
}
