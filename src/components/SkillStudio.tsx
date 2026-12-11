import React, { useState } from 'react';
import { Circle, Play, Sparkles, Wand2 } from 'lucide-react';
import { backend } from '../lib/backend';
import type { SkillScript } from '../types/harness';

const SAMPLE_SKILL: SkillScript = {
  name: 'approve-invoice-row',
  description: 'Clicks Approve button and confirms row in accounting table',
  target_app: 'com.apple.Safari',
  steps: [
    {
      type: 'click',
      x: 420,
      y: 280,
      ax_role: 'AXButton',
      ax_title: 'Approve',
    },
    { type: 'wait', ms: 350 },
    { type: 'type_text', text: 'Confirmed' },
    { type: 'keypress', key: 'Return' },
  ],
  adaptation_history: [],
};

export const SkillStudio: React.FC = () => {
  const [recording, setRecording] = useState(false);
  const [skill, setSkill] = useState<SkillScript>(SAMPLE_SKILL);
  const [adaptationPrompt, setAdaptationPrompt] = useState(
    'After completing one pass of this skill, move the cursor down 3cm / ~115px and repeat 5 times',
  );

  const handleAdapt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adaptationPrompt.trim()) return;
    const updated = await backend.adaptSkillPreview(skill, adaptationPrompt.trim());
    setSkill(updated);
  };

  return (
    <div className="flex h-full flex-1 flex-col bg-black">
      <header
        data-tauri-drag-region
        className="flex h-12 items-center justify-between border-b border-zinc-800/70 px-5"
      >
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-white" />
          <span className="text-sm font-medium text-zinc-100">
            /learn — Demonstration Skill Synthesis & Spatial Adaptation
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setRecording((r) => !r)}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              recording
                ? 'bg-white/15 text-zinc-200 ring-1 ring-white/30'
                : 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
            }`}
          >
            <Circle
              className={`h-3 w-3 ${recording ? 'animate-pulse fill-white text-zinc-300' : ''}`}
            />
            {recording ? 'Stop Recording (ScreenCaptureKit + CGEventTap)' : 'Record Demonstration'}
          </button>
          <button
            onClick={() => setSkill(SAMPLE_SKILL)}
            className="flex items-center gap-1.5 rounded-lg bg-white text-black px-3 py-1.5 text-xs font-medium text-white hover:bg-white text-black"
          >
            <Play className="h-3.5 w-3.5" />
            Reset Demo Skill
          </button>
        </div>
      </header>

      <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-5 lg:grid-cols-2">
        {/* Left: Natural-Language Spatial/Logic Adaptation */}
        <section className="flex flex-col gap-4 rounded-xl border border-zinc-800 bg-neutral-900/40 p-4">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">
              Iterative Spatial & Logic Adaptation
            </h3>
            <p className="mt-1 text-xs text-zinc-400">
              Refine a recorded demonstration with natural language. Pixel offsets, centimeter
              conversions (~38.3px/cm), and repeat loops compile directly into the JSON skill.
            </p>
          </div>

          <form onSubmit={handleAdapt} className="space-y-3">
            <textarea
              rows={3}
              value={adaptationPrompt}
              onChange={(e) => setAdaptationPrompt(e.target.value)}
              className="w-full rounded-lg bg-black p-3 text-xs text-zinc-100 ring-1 ring-zinc-800 outline-none focus:ring-white/40"
            />
            <button
              type="submit"
              className="flex items-center gap-1.5 rounded-lg bg-white text-black px-4 py-2 text-xs font-medium text-white hover:bg-white text-black"
            >
              <Wand2 className="h-3.5 w-3.5" />
              Apply Spatial Adaptation
            </button>
          </form>

          {skill.adaptation_history.length > 0 && (
            <div className="space-y-1.5 pt-2">
              <div className="text-[11px] font-medium text-zinc-500 uppercase">
                Adaptation History
              </div>
              {skill.adaptation_history.map((h, i) => (
                <div
                  key={i}
                  className="rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-xs text-zinc-200"
                >
                  {h}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right: Compiled Declarative JSON Skill Script */}
        <section className="flex flex-col overflow-hidden rounded-xl border border-zinc-800 bg-neutral-900/40">
          <div className="flex items-center justify-between border-b border-zinc-800 bg-neutral-900/80 px-4 py-2.5">
            <span className="font-mono text-xs text-zinc-200">
              /skill {skill.name}
            </span>
            <span className="rounded bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-400">
              Declarative JSON
            </span>
          </div>
          <pre className="flex-1 overflow-auto p-4 font-mono text-xs leading-relaxed text-zinc-200">
            {JSON.stringify(skill, null, 2)}
          </pre>
        </section>
      </div>
    </div>
  );
};
