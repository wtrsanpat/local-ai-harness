use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::time::Duration;
use walkdir::WalkDir;

use crate::db::Database;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ModelFormat {
    Gguf,
    Mlx,
    Safetensors,
    Ollama,
    RemoteLocal,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiscoveredModel {
    pub id: String,
    pub name: String,
    pub path: String,
    pub format: ModelFormat,
    pub runtime_hint: String,
    pub endpoint_url: Option<String>,
    pub size_bytes: u64,
    pub quantization: Option<String>,
    pub enabled: bool,
    pub live: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DetectedRuntime {
    pub name: String,
    pub kind: String, // "ollama" | "lmstudio" | "mlx" | "llamacpp"
    pub endpoint_url: String,
    pub running: bool,
    pub model_count: usize,
}

/// Probes common macOS local AI runtimes (Ollama, LM Studio, MLX-LM, llama.cpp)
/// and returns live status + discovered models.
pub async fn probe_live_runtimes(db: &Database) -> (Vec<DetectedRuntime>, Vec<DiscoveredModel>) {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_millis(650))
        .build()
        .unwrap_or_else(|_| reqwest::Client::new());

    let mut runtimes = Vec::new();
    let mut live_models = Vec::new();

    // 1. Probe Ollama (default 127.0.0.1:11434)
    let ollama_url = "http://127.0.0.1:11434";
    match client.get(format!("{}/api/tags", ollama_url)).send().await {
        Ok(resp) if resp.status().is_success() => {
            let mut count = 0;
            if let Ok(json) = resp.json::<Value>().await {
                if let Some(arr) = json.get("models").and_then(|v| v.as_array()) {
                    for item in arr {
                        if let Some(name) = item.get("name").and_then(|v| v.as_str()) {
                            let id = format!("ollama/{}", name);
                            let size = item.get("size").and_then(|v| v.as_u64()).unwrap_or(0);
                            let quant = item
                                .get("details")
                                .and_then(|d| d.get("quantization_level"))
                                .and_then(|q| q.as_str())
                                .map(|s| s.to_string());
                            let enabled = db.get_model_enabled(&id).unwrap_or(true);
                            live_models.push(DiscoveredModel {
                                id,
                                name: name.to_string(),
                                path: format!("{}/v1", ollama_url),
                                format: ModelFormat::Ollama,
                                runtime_hint: "ollama".to_string(),
                                endpoint_url: Some(format!("{}/v1", ollama_url)),
                                size_bytes: size,
                                quantization: quant,
                                enabled,
                                live: true,
                            });
                            count += 1;
                        }
                    }
                }
            }
            runtimes.push(DetectedRuntime {
                name: "Ollama".to_string(),
                kind: "ollama".to_string(),
                endpoint_url: format!("{}/v1", ollama_url),
                running: true,
                model_count: count,
            });
        }
        _ => {
            runtimes.push(DetectedRuntime {
                name: "Ollama".to_string(),
                kind: "ollama".to_string(),
                endpoint_url: format!("{}/v1", ollama_url),
                running: false,
                model_count: 0,
            });
        }
    }

    // 2. Probe OpenAI-compatible local servers (LM Studio :1234, MLX-LM :8080, llama-server :11437/:8081)
    let openai_probes = [
        ("LM Studio", "lmstudio", "http://127.0.0.1:1234/v1"),
        ("MLX-LM Server", "mlx", "http://127.0.0.1:8080/v1"),
        ("llama.cpp Server", "llamacpp", "http://127.0.0.1:11437/v1"),
    ];

    for (label, kind, base) in openai_probes {
        match client.get(format!("{}/models", base)).send().await {
            Ok(resp) if resp.status().is_success() => {
                let mut count = 0;
                if let Ok(json) = resp.json::<Value>().await {
                    if let Some(arr) = json.get("data").and_then(|v| v.as_array()) {
                        for item in arr {
                            if let Some(model_name) = item.get("id").and_then(|v| v.as_str()) {
                                let id = format!("{}/{}", kind, sanitize_id(model_name));
                                let enabled = db.get_model_enabled(&id).unwrap_or(true);
                                live_models.push(DiscoveredModel {
                                    id,
                                    name: model_name.to_string(),
                                    path: base.to_string(),
                                    format: ModelFormat::RemoteLocal,
                                    runtime_hint: kind.to_string(),
                                    endpoint_url: Some(base.to_string()),
                                    size_bytes: 0,
                                    quantization: infer_quantization(model_name),
                                    enabled,
                                    live: true,
                                });
                                count += 1;
                            }
                        }
                    }
                }
                runtimes.push(DetectedRuntime {
                    name: label.to_string(),
                    kind: kind.to_string(),
                    endpoint_url: base.to_string(),
                    running: true,
                    model_count: count,
                });
            }
            _ => {
                runtimes.push(DetectedRuntime {
                    name: label.to_string(),
                    kind: kind.to_string(),
                    endpoint_url: base.to_string(),
                    running: false,
                    model_count: 0,
                });
            }
        }
    }

    (runtimes, live_models)
}

/// Scans multiple user-configured directories + standard macOS AI folders for local weights.
pub fn discover_models(db: &Database) -> Vec<DiscoveredModel> {
    let paths = match db.list_model_paths() {
        Ok(p) => p,
        Err(_) => return Vec::new(),
    };

    let mut discovered = Vec::new();
    let mut seen_ids = HashSet::new();

    for path_cfg in paths.into_iter().filter(|p| p.enabled) {
        let root = expand_tilde(&path_cfg.path);
        if !root.exists() {
            continue;
        }
        scan_directory(&root, db, &mut discovered, &mut seen_ids);
    }

    // Also scan ~/.lmstudio/models (LM Studio & Bionic) even if DB was created earlier
    if let Some(home) = dirs::home_dir() {
        let lmstudio_models = home.join(".lmstudio/models");
        if lmstudio_models.is_dir() {
            scan_directory(&lmstudio_models, db, &mut discovered, &mut seen_ids);
        }
        let ollama_manifests = home.join(".ollama/models/manifests/registry.ollama.ai/library");
        if ollama_manifests.is_dir() {
            scan_ollama_manifests(&ollama_manifests, db, &mut discovered, &mut seen_ids);
        }
    }

    discovered.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    discovered
}

fn scan_ollama_manifests(
    library_dir: &Path,
    db: &Database,
    out: &mut Vec<DiscoveredModel>,
    seen_ids: &mut HashSet<String>,
) {
    let Ok(models) = std::fs::read_dir(library_dir) else {
        return;
    };
    for model_entry in models.filter_map(|e| e.ok()) {
        if !model_entry.path().is_dir() {
            continue;
        }
        let model_name = model_entry.file_name().to_string_lossy().to_string();
        let Ok(tags) = std::fs::read_dir(model_entry.path()) else {
            continue;
        };
        for tag_entry in tags.filter_map(|e| e.ok()) {
            if !tag_entry.path().is_file() {
                continue;
            }
            let tag = tag_entry.file_name().to_string_lossy().to_string();
            let full_name = format!("{}:{}", model_name, tag);
            let id = format!("ollama/{}", full_name);
            if seen_ids.insert(id.clone()) {
                let enabled = db.get_model_enabled(&id).unwrap_or(true);
                out.push(DiscoveredModel {
                    id,
                    name: full_name,
                    path: tag_entry.path().to_string_lossy().to_string(),
                    format: ModelFormat::Ollama,
                    runtime_hint: "ollama".to_string(),
                    endpoint_url: Some("http://127.0.0.1:11434/v1".to_string()),
                    size_bytes: 0,
                    quantization: None,
                    enabled,
                    live: false,
                });
            }
        }
    }
}

fn expand_tilde(raw: &str) -> PathBuf {
    if let Some(stripped) = raw.strip_prefix("~/") {
        if let Some(home) = dirs::home_dir() {
            return home.join(stripped);
        }
    }
    PathBuf::from(raw)
}

fn resolve_friendly_model_name(path: &Path, fallback: &str) -> String {
    for ancestor in path.ancestors() {
        if let Some(comp) = ancestor.file_name().and_then(|s| s.to_str()) {
            if let Some(rest) = comp.strip_prefix("models--") {
                return rest.replace("--", "/");
            }
        }
    }
    fallback.to_string()
}

fn is_hf_internal_cache_path(path: &Path) -> bool {
    path.components().any(|c| {
        let s = c.as_os_str().to_string_lossy();
        s == "blobs" || s == "refs" || s == ".no_exist"
    })
}

fn scan_directory(
    root: &Path,
    db: &Database,
    out: &mut Vec<DiscoveredModel>,
    seen_ids: &mut HashSet<String>,
) {
    let mut mlx_dirs: HashSet<PathBuf> = HashSet::new();

    for entry in WalkDir::new(root)
        .max_depth(6)
        .follow_links(true)
        .into_iter()
        .filter_map(|e| e.ok())
    {
        if is_hf_internal_cache_path(entry.path()) {
            continue;
        }
        if entry.file_type().is_dir() && is_mlx_model_dir(entry.path()) {
            let dir_path = entry.path().to_path_buf();
            let raw_dir_name = dir_path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| "mlx-model".to_string());
            let friendly_name = resolve_friendly_model_name(&dir_path, &raw_dir_name);
            let id = format!("mlx/{}", sanitize_id(&friendly_name));

            if seen_ids.insert(id.clone()) {
                let size_bytes = dir_safetensors_size(&dir_path);
                let enabled = db.get_model_enabled(&id).unwrap_or(true);
                out.push(DiscoveredModel {
                    id,
                    name: friendly_name.clone(),
                    path: dir_path.to_string_lossy().to_string(),
                    format: ModelFormat::Mlx,
                    runtime_hint: "mlx-lm".to_string(),
                    endpoint_url: None,
                    size_bytes,
                    quantization: infer_quantization(&friendly_name),
                    enabled,
                    live: false,
                });
                mlx_dirs.insert(dir_path);
            }
        }
    }

    for entry in WalkDir::new(root)
        .max_depth(6)
        .follow_links(true)
        .into_iter()
        .filter_map(|e| e.ok())
    {
        if !entry.file_type().is_file() || is_hf_internal_cache_path(entry.path()) {
            continue;
        }
        let path = entry.path();
        if path.ancestors().any(|a| mlx_dirs.contains(a)) {
            continue;
        }

        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_lowercase());

        match ext.as_deref() {
            Some("gguf") => {
                let fname = path
                    .file_stem()
                    .map(|s| s.to_string_lossy().to_string())
                    .unwrap_or_else(|| "model".to_string());
                let friendly = resolve_friendly_model_name(path, &fname);
                let id = format!("gguf/{}", sanitize_id(&friendly));
                if seen_ids.insert(id.clone()) {
                    let size_bytes = std::fs::metadata(path).map(|m| m.len()).unwrap_or(0);
                    let enabled = db.get_model_enabled(&id).unwrap_or(true);
                    out.push(DiscoveredModel {
                        id,
                        name: friendly.clone(),
                        path: path.to_string_lossy().to_string(),
                        format: ModelFormat::Gguf,
                        runtime_hint: "llama.cpp".to_string(),
                        endpoint_url: None,
                        size_bytes,
                        quantization: infer_quantization(&friendly),
                        enabled,
                        live: false,
                    });
                }
            }
            Some("safetensors") => {
                let fname = path
                    .file_stem()
                    .map(|s| s.to_string_lossy().to_string())
                    .unwrap_or_else(|| "weights".to_string());
                let friendly = resolve_friendly_model_name(path, &fname);
                let id = format!("safetensors/{}", sanitize_id(&friendly));
                if seen_ids.insert(id.clone()) {
                    let size_bytes = std::fs::metadata(path).map(|m| m.len()).unwrap_or(0);
                    let enabled = db.get_model_enabled(&id).unwrap_or(true);
                    out.push(DiscoveredModel {
                        id,
                        name: friendly.clone(),
                        path: path.to_string_lossy().to_string(),
                        format: ModelFormat::Safetensors,
                        runtime_hint: "mlx-lm".to_string(),
                        endpoint_url: None,
                        size_bytes,
                        quantization: infer_quantization(&friendly),
                        enabled,
                        live: false,
                    });
                }
            }
            _ => {}
        }
    }
}

fn is_mlx_model_dir(dir: &Path) -> bool {
    let has_config = dir.join("config.json").is_file();
    if !has_config {
        return false;
    }
    std::fs::read_dir(dir)
        .ok()
        .map(|entries| {
            entries.filter_map(|e| e.ok()).any(|e| {
                e.path()
                    .extension()
                    .and_then(|s| s.to_str())
                    .map(|s| s.eq_ignore_ascii_case("safetensors"))
                    .unwrap_or(false)
            })
        })
        .unwrap_or(false)
}

fn dir_safetensors_size(dir: &Path) -> u64 {
    std::fs::read_dir(dir)
        .ok()
        .map(|entries| {
            entries
                .filter_map(|e| e.ok())
                .filter(|e| {
                    e.path()
                        .extension()
                        .and_then(|s| s.to_str())
                        .map(|s| s.eq_ignore_ascii_case("safetensors"))
                        .unwrap_or(false)
                })
                .filter_map(|e| std::fs::metadata(e.path()).ok().map(|m| m.len()))
                .sum()
        })
        .unwrap_or(0)
}

fn sanitize_id(name: &str) -> String {
    name.chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.' || c == ':' {
                c.to_ascii_lowercase()
            } else {
                '-'
            }
        })
        .collect()
}

fn infer_quantization(name: &str) -> Option<String> {
    let upper = name.to_uppercase();
    for tag in [
        "Q2_K", "Q3_K_M", "Q4_0", "Q4_K_M", "Q4_K_S", "Q5_K_M", "Q6_K", "Q8_0", "4BIT", "8BIT",
        "FP16", "BF16",
    ] {
        if upper.contains(tag) {
            return Some(tag.to_string());
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn discovers_gguf_and_mlx_across_multiple_paths_and_respects_toggles() {
        let tmp = tempdir().unwrap();
        let db = Database::open(&tmp.path().join("test.db")).unwrap();

        let dir_a = tmp.path().join("gguf_dir");
        let dir_b = tmp.path().join("mlx_dir/Qwen2.5-7B-4bit");
        std::fs::create_dir_all(&dir_a).unwrap();
        std::fs::create_dir_all(&dir_b).unwrap();

        std::fs::write(dir_a.join("Llama-3.2-3B-Q4_K_M.gguf"), b"fake-gguf").unwrap();
        std::fs::write(dir_b.join("config.json"), b"{}").unwrap();
        std::fs::write(dir_b.join("model.safetensors"), b"fake-mlx-weights").unwrap();

        db.add_model_path(&dir_a.to_string_lossy()).unwrap();
        db.add_model_path(&tmp.path().join("mlx_dir").to_string_lossy())
            .unwrap();

        let models = discover_models(&db);
        assert!(models.iter().any(|m| m.format == ModelFormat::Gguf && m.quantization.as_deref() == Some("Q4_K_M")));
        assert!(models.iter().any(|m| m.format == ModelFormat::Mlx && m.quantization.as_deref() == Some("4BIT")));

        let gguf_id = models.iter().find(|m| m.format == ModelFormat::Gguf).unwrap().id.clone();
        db.set_model_enabled(&gguf_id, false).unwrap();
        let models_after = discover_models(&db);
        let toggled = models_after.iter().find(|m| m.id == gguf_id).unwrap();
        assert!(!toggled.enabled);
    }
}
