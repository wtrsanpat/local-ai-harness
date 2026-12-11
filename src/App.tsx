import React, { useEffect, useMemo, useState } from 'react';
import { backend } from './lib/backend';
import { Sidebar } from './components/Sidebar';
import { ChatPane } from './components/ChatPane';
import { AgentPanel, type DrawerTab, type WorkMode } from './components/AgentPanel';
import { SettingsModal } from './components/SettingsModal';
import { BrowserVmPane } from './components/BrowserVmPane';
import { SkillStudio } from './components/SkillStudio';
import type {
  ChatMessage,
  Conversation,
  DetectedRuntime,
  DiscoveredModel,
  HarnessSettings,
  ModelPathConfig,
  PiStatus,
  Project,
} from './types/harness';

export const App: React.FC = () => {
  const [projects, setProjects] = useState<Project[]>([]);
  const [conversationsByProject, setConversationsByProject] = useState<
    Record<string, Conversation[]>
  >({});
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [settings, setSettings] = useState<HarnessSettings | null>(null);
  const [piStatus, setPiStatus] = useState<PiStatus>({
    installed: false,
    binary_path: null,
    version: null,
  });
  const [runtimes, setRuntimes] = useState<DetectedRuntime[]>([]);
  const [modelPaths, setModelPaths] = useState<ModelPathConfig[]>([]);
  const [models, setModels] = useState<DiscoveredModel[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeView, setActiveView] = useState<'chat' | 'sandbox' | 'skills'>('chat');

  // OpenMausBot-style right inspector drawer state
  const [agentPanelOpen, setAgentPanelOpen] = useState(true);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('screen');
  const [workMode, setWorkMode] = useState<WorkMode>('auto');

  const refreshAiDiscovery = async () => {
    const snap = await backend.detectLocalAi();
    setRuntimes(snap.runtimes);
    setModels(snap.models);
    return snap;
  };

  useEffect(() => {
    const bootstrap = async () => {
      const [projs, cfg, paths, snap, pi] = await Promise.all([
        backend.listProjects(),
        backend.getSettings(),
        backend.listModelPaths(),
        backend.detectLocalAi(),
        backend.getPiStatus(),
      ]);

      setProjects(projs);
      setModelPaths(paths);
      setRuntimes(snap.runtimes);
      setModels(snap.models);
      setPiStatus(pi);

      let effectiveSettings = cfg;
      if (!cfg.active_model_id && snap.models.length > 0) {
        const preferred = snap.models.find((m) => m.live && m.enabled) ?? snap.models[0];
        effectiveSettings = await backend.saveSettings({
          ...cfg,
          active_model_id: preferred.id,
        });
      }
      setSettings(effectiveSettings);

      const convMap: Record<string, Conversation[]> = {};
      for (const p of projs) {
        convMap[p.id] = await backend.listConversations(p.id);
      }
      setConversationsByProject(convMap);

      if (projs.length > 0) {
        const firstProj = projs[0];
        setActiveProjectId(firstProj.id);
        const firstConv = convMap[firstProj.id]?.[0];
        if (firstConv) {
          setActiveConversationId(firstConv.id);
          setMessages(await backend.listMessages(firstConv.id));
        }
      }
    };
    void bootstrap();
  }, []);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? null,
    [projects, activeProjectId],
  );

  const activeConversation = useMemo(() => {
    if (!activeProjectId || !activeConversationId) return null;
    return (
      (conversationsByProject[activeProjectId] ?? []).find(
        (c) => c.id === activeConversationId,
      ) ?? null
    );
  }, [conversationsByProject, activeProjectId, activeConversationId]);

  const activeModel = useMemo(() => {
    if (!settings?.active_model_id) return null;
    return models.find((m) => m.id === settings.active_model_id) ?? null;
  }, [settings, models]);

  const liveRuntimeCount = useMemo(
    () => runtimes.filter((r) => r.running).length,
    [runtimes],
  );

  const handleSelectConversation = async (projectId: string, conversationId: string) => {
    setActiveProjectId(projectId);
    setActiveConversationId(conversationId);
    setMessages(await backend.listMessages(conversationId));
  };

  const handleCreateProject = async (name: string, rootPath: string) => {
    const proj = await backend.createProject(name, rootPath, '');
    const convo = await backend.createConversation(
      proj.id,
      'New Chat',
      settings?.active_model_id ?? null,
    );
    setProjects((prev) => [...prev, proj]);
    setConversationsByProject((prev) => ({ ...prev, [proj.id]: [convo] }));
    setActiveProjectId(proj.id);
    setActiveConversationId(convo.id);
    setMessages([]);
  };

  const handleCreateConversation = async (projectId: string) => {
    const convo = await backend.createConversation(
      projectId,
      `Chat ${(conversationsByProject[projectId]?.length ?? 0) + 1}`,
      settings?.active_model_id ?? null,
    );
    setConversationsByProject((prev) => ({
      ...prev,
      [projectId]: [convo, ...(prev[projectId] ?? [])],
    }));
    setActiveProjectId(projectId);
    setActiveConversationId(convo.id);
    setMessages([]);
    setActiveView('chat');
  };

  const handleAddModelPath = async (path: string) => {
    await backend.addModelPath(path);
    setModelPaths(await backend.listModelPaths());
    await refreshAiDiscovery();
  };

  const handleRemoveModelPath = async (id: string) => {
    await backend.removeModelPath(id);
    setModelPaths(await backend.listModelPaths());
    await refreshAiDiscovery();
  };

  const handleToggleModel = async (modelId: string, enabled: boolean) => {
    await backend.toggleModel(modelId, enabled);
    await refreshAiDiscovery();
  };

  const handleSelectActiveModel = async (modelId: string) => {
    if (!settings) return;
    const updated = await backend.saveSettings({ ...settings, active_model_id: modelId });
    setSettings(updated);
  };

  const handleToggleLocalApi = async (
    enabled: boolean,
    port?: number,
    regenerateKey?: boolean,
  ) => {
    const info = await backend.toggleLocalApi(enabled, port, regenerateKey);
    if (!settings) return;
    setSettings({
      ...settings,
      local_api_enabled: info.running,
      local_api_port: info.port,
      local_api_key: info.api_key,
    });
  };

  const handleSaveSettings = async (next: HarnessSettings) => {
    const saved = await backend.saveSettings(next);
    setSettings(saved);
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#000000] text-zinc-100">
      <Sidebar
        projects={projects}
        conversationsByProject={conversationsByProject}
        activeProjectId={activeProjectId}
        activeConversationId={activeConversationId}
        activeModelName={activeModel?.name ?? 'No model selected'}
        liveRuntimeCount={liveRuntimeCount}
        onSelectConversation={handleSelectConversation}
        onCreateProject={handleCreateProject}
        onCreateConversation={handleCreateConversation}
        onOpenSettings={() => setSettingsOpen(true)}
        activeView={activeView}
        onChangeView={setActiveView}
      />

      {activeView === 'chat' && (
        <>
          <ChatPane
            project={activeProject}
            conversation={activeConversation}
            messages={messages}
            models={models}
            activeModel={activeModel}
            piInstalled={piStatus.installed}
            agentPanelOpen={agentPanelOpen}
            onToggleAgentPanel={() => setAgentPanelOpen((v) => !v)}
            onSelectModel={handleSelectActiveModel}
            onMessagesChange={setMessages}
            onTriggerLearnMode={() => {
              setAgentPanelOpen(true);
              setDrawerTab('data');
            }}
            onOpenVm={() => {
              setAgentPanelOpen(true);
              setDrawerTab('browser');
            }}
          />
          <AgentPanel
            open={agentPanelOpen}
            onClose={() => setAgentPanelOpen(false)}
            activeTab={drawerTab}
            onChangeTab={setDrawerTab}
            workMode={workMode}
            onChangeWorkMode={setWorkMode}
            project={activeProject}
            settingsOpen={settingsOpen}
          />
        </>
      )}

      {activeView === 'sandbox' && <BrowserVmPane project={activeProject} />}

      {activeView === 'skills' && <SkillStudio />}

      {settings && (
        <SettingsModal
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          settings={settings}
          piStatus={piStatus}
          onInstallPi={async () => {
            const next = await backend.installPiRuntime();
            setPiStatus(next);
          }}
          runtimes={runtimes}
          modelPaths={modelPaths}
          models={models}
          onAddModelPath={handleAddModelPath}
          onRemoveModelPath={handleRemoveModelPath}
          onRescanModels={() => void refreshAiDiscovery()}
          onToggleModel={handleToggleModel}
          onSelectActiveModel={handleSelectActiveModel}
          onToggleLocalApi={handleToggleLocalApi}
          onSaveSettings={handleSaveSettings}
        />
      )}
    </div>
  );
};

export default App;
