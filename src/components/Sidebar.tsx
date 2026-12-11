import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Folder,
  Globe,
  MessageSquare,
  Plus,
  Settings,
  Sparkles,
  SquarePen,
} from 'lucide-react';
import { MausForgeLogo } from './MausForgeLogo';
import type { Conversation, Project } from '../types/harness';

interface SidebarProps {
  projects: Project[];
  conversationsByProject: Record<string, Conversation[]>;
  activeProjectId: string | null;
  activeConversationId: string | null;
  activeModelName: string;
  liveRuntimeCount: number;
  onSelectConversation: (projectId: string, conversationId: string) => void;
  onCreateProject: (name: string, rootPath: string) => void;
  onCreateConversation: (projectId: string) => void;
  onOpenSettings: () => void;
  activeView: 'chat' | 'sandbox' | 'skills';
  onChangeView: (view: 'chat' | 'sandbox' | 'skills') => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  projects,
  conversationsByProject,
  activeProjectId,
  activeConversationId,
  activeModelName,
  liveRuntimeCount,
  onSelectConversation,
  onCreateProject,
  onCreateConversation,
  onOpenSettings,
  activeView,
  onChangeView,
}) => {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [addingProject, setAddingProject] = useState(false);
  const [newProjName, setNewProjName] = useState('');
  const [newProjPath, setNewProjPath] = useState('~/Projects/');

  const toggleProject = (id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: prev[id] === false }));
  };

  const handleAddProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjName.trim()) return;
    onCreateProject(newProjName.trim(), newProjPath.trim() || '~/Projects');
    setNewProjName('');
    setNewProjPath('~/Projects/');
    setAddingProject(false);
  };

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-white/[0.06] bg-[#131317] select-none">
      {/* macOS traffic-light safe top bar */}
      <div
        data-tauri-drag-region
        className="flex h-12 items-center justify-between px-4 pt-1"
      >
        <div className="flex items-center gap-2.5">
          <MausForgeLogo size={24} className="transition-transform duration-200 hover:scale-105" />
          <span className="text-[14px] font-semibold tracking-tight text-zinc-100">
            MausForge
          </span>
        </div>
        {activeProjectId && (
          <button
            onClick={() => onCreateConversation(activeProjectId)}
            title="New Chat"
            className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-zinc-100"
          >
            <SquarePen className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Clean OpenMausBot-style primary navigation */}
      <div className="space-y-0.5 px-2.5 py-2">
        <button
          onClick={() => onChangeView('chat')}
          className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-all duration-150 ${
            activeView === 'chat'
              ? 'bg-white/[0.08] text-white'
              : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
          }`}
        >
          <MessageSquare className="h-4 w-4 opacity-80" />
          Chats
        </button>
        <button
          onClick={() => onChangeView('sandbox')}
          className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-all duration-150 ${
            activeView === 'sandbox'
              ? 'bg-white/[0.08] text-white'
              : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
          }`}
        >
          <Globe className="h-4 w-4 opacity-80" />
          VM &amp; Browser
        </button>
        <button
          onClick={() => onChangeView('skills')}
          className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-all duration-150 ${
            activeView === 'skills'
              ? 'bg-white/[0.08] text-white'
              : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
          }`}
        >
          <Sparkles className="h-4 w-4 opacity-80" />
          Skills (/learn)
        </button>
      </div>

      <div className="mx-3 my-1 border-t border-white/[0.06]" />

      {/* Projects & Nested Sub-Conversations */}
      <div className="flex-1 overflow-y-auto px-2.5 py-2">
        <div className="mb-1.5 flex items-center justify-between px-2">
          <span className="text-[11px] font-medium text-zinc-500">Workspaces</span>
          <button
            onClick={() => setAddingProject((v) => !v)}
            title="New Workspace"
            className="rounded p-1 text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-zinc-200"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        {addingProject && (
          <form
            onSubmit={handleAddProject}
            className="animate-message-in mb-2.5 space-y-1.5 rounded-xl border border-white/[0.08] bg-[#1a1a20] p-2.5"
          >
            <input
              type="text"
              placeholder="Workspace name"
              value={newProjName}
              onChange={(e) => setNewProjName(e.target.value)}
              className="w-full rounded-lg bg-[#0e0e12] px-2.5 py-1.5 text-xs text-zinc-100 outline-none ring-1 ring-white/[0.08] focus:ring-indigo-500/70"
              autoFocus
            />
            <input
              type="text"
              placeholder="Folder path (e.g. ~/Projects)"
              value={newProjPath}
              onChange={(e) => setNewProjPath(e.target.value)}
              className="w-full rounded-lg bg-[#0e0e12] px-2.5 py-1.5 text-xs text-zinc-300 outline-none ring-1 ring-white/[0.08] focus:ring-indigo-500/70"
            />
            <div className="flex justify-end gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => setAddingProject(false)}
                className="rounded-md px-2 py-1 text-[11px] text-zinc-400 hover:text-zinc-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-md bg-indigo-500 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-400"
              >
                Add
              </button>
            </div>
          </form>
        )}

        <div className="space-y-1">
          {projects.map((project) => {
            const isOpen = expanded[project.id] !== false;
            const convos = conversationsByProject[project.id] ?? [];
            const isActiveProject = project.id === activeProjectId;

            return (
              <div key={project.id} className="space-y-0.5">
                <div
                  className={`group flex items-center justify-between rounded-lg px-2 py-1.5 text-[12px] transition-colors ${
                    isActiveProject ? 'text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <button
                    onClick={() => toggleProject(project.id)}
                    className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                  >
                    {isOpen ? (
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                    )}
                    <Folder className="h-3.5 w-3.5 shrink-0 text-indigo-400/80" />
                    <span className="truncate font-medium">{project.name}</span>
                  </button>
                  <button
                    onClick={() => onCreateConversation(project.id)}
                    title="New Sub-Conversation"
                    className="rounded p-0.5 text-zinc-500 opacity-0 transition group-hover:opacity-100 hover:bg-white/[0.06] hover:text-zinc-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                {isOpen && (
                  <div className="ml-3.5 space-y-0.5 border-l border-white/[0.06] pl-2">
                    {convos.map((convo) => {
                      const active = convo.id === activeConversationId && activeView === 'chat';
                      return (
                        <button
                          key={convo.id}
                          onClick={() => {
                            onChangeView('chat');
                            onSelectConversation(project.id, convo.id);
                          }}
                          className={`flex w-full items-center rounded-lg px-2.5 py-1.5 text-left text-[12px] transition-all duration-150 ${
                            active
                              ? 'bg-white/[0.08] font-medium text-white'
                              : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
                          }`}
                        >
                          <span className="truncate">{convo.title}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Profile & Settings */}
      <div className="border-t border-white/[0.06] p-2.5">
        <button
          onClick={onOpenSettings}
          className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-white/[0.05]"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                liveRuntimeCount > 0
                  ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]'
                  : 'bg-zinc-600'
              }`}
            />
            <div className="min-w-0">
              <div className="truncate text-[12px] font-medium text-zinc-200">
                {activeModelName}
              </div>
              <div className="text-[10px] text-zinc-500">
                {liveRuntimeCount > 0
                  ? `${liveRuntimeCount} local AI active`
                  : 'Click to configure AI'}
              </div>
            </div>
          </div>
          <Settings className="h-4 w-4 shrink-0 text-zinc-400" />
        </button>
      </div>
    </aside>
  );
};
