use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{HashMap, VecDeque};
use std::process::Stdio;
use std::time::Duration;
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

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatCompletionInput {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PiStatus {
    pub installed: bool,
    pub binary_path: Option<String>,
    pub version: Option<String>,
}

/// Manages embedded llama-server (Metal GGUF), mlx_lm.server (Apple Silicon MLX),
/// `pi` agentic CLI (`https://pi.dev`), real OpenAI-compatible inference calls,
/// prompt queues, and live steering buffers.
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

    /// Resolves a CLI binary across macOS GUI app PATH, Homebrew, ~/.local/bin, and Python environments.
    fn resolve_binary(name: &str) -> String {
        let mut candidates = vec![
            format!("/opt/homebrew/bin/{}", name),
            format!("/usr/local/bin/{}", name),
        ];
        if let Some(home) = dirs::home_dir() {
            candidates.push(home.join(".local/bin").join(name).to_string_lossy().to_string());
            candidates.push(home.join(".lmstudio/bin").join(name).to_string_lossy().to_string());
            candidates.push(home.join("miniforge3/bin").join(name).to_string_lossy().to_string());
            candidates.push(home.join("miniconda3/bin").join(name).to_string_lossy().to_string());
            candidates.push(home.join(".pyenv/shims").join(name).to_string_lossy().to_string());
        }
        for py_ver in ["3.13", "3.12", "3.11", "3.10"] {
            candidates.push(format!(
                "/Library/Frameworks/Python.framework/Versions/{}/bin/{}",
                py_ver, name
            ));
        }
        for c in candidates {
            if std::path::Path::new(&c).is_file() {
                return c;
            }
        }
        name.to_string()
    }

    /// Launches either `llama-server` (GGUF on Metal) or `mlx_lm.server` (MLX on Apple Silicon)
    /// and waits until its `/v1/models` health endpoint is ready.
    pub async fn start_model(&self, model: &DiscoveredModel, port: u16) -> Result<ActiveRuntimeStatus, String> {
        // Reuse already-running worker for the same model
        {
            let guard = self.worker.read().await;
            if let Some(w) = guard.as_ref() {
                if w.model_id == model.id {
                    return Ok(ActiveRuntimeStatus {
                        running: true,
                        engine: w.engine.clone(),
                        model_id: Some(w.model_id.clone()),
                        endpoint_url: w.endpoint_url.clone(),
                        pid: w.child.id(),
                    });
                }
            }
        }

        self.stop_model().await;

        // If the model is already served by a live external local runtime (e.g. Ollama / LM Studio), bind directly
        if let Some(endpoint) = &model.endpoint_url {
            if model.live {
                return Ok(ActiveRuntimeStatus {
                    running: true,
                    engine: model.runtime_hint.clone(),
                    model_id: Some(model.id.clone()),
                    endpoint_url: endpoint.clone(),
                    pid: None,
                });
            }
        }

        let (engine, mut cmd) = match model.format {
            ModelFormat::Gguf => {
                let bin = Self::resolve_binary("llama-server");
                let mut c = Command::new(bin);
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
                let bin = Self::resolve_binary("mlx_lm.server");
                let mut c = if bin == "mlx_lm.server" && !std::path::Path::new(&bin).is_file() {
                    let py = Self::resolve_binary("python3");
                    let mut pc = Command::new(py);
                    pc.args(["-m", "mlx_lm.server"]);
                    pc
                } else {
                    Command::new(bin)
                };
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
            ModelFormat::Ollama | ModelFormat::RemoteLocal => {
                return Ok(ActiveRuntimeStatus {
                    running: true,
                    engine: model.runtime_hint.clone(),
                    model_id: Some(model.id.clone()),
                    endpoint_url: model
                        .endpoint_url
                        .clone()
                        .unwrap_or_else(|| "http://127.0.0.1:11434/v1".to_string()),
                    pid: None,
                });
            }
        };

        cmd.stdout(Stdio::null()).stderr(Stdio::piped());
        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Failed to start {} runtime: {}. Install llama.cpp (`brew install llama.cpp`) or MLX (`pip install mlx-lm`).", engine, e))?;

        let endpoint_url = format!("http://127.0.0.1:{}/v1", port);
        let client = reqwest::Client::builder()
            .no_proxy()
            .timeout(Duration::from_millis(500))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());

        // Poll up to 30 seconds for the local model to finish loading into unified memory
        let mut ready = false;
        for _ in 0..60 {
            if let Ok(Some(status)) = child.try_wait() {
                return Err(format!(
                    "{} exited early (status {}). Make sure `{}` is installed and the model weights are valid.",
                    engine, status, engine
                ));
            }
            if client
                .get(format!("{}/models", endpoint_url))
                .send()
                .await
                .map(|r| r.status().is_success())
                .unwrap_or(false)
            {
                ready = true;
                break;
            }
            tokio::time::sleep(Duration::from_millis(500)).await;
        }

        if !ready {
            let _ = child.kill().await;
            return Err(format!(
                "{} timed out waiting to listen on port {}. Try opening LM Studio or Ollama instead.",
                engine, port
            ));
        }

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

    /// Sends a real chat completion request to the active local runtime (Ollama, LM Studio, MLX, llama.cpp).
    /// If Ollama (127.0.0.1:11434) is not running yet, attempts to launch it automatically.
    pub async fn complete_chat(
        &self,
        endpoint_url: &str,
        model_name: &str,
        messages: Vec<ChatCompletionInput>,
    ) -> Result<String, String> {
        let client = reqwest::Client::builder()
            .no_proxy()
            .timeout(Duration::from_secs(120))
            .build()
            .map_err(|e| e.to_string())?;

        // Strip runtime prefix like "ollama/" or "lmstudio/" if present
        let clean_model = model_name
            .split_once('/')
            .map(|(_, rest)| rest)
            .unwrap_or(model_name);

        let url = format!("{}/chat/completions", endpoint_url.trim_end_matches('/'));
        let payload = json!({
            "model": clean_model,
            "messages": messages,
            "stream": false
        });

        let mut resp_result = client.post(&url).json(&payload).send().await;

        // If Ollama isn't running yet, try starting it automatically and retrying
        if resp_result.is_err() && url.contains("127.0.0.1:11434") {
            let _ = self.try_start_ollama().await;
            for _ in 0..8 {
                tokio::time::sleep(Duration::from_millis(500)).await;
                if client
                    .get("http://127.0.0.1:11434/api/tags")
                    .send()
                    .await
                    .map(|r| r.status().is_success())
                    .unwrap_or(false)
                {
                    break;
                }
            }
            resp_result = client.post(&url).json(&payload).send().await;
        }

        let resp = resp_result.map_err(|e| {
            format!(
                "Could not reach local AI at {}. Make sure your local AI runtime (e.g. Ollama or LM Studio) is running. ({})",
                url, e
            )
        })?;

        if !resp.status().is_success() {
            let status = resp.status();
            let err_text = resp.text().await.unwrap_or_default();
            return Err(format!("Local AI returned {}: {}", status, err_text));
        }

        let body: Value = resp.json().await.map_err(|e| e.to_string())?;
        let text = body["choices"][0]["message"]["content"]
            .as_str()
            .ok_or_else(|| "Unexpected response format from local AI runtime".to_string())?;
        Ok(text.to_string())
    }

    async fn try_start_ollama(&self) -> Result<(), String> {
        if cfg!(target_os = "macos") {
            let _ = Command::new("open").args(["-a", "Ollama"]).output().await;
        }
        let mut cmd = Command::new("ollama");
        cmd.arg("serve")
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        let _ = cmd.spawn();
        Ok(())
    }

    // --- Pi (`https://pi.dev`) Core Agentic Engine ---

    pub async fn detect_pi(&self) -> PiStatus {
        let mut candidates = vec!["pi".to_string()];
        if let Some(home) = dirs::home_dir() {
            candidates.push(home.join(".local/bin/pi").to_string_lossy().to_string());
            candidates.push(home.join(".pi/bin/pi").to_string_lossy().to_string());
        }
        candidates.push("/opt/homebrew/bin/pi".to_string());
        candidates.push("/usr/local/bin/pi".to_string());

        for bin in candidates {
            if let Ok(out) = Command::new(&bin).arg("--version").output().await {
                if out.status.success() {
                    let ver = String::from_utf8_lossy(&out.stdout).trim().to_string();
                    return PiStatus {
                        installed: true,
                        binary_path: Some(bin),
                        version: if ver.is_empty() { None } else { Some(ver) },
                    };
                }
            }
        }

        PiStatus {
            installed: false,
            binary_path: None,
            version: None,
        }
    }

    pub async fn install_pi(&self) -> Result<PiStatus, String> {
        let out = Command::new("/bin/sh")
            .args(["-c", "curl -fsSL https://pi.dev/install.sh | sh"])
            .output()
            .await
            .map_err(|e| format!("Failed to run pi.dev installer: {}", e))?;

        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr);
            return Err(format!("pi.dev installer failed: {}", err));
        }

        Ok(self.detect_pi().await)
    }

    /// Writes discovered local OpenAI-compatible runtimes into `~/.pi/agent/models.json`
    /// so `pi` can use Ollama, LM Studio, MLX-LM, and llama.cpp automatically.
    pub fn sync_pi_models_json(&self, models: &[DiscoveredModel]) -> Result<(), String> {
        let Some(home) = dirs::home_dir() else {
            return Ok(());
        };
        let pi_dir = home.join(".pi/agent");
        std::fs::create_dir_all(&pi_dir).map_err(|e| e.to_string())?;

        let mut providers = serde_json::Map::new();
        for m in models.iter().filter(|m| m.enabled) {
            if let Some(endpoint) = &m.endpoint_url {
                let provider_key = format!("mausforge-{}", m.runtime_hint);
                let clean_model = m
                    .name
                    .split_once('/')
                    .map(|(_, rest)| rest)
                    .unwrap_or(&m.name);

                let entry = providers.entry(provider_key).or_insert_with(|| {
                    json!({
                        "baseUrl": endpoint,
                        "api": "openai-completions",
                        "apiKey": "local",
                        "models": []
                    })
                });
                if let Some(arr) = entry.get_mut("models").and_then(|v| v.as_array_mut()) {
                    arr.push(json!({ "id": clean_model }));
                }
            }
        }

        let doc = json!({ "providers": providers });
        let out_path = pi_dir.join("models.json");
        let pretty = serde_json::to_string_pretty(&doc).map_err(|e| e.to_string())?;
        std::fs::write(out_path, pretty).map_err(|e| e.to_string())?;
        Ok(())
    }

    /// Runs a prompt through `pi -p` inside the project's workspace directory.
    pub async fn run_pi_prompt(
        &self,
        workspace_dir: &str,
        provider_hint: &str,
        model_name: &str,
        prompt: &str,
    ) -> Result<String, String> {
        let status = self.detect_pi().await;
        let bin = status
            .binary_path
            .ok_or_else(|| "Pi CLI is not installed. Install it from Settings → Models & AI.".to_string())?;

        let expanded = if let Some(rest) = workspace_dir.strip_prefix("~/") {
            dirs::home_dir()
                .map(|h| h.join(rest))
                .unwrap_or_else(|| std::path::PathBuf::from(workspace_dir))
        } else {
            std::path::PathBuf::from(workspace_dir)
        };
        let cwd = if expanded.is_dir() {
            expanded
        } else {
            dirs::home_dir().unwrap_or_else(|| std::path::PathBuf::from("."))
        };

        let clean_model = model_name
            .split_once('/')
            .map(|(_, rest)| rest)
            .unwrap_or(model_name);

        let provider = format!("mausforge-{}", provider_hint);
        let out = Command::new(bin)
            .args(["--provider", &provider, "--model", clean_model, "-p", prompt])
            .current_dir(cwd)
            .output()
            .await
            .map_err(|e| format!("Failed to execute pi: {}", e))?;

        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr);
            return Err(format!("pi exited with error: {}", err));
        }

        Ok(String::from_utf8_lossy(&out.stdout).to_string())
    }

    // --- Message Queue ---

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

    // --- Live Steering ---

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
