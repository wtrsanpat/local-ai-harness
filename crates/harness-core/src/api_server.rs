use axum::{
    extract::State,
    http::{HeaderMap, StatusCode},
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::net::SocketAddr;
use std::sync::Arc;
use tokio::sync::oneshot;
use tower_http::cors::CorsLayer;

use crate::models::discover_models;
use crate::HarnessState;

pub struct LocalApiHandle {
    pub base_url: String,
    pub port: u16,
    shutdown_tx: Option<oneshot::Sender<()>>,
}

impl LocalApiHandle {
    pub fn stop(mut self) {
        if let Some(tx) = self.shutdown_tx.take() {
            let _ = tx.send(());
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalApiInfo {
    pub running: bool,
    pub base_url: String,
    pub api_key: String,
    pub port: u16,
}

/// Spins up the toggleable OpenAI-compatible local server (`/v1/models`, `/v1/chat/completions`)
/// with custom Base URL + Bearer API Key authentication.
pub async fn start_local_api_server(
    state: Arc<HarnessState>,
    port: u16,
) -> Result<LocalApiHandle, String> {
    let app = Router::new()
        .route("/v1/models", get(list_openai_models))
        .route("/v1/chat/completions", post(chat_completions))
        .route("/health", get(|| async { Json(json!({ "status": "ok" })) }))
        .layer(CorsLayer::permissive())
        .with_state(state);

    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .map_err(|e| format!("Failed to bind local API server on {}: {}", addr, e))?;
    let bound_port = listener
        .local_addr()
        .map(|a| a.port())
        .unwrap_or(port);

    let (tx, rx) = oneshot::channel::<()>();
    tokio::spawn(async move {
        let server = axum::serve(listener, app).with_graceful_shutdown(async move {
            let _ = rx.await;
        });
        let _ = server.await;
    });

    Ok(LocalApiHandle {
        base_url: format!("http://127.0.0.1:{}/v1", bound_port),
        port: bound_port,
        shutdown_tx: Some(tx),
    })
}

fn verify_api_key(headers: &HeaderMap, expected: &str) -> Result<(), (StatusCode, Json<Value>)> {
    let auth = headers
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    let provided = auth.strip_prefix("Bearer ").unwrap_or("");
    if provided == expected {
        Ok(())
    } else {
        Err((
            StatusCode::UNAUTHORIZED,
            Json(json!({
                "error": {
                    "message": "Invalid API key for local harness endpoint.",
                    "type": "invalid_request_error"
                }
            })),
        ))
    }
}

async fn list_openai_models(
    State(state): State<Arc<HarnessState>>,
    headers: HeaderMap,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let settings = state
        .db
        .get_settings()
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "error": e.to_string() }))))?;
    verify_api_key(&headers, &settings.local_api_key)?;

    let models: Vec<Value> = discover_models(&state.db)
        .into_iter()
        .filter(|m| m.enabled)
        .map(|m| {
            json!({
                "id": m.id,
                "object": "model",
                "owned_by": m.runtime_hint,
                "meta": {
                    "format": m.format,
                    "quantization": m.quantization,
                    "size_bytes": m.size_bytes
                }
            })
        })
        .collect();

    Ok(Json(json!({
        "object": "list",
        "data": models
    })))
}

async fn chat_completions(
    State(state): State<Arc<HarnessState>>,
    headers: HeaderMap,
    Json(payload): Json<Value>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let settings = state
        .db
        .get_settings()
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "error": e.to_string() }))))?;
    verify_api_key(&headers, &settings.local_api_key)?;

    let runtime_status = state.runtime.status().await;
    if runtime_status.running {
        let client = reqwest::Client::new();
        let target = format!("{}/chat/completions", runtime_status.endpoint_url);
        let resp = client
            .post(&target)
            .json(&payload)
            .send()
            .await
            .map_err(|e| {
                (
                    StatusCode::BAD_GATEWAY,
                    Json(json!({ "error": format!("Active local worker unreachable: {}", e) })),
                )
            })?;
        let body: Value = resp.json().await.map_err(|e| {
            (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "error": format!("Invalid JSON from local worker: {}", e) })),
            )
        })?;
        return Ok(Json(body));
    }

    // Friendly local echo when no llama-server / mlx_lm.server is booted yet
    let model = payload
        .get("model")
        .and_then(|v| v.as_str())
        .or(settings.active_model_id.as_deref())
        .unwrap_or("local-harness-default");

    Ok(Json(json!({
        "id": format!("chatcmpl-{}", uuid::Uuid::new_v4()),
        "object": "chat.completion",
        "created": chrono::Utc::now().timestamp(),
        "model": model,
        "choices": [{
            "index": 0,
            "message": {
                "role": "assistant",
                "content": "Local API endpoint is live, but no llama.cpp or MLX model worker is currently loaded. Select and start a model in Settings."
            },
            "finish_reason": "stop"
        }]
    })))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[tokio::test]
    async fn local_openai_server_enforces_api_key_and_serves_models() {
        let tmp = tempdir().unwrap();
        let state = HarnessState::initialize(Some(tmp.path().to_path_buf())).unwrap();
        let api_key = state.db.get_settings().unwrap().local_api_key;

        let handle = start_local_api_server(state.clone(), 0).await.unwrap();
        let client = reqwest::Client::new();

        // Missing auth -> 401
        let unauth = client
            .get(format!("{}/models", handle.base_url))
            .send()
            .await
            .unwrap();
        assert_eq!(unauth.status(), StatusCode::UNAUTHORIZED);

        // Valid Bearer key -> 200
        let ok = client
            .get(format!("{}/models", handle.base_url))
            .bearer_auth(&api_key)
            .send()
            .await
            .unwrap();
        assert_eq!(ok.status(), StatusCode::OK);
        let body: Value = ok.json().await.unwrap();
        assert_eq!(body["object"], "list");

        handle.stop();
    }
}
