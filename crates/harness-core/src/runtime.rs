use serde::{Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};
use std::process::Stdio;
use tokio::process::{Child, Command};
use tokio::sync::RwLock;

use crate::models::{DiscoveredModel, ModelFormat};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QueuedPrompt {
    pub id: String,
    pub content: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ActiveRuntimeStatus {
    pub running: bool,
    pub engine: String,
    pub model_id: Option<String>,
    pub endpoint_url: String,
    pub pid: Option<u32>,
}

/// Manages embedded llama-server (Metal GGUF) and mlx_lm.server (Apple Silicon MLX) workers,
/// plus per-conversation message queues and live mid-stream steering buffers.
pub struct RuntimeSupervisor {
    worker: RwLock<Option<ManagedWorker>>,
    queues: RwLock<HashMap<String, VecDeque<QueuedPrompt>>>,
    steering_buffers: RwLock<HashMap<String, Vec<String>>>,
}

struct ManagedWorker {
    engine: String,
    model_id: String,
    endpoint_url: String,
    child: Child,
}

impl Default for RuntimeSupervisor {
    fn default() -> Self {
        Self::new()
    }
}

impl RuntimeSupervisor {
    pub fn new() -> Self {
        Self {
            worker: RwLock::new(None),
            queues: RwLock::new(HashMap::new()),
            steering_buffers: RwLock::new(HashMap::new()),
        }
    }

    pub async fn status(&self) -> ActiveRuntimeStatus {
        let guard = self.worker.read().await;
        if let Some(w) = guard.as_ref() {
            ActiveRuntimeStatus {
                running: true,
                engine: w.engine.clone(),
                model_id: Some(w.model_id.clone()),
                endpoint_url: w.endpoint_url.clone(),
                pid: w.child.id(),
            }
        } else {
            ActiveRuntimeStatus {
                running: false,
                engine: "idle".to_string(),
                model_id: None,
                endpoint_url: "http://127.0.0.1:11437/v1".to_string(),
                pid: None,
            }
        }
    }

    /// Launches either `llama-server` (for GGUF on Metal) or `mlx_lm.server` (for MLX on Apple Silicon).
    pub async fn start_model(&self, model: &DiscoveredModel, port: u16) -> Result<ActiveRuntimeStatus, String> {
        self.stop_model().await;

        let (engine, mut cmd) = match model.format {
            ModelFormat::Gguf => {
                let mut c = Command::new("llama-server");
                c.args([
                    "-m",
                    &model.path,
                    "--host",
                    "127.0.0.1",
                    "--port",
                    &port.to_string(),
                    "--n-gpu-layers",
                    "99",
                ]);
                ("llama.cpp".to_string(), c)
            }
            ModelFormat::Mlx | ModelFormat::Safetensors => {
                let mut c = Command::new("mlx_lm.server");
                c.args([
                    "--model",
                    &model.path,
                    "--host",
                    "127.0.0.1",
                    "--port",
                    &port.to_string(),
                ]);
                ("mlx-lm".to_string(), c)
            }
        };

        cmd.stdout(Stdio::null()).stderr(Stdio::null());
        let child = cmd
            .spawn()
            .map_err(|e| format!("Failed to start {} runtime: {}. Ensure {} is installed on PATH.", engine, e, engine))?;

        let endpoint_url = format!("http://127.0.0.1:{}/v1", port);
        let pid = child.id();
        let mut guard = self.worker.write().await;
        *guard = Some(ManagedWorker {
            engine: engine.clone(),
            model_id: model.id.clone(),
            endpoint_url: endpoint_url.clone(),
            child,
        });

        Ok(ActiveRuntimeStatus {
            running: true,
            engine,
            model_id: Some(model.id.clone()),
            endpoint_url,
            pid,
        })
    }

    pub async fn stop_model(&self) {
        let mut guard = self.worker.write().await;
        if let Some(mut w) = guard.take() {
            let _ = w.child.kill().await;
        }
    }

    // --- Message Queue (allows queuing follow-up prompts while generating) ---

    pub async fn enqueue_prompt(&self, conversation_id: &str, content: String) -> QueuedPrompt {
        let item = QueuedPrompt {
            id: uuid::Uuid::new_v4().to_string(),
            content,
            created_at: chrono::Utc::now().to_rfc3339(),
        };
        let mut map = self.queues.write().await;
        map.entry(conversation_id.to_string())
            .or_default()
            .push_back(item.clone());
        item
    }

    pub async fn dequeue_prompt(&self, conversation_id: &str) -> Option<QueuedPrompt> {
        let mut map = self.queues.write().await;
        map.get_mut(conversation_id).and_then(|q| q.pop_front())
    }

    pub async fn list_queue(&self, conversation_id: &str) -> Vec<QueuedPrompt> {
        let map = self.queues.read().await;
        map.get(conversation_id)
            .map(|q| q.iter().cloned().collect())
            .unwrap_or_default()
    }

    // --- Live Steering (inject mid-generation course corrections without losing progress) ---

    pub async fn push_steering(&self, conversation_id: &str, instruction: String) -> Vec<String> {
        let mut map = self.steering_buffers.write().await;
        let entry = map.entry(conversation_id.to_string()).or_default();
        entry.push(instruction);
        entry.clone()
    }

    pub async fn drain_steering(&self, conversation_id: &str) -> Vec<String> {
        let mut map = self.steering_buffers.write().await;
        map.remove(conversation_id).unwrap_or_default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn message_queue_and_live_steering_work_independently_per_conversation() {
        let sup = RuntimeSupervisor::new();
        sup.enqueue_prompt("c1", "Follow-up 1".into()).await;
        sup.enqueue_prompt("c1", "Follow-up 2".into()).await;

        assert_eq!(sup.list_queue("c1").await.len(), 2);
        assert_eq!(sup.dequeue_prompt("c1").await.unwrap().content, "Follow-up 1");
        assert_eq!(sup.list_queue("c1").await.len(), 1);

        sup.push_steering("c1", "Keep it under 3 bullets".into()).await;
        sup.push_steering("c1", "Use Rust examples".into()).await;
        let notes = sup.drain_steering("c1").await;
        assert_eq!(notes.len(), 2);
        assert!(sup.drain_steering("c1").await.is_empty());
    }
}
