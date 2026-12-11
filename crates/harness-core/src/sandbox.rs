use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use tokio::sync::RwLock;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SandboxLease {
    pub project_id: String,
    pub vm_name: String,
    pub backend: String, // "apple_virtualization_framework"
    pub workspace_mount: String,
    pub memory_gb: u32,
    pub cpus: u32,
    pub browser_cdp_port: u16,
    pub status: String, // "stopped" | "booting" | "running"
    pub leased_at: String,
}

/// Manages per-project Apple Virtualization.framework Linux ARM64 microVMs
/// and isolated Chromium/CDP browser sessions.
pub struct SandboxManager {
    base_dir: PathBuf,
    leases: RwLock<HashMap<String, SandboxLease>>,
}

impl SandboxManager {
    pub fn new(base_dir: PathBuf) -> Self {
        Self {
            base_dir,
            leases: RwLock::new(HashMap::new()),
        }
    }

    pub async fn get_or_create_lease(
        &self,
        project_id: &str,
        workspace_mount: &str,
        memory_gb: u32,
        cpus: u32,
    ) -> SandboxLease {
        let mut map = self.leases.write().await;
        if let Some(existing) = map.get(project_id) {
            return existing.clone();
        }
        let vm_dir = self.base_dir.join(project_id);
        let _ = std::fs::create_dir_all(&vm_dir);

        let lease = SandboxLease {
            project_id: project_id.to_string(),
            vm_name: format!("mausforge-vm-{}", &project_id[..project_id.len().min(8)]),
            backend: "apple_virtualization_framework".to_string(),
            workspace_mount: workspace_mount.to_string(),
            memory_gb,
            cpus,
            browser_cdp_port: 9222,
            status: "stopped".to_string(),
            leased_at: Utc::now().to_rfc3339(),
        };
        map.insert(project_id.to_string(), lease.clone());
        lease
    }

    pub async fn set_status(&self, project_id: &str, status: &str) -> Option<SandboxLease> {
        let mut map = self.leases.write().await;
        if let Some(lease) = map.get_mut(project_id) {
            lease.status = status.to_string();
            lease.leased_at = Utc::now().to_rfc3339();
            return Some(lease.clone());
        }
        None
    }

    pub async fn list_leases(&self) -> Vec<SandboxLease> {
        self.leases.read().await.values().cloned().collect()
    }
}
