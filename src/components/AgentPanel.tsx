import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Box,
  Cpu,
  ExternalLink,
  FolderOpen,
  Globe,
  HardDrive,
  Laptop,
  Play,
  Power,
  RotateCw,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { backend } from '../lib/backend';
import type {
  Project,
  SandboxExecResult,
  SandboxLease,
  SkillScript,
} from '../types/harness';

export type WorkMode = 'auto' | 'private_desktop' | 'this_mac' | 'browser' | 'off';
export type DrawerTab = 'screen' | 'browser' | 'data' | 'files';

interface AgentPanelProps {
  open: boolean;
  onClose: () => void;
  activeTab: DrawerTab;
  onChangeTab: (tab: DrawerTab) => void;
  workMode: WorkMode;
  onChangeWorkMode: (mode: WorkMode) => void;
  project: Project | null;
}

const SAMPLE_SKILL: SkillScript = {
  name: 'approve-invoice-row',
  description: 'Clicks Approve button and confirms row',
  target_app: 'com.apple.Safari',
  steps: [
    { type: 'click', x: 420, y: 280, ax_role: 'AXButton', ax_title: 'Approve' },
    { type: 'wait', ms: 350 },
    { type: 'type_text', text: 'Confirmed' },
  ],
  adaptation_history: [],
};

export const AgentPanel: React.FC<AgentPanelProps> = ({
  open,
  onClose,
  activeTab,
  onChangeTab,
  workMode,
  onChangeWorkMode,
  project,
}) => {
  const [lease, setLease] = useState<SandboxLease | null>(null);
  const [urlInput, setUrlInput] = useState('https://news.ycombinator.com');
  const [activeUrl, setActiveUrl] = useState('https://news.ycombinator.com');
  const [iframeKey, setIframeKey] = useState(0);
  const [windowNote, setWindowNote] = useState<string | null>(null);

  const [cmdInput, setCmdInput] = useState('ls -la');
  const [cmdLog, setCmdLog] = useState<
    Array<{ cmd: string; res?: SandboxExecResult; err?: string }>
  >([]);

  const [skill, setSkill] = useState<SkillScript>(SAMPLE_SKILL);
  const [adaptPrompt, setAdaptPrompt] = useState(
    'Move cursor down 3cm / ~115px and repeat 5 times',
  );

  useEffect(() => {
    if (!project || !open) return;
    void backend.ensureProjectSandbox(project.id, project.root_path).then(setLease);
  }, [project, open]);

  if (!open) return null;

  const normalizeUrl = (raw: string) => {
    const t = raw.trim();
    return t.startsWith('http://') || t.startsWith('https://') ? t : `https://${t}`;
  };

  const handleNavigate = (e: React.FormEvent) => {
    e.preventDefault();
    const target = normalizeUrl(urlInput);
    setUrlInput(target);
    setActiveUrl(target);
    setIframeKey((k) => k + 1);
  };

  const handleOpenIsolatedWindow = async () => {
    try {
      const msg = await backend.openIsolatedBrowserWindow(normalizeUrl(urlInput));
      setWindowNote(msg);
    } catch (err) {
      setWindowNote(String(err));
    }
  };

  const handleRunCmd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cmdInput.trim()) return;
    try {
      const res = await backend.runSandboxCommand(project?.root_path ?? '~', cmdInput.trim());
      setCmdLog((prev) => [{ cmd: cmdInput.trim(), res }, ...prev]);
    } catch (err) {
      setCmdLog((prev) => [{ cmd: cmdInput.trim(), err: String(err) }, ...prev]);
    }
  };

  const handleAdapt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adaptPrompt.trim()) return;
    const updated = await backend.adaptSkillPreview(skill, adaptPrompt.trim());
    setSkill(updated);
  };

  const modeDescriptions: Record<WorkMode, string> = {
    auto: 'Uses the built-in browser, a private desktop on this Mac, or this Mac’s screen, whichever the task needs.',
    private_desktop:
      'Runs all commands and browser sessions inside an isolated Apple Virtualization.framework Linux microVM.',
    this_mac:
      'Controls apps on this Mac via AXUIElement & CGEvent, gated by the Permission Review Sub-Agent.',
    browser: 'Uses the built-in isolated WebKit/Chromium browser for web tasks.',
    off: 'Chat-only mode. No VM, browser, or host computer actions will be executed.',
  };

  const workOptions: Array<{
    id: WorkMode;
    label: string;
    sub?: string;
    icon: React.ReactNode;
  }> = [
    { id: 'auto', label: 'Auto', icon: <Sparkles className="h-4 w-4" /> },
    {
      id: 'private_desktop',
      label: 'Private desktop',
      sub: lease ? `${lease.cpus}vCPU · ${lease.memory_gb}GB` : 'MicroVM',
      icon: <Box className="h-4 w-4" />,
    },
    { id: 'this_mac', label: 'This Mac', icon: <Laptop className="h-4 w-4" /> },
    { id: 'browser', label: 'Browser', icon: <Globe className="h-4 w-4" /> },
    { id: 'off', label: 'Off', icon: <Power className="h-4 w-4" /> },
  ];

  return (
    <aside className="animate-message-in flex h-full w-[420px] shrink-0 flex-col border-l border-white/[0.07] bg-[#111115]">
      {/* OpenMausBot-style Top Segmented Pill Bar */}
      <div className="flex h-12 items-center justify-between border-b border-white/[0.06] px-3">
        <div className="w-6" />
        <div className="flex items-center gap-0.5 rounded-full border border-white/[0.07] bg-[#18181d] p-0.5">
          {(['screen', 'browser', 'data', 'files'] as DrawerTab[]).map((t) => (
            <button
              key={t}
              onClick={() => onChangeTab(t)}
              className={`rounded-full px-3 py-1 text-[12px] font-medium capitalize transition-all ${
                activeTab === t
                  ? 'bg-white/[0.12] text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        <button
          onClick={onClose}
          className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-zinc-100"
          title="Close panel"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-4">
        {activeTab === 'screen' && (
          <div className="space-y-5">
            {/* Screen / VM Preview Card */}
            <div>
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-medium text-zinc-200">MausForge&apos;s screen</span>
                <span className="text-zinc-500">
                  {workMode === 'private_desktop'
                    ? 'private microVM'
                    : workMode === 'browser'
                      ? 'built-in browser'
                      : workMode === 'off'
                        ? 'disconnected'
                        : 'this computer'}
                </span>
              </div>
              <div className="flex aspect-video flex-col items-center justify-center rounded-2xl border border-white/[0.08] bg-[#0a0a0d] p-4 text-center">
                <Cpu className="h-7 w-7 text-indigo-400/80" />
                <div className="mt-2 text-xs font-medium text-zinc-200">
                  {lease
                    ? `${lease.vm_name} (${lease.backend})`
                    : 'Apple Virtualization.framework Ready'}
                </div>
                <div className="mt-1 text-[11px] text-zinc-500">
                  {workMode === 'browser'
                    ? 'Switch to Browser tab to view live viewport'
                    : 'Screen & AXUIElement stream activates on task run'}
                </div>
                {workMode === 'browser' && (
                  <button
                    onClick={() => onChangeTab('browser')}
                    className="mt-3 rounded-lg bg-indigo-500/20 px-3 py-1 text-[11px] font-medium text-indigo-300 ring-1 ring-indigo-500/30 hover:bg-indigo-500/30"
                  >
                    Open Browser Tab
                  </button>
                )}
              </div>
            </div>

            {/* "Where MausForge works" 3x2 Grid (matching OpenMausBot) */}
            <div>
              <div className="mb-2.5 text-xs font-semibold text-zinc-200">
                Where MausForge works
              </div>
              <div className="grid grid-cols-3 gap-2">
                {workOptions.map((opt) => {
                  const selected = workMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      onClick={() => {
                        onChangeWorkMode(opt.id);
                        if (opt.id === 'browser') onChangeTab('browser');
                      }}
                      className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border px-2 py-3 text-center transition-all ${
                        selected
                          ? 'border-indigo-500/70 bg-indigo-500/12 text-white shadow-[0_0_0_1px_rgba(99,102,241,0.35)]'
                          : 'border-white/[0.07] bg-[#18181e] text-zinc-300 hover:border-white/[0.14] hover:bg-[#1e1e25]'
                      }`}
                    >
                      <span className={selected ? 'text-indigo-300' : 'text-zinc-400'}>
                        {opt.icon}
                      </span>
                      <span className="text-[11px] font-medium leading-tight">{opt.label}</span>
                      {opt.sub && (
                        <span className="text-[9px] text-zinc-500">{opt.sub}</span>
                      )}
                    </button>
                  );
                })}
              </div>
              <p className="mt-3 text-[11px] leading-relaxed text-zinc-400">
                {modeDescriptions[workMode]}
              </p>
            </div>
          </div>
        )}

        {activeTab === 'browser' && (
          <div className="flex h-full flex-col gap-2.5">
            <form onSubmit={handleNavigate} className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIframeKey((k) => k + 1)}
                className="rounded-lg bg-[#18181e] p-1.5 text-zinc-400 hover:text-white"
              >
                <RotateCw className="h-3.5 w-3.5" />
              </button>
              <input
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                className="flex-1 rounded-lg bg-[#18181e] px-2.5 py-1.5 text-xs text-zinc-100 ring-1 ring-white/[0.08] outline-none focus:ring-indigo-500"
              />
              <button
                type="submit"
                className="rounded-lg bg-[#18181e] p-1.5 text-zinc-200 hover:bg-white/[0.1]"
              >
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleOpenIsolatedWindow}
                className="flex items-center gap-1 rounded-lg bg-indigo-500 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-indigo-400"
                title="Open native incognito WebKit window"
              >
                <ExternalLink className="h-3 w-3" />
                Pop out
              </button>
            </form>
            {windowNote && (
              <div className="rounded-lg bg-indigo-500/10 px-2.5 py-1 text-[11px] text-indigo-200">
                {windowNote}
              </div>
            )}
            <div className="flex-1 overflow-hidden rounded-xl border border-white/[0.08] bg-white">
              <iframe
                key={iframeKey}
                src={activeUrl}
                title="MausForge Built-in Browser"
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                className="h-full min-h-[420px] w-full border-0"
              />
            </div>
          </div>
        )}

        {activeTab === 'data' && (
          <div className="space-y-4">
            <div className="text-xs font-semibold text-zinc-200">
              /learn Skill &amp; Spatial Adaptation
            </div>
            <form onSubmit={handleAdapt} className="space-y-2">
              <textarea
                rows={2}
                value={adaptPrompt}
                onChange={(e) => setAdaptPrompt(e.target.value)}
                className="w-full rounded-xl bg-[#18181e] p-2.5 text-xs text-zinc-100 ring-1 ring-white/[0.08] outline-none focus:ring-indigo-500"
              />
              <button
                type="submit"
                className="w-full rounded-xl bg-indigo-500 py-1.5 text-xs font-medium text-white hover:bg-indigo-400"
              >
                Apply NL Adaptation
              </button>
            </form>
            <pre className="max-h-72 overflow-auto rounded-xl border border-white/[0.07] bg-[#0a0a0d] p-3 font-mono text-[11px] text-emerald-300">
              {JSON.stringify(skill, null, 2)}
            </pre>
          </div>
        )}

        {activeTab === 'files' && (
          <div className="flex h-full flex-col gap-3">
            <div className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-[#18181e] px-3 py-2 text-xs">
              <span className="flex items-center gap-2 text-zinc-300">
                <FolderOpen className="h-3.5 w-3.5 text-indigo-400" />
                {project?.root_path ?? '~/Projects'}
              </span>
              <span className="flex items-center gap-1 text-[10px] text-zinc-500">
                <HardDrive className="h-3 w-3" />
                VirtioFS
              </span>
            </div>

            <form onSubmit={handleRunCmd} className="flex gap-1.5">
              <div className="flex flex-1 items-center gap-1.5 rounded-xl bg-[#18181e] px-2.5 py-1.5 ring-1 ring-white/[0.08]">
                <Terminal className="h-3.5 w-3.5 text-emerald-400" />
                <input
                  type="text"
                  value={cmdInput}
                  onChange={(e) => setCmdInput(e.target.value)}
                  className="w-full bg-transparent font-mono text-xs text-zinc-100 outline-none"
                />
              </div>
              <button
                type="submit"
                className="flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
              >
                <Play className="h-3 w-3" />
                Run
              </button>
            </form>

            <div className="flex-1 space-y-2 overflow-y-auto font-mono text-[11px]">
              {cmdLog.map((item, i) => (
                <div
                  key={i}
                  className="rounded-xl border border-white/[0.07] bg-[#0a0a0d] p-2.5"
                >
                  <div className="text-indigo-300">$ {item.cmd}</div>
                  {item.err && <div className="mt-1 text-rose-400">{item.err}</div>}
                  {item.res?.stdout && (
                    <pre className="mt-1 whitespace-pre-wrap text-zinc-300">{item.res.stdout}</pre>
                  )}
                  {item.res?.stderr && (
                    <pre className="mt-1 whitespace-pre-wrap text-amber-400">{item.res.stderr}</pre>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
