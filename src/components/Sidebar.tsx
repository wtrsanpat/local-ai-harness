import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Cpu,
  FolderKanban,
  MessageSquare,
  Monitor,
  Plus,
  Settings,
  Sparkles,
} from 'lucide-react';
import type { Conversation, Project } from '../types/harness';

interface SidebarProps {
  projects: Project[];
  conversationsByProject: Record<string, Conversation[]>;
  activeProjectId: string | null;
  activeConversationId: string | null;
  activeModelName: string;
  localApiRunning: boolean;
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
  localApiRunning,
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
    <aside className="flex h-full w-68 shrink-0 flex-col border-r border-zinc-800/80 bg-zinc-950/95 select-none">
      {/* macOS titlebar drag region */}
      <div
        data-tauri-drag-region
        className="flex h-12 items-center justify-between border-b border-zinc-800/60 px-4 pt-1"
      >
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-md bg-indigo-500/20 text-indigo-400 ring-1 ring-indigo-500/40">
            <Cpu className="h-3.5 w-3.5" />
          </div>
          <span className="text-sm font-semibold tracking-tight text-zinc-100">MausForge</span>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
            localApiRunning
              ? 'bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30'
              : 'bg-zinc-800 text-zinc-400'
          }`}
        >
          {localApiRunning ? 'API Live' : 'Local'}
        </span>
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-3 gap-1 border-b border-zinc-800/60 p-2">
        <button
          onClick={() => onChangeView('chat')}
          className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition ${
            activeView === 'chat'
              ? 'bg-zinc-800 text-zinc-100'
              : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
          }`}
        >
          <MessageSquare className="h-3.5 w-3.5" />
          Chat
        </button>
        <button
          onClick={() => onChangeView('sandbox')}
          className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition ${
            activeView === 'sandbox'
              ? 'bg-zinc-800 text-zinc-100'
              : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
          }`}
        >
          <Monitor className="h-3.5 w-3.5" />
          VM / Web
        </button>
        <button
          onClick={() => onChangeView('skills')}
          className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition ${
            activeView === 'skills'
              ? 'bg-zinc-800 text-zinc-100'
              : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          /learn
        </button>
      </div>

      {/* Projects & Nested Sub-Conversations */}
      <div className="flex-1 overflow-y-auto px-2 py-3">
        <div className="mb-2 flex items-center justify-between px-2">
          <span className="text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
            Projects
          </span>
          <button
            onClick={() => setAddingProject((v) => !v)}
            title="New Project Workspace"
            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        {addingProject && (
          <form
            onSubmit={handleAddProject}
            className="mb-3 space-y-1.5 rounded-lg border border-zinc-800 bg-zinc-900/70 p-2"
          >
            <input
              type="text"
              placeholder="Project name..."
              value={newProjName}
              onChange={(e) => setNewProjName(e.target.value)}
              className="w-full rounded bg-zinc-950 px-2 py-1 text-xs text-zinc-100 outline-none ring-1 ring-zinc-800 focus:ring-indigo-500"
              autoFocus
            />
            <input
              type="text"
              placeholder="Workspace path..."
              value={newProjPath}
              onChange={(e) => setNewProjPath(e.target.value)}
              className="w-full rounded bg-zinc-950 px-2 py-1 text-xs text-zinc-300 outline-none ring-1 ring-zinc-800 focus:ring-indigo-500"
            />
            <div className="flex justify-end gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => setAddingProject(false)}
                className="rounded px-2 py-0.5 text-[11px] text-zinc-400 hover:text-zinc-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded bg-indigo-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-indigo-500"
              >
                Create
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
                  className={`group flex items-center justify-between rounded-md px-2 py-1.5 text-xs transition ${
                    isActiveProject
                      ? 'bg-zinc-900 text-zinc-100'
                      : 'text-zinc-300 hover:bg-zinc-900/60'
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
                    <FolderKanban className="h-3.5 w-3.5 shrink-0 text-indigo-400/80" />
                    <span className="truncate font-medium">{project.name}</span>
                  </button>
                  <button
                    onClick={() => onCreateConversation(project.id)}
                    title="New Sub-Conversation"
                    className="rounded p-0.5 text-zinc-500 opacity-0 transition group-hover:opacity-100 hover:bg-zinc-800 hover:text-zinc-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                {isOpen && (
                  <div className="ml-4 space-y-0.5 border-l border-zinc-800/80 pl-2">
                    {convos.map((convo) => {
                      const active = convo.id === activeConversationId && activeView === 'chat';
                      return (
                        <button
                          key={convo.id}
                          onClick={() => {
                            onChangeView('chat');
                            onSelectConversation(project.id, convo.id);
                          }}
                          className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition ${
                            active
                              ? 'bg-indigo-500/15 font-medium text-indigo-200 ring-1 ring-indigo-500/30'
                              : 'text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-200'
                          }`}
                        >
                          <MessageSquare className="h-3 w-3 shrink-0 opacity-60" />
                          <span className="truncate">{convo.title}</span>
                        </button>
                      );
                    })}
                    {convos.length === 0 && (
                      <p className="px-2 py-1 text-[11px] text-zinc-600">No sub-conversations</p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Footer: Active Model & Settings */}
      <div className="border-t border-zinc-800/80 p-3">
        <button
          onClick={onOpenSettings}
          className="flex w-full items-center justify-between rounded-lg border border-zinc-800/80 bg-zinc-900/70 px-3 py-2 text-left transition hover:border-zinc-700 hover:bg-zinc-900"
        >
          <div className="min-w-0">
            <div className="text-[10px] font-medium text-zinc-500 uppercase">Active Model</div>
            <div className="truncate text-xs font-medium text-zinc-200">{activeModelName}</div>
          </div>
          <Settings className="h-4 w-4 shrink-0 text-zinc-400" />
        </button>
      </div>
    </aside>
  );
};
