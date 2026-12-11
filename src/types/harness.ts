export interface Project {
  id: string;
  name: string;
  root_path: string;
  context_prompt: string;
  created_at: string;
}

export interface Conversation {
  id: string;
  project_id: string;
  title: string;
  model_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  steering_notes: string[];
  created_at: string;
}

export interface ModelPathConfig {
  id: string;
  path: string;
  enabled: boolean;
}

export interface DiscoveredModel {
  id: string;
  name: string;
  path: string;
  format: 'gguf' | 'mlx' | 'safetensors' | 'ollama' | 'remotelocal';
  runtime_hint: string;
  endpoint_url: string | null;
  size_bytes: number;
  quantization: string | null;
  enabled: boolean;
  live: boolean;
}

export interface DetectedRuntime {
  name: string;
  kind: string;
  endpoint_url: string;
  running: boolean;
  model_count: number;
}

export interface DiscoverySnapshot {
  runtimes: DetectedRuntime[];
  models: DiscoveredModel[];
}

export interface SlmTierConfig {
  intent_router_model: string;
  computer_use_model: string;
  permission_reviewer_model: string;
  slm_endpoint_url: string;
}

export interface HarnessSettings {
  active_model_id: string | null;
  local_api_enabled: boolean;
  local_api_port: number;
  local_api_key: string;
  host_computer_use_enabled: boolean;
  vm_memory_gb: number;
  vm_cpus: number;
  slm_config: SlmTierConfig;
}

export interface LocalApiInfo {
  running: boolean;
  base_url: string;
  api_key: string;
  port: number;
}

export interface IntentRoutingResult {
  category:
    | 'general_chat'
    | 'code_and_files'
    | 'browser_research'
    | 'host_computer_use'
    | 'skill_invocation'
    | 'learn_mode';
  preload_tools: string[];
  matched_skill: string | null;
  latency_ms: number;
  model_used: string;
}

export interface PermissionReviewResult {
  decision: 'allow' | 'require_approval' | 'deny';
  risk_score: number;
  rationale: string;
  reviewer_model: string;
}

export interface SkillStep {
  type: 'click' | 'type_text' | 'keypress' | 'move_relative' | 'wait' | 'repeat';
  x?: number;
  y?: number;
  dx?: number;
  dy?: number;
  text?: string;
  key?: string;
  ms?: number;
  ax_role?: string;
  ax_title?: string;
  times?: number;
  offset_per_pass_x?: number;
  offset_per_pass_y?: number;
  steps?: SkillStep[];
}

export interface SkillScript {
  name: string;
  description: string;
  target_app: string | null;
  steps: SkillStep[];
  adaptation_history: string[];
}

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  transport: 'stdio' | 'http' | 'skill';
  command: string | null;
  args: string[];
  endpoint_url: string | null;
  enabled: boolean;
}

export interface SandboxLease {
  project_id: string;
  vm_name: string;
  backend: string;
  available_backends: string[];
  workspace_mount: string;
  memory_gb: number;
  cpus: number;
  browser_cdp_port: number;
  status: string;
  leased_at: string;
}

export interface SandboxExecResult {
  exit_code: number;
  stdout: string;
  stderr: string;
  backend_used: string;
}

export interface PiStatus {
  installed: boolean;
  binary_path: string | null;
  version: string | null;
}

export interface VmHealthReport {
  hypervisor_supported: boolean;
  arch: string;
  backends: string[];
  smoke_test_ok: boolean;
  smoke_test_output: string;
}
