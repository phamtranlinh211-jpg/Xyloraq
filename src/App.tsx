import { useCallback, useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { normalizePaletteText, rankPaletteItems } from "./lib/paletteSearch.mjs";
import ChatWorkspace from "./components/ChatWorkspace";
import ComputerControlPanel from "./components/ComputerControlPanel";
import AgentTasksPage from "./components/AgentTasksPage";
import SecondaryPage from "./components/SecondaryPage";
import Sidebar from "./components/Sidebar";
import TitleBar from "./components/TitleBar";
import TerminalWorkspace from "./components/TerminalWorkspace";
import type {
  AiModel,
  AttachmentRecord,
  ChatMessage,
  ConversationData,
  ConversationSummary,
  NativeRuntimeInfo,
  Page,
  ProjectRecord,
  ProviderStatus,
  ProviderAccount,
  SaveProviderAccountInput,
  StorageStatus,
  StreamCompleteEvent,
  StreamDeltaEvent,
  WorkMode,
  ThemePreference,
  MotionPreference,
  WorkspaceFolder,
} from "./lib/types";

interface ToastMessage {
  id: number;
  text: string;
}

const pageLabels: Record<Page, string> = {
  chat: "New conversation",
  projects: "Projects",
  library: "Library",
  plugins: "Plugins",
  accounts: "Accounts",
  settings: "Settings",
  tasks: "Tasks",
  computer: "Computer Control",
  terminal: "Terminal",
};

function errorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  return String(error);
}


const THEME_PREFERENCE_STORAGE_KEY = "xyloraq.theme-preference";
const MOTION_PREFERENCE_STORAGE_KEY = "xyloraq.motion-preference";
const SIDEBAR_COLLAPSED_STORAGE_KEY = "xyloraq.sidebar-collapsed";
const SIDEBAR_WIDTH_STORAGE_KEY = "xyloraq.sidebar-width";
const LAST_PROJECT_STORAGE_KEY = "xyloraq.last-project-id";
const LAST_CONVERSATION_STORAGE_KEY = "xyloraq.last-conversation-id";

function readThemePreference(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(THEME_PREFERENCE_STORAGE_KEY);
    return stored === "system" || stored === "light" || stored === "dark" ? stored : "light";
  } catch {
    return "light";
  }
}

function readMotionPreference(): MotionPreference {
  try {
    const stored = window.localStorage.getItem(MOTION_PREFERENCE_STORAGE_KEY);
    return stored === "system" || stored === "reduced" || stored === "full" ? stored : "system";
  } catch {
    return "system";
  }
}

function readSidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function readSidebarWidth(): number | null {
  try {
    const stored = window.localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY);
    if (stored === null || stored.trim() === "") return null;
    const width = Number(stored);
    return Number.isSafeInteger(width) && width >= 224 && width <= 360 ? width : null;
  } catch {
    return null;
  }
}
function getSidebarWidthBounds(viewportWidth: number): { min: number; max: number } {
  if (viewportWidth <= 1050) return { min: 224, max: 256 };
  if (viewportWidth <= 1280) return { min: 224, max: 300 };
  return { min: 224, max: 360 };
}

function defaultSidebarWidth(viewportWidth: number): number {
  if (viewportWidth <= 1050) return 224;
  if (viewportWidth <= 1280) return 242;
  return 258;
}

function clampSidebarWidth(width: number, viewportWidth: number): number {
  const bounds = getSidebarWidthBounds(viewportWidth);
  return Math.min(bounds.max, Math.max(bounds.min, Math.round(width)));
}

function readLastWorkspaceIdentifier(storageKey: string): string | null {
  try {
    const stored = window.localStorage.getItem(storageKey);
    return stored?.trim() ? stored : null;
  } catch {
    return null;
  }
}

function mapPersistedMessages(data: ConversationData): ChatMessage[] {
  return data.messages.map((message) => ({
    id: message.id,
    role: message.role,
    content: message.content,
    createdAt: message.createdAt,
    model: message.model ?? undefined,
    status: message.status === "streaming" ? "error" : message.status,
    errorMessage: message.status === "streaming"
      ? "Xyloraq was closed before this response finished. The saved partial output is preserved."
      : message.errorMessage ?? undefined,
  }));
}

export default function App() {
  const [activePage, setActivePage] = useState<Page>("chat");
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(readSidebarCollapsed);
  const [sidebarResizing, setSidebarResizing] = useState(false);
  const [sidebarPreferredWidth, setSidebarPreferredWidth] = useState<number | null>(readSidebarWidth);
  const sidebarPreferredWidthRef = useRef<number | null>(sidebarPreferredWidth);
  const [viewportWidth, setViewportWidth] = useState<number>(() => window.innerWidth);
  const sidebarWidthBounds = getSidebarWidthBounds(viewportWidth);
  const compactSidebarWidth = viewportWidth <= 620 ? 58 : 70;
  const preferredSidebarWidth = viewportWidth <= 820
    ? compactSidebarWidth
    : sidebarPreferredWidth === null
      ? defaultSidebarWidth(viewportWidth)
      : clampSidebarWidth(sidebarPreferredWidth, viewportWidth);
  const sidebarWidth = viewportWidth <= 820
    ? compactSidebarWidth
    : sidebarCollapsed ? 70 : preferredSidebarWidth;
  const sidebarCanResize = viewportWidth > 820 && !sidebarCollapsed;
  const updateSidebarPreferredWidth = (width: number) => {
    const nextWidth = clampSidebarWidth(width, viewportWidth);
    sidebarPreferredWidthRef.current = nextWidth;
    setSidebarPreferredWidth(nextWidth);
  };
  const persistSidebarPreferredWidth = () => {
    const width = sidebarPreferredWidthRef.current;
    if (width === null) return;
    try {
      window.localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(width));
    } catch {
      // Keep the in-memory sidebar width when browser storage is unavailable.
    }
  };
  const resetSidebarPreferredWidth = () => {
    const nextWidth = defaultSidebarWidth(viewportWidth);
    sidebarPreferredWidthRef.current = nextWidth;
    setSidebarPreferredWidth(nextWidth);
    try {
      window.localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(nextWidth));
    } catch {
      // Keep the in-memory sidebar width when browser storage is unavailable.
    }
  };
  const [themePreference, setThemePreference] = useState<ThemePreference>(readThemePreference);
  const [motionPreference, setMotionPreference] = useState<MotionPreference>(readMotionPreference);
  const [systemPrefersDark, setSystemPrefersDark] = useState(false);
  const dark = themePreference === "dark" || (themePreference === "system" && systemPrefersDark);
  const [mode, setMode] = useState<WorkMode>("Ask");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [createTaskRequested, setCreateTaskRequested] = useState(false);
  const [openProjectCreateRequested, setOpenProjectCreateRequested] = useState(false);
  const [focusProviderSetupRequested, setFocusProviderSetupRequested] = useState(false);
  const [openMcpServerRequested, setOpenMcpServerRequested] = useState(false);
  const [scanSkillsRequested, setScanSkillsRequested] = useState(false);
  const [startTerminalRequested, setStartTerminalRequested] = useState(false);
  const [captureComputerRequested, setCaptureComputerRequested] = useState(false);
  const searchDialogRef = useRef<HTMLElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchReturnFocusRef = useRef<HTMLElement | null>(null);
  const [runtimeInfo, setRuntimeInfo] = useState<NativeRuntimeInfo | null>(null);
  const [providerStatus, setProviderStatus] = useState<ProviderStatus | null>(null);
  const [providerAccounts, setProviderAccounts] = useState<ProviderAccount[]>([]);
  const [providerAccountsLoading, setProviderAccountsLoading] = useState(true);
  const [providerAccountsError, setProviderAccountsError] = useState<string | null>(null);
  const [models, setModels] = useState<AiModel[]>([]);
  const [modelsLoadingByAccount, setModelsLoadingByAccount] = useState<Record<string, boolean>>({});
  const [modelErrorsByAccount, setModelErrorsByAccount] = useState<Record<string, string>>({});
  const [selectedModel, setSelectedModel] = useState("");
  const [activeRequestId, setActiveRequestId] = useState<string | null>(null);
  const [storageStatus, setStorageStatus] = useState<StorageStatus | null>(null);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [attachments, setAttachments] = useState<AttachmentRecord[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [workspaceRestoreComplete, setWorkspaceRestoreComplete] = useState(false);
  const [workspaceLoadError, setWorkspaceLoadError] = useState<string | null>(null);
  const streamContentRef = useRef<Map<string, string>>(new Map());
  const persistTimersRef = useRef<Map<string, number>>(new Map());
  const persistWritesRef = useRef<Map<string, Promise<void>>>(new Map());
  const providerCatalogGenerationRef = useRef<Map<string, number>>(new Map());

  const showToast = useCallback((text: string) => {
    setToast({ id: Date.now(), text });
  }, []);

  const acknowledgeTaskCreateRequest = useCallback(() => {
    setCreateTaskRequested(false);
  }, []);

  const acknowledgeProjectCreateRequest = useCallback(() => {
    setOpenProjectCreateRequested(false);
  }, []);

  const acknowledgeProviderSetupRequest = useCallback(() => setFocusProviderSetupRequested(false), []);
  const acknowledgeMcpServerRequest = useCallback(() => setOpenMcpServerRequested(false), []);
  const acknowledgeSkillScanRequest = useCallback(() => setScanSkillsRequested(false), []);
  const acknowledgeTerminalStartRequest = useCallback(() => setStartTerminalRequested(false), []);
  const acknowledgeComputerCaptureRequest = useCallback(() => setCaptureComputerRequested(false), []);

  const nextProviderCatalogGeneration = useCallback((accountId: string) => {
    const next = (providerCatalogGenerationRef.current.get(accountId) ?? 0) + 1;
    providerCatalogGenerationRef.current.set(accountId, next);
    return next;
  }, []);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const updateSystemTheme = () => setSystemPrefersDark(mediaQuery.matches);
    updateSystemTheme();
    mediaQuery.addEventListener("change", updateSystemTheme);
    return () => mediaQuery.removeEventListener("change", updateSystemTheme);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (themePreference === "system") {
      delete root.dataset.theme;
    } else {
      root.dataset.theme = themePreference;
    }
  }, [themePreference]);

  useEffect(() => {
    const updateViewportWidth = () => setViewportWidth(window.innerWidth);
    window.addEventListener("resize", updateViewportWidth, { passive: true });
    return () => window.removeEventListener("resize", updateViewportWidth);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(THEME_PREFERENCE_STORAGE_KEY, themePreference);
    } catch {
      // Keep the in-memory theme preference when browser storage is unavailable.
    }
  }, [themePreference]);

  useEffect(() => {
    document.documentElement.dataset.motionPreference = motionPreference;
  }, [motionPreference]);

  useEffect(() => {
    try {
      window.localStorage.setItem(MOTION_PREFERENCE_STORAGE_KEY, motionPreference);
    } catch {
      // Keep the in-memory motion preference when browser storage is unavailable.
    }
  }, [motionPreference]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, String(sidebarCollapsed));
    } catch {
      // Keep the in-memory sidebar state when browser storage is unavailable.
    }
  }, [sidebarCollapsed]);

  useEffect(() => {
    if (!workspaceRestoreComplete) return;
    try {
      if (activeProjectId) {
        window.localStorage.setItem(LAST_PROJECT_STORAGE_KEY, activeProjectId);
      } else {
        window.localStorage.removeItem(LAST_PROJECT_STORAGE_KEY);
      }
      if (activeConversationId) {
        window.localStorage.setItem(LAST_CONVERSATION_STORAGE_KEY, activeConversationId);
      } else {
        window.localStorage.removeItem(LAST_CONVERSATION_STORAGE_KEY);
      }
    } catch {
      // Keep the current workspace active when browser storage is unavailable.
    }
  }, [workspaceRestoreComplete, activeProjectId, activeConversationId]);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  const refreshConversations = useCallback(async () => {
    const { invoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) return [] as ConversationSummary[];
    const list = await invoke<ConversationSummary[]>("list_conversations", { projectId: null });
    setConversations(list);
    return list;
  }, []);

  const refreshProjects = useCallback(async () => {
    const { invoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) return [] as ProjectRecord[];
    const list = await invoke<ProjectRecord[]>("list_projects");
    setProjects(list);
    return list;
  }, []);

  const refreshAttachments = useCallback(async () => {
    const { invoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) return [] as AttachmentRecord[];
    const list = await invoke<AttachmentRecord[]>("list_attachments");
    setAttachments(list);
    return list;
  }, []);

  const retryWorkspaceLoad = useCallback(() => {
    void Promise.all([refreshProjects(), refreshConversations(), refreshAttachments()])
      .then(() => {
        setWorkspaceLoadError(null);
        setWorkspaceRestoreComplete(true);
        showToast("Local workspace records refreshed.");
      })
      .catch((error) => {
        const message = errorText(error);
        setWorkspaceLoadError(message);
        showToast(`Workspace refresh failed: ${message}`);
      });
  }, [refreshProjects, refreshConversations, refreshAttachments, showToast]);

  const invokeDatabaseAction = useCallback(async (command: string): Promise<string> => {
    const { invoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) throw new Error("Database backup and recovery require the native Xyloraq desktop app.");
    return invoke<string>(command);
  }, []);

  const backupDatabase = useCallback(() => invokeDatabaseAction("backup_database"), [invokeDatabaseAction]);
  const checkDatabaseIntegrity = useCallback(() => invokeDatabaseAction("check_database_integrity"), [invokeDatabaseAction]);
  const verifyDatabaseBackup = useCallback(() => invokeDatabaseAction("verify_database_backup"), [invokeDatabaseAction]);
  const stageDatabaseRestore = useCallback(() => invokeDatabaseAction("stage_database_restore"), [invokeDatabaseAction]);
  const cancelDatabaseRestore = useCallback(() => invokeDatabaseAction("cancel_staged_database_restore"), [invokeDatabaseAction]);

  const refreshProviderModels = useCallback(async (account: ProviderAccount): Promise<number> => {
    const { invoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) throw new Error("Provider model refresh requires the native Xyloraq desktop app.");
    const generation = nextProviderCatalogGeneration(account.id);
    setModelsLoadingByAccount((current) => ({ ...current, [account.id]: true }));
    setModelErrorsByAccount((current) => ({ ...current, [account.id]: "" }));
    try {
      const catalog = await invoke<AiModel[]>("fetch_provider_models", {
        provider: account.provider,
        accountId: account.id,
      });
      if (providerCatalogGenerationRef.current.get(account.id) !== generation) return catalog.length;
      setModels((current) => [
        ...current.filter((model) => model.accountId !== account.id),
        ...catalog,
      ]);
      setModelErrorsByAccount((current) => {
        const next = { ...current };
        delete next[account.id];
        return next;
      });
      return catalog.length;
    } catch (error) {
      const message = errorText(error);
      if (providerCatalogGenerationRef.current.get(account.id) === generation) {
        setModelErrorsByAccount((current) => ({ ...current, [account.id]: message }));
      }
      throw error;
    } finally {
      if (providerCatalogGenerationRef.current.get(account.id) === generation) {
        setModelsLoadingByAccount((current) => ({ ...current, [account.id]: false }));
      }
    }
  }, [nextProviderCatalogGeneration]);

  const refreshProviderAccounts = useCallback(async () => {
    const { invoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) {
      setProviderAccountsLoading(false);
      return [] as ProviderAccount[];
    }
    setProviderAccountsLoading(true);
    setProviderAccountsError(null);
    let accounts: ProviderAccount[];
    try {
      accounts = await invoke<ProviderAccount[]>("list_provider_accounts");
    } catch (error) {
      setProviderAccountsError(errorText(error));
      throw error;
    } finally {
      setProviderAccountsLoading(false);
    }
    // Keep the last successful list visible if a later refresh fails.
    setProviderAccounts(accounts);

    // Invalidate older refreshes so a late response cannot repopulate a removed account.
    for (const accountId of providerCatalogGenerationRef.current.keys()) nextProviderCatalogGeneration(accountId);
    const configured = accounts.filter((account) => account.credentialConfigured);
    const configuredIds = new Set(configured.map((account) => account.id));
    const generations = new Map(configured.map((account) => [account.id, nextProviderCatalogGeneration(account.id)]));
    setModels((current) => current.filter((model) => configuredIds.has(model.accountId)));
    setModelsLoadingByAccount((current) => {
      const next = { ...current };
      for (const account of configured) next[account.id] = true;
      return next;
    });
    setModelErrorsByAccount((current) => {
      const next = { ...current };
      for (const account of configured) delete next[account.id];
      return next;
    });
    const results = await Promise.all(configured.map(async (account) => {
      try {
        const catalog = await invoke<AiModel[]>("fetch_provider_models", {
          provider: account.provider,
          accountId: account.id,
        });
        return { accountId: account.id, generation: generations.get(account.id), catalog, error: null as string | null };
      } catch (error) {
        return { accountId: account.id, generation: generations.get(account.id), catalog: [] as AiModel[], error: errorText(error) };
      }
    }));
    for (const result of results) {
      if (providerCatalogGenerationRef.current.get(result.accountId) !== result.generation) continue;
      if (result.error) {
        setModelErrorsByAccount((current) => ({ ...current, [result.accountId]: result.error as string }));
      } else {
        setModels((current) => [
          ...current.filter((model) => model.accountId !== result.accountId),
          ...result.catalog,
        ]);
      }
      setModelsLoadingByAccount((current) => ({ ...current, [result.accountId]: false }));
    }
    return accounts;
  }, [nextProviderCatalogGeneration]);

  const retryProviderAccounts = useCallback(() => {
    void refreshProviderAccounts().catch((error) => {
      showToast(`Provider accounts could not be loaded: ${errorText(error)}`);
    });
  }, [refreshProviderAccounts, showToast]);

  const saveProviderAccount = useCallback(async (input: SaveProviderAccountInput): Promise<ProviderAccount> => {
    const { invoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) throw new Error("Provider credentials can only be managed inside the native desktop app.");
    const saved = await invoke<ProviderAccount>("save_provider_account", { input });
    const accounts = await invoke<ProviderAccount[]>("list_provider_accounts");
    setProviderAccounts(accounts);
    try {
      await refreshProviderModels(saved);
    } catch (error) {
      showToast(`${saved.label} was saved, but its model catalog could not be loaded: ${errorText(error)}`);
    }
    return saved;
  }, [refreshProviderModels, showToast]);

  const removeProviderAccount = useCallback(async (account: ProviderAccount): Promise<void> => {
    const { invoke } = await import("@tauri-apps/api/core");
    nextProviderCatalogGeneration(account.id);
    await invoke<void>("remove_provider_account", { provider: account.provider, accountId: account.id });
    const accounts = await invoke<ProviderAccount[]>("list_provider_accounts");
    setProviderAccounts(accounts);
    setModels((current) => current.filter((model) => model.accountId !== account.id));
    setModelErrorsByAccount((current) => {
      const next = { ...current };
      delete next[account.id];
      return next;
    });
    setModelsLoadingByAccount((current) => {
      const next = { ...current };
      delete next[account.id];
      return next;
    });
    if (selectedModel.startsWith(`${account.provider}:${account.id}:`)) setSelectedModel("");
  }, [nextProviderCatalogGeneration, selectedModel]);

  const setDefaultProviderAccount = useCallback(async (account: ProviderAccount): Promise<void> => {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke<void>("set_default_provider_account", { provider: account.provider, accountId: account.id });
    const accounts = await invoke<ProviderAccount[]>("list_provider_accounts");
    setProviderAccounts(accounts);
  }, []);

  const openConversation = useCallback(async (conversationId: string) => {
    const { invoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) return;
    if (activeRequestId) {
      await invoke<boolean>("cancel_provider_request", { requestId: activeRequestId }).catch(() => false);
    }
    const data = await invoke<ConversationData>("load_conversation", { conversationId });
    const loadedMessages = mapPersistedMessages(data);
    const interrupted = data.messages.filter((message) => message.status === "streaming");
    for (const message of interrupted) {
      await invoke<void>("update_message", {
        messageId: message.id,
        content: message.content,
        status: "error",
        errorMessage: "Xyloraq was closed before this response finished. The saved partial output is preserved.",
      }).catch(() => undefined);
    }
    setActiveConversationId(data.conversation.id);
    setActiveProjectId(data.conversation.projectId);
    setMessages(loadedMessages);
    setActivePage("chat");
    setActiveRequestId(null);
    setMode("Ask");
    setSearchOpen(false);
  }, [activeRequestId]);

  useEffect(() => {
    let active = true;

    async function initializeNativeRuntime() {
      let invoke: typeof import("@tauri-apps/api/core").invoke;
      try {
        const core = await import("@tauri-apps/api/core");
        if (!core.isTauri()) return;
        invoke = core.invoke;
        const info = await invoke<NativeRuntimeInfo>("get_runtime_info");
        if (!active) return;
        setRuntimeInfo(info);
      } catch {
        if (active) setRuntimeInfo(null);
        return;
      }

      try {
        const status = await invoke<StorageStatus>("get_storage_status");
        if (!active) return;
        setStorageStatus(status);
        const recovery = await invoke<{ interruptedTasks: number; interruptedSteps: number; unknownToolOutcomes: number; unstartedActionsCancelled: number; pendingApprovalsCancelled: number }>("recover_agent_runtime");
        if (recovery.interruptedTasks > 0 || recovery.interruptedSteps > 0 || recovery.unknownToolOutcomes > 0 || recovery.unstartedActionsCancelled > 0 || recovery.pendingApprovalsCancelled > 0) {
          showToast(`Agent recovery: ${recovery.interruptedTasks} interrupted tasks, ${recovery.unknownToolOutcomes} uncertain outcomes, ${recovery.unstartedActionsCancelled} unclaimed actions cancelled, ${recovery.pendingApprovalsCancelled} pending approvals cancelled. Review before continuing.`);
        }
        const [projectList, conversationList, attachmentList] = await Promise.all([
          invoke<ProjectRecord[]>("list_projects"),
          invoke<ConversationSummary[]>("list_conversations", { projectId: null }),
          invoke<AttachmentRecord[]>("list_attachments"),
        ]);
        if (!active) return;
        setProjects(projectList);
        setConversations(conversationList);
        setAttachments(attachmentList);

        const preferredConversationId = readLastWorkspaceIdentifier(LAST_CONVERSATION_STORAGE_KEY);
        const preferredProjectId = readLastWorkspaceIdentifier(LAST_PROJECT_STORAGE_KEY);
        const savedConversation = preferredConversationId
          ? conversationList.find((conversation) => conversation.id === preferredConversationId)
          : undefined;
        const savedProjectConversation = !savedConversation && preferredProjectId
          ? conversationList.find((conversation) => conversation.projectId === preferredProjectId)
          : undefined;
        const initialConversation = savedConversation ?? savedProjectConversation ?? conversationList[0];

        if (initialConversation) {
          const conversation = await invoke<ConversationData>("load_conversation", { conversationId: initialConversation.id });
          if (!active) return;
          const restored = mapPersistedMessages(conversation);
          setActiveConversationId(conversation.conversation.id);
          setActiveProjectId(conversation.conversation.projectId);
          setMessages(restored);
          const interrupted = conversation.messages.filter((message) => message.status === "streaming");
          for (const message of interrupted) {
            await invoke<void>("update_message", {
              messageId: message.id,
              content: message.content,
              status: "error",
              errorMessage: "Xyloraq was closed before this response finished. The saved partial output is preserved.",
            }).catch(() => undefined);
          }
        } else {
          const savedProject = preferredProjectId
            ? projectList.find((project) => project.id === preferredProjectId)
            : undefined;
          if (savedProject) setActiveProjectId(savedProject.id);
        }
        if (!active) return;
        setWorkspaceLoadError(null);
        setWorkspaceRestoreComplete(true);
      } catch (error) {
        if (active) {
          setStorageStatus(null);
          setWorkspaceLoadError(errorText(error));
          setToast({ id: Date.now(), text: `Local storage could not be initialized: ${errorText(error)}` });
        }
      }

      try {
        const status = await invoke<ProviderStatus>("get_provider_status");
        if (!active) return;
        setProviderStatus(status);
      } catch (error) {
        if (active) {
          setProviderStatus({
            credentialStoreAvailable: false,
            openaiConfigured: false,
            credentialError: errorText(error),
          });
        }
      }

      try {
        await refreshProviderAccounts();
      } catch (error) {
        if (active) showToast(`Provider accounts could not be loaded: ${errorText(error)}`);
      }
    }

    void initializeNativeRuntime();
    return () => { active = false; };
  }, [refreshProviderAccounts, showToast]);

  const startNewChat = useCallback(async () => {
    if (activeRequestId) {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke<boolean>("cancel_provider_request", { requestId: activeRequestId }).catch(() => false);
    }

    try {
      const { invoke, isTauri } = await import("@tauri-apps/api/core");
      if (isTauri() && storageStatus?.ready) {
        const conversation = await invoke<ConversationSummary>("create_conversation", { projectId: activeProjectId });
        setActiveConversationId(conversation.id);
        await refreshConversations();
      } else {
        setActiveConversationId(null);
      }
    } catch (error) {
      showToast(`Could not create a conversation: ${errorText(error)}`);
      return;
    }

    setMessages([]);
    setMode("Ask");
    setActivePage("chat");
    setSearchOpen(false);
    setActiveRequestId(null);
  }, [activeProjectId, activeRequestId, refreshConversations, showToast, storageStatus]);

  const openSearch = useCallback(() => {
    if (searchOpen) return;
    const activeElement = document.activeElement;
    searchReturnFocusRef.current = activeElement instanceof HTMLElement && activeElement !== document.body
      ? activeElement
      : null;
    setSearchOpen(true);
    setSearchQuery("");
  }, [searchOpen]);

  const navigate = useCallback((page: Page) => {
    setActivePage(page);
    setSearchOpen(false);
  }, []);

  const returnToPersonalWorkspace = useCallback(() => {
    setActiveProjectId(null);
    setActiveConversationId(null);
    setMessages([]);
    setActivePage("chat");
    setSearchOpen(false);
  }, []);

  const chooseProjectFolder = useCallback(async (): Promise<WorkspaceFolder | null> => {
    const { invoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) throw new Error("Folder selection requires the native desktop app.");
    return invoke<WorkspaceFolder | null>("choose_project_folder");
  }, []);

  const createProject = useCallback(async (name: string, rootPath: string, instructions: string): Promise<ProjectRecord> => {
    const { invoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) throw new Error("Project creation requires the native desktop app.");
    const project = await invoke<ProjectRecord>("create_project", { name, rootPath, instructions });
    await refreshProjects();
    showToast(`Project “${name}” was added. Project files remain in their original folder.`);
    return project;
  }, [refreshProjects, showToast]);

  const openProject = useCallback(async (projectId: string) => {
    const { invoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) throw new Error("Opening a project requires the native desktop app.");
    if (activeRequestId) {
      await invoke<boolean>("cancel_provider_request", { requestId: activeRequestId }).catch(() => false);
      setActiveRequestId(null);
    }

    await invoke<void>("mark_project_opened", { projectId });
    setActiveProjectId(projectId);
    const projectConversations = await invoke<ConversationSummary[]>("list_conversations", { projectId });
    await refreshProjects();

    if (projectConversations.length) {
      await openConversation(projectConversations[0].id);
    } else {
      const conversation = await invoke<ConversationSummary>("create_conversation", { projectId });
      setActiveConversationId(conversation.id);
      setMessages([]);
      await refreshConversations();
      setActivePage("chat");
      setSearchOpen(false);
    }
  }, [activeRequestId, openConversation, refreshConversations, refreshProjects]);

  const importLibraryFiles = useCallback(async () => {
    const { invoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) throw new Error("Library import requires the native desktop app.");
    const imported = await invoke<AttachmentRecord[]>("import_library_files", { projectId: activeProjectId });
    await refreshAttachments();
    if (imported.length) {
      const scope = activeProjectId ? "the active project" : "your personal Library";
      showToast(`${imported.length} file reference${imported.length === 1 ? "" : "s"} added to ${scope}. File contents were not copied or uploaded.`);
    }
  }, [activeProjectId, refreshAttachments, showToast]);

  const removeLibraryAttachment = useCallback(async (attachmentId: string) => {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke<void>("remove_attachment", { attachmentId });
    await refreshAttachments();
  }, [refreshAttachments]);

  const sendMessage = useCallback(async (
    content: string,
    modelKey: string,
    retryContext?: { assistantMessageId: string; userMessageId: string },
  ) => {
    const selected = models.find((item) => item.key === modelKey);
    if (!runtimeInfo?.nativeRuntime || !storageStatus?.ready) {
      showToast("The native desktop runtime and local storage must be ready before sending a real request.");
      return;
    }
    if (!selected) {
      showToast("The selected model is no longer in the catalog. Refresh its provider account and choose a model again.");
      return;
    }
    const account = providerAccounts.find((item) => item.id === selected.accountId && item.provider === selected.provider);
    if (!account?.credentialConfigured) {
      showToast("The selected provider account has no saved API key. Open Accounts to reconnect it.");
      return;
    }

    const retryAssistant = retryContext
      ? messages.find((message) => message.id === retryContext.assistantMessageId)
      : undefined;
    const retryUser = retryContext
      ? messages.find((message) => message.id === retryContext.userMessageId)
      : undefined;
    const retryAssistantIndex = retryContext
      ? messages.findIndex((message) => message.id === retryContext.assistantMessageId)
      : -1;
    const retryUserIndex = retryContext
      ? messages.findIndex((message) => message.id === retryContext.userMessageId)
      : -1;
    if (retryContext && (
      !activeConversationId
      || retryAssistant?.role !== "assistant"
      || retryUser?.role !== "user"
      || retryAssistantIndex !== messages.length - 1
      || retryAssistantIndex !== retryUserIndex + 1
      || (retryAssistant.status !== "error" && retryAssistant.status !== "cancelled")
    )) {
      showToast("Only the latest failed or stopped response can be retried.");
      return;
    }

    const requestId = globalThis.crypto?.randomUUID?.() ?? `request-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const userId = retryUser?.id ?? `user-${requestId}`;
    const assistantId = retryAssistant?.id ?? `assistant-${requestId}`;
    const now = Date.now();
    const userMessage: ChatMessage = retryUser ?? {
      id: userId,
      role: "user",
      content,
      createdAt: now,
      model: modelKey,
      status: "complete",
    };
    const assistantMessage: ChatMessage = retryAssistant
      ? {
          ...retryAssistant,
          content: "",
          model: modelKey,
          errorMessage: undefined,
          status: "streaming",
        }
      : {
          id: assistantId,
          role: "assistant",
          content: "",
          createdAt: now + 1,
          model: modelKey,
          status: "streaming",
        };

    let conversationId = activeConversationId;
    let invoke: typeof import("@tauri-apps/api/core").invoke;
    try {
      const core = await import("@tauri-apps/api/core");
      invoke = core.invoke;
      if (!conversationId) {
        const conversation = await invoke<ConversationSummary>("create_conversation", { projectId: activeProjectId });
        conversationId = conversation.id;
        setActiveConversationId(conversationId);
      }

      if (retryAssistant) {
        await invoke<void>("save_message", {
          input: {
            id: assistantId,
            conversationId,
            role: "assistant",
            content: "",
            status: "streaming",
            model: modelKey,
            createdAt: retryAssistant.createdAt,
          },
        });
        await invoke<void>("update_message", {
          messageId: assistantId,
          content: "",
          status: "streaming",
          errorMessage: null,
        });
      } else {
        await invoke<void>("save_message", {
          input: {
            id: userId,
            conversationId,
            role: "user",
            content,
            status: "complete",
            model: modelKey,
            createdAt: now,
          },
        });
        await invoke<void>("save_message", {
          input: {
            id: assistantId,
            conversationId,
            role: "assistant",
            content: "",
            status: "streaming",
            model: modelKey,
            createdAt: now + 1,
          },
        });
      }
    } catch (error) {
      showToast(`Could not save this message locally: ${errorText(error)}`);
      return;
    }

    const historyEnd = retryUser ? retryUserIndex + 1 : messages.length;
    const history = messages
      .slice(0, historyEnd)
      .filter((message) => message.content.trim() && message.status !== "error" && message.status !== "cancelled")
      .slice(-48)
      .map((message) => ({ role: message.role, content: message.content }));
    if (!retryUser) history.push({ role: "user", content });

    if (retryAssistant) {
      setMessages((current) => current.map((message) => message.id === assistantId ? assistantMessage : message));
    } else {
      setMessages((current) => [...current, userMessage, assistantMessage]);
    }
    setActiveRequestId(requestId);
    streamContentRef.current.set(assistantId, "");

    const queueAssistantUpdate = (
      nextContent: string,
      status: "streaming" | "complete" | "error" | "cancelled",
      errorMessage: string | null,
    ): Promise<void> => {
      const previousWrite = persistWritesRef.current.get(assistantId) ?? Promise.resolve();
      const nextWrite = previousWrite
        .catch(() => undefined)
        .then(() => invoke<void>("update_message", {
          messageId: assistantId,
          content: nextContent,
          status,
          errorMessage,
        }));

      persistWritesRef.current.set(assistantId, nextWrite);
      void nextWrite
        .catch((error) => console.error("Could not persist the assistant message:", error))
        .finally(() => {
          if (persistWritesRef.current.get(assistantId) === nextWrite) {
            persistWritesRef.current.delete(assistantId);
          }
        });
      return nextWrite;
    };

    let unlistenDelta: (() => void) | undefined;
    let unlistenComplete: (() => void) | undefined;
    try {
      const eventApi = await import("@tauri-apps/api/event");

      unlistenDelta = await eventApi.listen<StreamDeltaEvent>("assistant-stream-delta", (event) => {
        if (event.payload.requestId !== requestId) return;
        const nextContent = (streamContentRef.current.get(assistantId) ?? "") + event.payload.delta;
        streamContentRef.current.set(assistantId, nextContent);
        setMessages((current) => current.map((message) => message.id === assistantId
          ? { ...message, content: nextContent }
          : message));

        if (!persistTimersRef.current.has(assistantId)) {
          const timer = window.setTimeout(() => {
            persistTimersRef.current.delete(assistantId);
            const latestContent = streamContentRef.current.get(assistantId) ?? "";
            void queueAssistantUpdate(latestContent, "streaming", null).catch(() => undefined);
          }, 450);
          persistTimersRef.current.set(assistantId, timer);
        }
      });

      unlistenComplete = await eventApi.listen<StreamCompleteEvent>("assistant-stream-complete", (event) => {
        if (event.payload.requestId !== requestId) return;
      });

      await invoke<void>("send_provider_message", {
        request: {
          requestId,
          provider: selected.provider,
          accountId: selected.accountId,
          model: selected.id,
          messages: history,
        },
      });

      const finalContent = streamContentRef.current.get(assistantId) ?? "";
      const timer = persistTimersRef.current.get(assistantId);
      if (timer) window.clearTimeout(timer);
      persistTimersRef.current.delete(assistantId);
      await queueAssistantUpdate(finalContent, "complete", null);
      setMessages((current) => current.map((message) => message.id === assistantId
        ? { ...message, status: "complete" }
        : message));
    } catch (error) {
      const message = errorText(error);
      const cancelled = message.toLowerCase().includes("cancelled by the user");
      const finalContent = streamContentRef.current.get(assistantId) ?? "";
      const timer = persistTimersRef.current.get(assistantId);
      if (timer) window.clearTimeout(timer);
      persistTimersRef.current.delete(assistantId);
      await queueAssistantUpdate(
        finalContent,
        cancelled ? "cancelled" : "error",
        cancelled ? null : message,
      ).catch((persistError: unknown) => console.error("Could not persist the failed response:", persistError));
      setMessages((current) => current.map((item) => item.id === assistantId
        ? {
            ...item,
            content: finalContent,
            errorMessage: cancelled ? undefined : message,
            status: cancelled ? "cancelled" : "error",
          }
        : item));
    } finally {
      unlistenDelta?.();
      unlistenComplete?.();
      persistTimersRef.current.delete(assistantId);
      streamContentRef.current.delete(assistantId);
      setActiveRequestId((current) => current === requestId ? null : current);
      void refreshConversations().catch((error) => console.error("Could not refresh recent conversations:", error));
    }
  }, [activeConversationId, activeProjectId, messages, models, providerAccounts, refreshConversations, runtimeInfo, showToast, storageStatus]);

  const retryMessage = useCallback((assistantMessage: ChatMessage, userMessage: ChatMessage) => {
    if (activeRequestId) {
      showToast("Stop the current response before retrying another message.");
      return;
    }
    const originalModelAvailable = Boolean(assistantMessage.model && models.some((model) => model.key === assistantMessage.model));
    const retryModel = originalModelAvailable ? assistantMessage.model! : selectedModel;
    if (!retryModel) {
      showToast("Choose a model in the composer before retrying this response.");
      return;
    }
    if (assistantMessage.model && !originalModelAvailable) {
      showToast("The original model is no longer available. Retrying with the model currently selected in the composer.");
    }
    void sendMessage(userMessage.content, retryModel, {
      assistantMessageId: assistantMessage.id,
      userMessageId: userMessage.id,
    });
  }, [activeRequestId, models, selectedModel, sendMessage, showToast]);

  const stopMessage = useCallback(async () => {
    if (!activeRequestId) return;
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke<boolean>("cancel_provider_request", { requestId: activeRequestId });
    } catch (error) {
      showToast(`Could not stop the response: ${errorText(error)}`);
    }
  }, [activeRequestId, showToast]);

  async function handleWindowAction(action: "minimize" | "maximize" | "close") {
    try {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      const appWindow = getCurrentWindow();
      if (action === "minimize") await appWindow.minimize();
      if (action === "maximize") await appWindow.toggleMaximize();
      if (action === "close") await appWindow.close();
    } catch {
      showToast("Window controls are available when Xyloraq runs as a native Tauri desktop app.");
    }
  }

  useEffect(() => {
    function handleShortcuts(event: KeyboardEvent) {
      const isMac = navigator.platform.toLowerCase().includes("mac");
      const modifier = isMac ? event.metaKey : event.ctrlKey;
      const target = event.target;
      const isEditableTarget = target instanceof HTMLElement && (
        target.isContentEditable || target.matches("input, textarea, select, [contenteditable='true']")
      );
      if (!isEditableTarget && modifier && event.key.toLowerCase() === "k") {
        event.preventDefault();
        openSearch();
      }
      if (!isEditableTarget && modifier && event.shiftKey && event.key.toLowerCase() === "n") {
        event.preventDefault();
        void startNewChat();
      }
      if (event.key === "F12" && !event.repeat && runtimeInfo?.nativeRuntime === true) {
        event.preventDefault();
        void (async () => {
          try {
            const { invoke, isTauri } = await import("@tauri-apps/api/core");
            if (isTauri()) {
              await invoke("computer_emergency_stop");
              window.dispatchEvent(new Event("xyloraq-computer-stop"));
              showToast("Emergency stop active. Pending computer actions were discarded.");
            }
          } catch (error) {
            showToast(`Emergency stop failed: ${errorText(error)}`);
          }
        })();
      }
    }
    window.addEventListener("keydown", handleShortcuts);
    return () => window.removeEventListener("keydown", handleShortcuts);
  }, [openSearch, startNewChat, showToast, runtimeInfo?.nativeRuntime]);

  useEffect(() => {
    if (!searchOpen) return;
    const dialog = searchDialogRef.current;
    if (!dialog) return;
    const activeDialog: HTMLElement = dialog;

    searchInputRef.current?.focus();

    function keepFocusInside(event: KeyboardEvent) {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setSearchOpen(false);
        return;
      }
      if (
        event.key === "ArrowDown"
        || event.key === "ArrowUp"
        || event.key === "Home"
        || event.key === "End"
      ) {
        const results = Array.from(activeDialog.querySelectorAll<HTMLButtonElement>(
          'button[data-search-result="true"]:not([disabled])',
        ));
        if (!results.length) return;

        const activeElement = document.activeElement;
        const activeResultIndex = results.findIndex((button) => button === activeElement);
        const isSearchInput = activeElement === searchInputRef.current;

        if (event.key === "Home" || event.key === "End") {
          if (activeResultIndex < 0) return;
          event.preventDefault();
          results[event.key === "Home" ? 0 : results.length - 1].focus();
          return;
        }

        if (!isSearchInput && activeResultIndex < 0) return;
        event.preventDefault();
        const nextIndex = isSearchInput
          ? (event.key === "ArrowDown" ? 0 : results.length - 1)
          : (activeResultIndex + (event.key === "ArrowDown" ? 1 : -1) + results.length) % results.length;
        results[nextIndex].focus();
        return;
      }

      if (event.key === "Enter" && document.activeElement === searchInputRef.current) {
        const firstResult = activeDialog.querySelector<HTMLButtonElement>(
          'button[data-search-result="true"]:not([disabled])',
        );
        if (!firstResult) return;
        event.preventDefault();
        firstResult.click();
        return;
      }

      if (event.key !== "Tab") return;

      const focusable = Array.from(activeDialog.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )).filter((element) => element.getAttribute("aria-hidden") !== "true");
      if (!focusable.length) {
        event.preventDefault();
        activeDialog.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === activeDialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !activeDialog.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    }

    activeDialog.addEventListener("keydown", keepFocusInside);
    return () => {
      activeDialog.removeEventListener("keydown", keepFocusInside);
      const returnTarget = searchReturnFocusRef.current;
      searchReturnFocusRef.current = null;
      if (returnTarget?.isConnected) returnTarget.focus();
    };
  }, [searchOpen]);

  const normalizedSearchQuery = normalizePaletteText(searchQuery);
  const pageEntries = Object.entries(pageLabels) as [Page, string][];
  const filteredSearchPages = rankPaletteItems(pageEntries, ([, label]) => [label], normalizedSearchQuery);
  const filteredSearchProjects = normalizedSearchQuery
    ? rankPaletteItems(projects, (project) => [project.name, project.rootPath], normalizedSearchQuery).slice(0, 6)
    : [];
  const filteredSearchConversations = normalizedSearchQuery
    ? rankPaletteItems(conversations, (conversation) => [
      conversation.title,
      conversation.preview ?? "",
      projects.find((project) => project.id === conversation.projectId)?.name ?? "",
    ], normalizedSearchQuery).slice(0, 8)
    : [];
  const searchActions = [
    {
      id: "new-conversation",
      label: "Start new conversation",
      detail: "Create a fresh chat in the current workspace",
      keywords: "new chat fresh conversation",
    },
    {
      id: "toggle-sidebar",
      label: sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar",
      detail: "Show or hide the workspace navigation",
      keywords: "toggle sidebar navigation",
    },
    ...(activeRequestId ? [{
      id: "stop-response",
      label: "Stop current response",
      detail: "Cancel the response currently being generated",
      keywords: "stop cancel response generation",
    }] : []),
    ...(activeProjectId ? [
      {
        id: "open-project-terminal",
        label: "Open current project in Terminal",
        detail: "Open the selected project in the Terminal workspace",
        keywords: "terminal shell command line",
      },
      {
        id: "return-personal-workspace",
        label: "Return to personal workspace",
        detail: "Clear the current project and conversation context",
        keywords: "personal workspace clear project",
      },
    ] : []),
    ...(activePage === "projects" ? [{
      id: "create-project",
      label: "Create a project",
      detail: "Open the project form and choose an existing local folder",
      keywords: "new project workspace folder register",
    }] : []),
    ...(activePage === "tasks" ? [{
      id: "create-task",
      label: "Create a task",
      detail: "Open the task record form in the current workspace",
      keywords: "new task goal plan record",
    }] : []),
    ...(activePage === "accounts" && runtimeInfo?.nativeRuntime ? [{
      id: "focus-provider-setup",
      label: "Add or configure a provider account",
      detail: "Focus the existing Provider Hub setup form",
      keywords: "provider API key credentials account connect",
    }] : []),
    ...(activePage === "plugins" && runtimeInfo?.nativeRuntime ? [
      { id: "open-mcp-server-form", label: "Add an MCP server", detail: "Open local server configuration; does not start the process", keywords: "mcp server add configure command" },
      { id: "scan-skills", label: "Scan Skills folders", detail: "Refresh local Skills discovery for this project", keywords: "skills scan discover refresh folders" },
    ] : []),
    ...(activePage === "terminal" && runtimeInfo?.nativeRuntime ? [{
      id: "start-terminal-session",
      label: "Start Terminal session",
      detail: "Start the selected project shell using current Terminal settings",
      keywords: "start shell powershell cmd terminal",
    }] : []),
    ...(activePage === "computer" && runtimeInfo?.nativeRuntime ? [
      { id: "capture-desktop", label: "Capture desktop", detail: "Take a one-time capture only while Computer Control is enabled", keywords: "screen screenshot observe capture" },
      { id: "stop-computer", label: "Emergency Stop Computer Control", detail: "Stop control and discard pending approvals", keywords: "stop emergency disable cancel" },
    ] : []),
    {
      id: "import-library-files",
      label: "Import files to Library",
      detail: "Add local file references without copying file contents",
      keywords: "import attach add files library",
    },
    {
      id: "theme-light",
      label: "Use Light appearance",
      detail: "Switch Xyloraq to the Light theme",
      keywords: "theme light appearance bright",
    },
    {
      id: "theme-dark",
      label: "Use Dark appearance",
      detail: "Switch Xyloraq to the Dark theme",
      keywords: "theme dark appearance night",
    },
    {
      id: "theme-system",
      label: "Follow system appearance",
      detail: "Use the Windows light or dark preference",
      keywords: "theme system automatic windows appearance",
    },
  ];
  const filteredSearchActions = normalizedSearchQuery
    ? rankPaletteItems(searchActions, (action) => [action.label, action.detail, action.keywords], normalizedSearchQuery).slice(0, 9)
    : [];
  const searchResultCount = filteredSearchActions.length + filteredSearchPages.length + filteredSearchProjects.length + filteredSearchConversations.length;
  const searchResultAnnouncement = normalizedSearchQuery
    ? searchResultCount === 0
      ? "No results for " + searchQuery + "."
      : searchResultCount + (searchResultCount === 1 ? " result for " : " results for ") + searchQuery + "."
    : "Search ready. " + filteredSearchPages.length + " pages available. Type to search projects, conversations and actions.";
  const runSearchAction = (actionId: string) => {
    setSearchOpen(false);
    if (actionId === "new-conversation") {
      void startNewChat().catch((error) => showToast(`Could not start a new conversation: ${errorText(error)}`));
    } else if (actionId === "toggle-sidebar") {
      setSidebarCollapsed((current) => !current);
    } else if (actionId === "stop-response") {
      void stopMessage();
    } else if (actionId === "open-project-terminal" && activeProjectId) {
      void openProject(activeProjectId)
        .then(() => setActivePage("terminal"))
        .catch((error) => showToast(`Could not open the current project in Terminal: ${errorText(error)}`));
    } else if (actionId === "return-personal-workspace") {
      returnToPersonalWorkspace();
    } else if (actionId === "create-project") {
      setActivePage("projects");
      setOpenProjectCreateRequested(true);
    } else if (actionId === "create-task") {
      setActivePage("tasks");
      setCreateTaskRequested(true);
    } else if (actionId === "focus-provider-setup") {
      setFocusProviderSetupRequested(true);
    } else if (actionId === "open-mcp-server-form") {
      setOpenMcpServerRequested(true);
    } else if (actionId === "scan-skills") {
      setScanSkillsRequested(true);
    } else if (actionId === "start-terminal-session") {
      setStartTerminalRequested(true);
    } else if (actionId === "capture-desktop") {
      setCaptureComputerRequested(true);
    } else if (actionId === "stop-computer") {
      void (async () => {
        const { invoke, isTauri } = await import("@tauri-apps/api/core");
        if (!isTauri()) throw new Error("Emergency Stop requires the native desktop runtime.");
        await invoke("computer_emergency_stop");
        window.dispatchEvent(new Event("xyloraq-computer-stop"));
        showToast("Emergency stop active. Pending approvals were discarded.");
      })().catch((error) => showToast(`Emergency Stop failed: ${errorText(error)}`));
    } else if (actionId === "import-library-files") {
      if (activePage !== "library") navigate("library");
      void importLibraryFiles().catch((error) => showToast(`Could not import files to Library: ${errorText(error)}`));
    } else if (actionId === "theme-light") {
      setThemePreference("light");
    } else if (actionId === "theme-dark") {
      setThemePreference("dark");
    } else if (actionId === "theme-system") {
      setThemePreference("system");
    }
  };
  const activeConversationTitle = conversations.find((item) => item.id === activeConversationId)?.title ?? "New conversation";
  const activeProjectName = projects.find((item) => item.id === activeProjectId)?.name ?? null;

  return (
    <div className={`app-shell${sidebarResizing ? " sidebar-resizing" : ""}`}>
      <TitleBar
        sidebarCollapsed={sidebarCollapsed}
        versionLabel={runtimeInfo?.appVersion ?? "1.0.0"}
        onToggleSidebar={() => setSidebarCollapsed((value) => !value)}
        onSearch={openSearch}
        onNotify={() => showToast("Notifications are not available in this release.")}
        onWindowAction={handleWindowAction}
      />

      <div className="app-body">
        <Sidebar
          activePage={activePage}
          collapsed={sidebarCollapsed}
          width={sidebarWidth}
          onNavigate={navigate}
          onNewChat={() => void startNewChat()}
          onSelectConversation={(conversationId) => void openConversation(conversationId).catch((error) => showToast(`Could not open conversation: ${errorText(error)}`))}
          onSelectProject={(projectId) => void openProject(projectId).catch((error) => showToast(`Could not open project: ${errorText(error)}`))}
          onClearProject={returnToPersonalWorkspace}
          activeConversationId={activeConversationId}
          activeProjectId={activeProjectId}
          conversations={conversations}
          projects={projects}
        />
        <div
          className="sidebar-resize-handle"
          role="separator"
          aria-label="Resize sidebar"
          aria-orientation="vertical"
          aria-controls="main-sidebar"
          aria-valuemin={sidebarCanResize ? sidebarWidthBounds.min : sidebarWidth}
          aria-valuemax={sidebarCanResize ? sidebarWidthBounds.max : sidebarWidth}
          aria-valuenow={sidebarWidth}
          aria-keyshortcuts="ArrowLeft ArrowRight Shift+ArrowLeft Shift+ArrowRight Home End"
          aria-valuetext={`${sidebarWidth} pixels`}
          aria-disabled={!sidebarCanResize}
          tabIndex={sidebarCanResize ? 0 : -1}
          title={sidebarCanResize
            ? "Drag or use arrow keys to resize; double-click to reset"
            : sidebarCollapsed
              ? "Expand the sidebar to resize it"
              : "Sidebar resizing is unavailable at this window width"}
          onPointerDown={(event) => {
            if (!sidebarCanResize) return;
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            setSidebarResizing(true);
          }}
          onPointerMove={(event) => {
            if (!sidebarCanResize || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
            const sidebar = event.currentTarget.previousElementSibling;
            if (!(sidebar instanceof HTMLElement)) return;
            updateSidebarPreferredWidth(
              event.clientX - sidebar.getBoundingClientRect().left,
            );
          }}
          onPointerUp={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              event.currentTarget.releasePointerCapture(event.pointerId);
            }
            setSidebarResizing(false);
            persistSidebarPreferredWidth();
          }}
          onPointerCancel={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              event.currentTarget.releasePointerCapture(event.pointerId);
            }
            setSidebarResizing(false);
            persistSidebarPreferredWidth();
          }}
          onKeyDown={(event) => {
            if (!sidebarCanResize) return;
            let nextWidth = sidebarWidth;
            if (event.key === "ArrowLeft") nextWidth -= event.shiftKey ? 32 : 16;
            else if (event.key === "ArrowRight") nextWidth += event.shiftKey ? 32 : 16;
            else if (event.key === "Home") nextWidth = sidebarWidthBounds.min;
            else if (event.key === "End") nextWidth = sidebarWidthBounds.max;
            else return;
            event.preventDefault();
            updateSidebarPreferredWidth(nextWidth);
            persistSidebarPreferredWidth();
          }}
          onLostPointerCapture={() => setSidebarResizing(false)}
          onDoubleClick={resetSidebarPreferredWidth}
        />

        <main className="main-panel">
          <div
            className="main-page-layer"
            style={{ display: activePage === "terminal" ? "none" : "flex" }}
          >
            {activePage === "chat" ? (
              <ChatWorkspace
                messages={messages}
                conversationTitle={activeConversationTitle}
                projectName={activeProjectName}
                mode={mode}
                onModeChange={setMode}
                onSend={sendMessage}
                onRetry={retryMessage}
                libraryItemCount={attachments.length}
                onImportLibraryFiles={importLibraryFiles}
                onNavigate={navigate}
                onToast={showToast}
                runtimeReady={runtimeInfo?.nativeRuntime === true}
                models={models}
                selectedModel={selectedModel}
                onModelChange={setSelectedModel}
                isStreaming={activeRequestId !== null}
                onStop={stopMessage}
              />
            ) : activePage === "computer" ? (
              <ComputerControlPanel
                runtimeReady={runtimeInfo?.nativeRuntime === true}
                captureRequested={captureComputerRequested}
                onCaptureRequestHandled={acknowledgeComputerCaptureRequest}
                onToast={showToast}
              />
            ) : activePage === "tasks" ? (
              <AgentTasksPage
                projects={projects}
                models={models}
                selectedModel={selectedModel}
                runtimeReady={runtimeInfo?.nativeRuntime === true && storageStatus?.ready === true}
                activeProjectId={activeProjectId}
                createTaskRequested={createTaskRequested}
                onCreateTaskRequestHandled={acknowledgeTaskCreateRequest}
                onToast={showToast}
              />
            ) : activePage !== "terminal" ? (
              <SecondaryPage
                key={activePage}
                page={activePage}
                dark={dark}
                themePreference={themePreference}
                onThemePreferenceChange={setThemePreference}
                motionPreference={motionPreference}
                onMotionPreferenceChange={setMotionPreference}
                runtimeReady={runtimeInfo?.nativeRuntime === true}
                updaterConfigured={runtimeInfo?.updaterConfigured === true}
                appVersion={runtimeInfo?.appVersion ?? "1.0.0"}
                activeProjectId={activeProjectId}
                activeProjectName={activeProjectName}
                openProjectCreateRequested={openProjectCreateRequested}
                onProjectCreateRequestHandled={acknowledgeProjectCreateRequest}
                workspaceReady={workspaceRestoreComplete}
                workspaceLoadError={workspaceLoadError}
                onRetryWorkspace={retryWorkspaceLoad}
                focusProviderSetupRequested={focusProviderSetupRequested}
                onProviderSetupRequestHandled={acknowledgeProviderSetupRequest}
                openMcpServerRequested={openMcpServerRequested}
                onMcpServerRequestHandled={acknowledgeMcpServerRequest}
                scanSkillsRequested={scanSkillsRequested}
                onScanSkillsRequestHandled={acknowledgeSkillScanRequest}
                onToast={showToast}
                providerStatus={providerStatus}
                providerAccounts={providerAccounts}
                providerAccountsLoading={providerAccountsLoading}
                providerAccountsError={providerAccountsError}
                onRetryProviderAccounts={retryProviderAccounts}
                models={models}
                providerModelsLoading={modelsLoadingByAccount}
                providerCatalogErrors={modelErrorsByAccount}
                onSaveProviderAccount={saveProviderAccount}
                onRefreshProviderAccount={refreshProviderModels}
                onRemoveProviderAccount={removeProviderAccount}
                onSetDefaultProviderAccount={setDefaultProviderAccount}
                projects={projects}
                attachments={attachments}
                storageStatus={storageStatus}
                onChooseProjectFolder={chooseProjectFolder}
                onCreateProject={createProject}
                onSelectProject={openProject}
                onImportFiles={importLibraryFiles}
                onRemoveAttachment={removeLibraryAttachment}
                onBackupDatabase={backupDatabase}
                onCheckDatabaseIntegrity={checkDatabaseIntegrity}
                onVerifyDatabaseBackup={verifyDatabaseBackup}
                onStageDatabaseRestore={stageDatabaseRestore}
                onCancelDatabaseRestore={cancelDatabaseRestore}
              />
            ) : null}
          </div>
          <div
            className="terminal-page-layer"
            style={{ display: activePage === "terminal" ? "flex" : "none" }}
          >
            <TerminalWorkspace
              projects={projects}
              activeProjectId={activeProjectId}
              onSelectProject={async (projectId) => {
                await openProject(projectId);
                setActivePage("terminal");
              }}
              dark={dark}
              visible={activePage === "terminal"}
              runtimeReady={runtimeInfo?.nativeRuntime === true && storageStatus?.ready === true}
              startSessionRequested={startTerminalRequested}
              onStartSessionRequestHandled={acknowledgeTerminalStartRequest}
              onToast={showToast}
            />
          </div>
        </main>
      </div>

      {searchOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSearchOpen(false); }}>
          <section ref={searchDialogRef} className="search-modal" role="dialog" aria-modal="true" aria-label="Search Xyloraq" tabIndex={-1}>
            <div className="search-modal-input-wrap">
              <Search size={18} />
              <input
                ref={searchInputRef}
                autoFocus
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search pages, projects, conversations, actions..."
                aria-label="Search pages, projects, conversations and actions"
              />
              <button type="button" className="search-close" onClick={() => setSearchOpen(false)} aria-label="Close search"><X size={17} /></button>
            </div>
            <div className="search-result-announcement" role="status" aria-live="polite" aria-atomic="true">{searchResultAnnouncement}</div>
            <div className="search-modal-result-list">
              {filteredSearchActions.length > 0 && (
                <div className="search-results-group">
                  <div className="search-modal-label">ACTIONS</div>
                  <div className="search-results">
                    {filteredSearchActions.map((action) => (
                      <button type="button" key={action.id} data-search-result="true" onClick={() => runSearchAction(action.id)}>
                        <span className="search-result-copy"><strong>{action.label}</strong><small>{action.detail}</small></span>
                        <span className="search-result-kind">{action.id === "stop-computer" ? "F12" : "Enter ↵"}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {filteredSearchPages.length > 0 && (
                <div className="search-results-group">
                  <div className="search-modal-label">PAGES</div>
                  <div className="search-results">
                    {filteredSearchPages.map(([page, label]) => (
                      <button type="button" key={page} data-search-result="true" onClick={() => navigate(page)}>
                        <span className="search-result-copy"><strong>{label}</strong></span>
                        <span className="search-result-kind">Page ↵</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {filteredSearchProjects.length > 0 && (
                <div className="search-results-group">
                  <div className="search-modal-label">PROJECTS</div>
                  <div className="search-results">
                    {filteredSearchProjects.map((project) => (
                      <button
                        type="button"
                        key={project.id}
                        data-search-result="true"
                        onClick={() => void openProject(project.id).catch((error) => showToast(`Could not open project: ${errorText(error)}`))}
                      >
                        <span className="search-result-copy"><strong>{project.name}</strong><small>{project.rootPath}</small></span>
                        <span className="search-result-kind">Project ↵</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {filteredSearchConversations.length > 0 && (
                <div className="search-results-group">
                  <div className="search-modal-label">CONVERSATIONS</div>
                  <div className="search-results">
                    {filteredSearchConversations.map((conversation) => (
                      <button
                        type="button"
                        key={conversation.id}
                        data-search-result="true"
                        onClick={() => void openConversation(conversation.id).catch((error) => showToast(`Could not open conversation: ${errorText(error)}`))}
                      >
                        <span className="search-result-copy">
                          <strong>{conversation.title}</strong>
                          <small>{conversation.preview?.trim() || `${conversation.messageCount} messages`}</small>
                        </span>
                        <span className="search-result-kind">Conversation ↵</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {normalizedSearchQuery && !filteredSearchActions.length && !filteredSearchPages.length && !filteredSearchProjects.length && !filteredSearchConversations.length && (
                <div className="search-no-results">No matching pages, projects, conversations or actions.</div>
              )}
            </div>
            <div className="search-modal-footer"><span>↑ ↓ Move · Home/End Jump · Enter Open / Run · Esc Close</span><span>Workspace palette · local only</span></div>
          </section>
        </div>
      )}

      {toast && (
        <div className="toast-message" role="status" key={toast.id}>
          <span className="toast-mark">i</span>
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} aria-label="Dismiss notification"><X size={15} /></button>
        </div>
      )}
    </div>
  );
}
