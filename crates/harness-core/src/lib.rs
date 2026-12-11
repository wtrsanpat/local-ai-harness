pub mod api_server;
pub mod db;
pub mod models;
pub mod plugins;
pub mod runtime;
pub mod sandbox;
pub mod skills;
pub mod slm_router;

use std::path::PathBuf;
use std::sync::Arc;
use tokio::sync::RwLock;

use crate::api_server::LocalApiHandle;
use crate::db::Database;
use crate::plugins::PluginRegistry;
use crate::runtime::RuntimeSupervisor;
use crate::sandbox::SandboxManager;
use crate::slm_router::SlmRouter;

/// Central application state shared by Tauri IPC commands and the local Axum HTTP server.
pub struct HarnessState {
    pub db: Database,
    pub data_dir: PathBuf,
    pub runtime: Arc<RuntimeSupervisor>,
    pub slm_router: Arc<SlmRouter>,
    pub plugins: Arc<RwLock<PluginRegistry>>,
    pub sandbox: Arc<SandboxManager>,
    pub api_server: Arc<RwLock<Option<LocalApiHandle>>>,
}

impl HarnessState {
    pub fn initialize(data_dir: Option<PathBuf>) -> Result<Arc<Self>, Box<dyn std::error::Error + Send + Sync>> {
        let base_dir = data_dir.unwrap_or_else(|| {
            dirs::home_dir()
                .unwrap_or_else(|| PathBuf::from("."))
                .join(".local-harness")
        });
        std::fs::create_dir_all(&base_dir)?;
        let plugins_dir = base_dir.join("plugins");
        std::fs::create_dir_all(&plugins_dir)?;

        let db_path = base_dir.join("harness.db");
        let db = Database::open(&db_path)?;
        let settings = db.get_settings()?;

        let mut plugin_registry = PluginRegistry::new(plugins_dir);
        let _ = plugin_registry.reload();

        let state = Arc::new(Self {
            db,
            data_dir: base_dir.clone(),
            runtime: Arc::new(RuntimeSupervisor::new()),
            slm_router: Arc::new(SlmRouter::new(settings.slm_config.clone())),
            plugins: Arc::new(RwLock::new(plugin_registry)),
            sandbox: Arc::new(SandboxManager::new(base_dir.join("sandboxes"))),
            api_server: Arc::new(RwLock::new(None)),
        });

        Ok(state)
    }
}
