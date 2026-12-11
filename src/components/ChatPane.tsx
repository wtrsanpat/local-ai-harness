import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  ChevronDown,
  Compass,
  ListPlus,
  Monitor,
  Sparkles,
  Square,
  Terminal,
  Zap,
} from 'lucide-react';
import { backend } from '../lib/backend';
import { MausForgeLogo } from './MausForgeLogo';
import type {
  ChatMessage,
  Conversation,
  DiscoveredModel,
  IntentRoutingResult,
  Project,
} from '../types/harness';

interface ChatPaneProps {
  project: Project | null;
  conversation: Conversation | null;
  messages: ChatMessage[];
  models: DiscoveredModel[];
  activeModel: DiscoveredModel | null;
  piInstalled?: boolean;
  agentPanelOpen: boolean;
  onToggleAgentPanel: () => void;
  onSelectModel: (modelId: string) => void;
  onMessagesChange: (msgs: ChatMessage[]) => void;
  onTriggerLearnMode: () => void;
  onOpenVm: () => void;
}

export const ChatPane: React.FC<ChatPaneProps> = ({
  project,
  conversation,
  messages,
  models,
  activeModel,
  piInstalled = false,
  agentPanelOpen,
  onToggleAgentPanel,
  onSelectModel,
  onMessagesChange,
  onTriggerLearnMode,
  onOpenVm,
}) => {
  const [input, setInput] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [queuedPrompts, setQueuedPrompts] = useState<string[]>([]);
  const [steeringInput, setSteeringInput] = useState('');
  const [activeSteeringNotes, setActiveSteeringNotes] = useState<string[]>([]);
  const [lastRoute, setLastRoute] = useState<IntentRoutingResult | null>(null);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [composerModelMenuOpen, setComposerModelMenuOpen] = useState(false);
  const abortRef = useRef(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isGenerating]);

  const enabledModels = models.filter((m) => m.enabled);

  const runPrompt = async (promptText: string) => {
    if (!conversation) return;
    const route = await backend.routeIntent(promptText);
    setLastRoute(route);

    if (route.category === 'learn_mode') {
      onTriggerLearnMode();
      return;
    }

    const userMsg = await backend.appendMessage(conversation.id, 'user', promptText, []);
    const nextList = [...messages, userMsg];
    onMessagesChange(nextList);

    setIsGenerating(true);
    setActiveSteeringNotes([]);
    abortRef.current = false;

    let replyText = '';
    try {
      if (piInstalled && activeModel && route.category === 'code_and_files') {
        replyText = await backend.runWithPi(
          project?.root_path ?? '~',
          activeModel.runtime_hint,
          activeModel.name,
          promptText,
        );
      } else if (activeModel && activeModel.endpoint_url) {
        const history = nextList.map((m) => ({ role: m.role, content: m.content }));
        const systemPrompt = project?.context_prompt
          ? [{ role: 'system', content: project.context_prompt }]
          : [];
        replyText = await backend.chatWithModel(
          activeModel.endpoint_url,
          activeModel.name,
          [...systemPrompt, ...history],
        );
      } else {
        replyText =
          'No running local AI endpoint is selected yet. Open Settings → Models & AI to connect Ollama, LM Studio, MLX-LM, or llama.cpp.';
      }
    } catch (err) {
      replyText = `Error talking to local model: ${String(err)}`;
    }

    if (!abortRef.current) {
      const notesSnapshot = [...activeSteeringNotes];
      const finalContent =
        notesSnapshot.length > 0
          ? `${replyText}\n\n_(Live steering applied: ${notesSnapshot.join(' · ')})_`
          : replyText;

      const assistantMsg = await backend.appendMessage(
        conversation.id,
        'assistant',
        finalContent,
        notesSnapshot,
      );
      onMessagesChange([...nextList, assistantMsg]);
    }

    setIsGenerating(false);

    setQueuedPrompts((prev) => {
      if (prev.length === 0) return prev;
      const [nextPrompt, ...rest] = prev;
      setTimeout(() => {
        void runPrompt(nextPrompt);
      }, 100);
      return rest;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text) return;
    setInput('');

    if (isGenerating) {
      setQueuedPrompts((prev) => [...prev, text]);
      return;
    }
    void runPrompt(text);
  };

  const handleSteerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const note = steeringInput.trim();
    if (!note) return;
    setSteeringInput('');
    setActiveSteeringNotes((prev) => [...prev, note]);
  };

  return (
    <div className="flex h-full flex-1 flex-col bg-[#0d0d10]">
      {/* ChatGPT-style clean header with model dropdown */}
      <header
        data-tauri-drag-region
        className="relative flex h-12 items-center justify-between px-5"
      >
        <div className="relative">
          <button
            onClick={() => setModelMenuOpen((o) => !o)}
            className="flex items-center gap-2 rounded-xl px-3 py-1.5 text-[13px] font-medium text-zinc-200 transition-colors hover:bg-white/[0.06]"
          >
            <span>{activeModel ? activeModel.name : 'Select Local AI'}</span>
            {activeModel?.live && (
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            )}
            <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
          </button>

          {modelMenuOpen && (
            <div className="animate-modal-in absolute top-11 left-0 z-30 w-72 rounded-2xl border border-white/[0.08] bg-[#18181d] p-1.5 shadow-2xl">
              <div className="px-2.5 py-1.5 text-[11px] font-medium text-zinc-500">
                Detected Local Models
              </div>
              {enabledModels.length === 0 && (
                <div className="px-2.5 py-3 text-xs text-zinc-400">
                  No models enabled. Check Settings → Models &amp; AI.
                </div>
              )}
              {enabledModels.map((m) => (
                <button
                  key={m.id}
                  onClick={() => {
                    onSelectModel(m.id);
                    setModelMenuOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                    activeModel?.id === m.id
                      ? 'bg-white/[0.08] text-white'
                      : 'text-zinc-300 hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium">{m.name}</div>
                    <div className="text-[10px] text-zinc-500">
                      {m.runtime_hint} {m.quantization ? `· ${m.quantization}` : ''}
                    </div>
                  </div>
                  {m.live && (
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-300">
                      Live
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {lastRoute && (
            <span className="animate-message-in flex items-center gap-1 rounded-full bg-white/[0.05] px-2.5 py-1 text-[11px] text-zinc-400">
              <Zap className="h-3 w-3 text-indigo-400" />
              {lastRoute.category} · {lastRoute.latency_ms}ms
            </span>
          )}
          <button
            onClick={onToggleAgentPanel}
            title="Toggle Screen, Browser & VM Panel"
            className={`rounded-xl p-2 transition-colors ${
              agentPanelOpen
                ? 'bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-500/40'
                : 'text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100'
            }`}
          >
            <Monitor className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Message Canvas */}
      <div className="flex-1 overflow-y-auto px-4">
        {messages.length === 0 && !isGenerating ? (
          <div className="animate-message-in mx-auto flex h-full max-w-2xl flex-col items-center justify-center pb-16 text-center">
            <MausForgeLogo size={52} className="mb-5 shadow-lg" />
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-100">
              What can I help you build locally?
            </h1>
            <p className="mt-2 max-w-md text-sm text-zinc-400">
              Running privately on Apple Silicon
              {activeModel ? ` with ${activeModel.name}` : ''}.
            </p>
            <div className="mt-7 grid w-full max-w-xl grid-cols-2 gap-2.5 sm:grid-cols-3">
              <button
                onClick={() => setInput('Summarize the files in my current workspace')}
                className="flex flex-col items-start gap-1 rounded-2xl border border-white/[0.07] bg-[#141418] p-3.5 text-left transition-all hover:border-white/[0.14] hover:bg-[#19191f]"
              >
                <Terminal className="h-4 w-4 text-indigo-400" />
                <span className="text-xs font-medium text-zinc-200">Workspace Task</span>
                <span className="text-[11px] text-zinc-500">Inspect local files</span>
              </button>
              <button
                onClick={onOpenVm}
                className="flex flex-col items-start gap-1 rounded-2xl border border-white/[0.07] bg-[#141418] p-3.5 text-left transition-all hover:border-white/[0.14] hover:bg-[#19191f]"
              >
                <Compass className="h-4 w-4 text-emerald-400" />
                <span className="text-xs font-medium text-zinc-200">Open VM &amp; Web</span>
                <span className="text-[11px] text-zinc-500">Isolated browser</span>
              </button>
              <button
                onClick={onTriggerLearnMode}
                className="flex flex-col items-start gap-1 rounded-2xl border border-white/[0.07] bg-[#141418] p-3.5 text-left transition-all hover:border-white/[0.14] hover:bg-[#19191f]"
              >
                <Sparkles className="h-4 w-4 text-amber-400" />
                <span className="text-xs font-medium text-zinc-200">Record /learn</span>
                <span className="text-[11px] text-zinc-500">Teach a GUI skill</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-6 py-6">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`animate-message-in flex ${
                  msg.role === 'user' ? 'justify-end' : 'justify-start gap-3.5'
                }`}
              >
                {msg.role !== 'user' && (
                  <div className="mt-0.5 shrink-0">
                    <MausForgeLogo size={26} />
                  </div>
                )}
                <div
                  className={
                    msg.role === 'user'
                      ? 'max-w-[78%] rounded-3xl bg-[#24242b] px-4 py-2.5 text-[14px] leading-relaxed text-zinc-100'
                      : 'min-w-0 flex-1 text-[14px] leading-relaxed whitespace-pre-wrap text-zinc-200'
                  }
                >
                  {msg.content}
                </div>
              </div>
            ))}

            {isGenerating && (
              <div className="animate-message-in flex justify-start gap-3.5">
                <MausForgeLogo size={26} className="mt-0.5 shrink-0 animate-pulse" />
                <div className="flex items-center gap-1.5 py-2 text-sm text-zinc-400">
                  <span className="h-2 w-2 animate-bounce rounded-full bg-zinc-400 [animation-delay:-0.3s]" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-zinc-400 [animation-delay:-0.15s]" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-zinc-400" />
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Live Steering + Queue Strip */}
      {(isGenerating || queuedPrompts.length > 0) && (
        <div className="mx-auto mb-2 w-full max-w-3xl px-4">
          <div className="animate-message-in space-y-2 rounded-2xl border border-white/[0.08] bg-[#16161b] p-2.5">
            {isGenerating && (
              <form onSubmit={handleSteerSubmit} className="flex items-center gap-2">
                <Compass className="h-4 w-4 shrink-0 text-amber-400" />
                <input
                  type="text"
                  value={steeringInput}
                  onChange={(e) => setSteeringInput(e.target.value)}
                  placeholder="Steer mid-generation (e.g. 'Keep it concise')..."
                  className="flex-1 bg-transparent text-xs text-zinc-100 placeholder-zinc-500 outline-none"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-amber-500/20 px-2.5 py-1 text-[11px] font-medium text-amber-300 hover:bg-amber-500/30"
                >
                  Steer
                </button>
              </form>
            )}
            {queuedPrompts.length > 0 && (
              <div className="flex items-center gap-2 text-xs text-zinc-400">
                <ListPlus className="h-3.5 w-3.5 text-indigo-400" />
                <span>Queued ({queuedPrompts.length})</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Floating ChatGPT-style Pill Composer */}
      <div className="px-4 pb-5 pt-2">
        <form
          onSubmit={handleSubmit}
          className="relative mx-auto flex max-w-3xl items-center gap-2 rounded-3xl border border-white/[0.09] bg-[#18181e] px-3.5 py-2.5 shadow-xl transition-colors focus-within:border-white/[0.2]"
        >
          <div className="relative">
            <button
              type="button"
              onClick={() => setComposerModelMenuOpen((v) => !v)}
              title="Switch active local AI model"
              className="flex items-center gap-1.5 rounded-full bg-white/[0.06] px-2.5 py-1 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.11]"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  activeModel?.live ? 'bg-emerald-400' : 'bg-zinc-500'
                }`}
              />
              <span className="max-w-[140px] truncate">
                {activeModel ? activeModel.name : 'Choose AI'}
              </span>
              <ChevronDown className="h-3 w-3 text-zinc-400" />
            </button>

            {composerModelMenuOpen && (
              <div className="animate-modal-in absolute bottom-11 left-0 z-30 w-72 rounded-2xl border border-white/[0.08] bg-[#18181d] p-1.5 shadow-2xl">
                <div className="px-2.5 py-1.5 text-[11px] font-medium text-zinc-500">
                  Switch Active AI
                </div>
                <div className="max-h-64 overflow-y-auto">
                  {enabledModels.length === 0 && (
                    <div className="px-2.5 py-3 text-xs text-zinc-400">
                      No models enabled. Check Settings → Models &amp; AI.
                    </div>
                  )}
                  {enabledModels.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        onSelectModel(m.id);
                        setComposerModelMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                        activeModel?.id === m.id
                          ? 'bg-white/[0.09] text-white'
                          : 'text-zinc-300 hover:bg-white/[0.05]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium">{m.name}</div>
                        <div className="text-[10px] text-zinc-500">
                          {m.runtime_hint} {m.quantization ? `· ${m.quantization}` : ''}
                        </div>
                      </div>
                      {m.live && (
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-300">
                          Live
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              isGenerating
                ? 'Queue next prompt...'
                : `Message ${activeModel?.name ?? 'MausForge'}...`
            }
            className="flex-1 bg-transparent px-1 text-[14px] text-zinc-100 placeholder-zinc-500 outline-none"
          />
          {isGenerating ? (
            <button
              type="button"
              onClick={() => {
                abortRef.current = true;
                setIsGenerating(false);
              }}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-black transition hover:bg-zinc-200"
              title="Stop"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-black transition-all hover:bg-zinc-200 disabled:bg-zinc-700 disabled:text-zinc-500"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          )}
        </form>
      </div>
    </div>
  );
};
