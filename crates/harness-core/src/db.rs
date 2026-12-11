use chrono::Utc;
use rand::Rng;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::{Arc, Mutex};
use thiserror::Error;
use uuid::Uuid;

#[derive(Debug, Error)]
pub enum DbError {
    #[error("sqlite error: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("serialization error: {0}")]
    Serde(#[from] serde_json::Error),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Project {
    pub id: String,
    pub name: String,
    pub root_path: String,
    pub context_prompt: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Conversation {
    pub id: String,
    pub project_id: String,
    pub title: String,
    pub model_id: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatMessage {
    pub id: String,
    pub conversation_id: String,
    pub role: String,
    pub content: String,
    pub steering_notes: Vec<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModelPathConfig {
    pub id: String,
    pub path: String,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SlmTierConfig {
    pub intent_router_model: String,
    pub computer_use_model: String,
    pub permission_reviewer_model: String,
    pub slm_endpoint_url: String,
}

impl Default for SlmTierConfig {
    fn default() -> Self {
        Self {
            intent_router_model: "qwen2.5-0.5b-instruct-q4_k_m".to_string(),
            computer_use_model: "qwen2.5-vl-3b-instruct-q4_k_m".to_string(),
            permission_reviewer_model: "llama-3.2-1b-instruct-q4_k_m".to_string(),
            slm_endpoint_url: "http://127.0.0.1:11436/v1".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HarnessSettings {
    pub active_model_id: Option<String>,
    pub local_api_enabled: bool,
    pub local_api_port: u16,
    pub local_api_key: String,
    pub host_computer_use_enabled: bool,
    pub vm_memory_gb: u32,
    pub vm_cpus: u32,
    pub slm_config: SlmTierConfig,
}

impl Default for HarnessSettings {
    fn default() -> Self {
        Self {
            active_model_id: None,
            local_api_enabled: false,
            local_api_port: 11435,
            local_api_key: generate_api_key(),
            host_computer_use_enabled: false,
            vm_memory_gb: 4,
            vm_cpus: 2,
            slm_config: SlmTierConfig::default(),
        }
    }
}

pub fn generate_api_key() -> String {
    let mut rng = rand::rng();
    let bytes: Vec<u8> = (0..24).map(|_| rng.random::<u8>()).collect();
    let hex: String = bytes.iter().map(|b| format!("{:02x}", b)).collect();
    format!("sk-local-{}", hex)
}

#[derive(Clone)]
pub struct Database {
    conn: Arc<Mutex<Connection>>,
}

impl Database {
    pub fn open(path: &Path) -> Result<Self, DbError> {
        let conn = Connection::open(path)?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "foreign_keys", "ON")?;

        let db = Self {
            conn: Arc::new(Mutex::new(conn)),
        };
        db.migrate()?;
        db.seed_defaults()?;
        Ok(db)
    }

    fn migrate(&self) -> Result<(), DbError> {
        let conn = self.conn.lock().unwrap();
        conn.execute_batch(
            "
            CREATE TABLE IF NOT EXISTS projects (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                root_path TEXT NOT NULL DEFAULT '',
                context_prompt TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS conversations (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                title TEXT NOT NULL,
                model_id TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS messages (
                id TEXT PRIMARY KEY,
                conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                steering_notes_json TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS model_paths (
                id TEXT PRIMARY KEY,
                path TEXT NOT NULL UNIQUE,
                enabled INTEGER NOT NULL DEFAULT 1
            );

            CREATE TABLE IF NOT EXISTS model_overrides (
                model_id TEXT PRIMARY KEY,
                enabled INTEGER NOT NULL DEFAULT 1
            );

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value_json TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS skills (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL UNIQUE,
                description TEXT NOT NULL DEFAULT '',
                script_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            ",
        )?;
        Ok(())
    }

    fn seed_defaults(&self) -> Result<(), DbError> {
        // Ensure default settings exist
        if self.get_raw_setting("harness_settings")?.is_none() {
            let defaults = HarnessSettings::default();
            self.save_settings(&defaults)?;
        }

        // Seed a default workspace project if none exist
        if self.list_projects()?.is_empty() {
            let project = self.create_project(
                "Default Workspace",
                "~/Projects",
                "You are a fast, privacy-first local AI assistant running on macOS Apple Silicon.",
            )?;
            let _ = self.create_conversation(&project.id, "Getting Started", None)?;
        }

        // Seed common macOS local model directories if none configured
        if self.list_model_paths()?.is_empty() {
            if let Some(home) = dirs::home_dir() {
                let candidates = [
                    home.join(".lmstudio/models"),
                    home.join(".cache/lm-studio/models"),
                    home.join(".cache/huggingface/hub"),
                    home.join("Models"),
                ];
                for p in candidates {
                    let _ = self.add_model_path(&p.to_string_lossy());
                }
            }
        }
        Ok(())
    }

    fn get_raw_setting(&self, key: &str) -> Result<Option<String>, DbError> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare("SELECT value_json FROM settings WHERE key = ?1")?;
        let mut rows = stmt.query(params![key])?;
        if let Some(row) = rows.next()? {
            Ok(Some(row.get(0)?))
        } else {
            Ok(None)
        }
    }

    pub fn get_settings(&self) -> Result<HarnessSettings, DbError> {
        match self.get_raw_setting("harness_settings")? {
            Some(json) => Ok(serde_json::from_str(&json)?),
            None => Ok(HarnessSettings::default()),
        }
    }

    pub fn save_settings(&self, settings: &HarnessSettings) -> Result<(), DbError> {
        let conn = self.conn.lock().unwrap();
        let json = serde_json::to_string(settings)?;
        conn.execute(
            "INSERT INTO settings (key, value_json) VALUES ('harness_settings', ?1)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json",
            params![json],
        )?;
        Ok(())
    }

    pub fn create_project(
        &self,
        name: &str,
        root_path: &str,
        context_prompt: &str,
    ) -> Result<Project, DbError> {
        let project = Project {
            id: Uuid::new_v4().to_string(),
            name: name.to_string(),
            root_path: root_path.to_string(),
            context_prompt: context_prompt.to_string(),
            created_at: Utc::now().to_rfc3339(),
        };
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO projects (id, name, root_path, context_prompt, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![
                project.id,
                project.name,
                project.root_path,
                project.context_prompt,
                project.created_at
            ],
        )?;
        Ok(project)
    }

    pub fn list_projects(&self) -> Result<Vec<Project>, DbError> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT id, name, root_path, context_prompt, created_at
             FROM projects ORDER BY created_at ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(Project {
                id: row.get(0)?,
                name: row.get(1)?,
                root_path: row.get(2)?,
                context_prompt: row.get(3)?,
                created_at: row.get(4)?,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn create_conversation(
        &self,
        project_id: &str,
        title: &str,
        model_id: Option<String>,
    ) -> Result<Conversation, DbError> {
        let now = Utc::now().to_rfc3339();
        let convo = Conversation {
            id: Uuid::new_v4().to_string(),
            project_id: project_id.to_string(),
            title: title.to_string(),
            model_id,
            created_at: now.clone(),
            updated_at: now,
        };
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO conversations (id, project_id, title, model_id, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                convo.id,
                convo.project_id,
                convo.title,
                convo.model_id,
                convo.created_at,
                convo.updated_at
            ],
        )?;
        Ok(convo)
    }

    pub fn list_conversations(&self, project_id: &str) -> Result<Vec<Conversation>, DbError> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT id, project_id, title, model_id, created_at, updated_at
             FROM conversations WHERE project_id = ?1 ORDER BY updated_at DESC",
        )?;
        let rows = stmt.query_map(params![project_id], |row| {
            Ok(Conversation {
                id: row.get(0)?,
                project_id: row.get(1)?,
                title: row.get(2)?,
                model_id: row.get(3)?,
                created_at: row.get(4)?,
                updated_at: row.get(5)?,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn append_message(
        &self,
        conversation_id: &str,
        role: &str,
        content: &str,
        steering_notes: Vec<String>,
    ) -> Result<ChatMessage, DbError> {
        let now = Utc::now().to_rfc3339();
        let msg = ChatMessage {
            id: Uuid::new_v4().to_string(),
            conversation_id: conversation_id.to_string(),
            role: role.to_string(),
            content: content.to_string(),
            steering_notes: steering_notes.clone(),
            created_at: now.clone(),
        };
        let notes_json = serde_json::to_string(&steering_notes)?;
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO messages (id, conversation_id, role, content, steering_notes_json, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                msg.id,
                msg.conversation_id,
                msg.role,
                msg.content,
                notes_json,
                msg.created_at
            ],
        )?;
        conn.execute(
            "UPDATE conversations SET updated_at = ?1 WHERE id = ?2",
            params![now, conversation_id],
        )?;
        Ok(msg)
    }

    pub fn list_messages(&self, conversation_id: &str) -> Result<Vec<ChatMessage>, DbError> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT id, conversation_id, role, content, steering_notes_json, created_at
             FROM messages WHERE conversation_id = ?1 ORDER BY created_at ASC",
        )?;
        let rows = stmt.query_map(params![conversation_id], |row| {
            let notes_json: String = row.get(4)?;
            let steering_notes: Vec<String> =
                serde_json::from_str(&notes_json).unwrap_or_default();
            Ok(ChatMessage {
                id: row.get(0)?,
                conversation_id: row.get(1)?,
                role: row.get(2)?,
                content: row.get(3)?,
                steering_notes,
                created_at: row.get(5)?,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn add_model_path(&self, path: &str) -> Result<ModelPathConfig, DbError> {
        let cfg = ModelPathConfig {
            id: Uuid::new_v4().to_string(),
            path: path.to_string(),
            enabled: true,
        };
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT OR IGNORE INTO model_paths (id, path, enabled) VALUES (?1, ?2, 1)",
            params![cfg.id, cfg.path],
        )?;
        Ok(cfg)
    }

    pub fn remove_model_path(&self, id: &str) -> Result<(), DbError> {
        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM model_paths WHERE id = ?1", params![id])?;
        Ok(())
    }

    pub fn list_model_paths(&self) -> Result<Vec<ModelPathConfig>, DbError> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare("SELECT id, path, enabled FROM model_paths ORDER BY path ASC")?;
        let rows = stmt.query_map([], |row| {
            Ok(ModelPathConfig {
                id: row.get(0)?,
                path: row.get(1)?,
                enabled: row.get::<_, i64>(2)? != 0,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn set_model_enabled(&self, model_id: &str, enabled: bool) -> Result<(), DbError> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO model_overrides (model_id, enabled) VALUES (?1, ?2)
             ON CONFLICT(model_id) DO UPDATE SET enabled = excluded.enabled",
            params![model_id, if enabled { 1 } else { 0 }],
        )?;
        Ok(())
    }

    pub fn get_model_enabled(&self, model_id: &str) -> Result<bool, DbError> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare("SELECT enabled FROM model_overrides WHERE model_id = ?1")?;
        let mut rows = stmt.query(params![model_id])?;
        if let Some(row) = rows.next()? {
            Ok(row.get::<_, i64>(0)? != 0)
        } else {
            Ok(true) // enabled by default
        }
    }

    pub fn save_skill(
        &self,
        name: &str,
        description: &str,
        script_json: &str,
    ) -> Result<String, DbError> {
        let id = Uuid::new_v4().to_string();
        let now = Utc::now().to_rfc3339();
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO skills (id, name, description, script_json, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(name) DO UPDATE SET
                description = excluded.description,
                script_json = excluded.script_json,
                updated_at = excluded.updated_at",
            params![id, name, description, script_json, now],
        )?;
        Ok(id)
    }

    pub fn list_skills_raw(&self) -> Result<Vec<(String, String, String, String, String)>, DbError> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT id, name, description, script_json, updated_at FROM skills ORDER BY name ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok((
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
                row.get(4)?,
            ))
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn get_skill_raw(&self, name: &str) -> Result<Option<(String, String, String, String)>, DbError> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT id, name, description, script_json FROM skills WHERE name = ?1",
        )?;
        let mut rows = stmt.query(params![name])?;
        if let Some(row) = rows.next()? {
            Ok(Some((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)))
        } else {
            Ok(None)
        }
    }
}
