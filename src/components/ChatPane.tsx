import React, { useEffect, useRef, useState } from 'react';
import {
  Compass,
  ListPlus,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Zap,
} from 'lucide-react';
import { backend } from '../lib/backend';
import type {
  ChatMessage,
  Conversation,
  IntentRoutingResult,
  Project,
} from '../types/harness';

interface ChatPaneProps {
  project: Project | null;
  conversation: Conversation | null;
  messages: ChatMessage[];
  activeModelName: string;
  onMessagesChange: (msgs: ChatMessage[]) => void;
  onTriggerLearnMode: () => void;
}

export const ChatPane: React.FC<ChatPaneProps> = ({
  project,
  conversation,
  messages,
  activeModelName,
  onMessagesChange,
  onTriggerLearnMode,
}) => {
  const [input, setInput] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [queuedPrompts, setQueuedPrompts] = useState<string[]>([]);
  const [steeringInput, setSteeringInput] = useState('');
  const [activeSteeringNotes, setActiveSteeringNotes] = useState<string[]>([]);
  const [lastRoute, setLastRoute] = useState<IntentRoutingResult | null>(null);
  const abortRef = useRef(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText]);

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
    setStreamingText('');
    setActiveSteeringNotes([]);
    abortRef.current = false;

    const simulatedTokens =
      route.category === 'skill_invocation'
        ? `[SLM Router -> Skill '${route.matched_skill ?? 'unnamed'}' preloaded in ${route.latency_ms}ms]\nExecuting declarative JSON skill steps inside Apple Silicon harness with Permission Review Sub-Agent active.`
        : `[SLM Intent: ${route.category} • ${route.latency_ms}ms • Model: ${activeModelName}]\nI have loaded project context for "${project?.name ?? 'Workspace'}". Ready to execute locally with minimal RAM overhead.`;

    let assembled = '';
    const words = simulatedTokens.split(' ');
    for (const word of words) {
      if (abortRef.current) break;
      assembled += (assembled ? ' ' : '') + word;
      setStreamingText(assembled);
      await new Promise((r) => setTimeout(r, 45));
    }

    const notesSnapshot = [...activeSteeringNotes];
    const finalContent =
      notesSnapshot.length > 0
        ? `${assembled}\n\n[Live Steering Applied: ${notesSnapshot.join(' | ')}]`
        : assembled;

    const assistantMsg = await backend.appendMessage(
      conversation.id,
      'assistant',
      finalContent,
      notesSnapshot,
    );
    onMessagesChange([...nextList, assistantMsg]);
    setStreamingText('');
    setIsGenerating(false);

    // Drain queued follow-up prompts automatically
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
      // Queue follow-up prompt while generating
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
    <div className="flex h-full flex-1 flex-col bg-zinc-950">
      {/* Header */}
      <header
        data-tauri-drag-region
        className="flex h-12 items-center justify-between border-b border-zinc-800/70 px-5"
      >
        <div className="flex items-center gap-2.5">
          <span className="text-sm font-medium text-zinc-100">
            {conversation?.title ?? 'Select a conversation'}
          </span>
          {project && (
            <span className="rounded bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-400 ring-1 ring-zinc-800">
              {project.name}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 text-xs text-zinc-400">
          {lastRoute && (
            <span className="flex items-center gap-1 rounded-full bg-indigo-500/10 px-2.5 py-0.5 text-[11px] text-indigo-300 ring-1 ring-indigo-500/25">
              <Zap className="h-3 w-3" />
              SLM: {lastRoute.category} ({lastRoute.latency_ms}ms)
            </span>
          )}
          <span className="flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] text-emerald-300 ring-1 ring-emerald-500/25">
            <ShieldCheck className="h-3 w-3" />
            Permission Guard On
          </span>
        </div>
      </header>

      {/* Message Stream */}
      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="mx-auto max-w-3xl space-y-4">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                  msg.role === 'user'
                    ? 'bg-indigo-600 text-white'
                    : 'border border-zinc-800/90 bg-zinc-900/70 text-zinc-200'
                }`}
              >
                {msg.content}
              </div>
              {msg.steering_notes.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {msg.steering_notes.map((n, idx) => (
                    <span
                      key={idx}
                      className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-300"
                    >
                      Steered: {n}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}

          {isGenerating && (
            <div className="flex flex-col items-start">
              <div className="max-w-[85%] rounded-2xl border border-indigo-500/30 bg-zinc-900/90 px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap text-zinc-200">
                {streamingText || 'Thinking locally...'}
                <span className="ml-1 inline-block h-3.5 w-1.5 animate-pulse bg-indigo-400 align-middle" />
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      {/* Live Steering + Queue Bar (visible while generating or when queue has items) */}
      {(isGenerating || queuedPrompts.length > 0) && (
        <div className="border-t border-zinc-800/80 bg-zinc-900/60 px-6 py-2.5">
          <div className="mx-auto flex max-w-3xl flex-col gap-2">
            {isGenerating && (
              <form onSubmit={handleSteerSubmit} className="flex items-center gap-2">
                <Compass className="h-4 w-4 shrink-0 text-amber-400" />
                <input
                  type="text"
                  value={steeringInput}
                  onChange={(e) => setSteeringInput(e.target.value)}
                  placeholder="Live steer mid-generation (e.g. 'Keep it concise, use Rust')..."
                  className="flex-1 rounded-lg bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100 outline-none ring-1 ring-amber-500/30 focus:ring-amber-400"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-medium text-amber-300 ring-1 ring-amber-500/40 hover:bg-amber-500/30"
                >
                  Steer
                </button>
              </form>
            )}
            {queuedPrompts.length > 0 && (
              <div className="flex items-center gap-2 text-xs text-zinc-400">
                <ListPlus className="h-3.5 w-3.5 text-indigo-400" />
                <span>Queued ({queuedPrompts.length}):</span>
                <div className="flex flex-wrap gap-1.5">
                  {queuedPrompts.map((q, i) => (
                    <span
                      key={i}
                      className="rounded bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300"
                    >
                      {q}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Composer */}
      <div className="border-t border-zinc-800/70 p-4">
        <form
          onSubmit={handleSubmit}
          className="mx-auto flex max-w-3xl items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/70 px-3 py-2 focus-within:border-indigo-500/60"
        >
          <button
            type="button"
            onClick={() => setInput('/skill ')}
            title="Invoke a saved /skill"
            className="rounded-md px-2 py-1 text-xs font-medium text-zinc-400 hover:bg-zinc-800 hover:text-indigo-300"
          >
            /skill
          </button>
          <button
            type="button"
            onClick={() => onTriggerLearnMode()}
            title="Start /learn demonstration recording"
            className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-zinc-400 hover:bg-zinc-800 hover:text-emerald-300"
          >
            <Sparkles className="h-3 w-3" />
            /learn
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              isGenerating
                ? 'Type to queue a follow-up prompt while generating...'
                : 'Message local model, or use /skill <name> /learn...'
            }
            className="flex-1 bg-transparent px-1 text-sm text-zinc-100 placeholder-zinc-500 outline-none"
          />
          {isGenerating && (
            <button
              type="button"
              onClick={() => {
                abortRef.current = true;
              }}
              className="rounded-lg bg-rose-500/20 p-2 text-rose-300 hover:bg-rose-500/30"
              title="Stop generation"
            >
              <Square className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="submit"
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-indigo-500"
          >
            <Send className="h-3.5 w-3.5" />
            {isGenerating ? 'Queue' : 'Send'}
          </button>
        </form>
      </div>
    </div>
  );
};
