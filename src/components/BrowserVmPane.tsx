import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Cpu,
  ExternalLink,
  Globe,
  HardDrive,
  Play,
  RotateCw,
  Terminal,
} from 'lucide-react';
import { backend } from '../lib/backend';
import type { Project, SandboxExecResult, SandboxLease } from '../types/harness';

interface BrowserVmPaneProps {
  project: Project | null;
}

export const BrowserVmPane: React.FC<BrowserVmPaneProps> = ({ project }) => {
  const [lease, setLease] = useState<SandboxLease | null>(null);
  const [urlInput, setUrlInput] = useState('https://news.ycombinator.com');
  const [activeUrl, setActiveUrl] = useState('https://news.ycombinator.com');
  const [iframeKey, setIframeKey] = useState(0);
  const [windowStatus, setWindowStatus] = useState<string | null>(null);

  const [cmdInput, setCmdInput] = useState('uname -a && pwd && ls -la');
  const [cmdHistory, setCmdHistory] = useState<
    Array<{ cmd: string; res?: SandboxExecResult; error?: string }>
  >([]);

  useEffect(() => {
    if (!project) return;
    void backend.ensureProjectSandbox(project.id, project.root_path).then(setLease);
  }, [project]);

  const normalizeUrl = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
      return `https://${trimmed}`;
    }
    return trimmed;
  };

  const handleNavigate = (e: React.FormEvent) => {
    e.preventDefault();
    const target = normalizeUrl(urlInput);
    setUrlInput(target);
    setActiveUrl(target);
    setIframeKey((k) => k + 1);
  };

  const handleOpenNativeWindow = async () => {
    const target = normalizeUrl(urlInput);
    try {
      const msg = await backend.openIsolatedBrowserWindow(target);
      setWindowStatus(msg);
    } catch (err) {
      setWindowStatus(String(err));
    }
  };

  const handleRunCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = cmdInput.trim();
    if (!cmd) return;
    try {
      const res = await backend.runSandboxCommand(project?.root_path ?? '~', cmd);
      setCmdHistory((prev) => [{ cmd, res }, ...prev]);
    } catch (err) {
      setCmdHistory((prev) => [{ cmd, error: String(err) }, ...prev]);
    }
  };

  return (
    <div className="flex h-full flex-1 flex-col bg-[#0d0d10]">
      <header
        data-tauri-drag-region
        className="flex h-12 items-center justify-between border-b border-white/[0.06] px-5"
      >
        <div className="flex items-center gap-2.5">
          <Globe className="h-4 w-4 text-indigo-400" />
          <span className="text-[13px] font-semibold text-zinc-100">
            Isolated Browser &amp; macOS MicroVM
          </span>
        </div>
        {lease && (
          <div className="flex items-center gap-2 text-xs">
            <span className="flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              {lease.backend}
            </span>
            <span className="text-[11px] text-zinc-400">
              {lease.cpus} vCPU · {lease.memory_gb} GB RAM
            </span>
          </div>
        )}
      </header>

      <div className="grid flex-1 grid-cols-1 gap-4 overflow-hidden p-4 lg:grid-cols-2">
        {/* Left: Working Isolated Browser */}
        <section className="flex flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#131318]">
          <form
            onSubmit={handleNavigate}
            className="flex items-center gap-2 border-b border-white/[0.06] bg-[#18181e] px-3 py-2"
          >
            <button
              type="button"
              onClick={() => setIframeKey((k) => k + 1)}
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100"
              title="Reload"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              className="flex-1 rounded-lg bg-[#0d0d10] px-3 py-1.5 text-xs text-zinc-100 ring-1 ring-white/[0.08] outline-none focus:ring-indigo-500/70"
            />
            <button
              type="submit"
              className="rounded-lg bg-white/[0.08] p-1.5 text-zinc-200 hover:bg-white/[0.14]"
              title="Go"
            >
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleOpenNativeWindow}
              className="flex items-center gap-1.5 rounded-lg bg-indigo-500 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-indigo-400"
              title="Opens an incognito WebKit browser window for sites that block iframes"
            >
              <ExternalLink className="h-3 w-3" />
              Isolated Window
            </button>
          </form>

          {windowStatus && (
            <div className="border-b border-white/[0.06] bg-indigo-500/10 px-3 py-1.5 text-[11px] text-indigo-200">
              {windowStatus}
            </div>
          )}

          <div className="relative flex-1 bg-white">
            <iframe
              key={iframeKey}
              src={activeUrl}
              title="Isolated Browser Viewport"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
              className="h-full w-full border-0"
            />
          </div>
          <div className="border-t border-white/[0.06] bg-[#18181e] px-3 py-1.5 text-[11px] text-zinc-500">
            Tip: Sites like Google or GitHub block embedded iframes—click{' '}
            <strong className="text-zinc-300">Isolated Window</strong> to open them in a sandboxed
            incognito WebKit window.
          </div>
        </section>

        {/* Right: Real VM & Workspace Sandbox Terminal */}
        <section className="flex flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#131318]">
          <div className="flex items-center justify-between border-b border-white/[0.06] bg-[#18181e] px-4 py-2.5">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-emerald-400" />
              <span className="text-xs font-semibold text-zinc-100">
                Sandbox VM &amp; Workspace Shell
              </span>
            </div>
            {lease && (
              <span className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                <HardDrive className="h-3 w-3" />
                {lease.workspace_mount}
              </span>
            )}
          </div>

          {lease && (
            <div className="flex flex-wrap items-center gap-1.5 border-b border-white/[0.06] px-4 py-2 text-[11px]">
              <Cpu className="h-3.5 w-3.5 text-zinc-500" />
              <span className="text-zinc-500">Detected Backends:</span>
              {lease.available_backends.map((b) => (
                <span
                  key={b}
                  className="rounded-md bg-white/[0.06] px-2 py-0.5 font-mono text-[10px] text-zinc-300"
                >
                  {b}
                </span>
              ))}
            </div>
          )}

          <form
            onSubmit={handleRunCommand}
            className="flex gap-2 border-b border-white/[0.06] p-3"
          >
            <input
              type="text"
              value={cmdInput}
              onChange={(e) => setCmdInput(e.target.value)}
              placeholder="Run command inside workspace (Permission Sub-Agent guarded)..."
              className="flex-1 rounded-xl bg-[#0d0d10] px-3 py-1.5 font-mono text-xs text-zinc-100 ring-1 ring-white/[0.08] outline-none focus:ring-indigo-500/70"
            />
            <button
              type="submit"
              className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
            >
              <Play className="h-3 w-3" />
              Run
            </button>
          </form>

          <div className="flex-1 space-y-2.5 overflow-y-auto p-3 font-mono text-xs">
            {cmdHistory.length === 0 && (
              <div className="py-12 text-center font-sans text-xs text-zinc-500">
                Run a command above to test the Permission Sub-Agent + Workspace Sandbox.
              </div>
            )}
            {cmdHistory.map((item, idx) => (
              <div
                key={idx}
                className="animate-message-in rounded-xl border border-white/[0.07] bg-[#0d0d10] p-3"
              >
                <div className="flex items-center justify-between text-indigo-300">
                  <span>$ {item.cmd}</span>
                  {item.res && (
                    <span className="text-[10px] text-zinc-500">exit {item.res.exit_code}</span>
                  )}
                </div>
                {item.error && (
                  <pre className="mt-2 whitespace-pre-wrap text-rose-400">{item.error}</pre>
                )}
                {item.res?.stdout && (
                  <pre className="mt-2 whitespace-pre-wrap text-zinc-300">{item.res.stdout}</pre>
                )}
                {item.res?.stderr && (
                  <pre className="mt-1 whitespace-pre-wrap text-amber-400">{item.res.stderr}</pre>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
