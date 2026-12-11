import type {
  ChatMessage,
  Conversation,
  DiscoveredModel,
  HarnessSettings,
  IntentRoutingResult,
  LocalApiInfo,
  ModelPathConfig,
  PermissionReviewResult,
  PluginManifest,
  Project,
  SandboxLease,
  SkillScript,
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

// In-memory browser preview fallback so the UI works both inside Tauri WKWebView and standalone Vite dev
const mockState = {
  projects: [
    {
      id: 'proj-1',
      name: 'Default Workspace',
      root_path: '~/Projects/local-ai-harness',
      context_prompt: 'Privacy-first local AI harness on macOS Apple Silicon.',
      created_at: new Date().toISOString(),
    },
    {
      id: 'proj-2',
      name: 'Desktop Automation',
      root_path: '~/Automations',
      context_prompt: 'AX-first macOS automation & /learn workflow synthesis.',
      created_at: new Date().toISOString(),
    },
  ] as Project[],
  conversations: [
    {
      id: 'conv-1',
      project_id: 'proj-1',
      title: 'Architecture & Local Runtime',
      model_id: 'mlx/qwen2.5-14b-instruct-4bit',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: 'conv-2',
      project_id: 'proj-1',
      title: 'MicroVM Sandbox Check',
      model_id: 'gguf/llama-3.2-3b-instruct-q4_k_m',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: 'conv-3',
      project_id: 'proj-2',
      title: 'Invoice Row Processing (/learn)',
      model_id: 'mlx/qwen2.5-14b-instruct-4bit',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  ] as Conversation[],
  messages: {
    'conv-1': [
      {
        id: 'm-1',
        conversation_id: 'conv-1',
        role: 'assistant',
        content:
          'MausForge is ready on Apple Silicon. Use `/skill <name>` to run a learned workflow, `/learn` to record a new demonstration, or queue prompts & steer live while streaming.',
        steering_notes: [],
        created_at: new Date().toISOString(),
      },
    ],
  } as Record<string, ChatMessage[]>,
  modelPaths: [
    { id: 'mp-1', path: '~/.cache/lm-studio/models', enabled: true },
    { id: 'mp-2', path: '~/.cache/huggingface/hub', enabled: true },
    { id: 'mp-3', path: '~/Models', enabled: true },
  ] as ModelPathConfig[],
  models: [
    {
      id: 'mlx/qwen2.5-14b-instruct-4bit',
      name: 'Qwen2.5-14B-Instruct-4bit',
      path: '~/.cache/huggingface/hub/Qwen2.5-14B-Instruct-4bit',
      format: 'mlx',
      runtime_hint: 'mlx-lm',
      size_bytes: 8_240_000_000,
      quantization: '4BIT',
      enabled: true,
    },
    {
      id: 'gguf/llama-3.2-3b-instruct-q4_k_m',
      name: 'Llama-3.2-3B-Instruct-Q4_K_M',
      path: '~/.cache/lm-studio/models/Llama-3.2-3B-Instruct-Q4_K_M.gguf',
      format: 'gguf',
      runtime_hint: 'llama.cpp',
      size_bytes: 2_020_000_000,
      quantization: 'Q4_K_M',
      enabled: true,
    },
    {
      id: 'gguf/qwen2.5-0.5b-instruct-q4_k_m',
      name: 'Qwen2.5-0.5B-Instruct-Q4_K_M',
      path: '~/Models/Qwen2.5-0.5B-Instruct-Q4_K_M.gguf',
      format: 'gguf',
      runtime_hint: 'llama.cpp',
      size_bytes: 398_000_000,
      quantization: 'Q4_K_M',
      enabled: true,
    },
  ] as DiscoveredModel[],
  settings: {
    active_model_id: 'mlx/qwen2.5-14b-instruct-4bit',
    local_api_enabled: true,
    local_api_port: 11435,
    local_api_key: 'sk-local-mausforge-demo-9f3a8c12e7b4',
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
  plugins: [
    {
      id: 'filesystem-mcp',
      name: 'Workspace Filesystem MCP',
      version: '0.1.0',
      description: 'Scoped read/write access inside active project workspace.',
      transport: 'stdio',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-filesystem'],
      endpoint_url: null,
      enabled: true,
    },
  ] as PluginManifest[],
};

export const backend = {
  async listProjects(): Promise<Project[]> {
    if (isTauriRuntime()) return tauriInvoke('list_projects');
    return [...mockState.projects];
  },

  async createProject(name: string, rootPath: string, contextPrompt: string): Promise<Project> {
    if (isTauriRuntime()) {
      return tauriInvoke('create_project', {
        name,
        rootPath,
        contextPrompt,
      });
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
    if (isTauriRuntime()) return tauriInvoke('scan_models');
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
    if (regenerateKey) {
      mockState.settings.local_api_key = `sk-local-${Math.random().toString(16).slice(2)}${Math.random().toString(16).slice(2)}`;
    }
    mockState.settings.local_api_enabled = enabled;
    return {
      running: enabled,
      base_url: `http://127.0.0.1:${mockState.settings.local_api_port}/v1`,
      api_key: mockState.settings.local_api_key,
      port: mockState.settings.local_api_port,
    };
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
      latency_ms: 6,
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
    const lower = payload.toLowerCase();
    if (lower.includes('rm -rf /')) {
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
      risk_score: 12,
      rationale: 'Scoped inside isolated Apple Virtualization.framework microVM.',
      reviewer_model: mockState.settings.slm_config.permission_reviewer_model,
    };
  },

  async adaptSkillPreview(skill: SkillScript, instruction: string): Promise<SkillScript> {
    if (isTauriRuntime()) {
      return tauriInvoke('adapt_saved_skill', { name: skill.name, instruction });
    }
    const pxMatch = instruction.match(/(\d+)\s*px/i);
    const cmMatch = instruction.match(/(\d+(?:\.\d+)?)\s*cm/i);
    const px = pxMatch ? parseInt(pxMatch[1], 10) : cmMatch ? Math.round(parseFloat(cmMatch[1]) * 38.3) : 0;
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
      workspace_mount: workspaceMount,
      memory_gb: mockState.settings.vm_memory_gb,
      cpus: mockState.settings.vm_cpus,
      browser_cdp_port: 9222,
      status: 'running',
      leased_at: new Date().toISOString(),
    };
  },
};
