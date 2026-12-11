use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

use crate::db::Database;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ModelFormat {
    Gguf,
    Mlx,
    Safetensors,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiscoveredModel {
    pub id: String,
    pub name: String,
    pub path: String,
    pub format: ModelFormat,
    pub runtime_hint: String,
    pub size_bytes: u64,
    pub quantization: Option<String>,
    pub enabled: bool,
}

/// Scans multiple user-configured directories for local GGUF, MLX, and Safetensors models.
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

    discovered.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    discovered
}

fn expand_tilde(raw: &str) -> PathBuf {
    if let Some(stripped) = raw.strip_prefix("~/") {
        if let Some(home) = dirs::home_dir() {
            return home.join(stripped);
        }
    }
    PathBuf::from(raw)
}

fn scan_directory(
    root: &Path,
    db: &Database,
    out: &mut Vec<DiscoveredModel>,
    seen_ids: &mut HashSet<String>,
) {
    let mut mlx_dirs: HashSet<PathBuf> = HashSet::new();

    // First pass: detect MLX directories (containing config.json + *.safetensors)
    for entry in WalkDir::new(root)
        .max_depth(5)
        .follow_links(true)
        .into_iter()
        .filter_map(|e| e.ok())
    {
        if entry.file_type().is_dir() && is_mlx_model_dir(entry.path()) {
            let dir_path = entry.path().to_path_buf();
            let dir_name = dir_path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| "mlx-model".to_string());
            let id = format!("mlx/{}", sanitize_id(&dir_name));

            if seen_ids.insert(id.clone()) {
                let size_bytes = dir_safetensors_size(&dir_path);
                let enabled = db.get_model_enabled(&id).unwrap_or(true);
                out.push(DiscoveredModel {
                    id,
                    name: dir_name.clone(),
                    path: dir_path.to_string_lossy().to_string(),
                    format: ModelFormat::Mlx,
                    runtime_hint: "mlx-lm".to_string(),
                    size_bytes,
                    quantization: infer_quantization(&dir_name),
                    enabled,
                });
                mlx_dirs.insert(dir_path);
            }
        }
    }

    // Second pass: detect standalone .gguf and non-MLX .safetensors files
    for entry in WalkDir::new(root)
        .max_depth(5)
        .follow_links(true)
        .into_iter()
        .filter_map(|e| e.ok())
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        if let Some(parent) = path.parent() {
            if mlx_dirs.contains(parent) {
                continue;
            }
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
                let id = format!("gguf/{}", sanitize_id(&fname));
                if seen_ids.insert(id.clone()) {
                    let size_bytes = entry.metadata().map(|m| m.len()).unwrap_or(0);
                    let enabled = db.get_model_enabled(&id).unwrap_or(true);
                    out.push(DiscoveredModel {
                        id,
                        name: fname.clone(),
                        path: path.to_string_lossy().to_string(),
                        format: ModelFormat::Gguf,
                        runtime_hint: "llama.cpp".to_string(),
                        size_bytes,
                        quantization: infer_quantization(&fname),
                        enabled,
                    });
                }
            }
            Some("safetensors") => {
                let fname = path
                    .file_stem()
                    .map(|s| s.to_string_lossy().to_string())
                    .unwrap_or_else(|| "weights".to_string());
                let id = format!("safetensors/{}", sanitize_id(&fname));
                if seen_ids.insert(id.clone()) {
                    let size_bytes = entry.metadata().map(|m| m.len()).unwrap_or(0);
                    let enabled = db.get_model_enabled(&id).unwrap_or(true);
                    out.push(DiscoveredModel {
                        id,
                        name: fname.clone(),
                        path: path.to_string_lossy().to_string(),
                        format: ModelFormat::Safetensors,
                        runtime_hint: "mlx-lm".to_string(),
                        size_bytes,
                        quantization: infer_quantization(&fname),
                        enabled,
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
    let has_weights = std::fs::read_dir(dir)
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
        .unwrap_or(false);
    has_weights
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
                .filter_map(|e| e.metadata().ok().map(|m| m.len()))
                .sum()
        })
        .unwrap_or(0)
}

fn sanitize_id(name: &str) -> String {
    name.chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.' {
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

        // Toggle one off
        let gguf_id = models.iter().find(|m| m.format == ModelFormat::Gguf).unwrap().id.clone();
        db.set_model_enabled(&gguf_id, false).unwrap();
        let models_after = discover_models(&db);
        let toggled = models_after.iter().find(|m| m.id == gguf_id).unwrap();
        assert!(!toggled.enabled);
    }
}
