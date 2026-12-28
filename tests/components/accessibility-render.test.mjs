import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { fileURLToPath } from "node:url";
import { loadTsxComponent } from "../helpers/load-tsx-component.mjs";

const componentPath = (name) => fileURLToPath(new URL(`../../src/components/${name}`, import.meta.url));
const noop = () => {};

test("Search Palette exposes a described dialog and named result groups", async () => {
  const { default: SearchPalette } = await loadTsxComponent(componentPath("SearchPalette.tsx"));
  const markup = renderToStaticMarkup(createElement(SearchPalette, {
    open: true,
    query: "workspace",
    announcement: "4 results for workspace.",
    hasQuery: true,
    dialogRef: { current: null },
    inputRef: { current: null },
    actions: [{ id: "new-chat", label: "New conversation", detail: "Start a conversation" }],
    pages: [["chat", "Chat"]],
    projects: [{ id: "project-1", name: "Workspace", rootPath: "C:\\Projects\\Workspace" }],
    conversations: [{ id: "conversation-1", title: "Recent thread", preview: "Latest message", messageCount: 2 }],
    onQueryChange: noop,
    onClose: noop,
    onRunAction: noop,
    onNavigate: noop,
    onOpenProject: noop,
    onOpenConversation: noop,
  }));

  assert.match(markup, /role="dialog"/);
  assert.match(markup, /aria-describedby="search-result-announcement search-keyboard-help"/);
  assert.match(markup, /aria-controls="search-modal-result-list"/);
  for (const group of ["actions", "pages", "projects", "conversations"]) {
    assert.match(markup, new RegExp(`role="group" aria-labelledby="search-${group}-heading"`));
  }
});

test("Search Palette gives the empty state a non-live note role", async () => {
  const { default: SearchPalette } = await loadTsxComponent(componentPath("SearchPalette.tsx"));
  const markup = renderToStaticMarkup(createElement(SearchPalette, {
    open: true,
    query: "no-match",
    announcement: "No results for no-match.",
    hasQuery: true,
    dialogRef: { current: null },
    inputRef: { current: null },
    actions: [],
    pages: [],
    projects: [],
    conversations: [],
    onQueryChange: noop,
    onClose: noop,
    onRunAction: noop,
    onNavigate: noop,
    onOpenProject: noop,
    onOpenConversation: noop,
  }));

  assert.match(markup, /class="search-no-results" role="note"/);
  assert.match(markup, /class="search-result-announcement" role="status" aria-live="polite"/);
});

test("TitleBar exposes named window and search controls", async () => {
  const { default: TitleBar } = await loadTsxComponent(componentPath("TitleBar.tsx"));
  const markup = renderToStaticMarkup(createElement(TitleBar, {
    sidebarCollapsed: true,
    versionLabel: "1.0.0",
    onToggleSidebar: noop,
    onSearch: noop,
    onNotify: noop,
    onWindowAction: noop,
  }));

  assert.match(markup, /id="titlebar-search-button"[^>]*aria-label="Search"/);
  assert.match(markup, /aria-label="Expand sidebar"/);
  assert.match(markup, /aria-label="Notifications"/);
  assert.match(markup, /aria-label="Minimize"/);
  assert.match(markup, /aria-label="Maximize or restore"/);
  assert.match(markup, /aria-label="Close"/);
});

test("collapsed Sidebar keeps project, conversation and navigation controls named", async () => {
  const { default: Sidebar } = await loadTsxComponent(componentPath("Sidebar.tsx"));
  const markup = renderToStaticMarkup(createElement(Sidebar, {
    activePage: "accounts",
    collapsed: true,
    onNavigate: noop,
    onNewChat: noop,
    onSelectConversation: noop,
    onSelectProject: noop,
    onClearProject: noop,
    activeConversationId: "conversation-1",
    activeProjectId: "project-1",
    conversations: [{ id: "conversation-1", title: "Recent thread", preview: "Latest message", messageCount: 2 }],
    projects: [{ id: "project-1", name: "Workspace", rootPath: "C:\\Projects\\Workspace" }],
  }));

  assert.match(markup, /aria-label="Application sidebar"/);
  assert.match(markup, /aria-label="Main navigation"/);
  assert.match(markup, /aria-label="New chat"/);
  assert.match(markup, /aria-label="Accounts"/);
  assert.match(markup, /aria-label="Open project Workspace"/);
  assert.match(markup, /aria-label="Open conversation Recent thread"/);
  assert.match(markup, /aria-label="Local profile and settings"/);
});

test("Library empty state explains its local metadata-only behavior", async () => {
  const { default: LibraryPage } = await loadTsxComponent(componentPath("LibraryPage.tsx"));
  const markup = renderToStaticMarkup(createElement(LibraryPage, {
    active: true,
    attachments: [],
    onToast: noop,
    onImportFiles: async () => {},
    onRemoveAttachment: async () => {},
  }));

  assert.match(markup, /Your library starts here/);
  assert.match(markup, /Metadata only/);
  assert.match(markup, /files are not copied, indexed or uploaded to an AI provider/);
  assert.match(markup, /Add files/);
});

test("Agent Skills empty state explains that instructions require review", async () => {
  const { default: SkillsPanel } = await loadTsxComponent(componentPath("SkillsPanel.tsx"));
  const markup = renderToStaticMarkup(createElement(SkillsPanel, {
    active: true,
    skills: [],
    busy: false,
    scanWarnings: [],
    preview: null,
    onScan: async () => {},
    onPreview: async () => {},
    onSetPermissions: async () => {},
    onRemove: async () => {},
    onClosePreview: noop,
  }));

  assert.match(markup, /No skills discovered/);
  assert.match(markup, /Skills are instructions, not isolated code/);
  assert.match(markup, /New skills are untrusted and disabled until you preview and approve them/);
  assert.match(markup, /aria-label="Search skills"/);
});

test("Untrusted Agent Skills preview remains visibly marked as inactive", async () => {
  const { default: SkillsPanel } = await loadTsxComponent(componentPath("SkillsPanel.tsx"));
  const skill = {
    id: "skill-1",
    name: "Review helper",
    description: "A review instruction set",
    scope: "project",
    projectId: "project-1",
    sourcePath: "C:\\Projects\\Workspace\\.agents\\skills\\review",
    trusted: false,
    enabled: false,
    compatibility: null,
    lastScannedAt: 1,
  };
  const markup = renderToStaticMarkup(createElement(SkillsPanel, {
    active: true,
    skills: [],
    busy: false,
    scanWarnings: [],
    preview: { skill, content: "Untrusted instructions are shown as text." },
    onScan: async () => {},
    onPreview: async () => {},
    onSetPermissions: async () => {},
    onRemove: async () => {},
    onClosePreview: noop,
  }));

  assert.match(markup, /Untrusted preview · instructions are not activated/);
  assert.match(markup, /Untrusted instructions are shown as text/);
  assert.match(markup, /aria-label="Close skill preview"/);
});

test("Chat composer exposes named model, mode and message controls", async () => {
  const { default: ChatWorkspace } = await loadTsxComponent(
    componentPath("ChatWorkspace.tsx"),
    {
      "../lib/data": fileURLToPath(new URL("../../src/lib/data.ts", import.meta.url)),
    },
  );
  const markup = renderToStaticMarkup(createElement(ChatWorkspace, {
    messages: [],
    conversationTitle: "New conversation",
    projectName: null,
    mode: "Ask",
    motionPreference: "reduced",
    onModeChange: noop,
    onSend: noop,
    onAttach: noop,
    onNavigate: noop,
    onToast: noop,
    runtimeReady: false,
    models: [],
    selectedModel: "",
    onModelChange: noop,
    isStreaming: false,
    onStop: noop,
  }));

  assert.match(markup, /What are we working on\?/);
  assert.match(markup, /aria-label="Message Xyloraq"/);
  assert.match(markup, /aria-label="AI model: Select model"/);
  assert.match(markup, /aria-label="Work mode: Ask"/);
  assert.match(markup, /aria-label="Send message"/);
  assert.match(markup, /No provider is connected yet/);
});

test("Chat composer exposes named model, mode and message controls", async () => {
  const { default: ChatWorkspace } = await loadTsxComponent(
    componentPath("ChatWorkspace.tsx"),
    {
      "../lib/data": fileURLToPath(new URL("../../src/lib/data.ts", import.meta.url)),
    },
  );
  const markup = renderToStaticMarkup(createElement(ChatWorkspace, {
    messages: [],
    conversationTitle: "New conversation",
    projectName: null,
    mode: "Ask",
    motionPreference: "reduced",
    onModeChange: noop,
    onSend: noop,
    onAttach: noop,
    onNavigate: noop,
    onToast: noop,
    runtimeReady: false,
    models: [],
    selectedModel: "",
    onModelChange: noop,
    isStreaming: false,
    onStop: noop,
  }));

  assert.match(markup, /What are we working on\?/);
  assert.match(markup, /aria-label="Message Xyloraq"/);
  assert.match(markup, /aria-label="AI model: Select model"/);
  assert.match(markup, /aria-label="Work mode: Ask"/);
  assert.match(markup, /aria-label="Send message"/);
  assert.match(markup, /No provider is connected yet/);
});

test("Provider API key remains masked and credential isolation is disclosed", async () => {
  const { default: ProviderHubPanel } = await loadTsxComponent(componentPath("ProviderHubPanel.tsx"));
  const markup = renderToStaticMarkup(createElement(ProviderHubPanel, {
    runtimeReady: true,
    accounts: [{
      id: "account-1",
      provider: "openai",
      label: "Primary",
      baseUrl: "https://api.openai.com/v1",
      isDefault: true,
      credentialConfigured: true,
      createdAt: 1,
      updatedAt: 1,
    }],
    models: [],
    loadingByAccount: {},
    errorsByAccount: {},
    onSave: async () => { throw new Error("not used in render"); },
    onRefresh: async () => 0,
    onRemove: async () => {},
    onSetDefault: async () => {},
  }));

  assert.match(markup, /<label for="provider-api-key">API key/);
  assert.match(markup, /id="provider-api-key" type="password"/);
  assert.match(markup, /aria-label="Show API key"/);
  assert.match(markup, /aria-pressed="false"/);
  assert.match(markup, /Credential isolation\./);
  assert.match(markup, /API keys are never returned to the UI after saving/);
  assert.doesNotMatch(markup, /sk-live-secret/);
});

test("Provider form is withheld outside the native desktop runtime", async () => {
  const { default: ProviderHubPanel } = await loadTsxComponent(componentPath("ProviderHubPanel.tsx"));
  const markup = renderToStaticMarkup(createElement(ProviderHubPanel, {
    runtimeReady: false,
    accounts: [],
    models: [],
    loadingByAccount: {},
    errorsByAccount: {},
    onSave: async () => { throw new Error("not used in render"); },
    onRefresh: async () => 0,
    onRemove: async () => {},
    onSetDefault: async () => {},
  }));

  assert.match(markup, /Provider credentials require the native Xyloraq desktop app/);
  assert.doesNotMatch(markup, /id="provider-api-key"/);
});

test("Projects page keeps its create form target mounted and labelled while closed", async () => {
  const { default: ProjectsPage } = await loadTsxComponent(
    componentPath("ProjectsPage.tsx"),
    {
      "./ProjectPermissionPanel": fileURLToPath(new URL("../fixtures/project-permission-stub.tsx", import.meta.url)),
    },
  );
  const markup = renderToStaticMarkup(createElement(ProjectsPage, {
    active: true,
    projects: [],
    runtimeReady: false,
    onToast: noop,
    onChooseProjectFolder: async () => null,
    onCreateProject: async () => { throw new Error("not used in render"); },
    onSelectProject: async () => {},
  }));

  assert.match(markup, /aria-expanded="false" aria-controls="project-create-form"/);
  assert.match(markup, /id="project-create-form"[^>]*aria-labelledby="project-create-title"[^>]*aria-describedby="project-create-description"[^>]*hidden=""/);
  assert.match(markup, /id="project-create-title">Create a project/);
  assert.match(markup, /id="project-create-description">Register a folder on this computer/);
  assert.match(markup, /No projects yet/);
  assert.match(markup, /Create your first project/);
});

test("Agent Tasks initial state exposes a named creation disclosure and empty state", async () => {
  const { default: AgentTasksPage } = await loadTsxComponent(
    componentPath("AgentTasksPage.tsx"),
    {
      "../lib/tauriCommands": fileURLToPath(new URL("../../src/lib/tauriCommands.ts", import.meta.url)),
      "../lib/errorText": fileURLToPath(new URL("../../src/lib/errorText.ts", import.meta.url)),
    },
  );
  const markup = renderToStaticMarkup(createElement(AgentTasksPage, {
    projects: [],
    models: [],
    selectedModel: "",
    runtimeReady: false,
    onToast: noop,
  }));

  assert.match(markup, /<h1>Tasks<\/h1>/);
  assert.match(markup, /aria-expanded="false" aria-controls="agent-task-create-form"/);
  assert.match(markup, /id="agent-task-create-form"[^>]*aria-labelledby="agent-task-create-title"[^>]*hidden=""/);
  assert.match(markup, /id="agent-task-create-title">Create a task record/);
  assert.match(markup, /No tasks yet/);
  assert.match(markup, /tasks are always scoped to a project/);
});

test("Computer Control renders disabled-by-default controls outside the native runtime", async () => {
  const { default: ComputerControlPanel } = await loadTsxComponent(
    componentPath("ComputerControlPanel.tsx"),
    {
      "../lib/tauriCommands": fileURLToPath(new URL("../../src/lib/tauriCommands.ts", import.meta.url)),
    },
  );
  const markup = renderToStaticMarkup(createElement(ComputerControlPanel, {
    runtimeReady: false,
    onToast: noop,
  }));

  assert.match(markup, /<h1>Computer Control<\/h1>/);
  assert.match(markup, /Native desktop runtime required/);
  assert.match(markup, /Control disabled/);
  assert.match(markup, /aria-pressed="false"/);
  assert.match(markup, /disabled by default on startup/);
  assert.match(markup, /aria-live="polite"/);
  assert.match(markup, /Stop now/);
  assert.match(markup, /Prepare for approval/);
  assert.match(markup, /Inspect UI/);
  assert.match(markup, /disabled=""/);
});

test("Settings initial state labels preferences and disables native operations", async () => {
  const { default: SettingsPage } = await loadTsxComponent(
    componentPath("SettingsPage.tsx"),
    {
      "../lib/tauriCommands": fileURLToPath(new URL("../../src/lib/tauriCommands.ts", import.meta.url)),
    },
  );
  const noOpResult = async () => "No operation performed.";
  const markup = renderToStaticMarkup(createElement(SettingsPage, {
    active: true,
    dark: false,
    runtimeReady: false,
    updaterConfigured: false,
    appVersion: "1.0.0",
    themePreference: "system",
    onThemePreferenceChange: noop,
    motionPreference: "system",
    onMotionPreferenceChange: noop,
    providerStatus: null,
    storageStatus: null,
    onToast: noop,
    onBackupDatabase: noOpResult,
    onCheckDatabaseIntegrity: noOpResult,
    onVerifyDatabaseBackup: noOpResult,
    onStageDatabaseRestore: noOpResult,
    onCancelDatabaseRestore: noOpResult,
  }));

  assert.match(markup, /aria-label="Theme preference"/);
  assert.match(markup, /aria-label="Motion preference"/);
  assert.match(markup, /aria-busy="false"/);
  for (const label of ["Create backup", "Check integrity", "Verify backup", "Restore backup", "Cancel staged restore", "Check for updates", "Install update"]) {
    assert.match(markup, new RegExp(`<button[^>]*disabled=""[^>]*>[\\s\\S]*?${label}`));
  }
  assert.match(markup, /no updater public key and HTTPS feed configured/);
  assert.doesNotMatch(markup, /role="status" aria-live="polite" aria-atomic="true"/);
  assert.doesNotMatch(markup, /<progress/);
});

test("Agent Skills enable toggle exposes its current pressed state", async () => {
  const { default: SkillsPanel } = await loadTsxComponent(componentPath("SkillsPanel.tsx"));
  const skill = {
    id: "skill-toggle",
    name: "Review helper",
    description: "A review instruction set",
    scope: "project",
    projectId: "project-1",
    sourcePath: "C:\\Projects\\Workspace\\.agents\\skills\\review",
    trusted: true,
    enabled: false,
    compatibility: null,
    lastScannedAt: 1,
  };
  const renderSkill = (enabled) => renderToStaticMarkup(createElement(SkillsPanel, {
    active: true,
    skills: [{ ...skill, enabled }],
    busy: false,
    scanWarnings: [],
    preview: null,
    onScan: async () => {},
    onPreview: async () => {},
    onSetPermissions: async () => {},
    onRemove: async () => {},
    onClosePreview: noop,
  }));

  assert.match(renderSkill(false), /aria-pressed="false"[^>]*>Enable</);
  assert.match(renderSkill(true), /aria-pressed="true"[^>]*>Disable</);
});
