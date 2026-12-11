import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Box,
  Cpu,
  FolderOpen,
  Globe,
  HardDrive,
  Laptop,
  Play,
  Power,
  RefreshCw,
  RotateCw,
  Search,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { backend, isTauriRuntime } from '../lib/backend';
import type {
  Project,
  SandboxExecResult,
  SandboxLease,
  SkillScript,
  VmHealthReport,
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
  settingsOpen?: boolean;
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

/** Converts plain search words into a Google search URL, or normalizes domains into https:// URLs. */
function toSmartUrl(raw: string): string {
  const t = raw.trim();
  if (!t) return 'https://www.google.com';
  if (t.startsWith('http://') || t.startsWith('https://')) return t;
  const looksLikeDomain =
    !t.includes(' ') && (t.includes('.') || t.startsWith('localhost'));
  if (looksLikeDomain) {
    return t.startsWith('localhost') ? `http://${t}` : `https://${t}`;
  }
  return `https://www.google.com/search?q=${encodeURIComponent(t)}`;
}

export const AgentPanel: React.FC<AgentPanelProps> = ({
  open,
  onClose,
  activeTab,
  onChangeTab,
  workMode,
  onChangeWorkMode,
  project,
  settingsOpen = false,
}) => {
  const [lease, setLease] = useState<SandboxLease | null>(null);
  const [vmHealth, setVmHealth] = useState<VmHealthReport | null>(null);
  const [checkingVm, setCheckingVm] = useState(false);

  const [urlInput, setUrlInput] = useState('https://www.google.com');
  const [activeUrl, setActiveUrl] = useState('https://www.google.com');
  const [iframeKey, setIframeKey] = useState(0);
  const viewportRef = useRef<HTMLDivElement>(null);

  const [cmdInput, setCmdInput] = useState('ls -la');
  const [cmdLog, setCmdLog] = useState<
    Array<{ cmd: string; res?: SandboxExecResult; err?: string }>
  >([]);

  const [skill, setSkill] = useState<SkillScript>(SAMPLE_SKILL);
  const [adaptPrompt, setAdaptPrompt] = useState(
    'Move cursor down 3cm / ~115px and repeat 5 times',
  );

  const runVmCheck = async () => {
    setCheckingVm(true);
    try {
      const report = await backend.checkVmHealth(project?.root_path ?? '~');
      setVmHealth(report);
    } finally {
      setCheckingVm(false);
    }
  };

  useEffect(() => {
    if (!project || !open) return;
    void backend.ensureProjectSandbox(project.id, project.root_path).then(setLease);
    void runVmCheck();
  }, [project, open]);

  // Mount or hide the native child WKWebView directly inside the Browser tab's viewport box
  useEffect(() => {
    const syncEmbeddedBrowser = async () => {
      if (!open || activeTab !== 'browser' || settingsOpen) {
        await backend.hideEmbeddedBrowser();
        return;
      }
      if (!isTauriRuntime() || !viewportRef.current) return;
      const rect = viewportRef.current.getBoundingClientRect();
      if (rect.width > 50 && rect.height > 50) {
        await backend.mountEmbeddedBrowser(
          activeUrl,
          rect.left,
          rect.top,
          rect.width,
          rect.height,
        );
      }
    };

    const timer = setTimeout(() => {
      void syncEmbeddedBrowser();
    }, 60);

    const onResize = () => void syncEmbeddedBrowser();
    window.addEventListener('resize', onResize);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', onResize);
    };
  }, [open, activeTab, activeUrl, settingsOpen]);

  // Hide embedded webview on unmount
  useEffect(() => {
    return () => {
      void backend.hideEmbeddedBrowser();
    };
  }, []);

  if (!open) return null;

  const handleNavigate = (e: React.FormEvent) => {
    e.preventDefault();
    const target = toSmartUrl(urlInput);
    setUrlInput(target);
    setActiveUrl(target);
    setIframeKey((k) => k + 1);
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
    browser: 'Uses the built-in native WebKit browser right inside this panel.',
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
    <aside className="animate-message-in flex h-full w-[440px] shrink-0 flex-col border-l border-white/[0.08] bg-[#0a0a0a]">
      {/* OpenMausBot-style Top Segmented Pill Bar */}
      <div className="flex h-12 items-center justify-between border-b border-white/[0.07] px-3">
        <div className="w-6" />
        <div className="flex items-center gap-0.5 rounded-full border border-white/[0.08] bg-[#141414] p-0.5">
          {(['screen', 'browser', 'data', 'files'] as DrawerTab[]).map((t) => (
            <button
              key={t}
              onClick={() => onChangeTab(t)}
              className={`rounded-full px-3 py-1 text-[12px] font-medium capitalize transition-all ${
                activeTab === t
                  ? 'bg-white text-black shadow-sm'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        <button
          onClick={onClose}
          className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-white"
          title="Close panel"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Tab Body */}
      <div className="flex flex-1 flex-col overflow-y-auto p-4">
        {activeTab === 'screen' && (
          <div className="space-y-5">
            {/* Screen / VM Preview & Live Health Check */}
            <div>
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-medium text-white">MausForge&apos;s screen &amp; VM</span>
                <button
                  onClick={() => void runVmCheck()}
                  className="flex items-center gap-1 rounded-md bg-white/[0.08] px-2 py-0.5 text-[11px] text-zinc-200 hover:bg-white/[0.15]"
                >
                  <RefreshCw className={`h-3 w-3 ${checkingVm ? 'animate-spin' : ''}`} />
                  Check VM
                </button>
              </div>
              <div className="flex flex-col items-center justify-center rounded-2xl border border-white/[0.1] bg-[#050505] p-5 text-center">
                <Cpu className="h-7 w-7 text-white" />
                <div className="mt-2 text-xs font-medium text-white">
                  {vmHealth
                    ? vmHealth.hypervisor_supported
                      ? `Apple Hypervisor Active (${vmHealth.arch})`
                      : `Workspace Sandbox (${vmHealth.arch})`
                    : 'Checking macOS VM...'}
                </div>
                {vmHealth && (
                  <div className="mt-2 space-y-1 text-[11px] text-zinc-400">
                    <div>
                      Smoke Test:{' '}
                      <span className="font-mono text-white">
                        {vmHealth.smoke_test_ok ? 'PASSED' : 'FAILED'} ({vmHealth.smoke_test_output})
                      </span>
                    </div>
                    <div className="flex flex-wrap justify-center gap-1 pt-1">
                      {vmHealth.backends.map((b) => (
                        <span
                          key={b}
                          className="rounded bg-white/[0.08] px-1.5 py-0.5 font-mono text-[10px] text-zinc-300"
                        >
                          {b}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* "Where MausForge works" 3x2 Grid */}
            <div>
              <div className="mb-2.5 text-xs font-semibold text-white">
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
                          ? 'border-white bg-white text-black'
                          : 'border-white/[0.08] bg-[#141414] text-zinc-300 hover:border-white/25 hover:bg-[#1c1c1c]'
                      }`}
                    >
                      <span>{opt.icon}</span>
                      <span className="text-[11px] font-medium leading-tight">{opt.label}</span>
                      {opt.sub && (
                        <span className={`text-[9px] ${selected ? 'text-zinc-700' : 'text-zinc-500'}`}>
                          {opt.sub}
                        </span>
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
                className="rounded-lg bg-[#141414] p-1.5 text-zinc-400 hover:text-white"
                title="Reload"
              >
                <RotateCw className="h-3.5 w-3.5" />
              </button>
              <div className="flex flex-1 items-center gap-1.5 rounded-lg bg-[#141414] px-2.5 py-1.5 ring-1 ring-white/[0.1] focus-within:ring-white/40">
                <Search className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                <input
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="Search Google or enter URL..."
                  className="w-full bg-transparent text-xs text-white placeholder-zinc-500 outline-none"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-white p-1.5 text-black hover:bg-zinc-200"
                title="Search / Go"
              >
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </form>

            {/* Native WKWebView child mounts directly over this exact container */}
            <div
              ref={viewportRef}
              className="relative flex-1 overflow-hidden rounded-xl border border-white/[0.1] bg-[#050505]"
            >
              {!isTauriRuntime() && (
                <iframe
                  key={iframeKey}
                  src={activeUrl}
                  title="MausForge Built-in Browser"
                  sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                  className="h-full min-h-[420px] w-full border-0 bg-white"
                />
              )}
              {isTauriRuntime() && (
                <div className="flex h-full min-h-[420px] items-center justify-center text-xs text-zinc-500">
                  Loading native WebKit browser...
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'data' && (
          <div className="space-y-4">
            <div className="text-xs font-semibold text-white">
              /learn Skill &amp; Spatial Adaptation
            </div>
            <form onSubmit={handleAdapt} className="space-y-2">
              <textarea
                rows={2}
                value={adaptPrompt}
                onChange={(e) => setAdaptPrompt(e.target.value)}
                className="w-full rounded-xl bg-[#141414] p-2.5 text-xs text-white ring-1 ring-white/[0.1] outline-none focus:ring-white/40"
              />
              <button
                type="submit"
                className="w-full rounded-xl bg-white py-1.5 text-xs font-medium text-black hover:bg-zinc-200"
              >
                Apply NL Adaptation
              </button>
            </form>
            <pre className="max-h-72 overflow-auto rounded-xl border border-white/[0.08] bg-[#050505] p-3 font-mono text-[11px] text-zinc-200">
              {JSON.stringify(skill, null, 2)}
            </pre>
          </div>
        )}

        {activeTab === 'files' && (
          <div className="flex h-full flex-col gap-3">
            <div className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#141414] px-3 py-2 text-xs">
              <span className="flex items-center gap-2 text-zinc-200">
                <FolderOpen className="h-3.5 w-3.5 text-white" />
                {project?.root_path ?? '~/Projects'}
              </span>
              <span className="flex items-center gap-1 text-[10px] text-zinc-500">
                <HardDrive className="h-3 w-3" />
                VirtioFS
              </span>
            </div>

            <form onSubmit={handleRunCmd} className="flex gap-1.5">
              <div className="flex flex-1 items-center gap-1.5 rounded-xl bg-[#141414] px-2.5 py-1.5 ring-1 ring-white/[0.1]">
                <Terminal className="h-3.5 w-3.5 text-white" />
                <input
                  type="text"
                  value={cmdInput}
                  onChange={(e) => setCmdInput(e.target.value)}
                  className="w-full bg-transparent font-mono text-xs text-white outline-none"
                />
              </div>
              <button
                type="submit"
                className="flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs font-medium text-black hover:bg-zinc-200"
              >
                <Play className="h-3 w-3" />
                Run
              </button>
            </form>

            <div className="flex-1 space-y-2 overflow-y-auto font-mono text-[11px]">
              {cmdLog.map((item, i) => (
                <div
                  key={i}
                  className="rounded-xl border border-white/[0.08] bg-[#050505] p-2.5"
                >
                  <div className="text-white">$ {item.cmd}</div>
                  {item.err && <div className="mt-1 text-zinc-400">{item.err}</div>}
                  {item.res?.stdout && (
                    <pre className="mt-1 whitespace-pre-wrap text-zinc-300">{item.res.stdout}</pre>
                  )}
                  {item.res?.stderr && (
                    <pre className="mt-1 whitespace-pre-wrap text-zinc-400">{item.res.stderr}</pre>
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
