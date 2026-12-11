import React, { useEffect, useState } from 'react';
import {
  Cpu,
  Globe,
  HardDrive,
  Play,
  ShieldAlert,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { backend } from '../lib/backend';
import type {
  PermissionReviewResult,
  Project,
  SandboxLease,
} from '../types/harness';

interface BrowserVmPaneProps {
  project: Project | null;
}

export const BrowserVmPane: React.FC<BrowserVmPaneProps> = ({ project }) => {
  const [lease, setLease] = useState<SandboxLease | null>(null);
  const [browserUrl, setBrowserUrl] = useState('https://example.com');
  const [commandInput, setCommandInput] = useState('ls -la /workspace');
  const [isHostOs, setIsHostOs] = useState(false);
  const [reviewLog, setReviewLog] = useState<
    Array<{ command: string; isHost: boolean; result: PermissionReviewResult }>
  >([]);

  useEffect(() => {
    if (!project) return;
    void backend
      .ensureProjectSandbox(project.id, project.root_path)
      .then(setLease);
  }, [project]);

  const handleTestCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commandInput.trim()) return;
    const result = await backend.reviewPermission(
      isHostOs ? 'host_shell' : 'microvm_shell',
      commandInput.trim(),
      isHostOs,
    );
    setReviewLog((prev) => [
      { command: commandInput.trim(), isHost: isHostOs, result },
      ...prev,
    ]);
  };

  return (
    <div className="flex h-full flex-1 flex-col bg-zinc-950">
      <header
        data-tauri-drag-region
        className="flex h-12 items-center justify-between border-b border-zinc-800/70 px-5"
      >
        <div className="flex items-center gap-2">
          <Cpu className="h-4 w-4 text-emerald-400" />
          <span className="text-sm font-medium text-zinc-100">
            Sandboxed MicroVM & Embedded Browser
          </span>
        </div>
        {lease && (
          <div className="flex items-center gap-2 text-xs">
            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-emerald-300 ring-1 ring-emerald-500/30">
              {lease.backend} • {lease.status}
            </span>
            <span className="text-zinc-400">
              {lease.cpus} vCPU / {lease.memory_gb} GB RAM
            </span>
          </div>
        )}
      </header>

      <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-5 lg:grid-cols-2">
        {/* Left: Isolated Browser Viewport */}
        <section className="flex flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/40">
          <div className="flex items-center gap-2 border-b border-zinc-800 bg-zinc-900/80 px-3 py-2">
            <Globe className="h-4 w-4 text-indigo-400" />
            <input
              type="text"
              value={browserUrl}
              onChange={(e) => setBrowserUrl(e.target.value)}
              className="flex-1 rounded bg-zinc-950 px-2.5 py-1 text-xs text-zinc-200 ring-1 ring-zinc-800 outline-none focus:ring-indigo-500"
            />
            <span className="rounded bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-400">
              CDP :{lease?.browser_cdp_port ?? 9222}
            </span>
          </div>
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <div className="rounded-full bg-indigo-500/10 p-4 text-indigo-400 ring-1 ring-indigo-500/20">
              <Globe className="h-8 w-8" />
            </div>
            <h3 className="mt-4 text-sm font-semibold text-zinc-200">
              Isolated Per-Project Chromium Profile
            </h3>
            <p className="mt-1 max-w-sm text-xs text-zinc-400">
              Runs inside the project&apos;s Apple Virtualization.framework Linux microVM with
              durable profile isolation and live DOM/CDP inspection.
            </p>
            {lease && (
              <div className="mt-4 flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 font-mono text-[11px] text-zinc-400">
                <HardDrive className="h-3.5 w-3.5 text-zinc-500" />
                VirtioFS Mount: {lease.workspace_mount}
              </div>
            )}
          </div>
        </section>

        {/* Right: Permission & Security Review Sub-Agent */}
        <section className="flex flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/40">
          <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/80 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-amber-400" />
              <span className="text-xs font-semibold text-zinc-100">
                Permission & Security Review Sub-Agent
              </span>
            </div>
            <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-zinc-400">
              <input
                type="checkbox"
                checked={isHostOs}
                onChange={(e) => setIsHostOs(e.target.checked)}
                className="accent-amber-500"
              />
              Host macOS Target
            </label>
          </div>

          <form
            onSubmit={handleTestCommand}
            className="flex gap-2 border-b border-zinc-800/70 p-3"
          >
            <input
              type="text"
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              placeholder="Inspect a shell command or host GUI action..."
              className="flex-1 rounded-lg bg-zinc-950 px-3 py-1.5 font-mono text-xs text-zinc-100 ring-1 ring-zinc-800 outline-none focus:ring-indigo-500"
            />
            <button
              type="submit"
              className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
            >
              <Play className="h-3.5 w-3.5" />
              Review
            </button>
          </form>

          <div className="flex-1 space-y-2 overflow-y-auto p-3">
            {reviewLog.length === 0 && (
              <p className="py-8 text-center text-xs text-zinc-500">
                Test any command (e.g. <code>ls -la /workspace</code> or <code>rm -rf /</code>) to
                see the local SLM Permission Sub-Agent verdict.
              </p>
            )}
            {reviewLog.map((entry, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-xs"
              >
                <div className="flex items-center justify-between">
                  <code className="text-zinc-200">{entry.command}</code>
                  <span
                    className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                      entry.result.decision === 'allow'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : entry.result.decision === 'deny'
                          ? 'bg-rose-500/15 text-rose-300'
                          : 'bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    {entry.result.decision === 'allow' ? (
                      <ShieldCheck className="h-3 w-3" />
                    ) : (
                      <ShieldAlert className="h-3 w-3" />
                    )}
                    {entry.result.decision} (risk {entry.result.risk_score})
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] text-zinc-400">{entry.result.rationale}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
