import React, { useState } from 'react';
import {
  Check,
  Copy,
  FolderPlus,
  RefreshCw,
  Server,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DiscoveredModel,
  HarnessSettings,
  ModelPathConfig,
} from '../types/harness';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: HarnessSettings;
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

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  settings,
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
  const [newPath, setNewPath] = useState('');
  const [copiedField, setCopiedField] = useState<string | null>(null);

  if (!open) return null;

  const baseUrl = `http://127.0.0.1:${settings.local_api_port}/v1`;

  const copyText = (field: string, value: string) => {
    void navigator.clipboard.writeText(value);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 1500);
  };

  const formatBytes = (bytes: number) => {
    if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(2)} GB`;
    if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(0)} MB`;
    return `${bytes} B`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-4">
          <h2 className="text-base font-semibold text-zinc-100">
            Settings — Models, Local API & SLM Tiers
          </h2>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          {/* 1. Local OpenAI-Compatible API Server */}
          <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Server className="h-4 w-4 text-emerald-400" />
                <div>
                  <h3 className="text-sm font-semibold text-zinc-100">
                    Local OpenAI-Compatible API Server
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Expose the active local model to external tools (Cursor, Cline, Pi, SDKs).
                  </p>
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

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-2.5">
                <div className="text-[10px] font-medium text-zinc-500 uppercase">Base URL</div>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <code className="truncate text-xs text-emerald-300">{baseUrl}</code>
                  <button
                    onClick={() => copyText('url', baseUrl)}
                    className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                  >
                    {copiedField === 'url' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-medium text-zinc-500 uppercase">API Key</span>
                  <button
                    onClick={() =>
                      onToggleLocalApi(settings.local_api_enabled, settings.local_api_port, true)
                    }
                    className="text-[10px] text-indigo-400 hover:text-indigo-300"
                  >
                    Regenerate
                  </button>
                </div>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <code className="truncate text-xs text-zinc-200">{settings.local_api_key}</code>
                  <button
                    onClick={() => copyText('key', settings.local_api_key)}
                    className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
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
          </section>

          {/* 2. Multi-Path Model Discovery */}
          <section className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-zinc-100">
                  Multi-Path Model Discovery
                </h3>
                <p className="text-xs text-zinc-400">
                  Scan multiple folders for GGUF, Apple Silicon MLX, and Safetensors weights.
                </p>
              </div>
              <button
                onClick={onRescanModels}
                className="flex items-center gap-1.5 rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Rescan
              </button>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={newPath}
                onChange={(e) => setNewPath(e.target.value)}
                placeholder="/Volumes/ExternalSSD/LLM-Weights or ~/Models"
                className="flex-1 rounded-lg bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100 outline-none ring-1 ring-zinc-800 focus:ring-indigo-500"
              />
              <button
                onClick={() => {
                  if (!newPath.trim()) return;
                  onAddModelPath(newPath.trim());
                  setNewPath('');
                }}
                className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                Add Path
              </button>
            </div>

            <div className="space-y-1">
              {modelPaths.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-lg bg-zinc-950 px-3 py-1.5 text-xs text-zinc-300 ring-1 ring-zinc-800/80"
                >
                  <span className="truncate font-mono">{p.path}</span>
                  <button
                    onClick={() => onRemoveModelPath(p.id)}
                    className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {/* Discovered Models with Enable/Disable Toggles */}
            <div className="pt-2">
              <div className="mb-2 text-xs font-medium text-zinc-400">
                Discovered Models ({models.length})
              </div>
              <div className="space-y-1.5">
                {models.map((m) => {
                  const isActive = settings.active_model_id === m.id;
                  return (
                    <div
                      key={m.id}
                      className="flex items-center justify-between rounded-lg border border-zinc-800/80 bg-zinc-950 px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => onSelectActiveModel(m.id)}
                            className={`truncate text-xs font-medium ${
                              isActive ? 'text-indigo-300' : 'text-zinc-200 hover:text-white'
                            }`}
                          >
                            {m.name}
                          </button>
                          <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300 uppercase">
                            {m.format}
                          </span>
                          {m.quantization && (
                            <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] text-indigo-300">
                              {m.quantization}
                            </span>
                          )}
                          <span className="text-[11px] text-zinc-500">
                            {formatBytes(m.size_bytes)}
                          </span>
                        </div>
                        <div className="truncate font-mono text-[10px] text-zinc-500">{m.path}</div>
                      </div>

                      <div className="ml-3 flex items-center gap-3">
                        <button
                          onClick={() => onSelectActiveModel(m.id)}
                          className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                            isActive
                              ? 'bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-500/40'
                              : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {isActive ? 'Active' : 'Use'}
                        </button>
                        <button
                          onClick={() => onToggleModel(m.id, !m.enabled)}
                          title={m.enabled ? 'Disable model' : 'Enable model'}
                          className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${
                            m.enabled ? 'bg-indigo-500' : 'bg-zinc-700'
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
            </div>
          </section>

          {/* 3. Multi-Tiered Small Decision Models (SLMs) & Safety */}
          <section className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-indigo-400" />
              <h3 className="text-sm font-semibold text-zinc-100">
                Multi-Tiered Small Decision Models (&lt;1B–3B)
              </h3>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="text-[11px] text-zinc-400">1. Chat Intent Router</label>
                <input
                  type="text"
                  value={settings.slm_config.intent_router_model}
                  onChange={(e) =>
                    onSaveSettings({
                      ...settings,
                      slm_config: { ...settings.slm_config, intent_router_model: e.target.value },
                    })
                  }
                  className="mt-1 w-full rounded-lg bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200 ring-1 ring-zinc-800 outline-none focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="text-[11px] text-zinc-400">2. Computer Use Action Model</label>
                <input
                  type="text"
                  value={settings.slm_config.computer_use_model}
                  onChange={(e) =>
                    onSaveSettings({
                      ...settings,
                      slm_config: { ...settings.slm_config, computer_use_model: e.target.value },
                    })
                  }
                  className="mt-1 w-full rounded-lg bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200 ring-1 ring-zinc-800 outline-none focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="text-[11px] text-zinc-400">3. Permission Sub-Agent</label>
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
                  className="mt-1 w-full rounded-lg bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200 ring-1 ring-zinc-800 outline-none focus:ring-indigo-500"
                />
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
