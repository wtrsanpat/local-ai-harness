import type {
  ChatMessage,
  Conversation,
  DiscoveredModel,
  DiscoverySnapshot,
  HarnessSettings,
  IntentRoutingResult,
  LocalApiInfo,
  ModelPathConfig,
  PermissionReviewResult,
  PiStatus,
  PluginManifest,
  Project,
  SandboxExecResult,
  SandboxLease,
  SkillScript,
  VmHealthReport,
} from '../types/harness';

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

const mockState = {
  projects: [
    {
      id: 'proj-1',
      name: 'Default Workspace',
      root_path: '~/Projects',
      context_prompt: 'Privacy-first local AI harness on macOS Apple Silicon.',
      created_at: new Date().toISOString(),
    },
  ] as Project[],
  conversations: [
    {
      id: 'conv-1',
      project_id: 'proj-1',
      title: 'New Chat',
      model_id: 'ollama/llama3.2:latest',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  ] as Conversation[],
  messages: {} as Record<string, ChatMessage[]>,
  modelPaths: [
    { id: 'mp-1', path: '~/.cache/lm-studio/models', enabled: true },
    { id: 'mp-2', path: '~/.cache/huggingface/hub', enabled: true },
    { id: 'mp-3', path: '~/Models', enabled: true },
  ] as ModelPathConfig[],
  models: [
    {
      id: 'ollama/llama3.2:latest',
      name: 'llama3.2:latest',
      path: 'http://127.0.0.1:11434/v1',
      format: 'ollama',
      runtime_hint: 'ollama',
      endpoint_url: 'http://127.0.0.1:11434/v1',
      size_bytes: 2_020_000_000,
      quantization: 'Q4_K_M',
      enabled: true,
      live: true,
    },
  ] as DiscoveredModel[],
  settings: {
    active_model_id: 'ollama/llama3.2:latest',
    local_api_enabled: false,
    local_api_port: 11435,
    local_api_key: 'sk-local-mausforge-demo',
    host_computer_use_enabled: false,
    vm_memory_gb: 4,
    vm_cpus: 2,
    slm_config: {
      intent_router_model: 'qwen2.5-0.5b-instruct-q4_k_m',
      computer_use_model: 'qwen2.5-vl-3b-instruct-q4_k_m',
      permission_reviewer_model: 'llama-3.2-1b-instruct-q4_k_m',
      slm_endpoint_url: 'http://127.0.0.1:11436/v1',
    },
  } as HarnessSettings,
  plugins: [] as PluginManifest[],
};

export const backend = {
  async listProjects(): Promise<Project[]> {
    if (isTauriRuntime()) return tauriInvoke('list_projects');
    return [...mockState.projects];
  },

  async createProject(name: string, rootPath: string, contextPrompt: string): Promise<Project> {
    if (isTauriRuntime()) {
      return tauriInvoke('create_project', { name, rootPath, contextPrompt });
    }
    const proj: Project = {
      id: `proj-${Date.now()}`,
      name,
      root_path: rootPath,
      context_prompt: contextPrompt,
      created_at: new Date().toISOString(),
    };
    mockState.projects.push(proj);
    return proj;
  },

  async listConversations(projectId: string): Promise<Conversation[]> {
    if (isTauriRuntime()) return tauriInvoke('list_conversations', { projectId });
    return mockState.conversations.filter((c) => c.project_id === projectId);
  },

  async createConversation(
    projectId: string,
    title: string,
    modelId: string | null,
  ): Promise<Conversation> {
    if (isTauriRuntime()) {
      return tauriInvoke('create_conversation', { projectId, title, modelId });
    }
    const convo: Conversation = {
      id: `conv-${Date.now()}`,
      project_id: projectId,
      title,
      model_id: modelId,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    mockState.conversations.unshift(convo);
    return convo;
  },

  async listMessages(conversationId: string): Promise<ChatMessage[]> {
    if (isTauriRuntime()) return tauriInvoke('list_messages', { conversationId });
    return mockState.messages[conversationId] ?? [];
  },

  async appendMessage(
    conversationId: string,
    role: 'user' | 'assistant' | 'system',
    content: string,
    steeringNotes: string[] = [],
  ): Promise<ChatMessage> {
    if (isTauriRuntime()) {
      return tauriInvoke('append_message', {
        conversationId,
        role,
        content,
        steeringNotes,
      });
    }
    const msg: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      conversation_id: conversationId,
      role,
      content,
      steering_notes: steeringNotes,
      created_at: new Date().toISOString(),
    };
    mockState.messages[conversationId] = [...(mockState.messages[conversationId] ?? []), msg];
    return msg;
  },

  async detectLocalAi(): Promise<DiscoverySnapshot> {
    if (isTauriRuntime()) return tauriInvoke('detect_local_ai');
    return {
      runtimes: [
        {
          name: 'Ollama',
          kind: 'ollama',
          endpoint_url: 'http://127.0.0.1:11434/v1',
          running: true,
          model_count: 1,
        },
        {
          name: 'LM Studio',
          kind: 'lmstudio',
          endpoint_url: 'http://127.0.0.1:1234/v1',
          running: false,
          model_count: 0,
        },
      ],
      models: [...mockState.models],
    };
  },

  async listModelPaths(): Promise<ModelPathConfig[]> {
    if (isTauriRuntime()) return tauriInvoke('list_model_paths');
    return [...mockState.modelPaths];
  },

  async addModelPath(path: string): Promise<ModelPathConfig> {
    if (isTauriRuntime()) return tauriInvoke('add_model_path', { path });
    const cfg: ModelPathConfig = { id: `mp-${Date.now()}`, path, enabled: true };
    mockState.modelPaths.push(cfg);
    return cfg;
  },

  async removeModelPath(id: string): Promise<void> {
    if (isTauriRuntime()) return tauriInvoke('remove_model_path', { id });
    mockState.modelPaths = mockState.modelPaths.filter((p) => p.id !== id);
  },

  async scanModels(): Promise<DiscoveredModel[]> {
    if (isTauriRuntime()) {
      const snap = await this.detectLocalAi();
      return snap.models;
    }
    return [...mockState.models];
  },

  async toggleModel(modelId: string, enabled: boolean): Promise<void> {
    if (isTauriRuntime()) return tauriInvoke('toggle_model', { modelId, enabled });
    mockState.models = mockState.models.map((m) =>
      m.id === modelId ? { ...m, enabled } : m,
    );
  },

  async getSettings(): Promise<HarnessSettings> {
    if (isTauriRuntime()) return tauriInvoke('get_settings');
    return { ...mockState.settings };
  },

  async saveSettings(settings: HarnessSettings): Promise<HarnessSettings> {
    if (isTauriRuntime()) return tauriInvoke('save_settings', { settings });
    mockState.settings = settings;
    return settings;
  },

  async toggleLocalApi(
    enabled: boolean,
    port?: number,
    regenerateKey?: boolean,
  ): Promise<LocalApiInfo> {
    if (isTauriRuntime()) {
      return tauriInvoke('toggle_local_api', { enabled, port, regenerateKey });
    }
    if (port) mockState.settings.local_api_port = port;
    mockState.settings.local_api_enabled = enabled;
    return {
      running: enabled,
      base_url: `http://127.0.0.1:${mockState.settings.local_api_port}/v1`,
      api_key: mockState.settings.local_api_key,
      port: mockState.settings.local_api_port,
    };
  },

  async chatWithModel(
    endpointUrl: string,
    modelName: string,
    messages: Array<{ role: string; content: string }>,
  ): Promise<string> {
    if (isTauriRuntime()) {
      return tauriInvoke('chat_with_model', { endpointUrl, modelName, messages });
    }
    return `Connected in browser preview mode. In the macOS app, this sends directly to ${modelName} at ${endpointUrl}.`;
  },

  async getPiStatus(): Promise<PiStatus> {
    if (isTauriRuntime()) return tauriInvoke('get_pi_status');
    return { installed: false, binary_path: null, version: null };
  },

  async installPiRuntime(): Promise<PiStatus> {
    if (isTauriRuntime()) return tauriInvoke('install_pi_runtime');
    return { installed: true, binary_path: '~/.local/bin/pi', version: '1.7.0' };
  },

  async runWithPi(
    workspaceDir: string,
    providerHint: string,
    modelName: string,
    prompt: string,
  ): Promise<string> {
    if (isTauriRuntime()) {
      return tauriInvoke('run_with_pi', {
        workspaceDir,
        providerHint,
        modelName,
        prompt,
      });
    }
    return `(preview) pi --provider mausforge-${providerHint} --model ${modelName} -p "${prompt}"`;
  },

  async routeIntent(input: string): Promise<IntentRoutingResult> {
    if (isTauriRuntime()) return tauriInvoke('route_intent', { input });
    const trimmed = input.trim();
    if (trimmed.startsWith('/learn')) {
      return {
        category: 'learn_mode',
        preload_tools: ['macos_input_recorder', 'skill_compiler'],
        matched_skill: null,
        latency_ms: 4,
        model_used: mockState.settings.slm_config.intent_router_model,
      };
    }
    if (trimmed.startsWith('/skill ')) {
      return {
        category: 'skill_invocation',
        preload_tools: ['skill_runner', 'macos_ax_controller'],
        matched_skill: trimmed.slice(7).split(' ')[0] || null,
        latency_ms: 3,
        model_used: mockState.settings.slm_config.intent_router_model,
      };
    }
    return {
      category: 'general_chat',
      preload_tools: [],
      matched_skill: null,
      latency_ms: 5,
      model_used: mockState.settings.slm_config.intent_router_model,
    };
  },

  async reviewPermission(
    toolName: string,
    payload: string,
    isHostOs: boolean,
  ): Promise<PermissionReviewResult> {
    if (isTauriRuntime()) {
      return tauriInvoke('review_permission', { toolName, payload, isHostOs });
    }
    if (payload.toLowerCase().includes('rm -rf /')) {
      return {
        decision: 'deny',
        risk_score: 100,
        rationale: 'Blocked destructive OS command by Permission Review Sub-Agent.',
        reviewer_model: mockState.settings.slm_config.permission_reviewer_model,
      };
    }
    if (isHostOs) {
      return {
        decision: 'require_approval',
        risk_score: 75,
        rationale: `Host OS tool '${toolName}' requires user approval.`,
        reviewer_model: mockState.settings.slm_config.permission_reviewer_model,
      };
    }
    return {
      decision: 'allow',
      risk_score: 10,
      rationale: 'Scoped inside isolated sandbox workspace.',
      reviewer_model: mockState.settings.slm_config.permission_reviewer_model,
    };
  },

  async runSandboxCommand(
    workspaceMount: string,
    command: string,
    forceApproved = false,
  ): Promise<SandboxExecResult> {
    if (isTauriRuntime()) {
      return tauriInvoke('run_sandbox_command', {
        workspaceMount,
        command,
        forceApproved,
      });
    }
    return {
      exit_code: 0,
      stdout: `(preview) $ ${command}\nExecuted in ${workspaceMount}`,
      stderr: '',
      backend_used: 'apple_virtualization_framework',
    };
  },

  async openIsolatedBrowserWindow(url: string): Promise<string> {
    if (isTauriRuntime()) {
      return tauriInvoke('open_isolated_browser_window', { url });
    }
    window.open(url, '_blank', 'noopener,noreferrer');
    return 'Opened in new tab (preview mode)';
  },

  async mountEmbeddedBrowser(
    url: string,
    x: number,
    y: number,
    width: number,
    height: number,
  ): Promise<string> {
    if (isTauriRuntime()) {
      return tauriInvoke('mount_embedded_browser', { url, x, y, width, height });
    }
    return 'Mounted in preview';
  },

  async hideEmbeddedBrowser(): Promise<void> {
    if (isTauriRuntime()) {
      return tauriInvoke('hide_embedded_browser');
    }
  },

  async checkVmHealth(workspaceMount: string): Promise<VmHealthReport> {
    if (isTauriRuntime()) {
      return tauriInvoke('check_vm_health', { workspaceMount });
    }
    return {
      hypervisor_supported: true,
      arch: 'arm64',
      backends: ['apple_virtualization_framework'],
      smoke_test_ok: true,
      smoke_test_output: 'sandbox-ok',
    };
  },

  async adaptSkillPreview(skill: SkillScript, instruction: string): Promise<SkillScript> {
    if (isTauriRuntime()) {
      return tauriInvoke('adapt_saved_skill', { name: skill.name, instruction });
    }
    const pxMatch = instruction.match(/(\d+)\s*px/i);
    const cmMatch = instruction.match(/(\d+(?:\.\d+)?)\s*cm/i);
    const px = pxMatch
      ? parseInt(pxMatch[1], 10)
      : cmMatch
        ? Math.round(parseFloat(cmMatch[1]) * 38.3)
        : 0;
    const timesMatch = instruction.match(/(\d+)\s*(?:times|passes)/i);
    const times = timesMatch ? parseInt(timesMatch[1], 10) : 3;
    const lower = instruction.toLowerCase();
    const dy = lower.includes('up') ? -px : lower.includes('down') ? px : 0;
    const dx = lower.includes('left') ? -px : lower.includes('right') ? px : 0;

    return {
      ...skill,
      steps: [
        {
          type: 'repeat',
          times,
          offset_per_pass_x: dx,
          offset_per_pass_y: dy,
          steps: skill.steps,
        },
      ],
      adaptation_history: [...skill.adaptation_history, instruction],
    };
  },

  async listPlugins(): Promise<PluginManifest[]> {
    if (isTauriRuntime()) return tauriInvoke('list_plugins');
    return [...mockState.plugins];
  },

  async ensureProjectSandbox(projectId: string, workspaceMount: string): Promise<SandboxLease> {
    if (isTauriRuntime()) {
      return tauriInvoke('ensure_project_sandbox', { projectId, workspaceMount });
    }
    return {
      project_id: projectId,
      vm_name: `mausforge-vm-${projectId.slice(0, 8)}`,
      backend: 'apple_virtualization_framework',
      available_backends: ['apple_virtualization_framework'],
      workspace_mount: workspaceMount,
      memory_gb: mockState.settings.vm_memory_gb,
      cpus: mockState.settings.vm_cpus,
      browser_cdp_port: 9222,
      status: 'ready',
      leased_at: new Date().toISOString(),
    };
  },
};
