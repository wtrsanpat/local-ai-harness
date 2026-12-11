use serde::Serialize;
use std::collections::HashSet;
use std::sync::Arc;
use tauri::{
    webview::WebviewBuilder, AppHandle, LogicalPosition, LogicalSize, Manager, State, WebviewUrl,
    WebviewWindowBuilder,
};

use harness_core::api_server::{start_local_api_server, LocalApiInfo};
use harness_core::db::{
    generate_api_key, ChatMessage, Conversation, HarnessSettings, ModelPathConfig, Project,
};
use harness_core::models::{
    discover_models, probe_live_runtimes, DetectedRuntime, DiscoveredModel,
};
use harness_core::plugins::PluginManifest;
use harness_core::runtime::{ActiveRuntimeStatus, ChatCompletionInput, PiStatus, QueuedPrompt};
use harness_core::sandbox::{SandboxExecResult, SandboxLease, VmHealthReport};
use harness_core::skills::{adapt_skill_nl, compile_demonstration, RecordedEvent, SkillScript};
use harness_core::slm_router::{IntentRoutingResult, PermissionDecision, PermissionReviewResult};
use harness_core::HarnessState;

type AppState = Arc<HarnessState>;

#[derive(Serialize)]
struct DiscoverySnapshot {
    runtimes: Vec<DetectedRuntime>,
    models: Vec<DiscoveredModel>,
}

#[tauri::command]
fn list_projects(state: State<'_, AppState>) -> Result<Vec<Project>, String> {
    state.db.list_projects().map_err(|e| e.to_string())
}

#[tauri::command]
fn create_project(
    state: State<'_, AppState>,
    name: String,
    root_path: String,
    context_prompt: String,
) -> Result<Project, String> {
    state
        .db
        .create_project(&name, &root_path, &context_prompt)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn list_conversations(
    state: State<'_, AppState>,
    project_id: String,
) -> Result<Vec<Conversation>, String> {
    state
        .db
        .list_conversations(&project_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn create_conversation(
    state: State<'_, AppState>,
    project_id: String,
    title: String,
    model_id: Option<String>,
) -> Result<Conversation, String> {
    state
        .db
        .create_conversation(&project_id, &title, model_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn list_messages(
    state: State<'_, AppState>,
    conversation_id: String,
) -> Result<Vec<ChatMessage>, String> {
    state
        .db
        .list_messages(&conversation_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn append_message(
    state: State<'_, AppState>,
    conversation_id: String,
    role: String,
    content: String,
    steering_notes: Vec<String>,
) -> Result<ChatMessage, String> {
    state
        .db
        .append_message(&conversation_id, &role, &content, steering_notes)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn list_model_paths(state: State<'_, AppState>) -> Result<Vec<ModelPathConfig>, String> {
    state.db.list_model_paths().map_err(|e| e.to_string())
}

#[tauri::command]
fn add_model_path(state: State<'_, AppState>, path: String) -> Result<ModelPathConfig, String> {
    state.db.add_model_path(&path).map_err(|e| e.to_string())
}

#[tauri::command]
fn remove_model_path(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.db.remove_model_path(&id).map_err(|e| e.to_string())
}

#[tauri::command]
async fn detect_local_ai(state: State<'_, AppState>) -> Result<DiscoverySnapshot, String> {
    let (runtimes, live_models) = probe_live_runtimes(&state.db).await;
    let disk_models = discover_models(&state.db);

    let mut seen = HashSet::new();
    let mut merged = Vec::new();
    for m in live_models {
        if seen.insert(m.id.clone()) {
            merged.push(m);
        }
    }
    for m in disk_models {
        if seen.insert(m.id.clone()) {
            merged.push(m);
        }
    }

    let _ = state.runtime.sync_pi_models_json(&merged);

    Ok(DiscoverySnapshot {
        runtimes,
        models: merged,
    })
}

#[tauri::command]
fn scan_models(state: State<'_, AppState>) -> Result<Vec<DiscoveredModel>, String> {
    Ok(discover_models(&state.db))
}

#[tauri::command]
fn toggle_model(state: State<'_, AppState>, model_id: String, enabled: bool) -> Result<(), String> {
    state
        .db
        .set_model_enabled(&model_id, enabled)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> Result<HarnessSettings, String> {
    state.db.get_settings().map_err(|e| e.to_string())
}

#[tauri::command]
async fn save_settings(
    state: State<'_, AppState>,
    settings: HarnessSettings,
) -> Result<HarnessSettings, String> {
    state
        .db
        .save_settings(&settings)
        .map_err(|e| e.to_string())?;
    state
        .slm_router
        .update_config(settings.slm_config.clone())
        .await;
    Ok(settings)
}

#[tauri::command]
async fn toggle_local_api(
    state: State<'_, AppState>,
    enabled: bool,
    port: Option<u16>,
    regenerate_key: Option<bool>,
) -> Result<LocalApiInfo, String> {
    let mut settings = state.db.get_settings().map_err(|e| e.to_string())?;
    if let Some(p) = port {
        settings.local_api_port = p;
    }
    if regenerate_key.unwrap_or(false) {
        settings.local_api_key = generate_api_key();
    }
    settings.local_api_enabled = enabled;
    state
        .db
        .save_settings(&settings)
        .map_err(|e| e.to_string())?;

    let mut api_guard = state.api_server.write().await;
    if let Some(existing) = api_guard.take() {
        existing.stop();
    }

    if enabled {
        let handle = start_local_api_server(state.inner().clone(), settings.local_api_port).await?;
        let info = LocalApiInfo {
            running: true,
            base_url: handle.base_url.clone(),
            api_key: settings.local_api_key.clone(),
            port: handle.port,
        };
        *api_guard = Some(handle);
        Ok(info)
    } else {
        Ok(LocalApiInfo {
            running: false,
            base_url: format!("http://127.0.0.1:{}/v1", settings.local_api_port),
            api_key: settings.local_api_key,
            port: settings.local_api_port,
        })
    }
}

#[tauri::command]
async fn runtime_status(state: State<'_, AppState>) -> Result<ActiveRuntimeStatus, String> {
    Ok(state.runtime.status().await)
}

#[tauri::command]
async fn start_model_worker(
    state: State<'_, AppState>,
    model_id: String,
) -> Result<ActiveRuntimeStatus, String> {
    let (_, live_models) = probe_live_runtimes(&state.db).await;
    let disk_models = discover_models(&state.db);
    let model = live_models
        .into_iter()
        .chain(disk_models.into_iter())
        .find(|m| m.id == model_id)
        .ok_or_else(|| format!("Model '{}' not found on this Mac", model_id))?;
    state.runtime.start_model(&model, 11437).await
}

#[tauri::command]
async fn chat_with_model(
    state: State<'_, AppState>,
    endpoint_url: String,
    model_name: String,
    messages: Vec<ChatCompletionInput>,
) -> Result<String, String> {
    let target_endpoint = if endpoint_url.trim().is_empty() {
        let (_, live_models) = probe_live_runtimes(&state.db).await;
        let disk_models = discover_models(&state.db);
        if let Some(m) = live_models
            .into_iter()
            .chain(disk_models.into_iter())
            .find(|m| m.name == model_name || m.id == model_name)
        {
            let status = state.runtime.start_model(&m, 11437).await?;
            tokio::time::sleep(std::time::Duration::from_millis(1200)).await;
            status.endpoint_url
        } else {
            "http://127.0.0.1:11434/v1".to_string()
        }
    } else {
        endpoint_url
    };

    state
        .runtime
        .complete_chat(&target_endpoint, &model_name, messages)
        .await
}

#[tauri::command]
async fn get_pi_status(state: State<'_, AppState>) -> Result<PiStatus, String> {
    Ok(state.runtime.detect_pi().await)
}

#[tauri::command]
async fn install_pi_runtime(state: State<'_, AppState>) -> Result<PiStatus, String> {
    state.runtime.install_pi().await
}

#[tauri::command]
async fn run_with_pi(
    state: State<'_, AppState>,
    workspace_dir: String,
    provider_hint: String,
    model_name: String,
    prompt: String,
) -> Result<String, String> {
    state
        .runtime
        .run_pi_prompt(&workspace_dir, &provider_hint, &model_name, &prompt)
        .await
}

#[tauri::command]
async fn enqueue_prompt(
    state: State<'_, AppState>,
    conversation_id: String,
    content: String,
) -> Result<QueuedPrompt, String> {
    Ok(state
        .runtime
        .enqueue_prompt(&conversation_id, content)
        .await)
}

#[tauri::command]
async fn push_steering(
    state: State<'_, AppState>,
    conversation_id: String,
    instruction: String,
) -> Result<Vec<String>, String> {
    Ok(state
        .runtime
        .push_steering(&conversation_id, instruction)
        .await)
}

#[tauri::command]
async fn route_intent(
    state: State<'_, AppState>,
    input: String,
) -> Result<IntentRoutingResult, String> {
    Ok(state.slm_router.route_intent(&input).await)
}

#[tauri::command]
async fn review_permission(
    state: State<'_, AppState>,
    tool_name: String,
    payload: String,
    is_host_os: bool,
) -> Result<PermissionReviewResult, String> {
    Ok(state
        .slm_router
        .review_permission(&tool_name, &payload, is_host_os)
        .await)
}

#[tauri::command]
async fn run_sandbox_command(
    state: State<'_, AppState>,
    workspace_mount: String,
    command: String,
    force_approved: bool,
) -> Result<SandboxExecResult, String> {
    let review = state
        .slm_router
        .review_permission("sandbox_shell", &command, false)
        .await;
    if review.decision == PermissionDecision::Deny {
        return Err(review.rationale);
    }
    if review.decision == PermissionDecision::RequireApproval && !force_approved {
        return Err(format!("APPROVAL_REQUIRED: {}", review.rationale));
    }
    state
        .sandbox
        .exec_in_workspace(&workspace_mount, &command)
        .await
}

#[tauri::command]
async fn open_isolated_browser_window(app: AppHandle, url: String) -> Result<String, String> {
    let parsed: tauri::Url = url
        .parse()
        .map_err(|e| format!("Invalid URL '{}': {}", url, e))?;

    if let Some(existing) = app.get_webview_window("isolated-browser") {
        let _ = existing.navigate(parsed);
        let _ = existing.set_focus();
        return Ok("Navigated existing isolated browser window".to_string());
    }

    WebviewWindowBuilder::new(&app, "isolated-browser", WebviewUrl::External(parsed))
        .title("MausForge — Isolated Browser")
        .inner_size(1100.0, 760.0)
        .incognito(true)
        .build()
        .map_err(|e| format!("Failed to open isolated browser window: {}", e))?;

    Ok("Opened isolated WebKit browser window".to_string())
}

#[tauri::command]
async fn mount_embedded_browser(
    app: AppHandle,
    url: String,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<String, String> {
    let parsed: tauri::Url = url
        .parse()
        .map_err(|e| format!("Invalid URL '{}': {}", url, e))?;

    if let Some(existing) = app.get_webview("embedded-browser") {
        let _ = existing.set_position(LogicalPosition::new(x, y));
        let _ = existing.set_size(LogicalSize::new(width.max(100.0), height.max(100.0)));
        let _ = existing.navigate(parsed);
        let _ = existing.show();
        return Ok("Updated embedded browser".to_string());
    }

    let window = app
        .get_window("main")
        .ok_or_else(|| "Main window not found".to_string())?;

    let builder = WebviewBuilder::new("embedded-browser", WebviewUrl::External(parsed));
    window
        .add_child(
            builder,
            LogicalPosition::new(x, y),
            LogicalSize::new(width.max(100.0), height.max(100.0)),
        )
        .map_err(|e| format!("Failed to mount embedded browser: {}", e))?;

    Ok("Mounted embedded browser".to_string())
}

#[tauri::command]
async fn hide_embedded_browser(app: AppHandle) -> Result<(), String> {
    if let Some(existing) = app.get_webview("embedded-browser") {
        let _ = existing.hide();
    }
    Ok(())
}

#[tauri::command]
async fn check_vm_health(
    state: State<'_, AppState>,
    workspace_mount: String,
) -> Result<VmHealthReport, String> {
    Ok(state.sandbox.check_health(&workspace_mount).await)
}

#[tauri::command]
fn compile_and_save_skill(
    state: State<'_, AppState>,
    name: String,
    description: String,
    events: Vec<RecordedEvent>,
) -> Result<SkillScript, String> {
    let script = compile_demonstration(&name, &description, &events);
    let json = serde_json::to_string_pretty(&script).map_err(|e| e.to_string())?;
    state
        .db
        .save_skill(&name, &description, &json)
        .map_err(|e| e.to_string())?;
    Ok(script)
}

#[tauri::command]
fn adapt_saved_skill(
    state: State<'_, AppState>,
    name: String,
    instruction: String,
) -> Result<SkillScript, String> {
    let (_, _, desc, raw_json) = state
        .db
        .get_skill_raw(&name)
        .map_err(|e| e.to_string())?
        .ok_or_else(|| format!("Skill '{}' not found", name))?;
    let existing: SkillScript = serde_json::from_str(&raw_json).map_err(|e| e.to_string())?;
    let updated = adapt_skill_nl(&existing, &instruction);
    let json = serde_json::to_string_pretty(&updated).map_err(|e| e.to_string())?;
    state
        .db
        .save_skill(&name, &desc, &json)
        .map_err(|e| e.to_string())?;
    Ok(updated)
}

#[tauri::command]
async fn list_plugins(state: State<'_, AppState>) -> Result<Vec<PluginManifest>, String> {
    Ok(state.plugins.read().await.list())
}

#[tauri::command]
async fn register_plugin(
    state: State<'_, AppState>,
    manifest: PluginManifest,
) -> Result<PluginManifest, String> {
    state
        .plugins
        .write()
        .await
        .register_plugin(manifest)
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn ensure_project_sandbox(
    state: State<'_, AppState>,
    project_id: String,
    workspace_mount: String,
) -> Result<SandboxLease, String> {
    let settings = state.db.get_settings().map_err(|e| e.to_string())?;
    Ok(state
        .sandbox
        .get_or_create_lease(
            &project_id,
            &workspace_mount,
            settings.vm_memory_gb,
            settings.vm_cpus,
        )
        .await)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let state = HarnessState::initialize(None).expect("Failed to initialize HarnessState");
    tauri::Builder::default()
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            list_projects,
            create_project,
            list_conversations,
            create_conversation,
            list_messages,
            append_message,
            list_model_paths,
            add_model_path,
            remove_model_path,
            detect_local_ai,
            scan_models,
            toggle_model,
            get_settings,
            save_settings,
            toggle_local_api,
            runtime_status,
            start_model_worker,
            chat_with_model,
            get_pi_status,
            install_pi_runtime,
            run_with_pi,
            enqueue_prompt,
            push_steering,
            route_intent,
            review_permission,
            run_sandbox_command,
            open_isolated_browser_window,
            mount_embedded_browser,
            hide_embedded_browser,
            check_vm_health,
            compile_and_save_skill,
            adapt_saved_skill,
            list_plugins,
            register_plugin,
            ensure_project_sandbox,
        ])
        .run(tauri::generate_context!())
        .expect("error while running MausForge Tauri application");
}
