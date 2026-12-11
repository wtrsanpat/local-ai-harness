use serde::{Deserialize, Serialize};
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum PluginTransport {
    Stdio,
    Http,
    Skill,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PluginManifest {
    pub id: String,
    pub name: String,
    pub version: String,
    pub description: String,
    pub transport: PluginTransport,
    pub command: Option<String>,
    #[serde(default)]
    pub args: Vec<String>,
    pub endpoint_url: Option<String>,
    pub enabled: bool,
}

/// Manages self-extending MCP plugins & declarative skills under `~/.local-harness/plugins/`.
pub struct PluginRegistry {
    plugins_dir: PathBuf,
    loaded: Vec<PluginManifest>,
}

impl PluginRegistry {
    pub fn new(plugins_dir: PathBuf) -> Self {
        Self {
            plugins_dir,
            loaded: Vec::new(),
        }
    }

    pub fn plugins_dir(&self) -> &PathBuf {
        &self.plugins_dir
    }

    pub fn list(&self) -> Vec<PluginManifest> {
        self.loaded.clone()
    }

    /// Scans the plugin directory and hot-reloads all `*.plugin.json` manifests.
    pub fn reload(&mut self) -> Result<usize, std::io::Error> {
        std::fs::create_dir_all(&self.plugins_dir)?;
        let mut items = Vec::new();
        for entry in std::fs::read_dir(&self.plugins_dir)? {
            let entry = entry?;
            let path = entry.path();
            if path.extension().and_then(|s| s.to_str()) == Some("json") {
                if let Ok(raw) = std::fs::read_to_string(&path) {
                    if let Ok(manifest) = serde_json::from_str::<PluginManifest>(&raw) {
                        items.push(manifest);
                    }
                }
            }
        }
        items.sort_by(|a, b| a.name.cmp(&b.name));
        self.loaded = items;
        Ok(self.loaded.len())
    }

    /// Writes a new plugin manifest to disk and immediately hot-reloads it so the AI can self-extend.
    pub fn register_plugin(&mut self, manifest: PluginManifest) -> Result<PluginManifest, std::io::Error> {
        std::fs::create_dir_all(&self.plugins_dir)?;
        let file_path = self.plugins_dir.join(format!("{}.plugin.json", manifest.id));
        let json = serde_json::to_string_pretty(&manifest)
            .map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidData, e))?;
        std::fs::write(file_path, json)?;
        let _ = self.reload();
        Ok(manifest)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn registers_and_hot_reloads_mcp_plugins() {
        let tmp = tempdir().unwrap();
        let mut reg = PluginRegistry::new(tmp.path().to_path_buf());
        let manifest = PluginManifest {
            id: "notes-mcp".into(),
            name: "Apple Notes MCP".into(),
            version: "0.1.0".into(),
            description: "Reads and creates Apple Notes".into(),
            transport: PluginTransport::Stdio,
            command: Some("node".into()),
            args: vec!["notes-server.js".into()],
            endpoint_url: None,
            enabled: true,
        };
        reg.register_plugin(manifest).unwrap();
        assert_eq!(reg.list().len(), 1);
        assert_eq!(reg.list()[0].id, "notes-mcp");
    }
}
