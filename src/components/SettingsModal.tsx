import React, { useState } from 'react';
import {
  Check,
  Copy,
  Cpu,
  FolderPlus,
  RefreshCw,
  Server,
  Settings,
  Shield,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DetectedRuntime,
  DiscoveredModel,
  HarnessSettings,
  ModelPathConfig,
  PiStatus,
} from '../types/harness';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: HarnessSettings;
  piStatus: PiStatus;
  onInstallPi: () => Promise<void>;
  runtimes: DetectedRuntime[];
  modelPaths: ModelPathConfig[];
  models: DiscoveredModel[];
  onAddModelPath: (path: string) => void;
  onRemoveModelPath: (id: string) => void;
  onRescanModels: () => void;
  onToggleModel: (modelId: string, enabled: boolean) => void;
  onSelectActiveModel: (modelId: string) => void;
  onToggleLocalApi: (enabled: boolean, port?: number, regenerateKey?: boolean) => void;
  onSaveSettings: (next: HarnessSettings) => void;
}

type TabId = 'models' | 'api' | 'slm' | 'vm';

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  settings,
  piStatus,
  onInstallPi,
  runtimes,
  modelPaths,
  models,
  onAddModelPath,
  onRemoveModelPath,
  onRescanModels,
  onToggleModel,
  onSelectActiveModel,
  onToggleLocalApi,
  onSaveSettings,
}) => {
  const [tab, setTab] = useState<TabId>('models');
  const [newPath, setNewPath] = useState('');
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [installingPi, setInstallingPi] = useState(false);

  if (!open) return null;

  const baseUrl = `http://127.0.0.1:${settings.local_api_port}/v1`;

  const copyText = (field: string, value: string) => {
    void navigator.clipboard.writeText(value);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 1500);
  };

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return 'Live API';
    if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(2)} GB`;
    if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(0)} MB`;
    return `${bytes} B`;
  };

  const tabs: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: 'models', label: 'Models & AI', icon: <Cpu className="h-4 w-4" /> },
    { id: 'api', label: 'Local API', icon: <Server className="h-4 w-4" /> },
    { id: 'slm', label: 'SLM & Safety', icon: <Shield className="h-4 w-4" /> },
    { id: 'vm', label: 'VM & Sandbox', icon: <Sliders className="h-4 w-4" /> },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="animate-modal-in flex h-[78vh] w-full max-w-4xl overflow-hidden rounded-2xl border border-white/[0.1] bg-[#141419] shadow-2xl">
        {/* Left Settings Nav (ChatGPT-style) */}
        <div className="flex w-52 shrink-0 flex-col border-r border-white/[0.06] bg-[#101014] p-3">
          <div className="mb-3 flex items-center gap-2 px-2 py-1">
            <Settings className="h-4 w-4 text-zinc-400" />
            <span className="text-sm font-semibold text-zinc-100">Settings</span>
          </div>
          <nav className="space-y-1">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium transition-colors ${
                  tab === t.id
                    ? 'bg-white/[0.09] text-white'
                    : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </nav>
        </div>

        {/* Right Settings Content */}
        <div className="flex flex-1 flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/[0.06] px-6 py-4">
            <h2 className="text-[15px] font-semibold text-zinc-100">
              {tabs.find((t) => t.id === tab)?.label}
            </h2>
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 space-y-6 overflow-y-auto p-6">
            {tab === 'models' && (
              <>
                {/* Pi (pi.dev) Core Agentic Harness */}
                <div className="flex items-center justify-between rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          piStatus.installed ? 'bg-emerald-400' : 'bg-amber-400'
                        }`}
                      />
                      Pi Agent Core (pi.dev)
                      {piStatus.version && (
                        <span className="rounded bg-white/[0.08] px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                          {piStatus.version}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[11px] text-zinc-400">
                      {piStatus.installed
                        ? `Synced with ~/.pi/agent/models.json (${piStatus.binary_path})`
                        : 'Powers read/write/edit/bash/MCP tool loops for local models.'}
                    </div>
                  </div>
                  {!piStatus.installed ? (
                    <button
                      disabled={installingPi}
                      onClick={async () => {
                        setInstallingPi(true);
                        try {
                          await onInstallPi();
                        } finally {
                          setInstallingPi(false);
                        }
                      }}
                      className="rounded-xl bg-indigo-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-400 disabled:opacity-50"
                    >
                      {installingPi ? 'Installing pi...' : 'Install pi.dev'}
                    </button>
                  ) : (
                    <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
                      Active Base
                    </span>
                  )}
                </div>

                {/* Live Detected Runtimes on Mac */}
                <div>
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-300">
                      Detected Local AI Runtimes on This Mac
                    </span>
                    <button
                      onClick={onRescanModels}
                      className="flex items-center gap-1.5 rounded-lg bg-white/[0.06] px-2.5 py-1 text-xs text-zinc-200 hover:bg-white/[0.1]"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Refresh
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {runtimes.map((rt) => (
                      <div
                        key={rt.kind}
                        className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-[#1a1a21] px-3.5 py-2.5"
                      >
                        <div>
                          <div className="flex items-center gap-2 text-xs font-medium text-zinc-100">
                            <span
                              className={`h-2 w-2 rounded-full ${
                                rt.running ? 'bg-emerald-400' : 'bg-zinc-600'
                              }`}
                            />
                            {rt.name}
                          </div>
                          <div className="mt-0.5 font-mono text-[10px] text-zinc-500">
                            {rt.endpoint_url}
                          </div>
                        </div>
                        <span className="text-[11px] text-zinc-400">
                          {rt.running ? `${rt.model_count} live` : 'Offline'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Model Directories */}
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-zinc-300">
                    Model Weight Folders (GGUF, MLX, Safetensors)
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newPath}
                      onChange={(e) => setNewPath(e.target.value)}
                      placeholder="~/Models or /Volumes/SSD/Weights"
                      className="flex-1 rounded-xl bg-[#0d0d10] px-3 py-2 text-xs text-zinc-100 ring-1 ring-white/[0.08] outline-none focus:ring-indigo-500"
                    />
                    <button
                      onClick={() => {
                        if (!newPath.trim()) return;
                        onAddModelPath(newPath.trim());
                        setNewPath('');
                      }}
                      className="flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-400"
                    >
                      <FolderPlus className="h-3.5 w-3.5" />
                      Add
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {modelPaths.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-xl bg-[#0d0d10] px-3 py-2 text-xs text-zinc-300 ring-1 ring-white/[0.06]"
                      >
                        <span className="truncate font-mono">{p.path}</span>
                        <button
                          onClick={() => onRemoveModelPath(p.id)}
                          className="rounded p-1 text-zinc-500 hover:bg-white/[0.06] hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Discovered Models */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-zinc-300">
                    Available Models ({models.length})
                  </div>
                  {models.map((m) => {
                    const isActive = settings.active_model_id === m.id;
                    return (
                      <div
                        key={m.id}
                        className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-[#18181f] px-3.5 py-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-xs font-medium text-zinc-100">
                              {m.name}
                            </span>
                            <span className="rounded bg-white/[0.08] px-1.5 py-0.5 text-[10px] text-zinc-300 uppercase">
                              {m.runtime_hint}
                            </span>
                            {m.live && (
                              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                                Running
                              </span>
                            )}
                            <span className="text-[11px] text-zinc-500">
                              {formatBytes(m.size_bytes)}
                            </span>
                          </div>
                          <div className="truncate font-mono text-[10px] text-zinc-500">
                            {m.path}
                          </div>
                        </div>
                        <div className="ml-3 flex items-center gap-2.5">
                          <button
                            onClick={() => onSelectActiveModel(m.id)}
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                              isActive
                                ? 'bg-indigo-500 text-white'
                                : 'bg-white/[0.07] text-zinc-300 hover:bg-white/[0.12]'
                            }`}
                          >
                            {isActive ? 'Active' : 'Use'}
                          </button>
                          <button
                            onClick={() => onToggleModel(m.id, !m.enabled)}
                            className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${
                              m.enabled ? 'bg-emerald-500' : 'bg-zinc-700'
                            }`}
                          >
                            <span
                              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition ${
                                m.enabled ? 'translate-x-5' : 'translate-x-1'
                              }`}
                            />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {tab === 'api' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-[#18181f] p-4">
                  <div>
                    <div className="text-sm font-medium text-zinc-100">
                      OpenAI-Compatible Local Server
                    </div>
                    <div className="text-xs text-zinc-400">
                      Route Cursor, Cline, Pi, or SDKs into your active local model.
                    </div>
                  </div>
                  <button
                    onClick={() => onToggleLocalApi(!settings.local_api_enabled)}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${
                      settings.local_api_enabled ? 'bg-emerald-500' : 'bg-zinc-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                        settings.local_api_enabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-white/[0.07] bg-[#0d0d10] p-3">
                    <div className="text-[10px] font-medium text-zinc-500 uppercase">Base URL</div>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <code className="truncate text-xs text-emerald-300">{baseUrl}</code>
                      <button
                        onClick={() => copyText('url', baseUrl)}
                        className="rounded p-1 text-zinc-400 hover:bg-white/[0.06]"
                      >
                        {copiedField === 'url' ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="rounded-xl border border-white/[0.07] bg-[#0d0d10] p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-medium text-zinc-500 uppercase">
                        API Key
                      </span>
                      <button
                        onClick={() =>
                          onToggleLocalApi(
                            settings.local_api_enabled,
                            settings.local_api_port,
                            true,
                          )
                        }
                        className="text-[10px] text-indigo-400 hover:text-indigo-300"
                      >
                        Regenerate
                      </button>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <code className="truncate text-xs text-zinc-200">
                        {settings.local_api_key}
                      </code>
                      <button
                        onClick={() => copyText('key', settings.local_api_key)}
                        className="rounded p-1 text-zinc-400 hover:bg-white/[0.06]"
                      >
                        {copiedField === 'key' ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === 'slm' && (
              <div className="space-y-4">
                <div className="space-y-3 rounded-xl border border-white/[0.07] bg-[#18181f] p-4">
                  <div>
                    <label className="text-xs text-zinc-400">1. Chat Intent Router (&lt;1B)</label>
                    <input
                      type="text"
                      value={settings.slm_config.intent_router_model}
                      onChange={(e) =>
                        onSaveSettings({
                          ...settings,
                          slm_config: {
                            ...settings.slm_config,
                            intent_router_model: e.target.value,
                          },
                        })
                      }
                      className="mt-1 w-full rounded-xl bg-[#0d0d10] px-3 py-2 text-xs text-zinc-100 ring-1 ring-white/[0.08] outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-zinc-400">
                      2. Computer Use Action Model (1B–3B)
                    </label>
                    <input
                      type="text"
                      value={settings.slm_config.computer_use_model}
                      onChange={(e) =>
                        onSaveSettings({
                          ...settings,
                          slm_config: {
                            ...settings.slm_config,
                            computer_use_model: e.target.value,
                          },
                        })
                      }
                      className="mt-1 w-full rounded-xl bg-[#0d0d10] px-3 py-2 text-xs text-zinc-100 ring-1 ring-white/[0.08] outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-zinc-400">
                      3. Permission &amp; Security Sub-Agent
                    </label>
                    <input
                      type="text"
                      value={settings.slm_config.permission_reviewer_model}
                      onChange={(e) =>
                        onSaveSettings({
                          ...settings,
                          slm_config: {
                            ...settings.slm_config,
                            permission_reviewer_model: e.target.value,
                          },
                        })
                      }
                      className="mt-1 w-full rounded-xl bg-[#0d0d10] px-3 py-2 text-xs text-zinc-100 ring-1 ring-white/[0.08] outline-none"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-[#18181f] p-4">
                  <div>
                    <div className="text-sm font-medium text-zinc-100">
                      Allow Host macOS GUI Control
                    </div>
                    <div className="text-xs text-zinc-400">
                      Opt-in AXUIElement &amp; CGEvent control gated by the Permission Sub-Agent.
                    </div>
                  </div>
                  <button
                    onClick={() =>
                      onSaveSettings({
                        ...settings,
                        host_computer_use_enabled: !settings.host_computer_use_enabled,
                      })
                    }
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${
                      settings.host_computer_use_enabled ? 'bg-amber-500' : 'bg-zinc-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                        settings.host_computer_use_enabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              </div>
            )}

            {tab === 'vm' && (
              <div className="space-y-4 rounded-xl border border-white/[0.07] bg-[#18181f] p-4">
                <div>
                  <div className="flex justify-between text-xs text-zinc-300">
                    <span>MicroVM Memory Allocation</span>
                    <span className="font-mono">{settings.vm_memory_gb} GB</span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={32}
                    value={settings.vm_memory_gb}
                    onChange={(e) =>
                      onSaveSettings({
                        ...settings,
                        vm_memory_gb: parseInt(e.target.value, 10),
                      })
                    }
                    className="mt-2 w-full accent-indigo-500"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs text-zinc-300">
                    <span>MicroVM vCPU Cores</span>
                    <span className="font-mono">{settings.vm_cpus} vCPU</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={12}
                    value={settings.vm_cpus}
                    onChange={(e) =>
                      onSaveSettings({
                        ...settings,
                        vm_cpus: parseInt(e.target.value, 10),
                      })
                    }
                    className="mt-2 w-full accent-indigo-500"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
