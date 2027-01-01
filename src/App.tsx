import { useEffect, useRef, useState, type CSSProperties } from "react";
import { invoke } from "@tauri-apps/api/core";
import { X } from "lucide-react";
import AppPageContent, { type AppPageContentProps } from "./components/AppPageContent";
import SearchPalette from "./components/SearchPalette";
import { buildSearchPaletteResults } from "./lib/searchPaletteModel";
import { useAppPreferences } from "./lib/useAppPreferences";
import { useSearchPalette } from "./lib/useSearchPalette";
import { useGlobalShortcuts } from "./lib/useGlobalShortcuts";
import { useDatabaseMaintenance } from "./lib/useDatabaseMaintenance";
import { useWindowActions } from "./lib/useWindowActions";
import { useAppNavigation } from "./lib/useAppNavigation";
import { useSearchPaletteActions } from "./lib/useSearchPaletteActions";
import { resolveInitialWorkspaceSelection, useWorkspacePersistence } from "./lib/useWorkspacePersistence";
import { useToast } from "./lib/useToast";
import { useProviderAccounts } from "./lib/useProviderAccounts";
import { useWorkspaceCollections } from "./lib/useWorkspaceCollections";
import { useProjectActions } from "./lib/useProjectActions";
import { useLibraryActions } from "./lib/useLibraryActions";
import { useChatStreaming } from "./lib/useChatStreaming";
import { addPromptAttachment, buildMessageWithPromptAttachments } from "./lib/promptAttachments";
import { useNativeRuntime } from "./lib/useNativeRuntime";
import { useConversationActions } from "./lib/useConversationActions";
import { errorText } from "./lib/errorText";
import { mapPersistedMessages } from "./lib/mapPersistedMessages";
import { invokeTyped, type UiDiagnosticAction } from "./lib/tauriCommands";
import Sidebar from "./components/Sidebar";
import TitleBar from "./components/TitleBar";
import type {
  AttachmentPreview,
  ChatMessage,
  NativeRuntimeInfo,
  Page,
  ProviderStatus,
  StorageStatus,
  WorkMode,
} from "./lib/types";

const pageLabels: Record<Page, string> = {
  chat: "New conversation",
  projects: "Projects",
  library: "Library",
  plugins: "Plugins",
  accounts: "Accounts",
  settings: "Settings",
  tasks: "Tasks",
};


export default function App() {
  const [activePage, setActivePage] = useState<Page>("chat");
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [settingsSectionTarget, setSettingsSectionTarget] = useState<"diagnostics" | "about" | null>(null);
  const profileMenuAnchorRef = useRef<HTMLDivElement>(null);
  const profileTriggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!profileMenuOpen) return;

    profileMenuAnchorRef.current
      ?.querySelector<HTMLButtonElement>('button[role="menuitem"]')
      ?.focus();

    function dismissProfileMenu(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (!profileMenuAnchorRef.current?.contains(target)) {
        setProfileMenuOpen(false);
      }
    }

    document.addEventListener("pointerdown", dismissProfileMenu);
    return () => document.removeEventListener("pointerdown", dismissProfileMenu);
  }, [profileMenuOpen]);
  const {
    sidebarCollapsed,
    setSidebarCollapsed,
    sidebarWidth,
    setSidebarWidth,
    themePreference,
    setThemePreference,
    motionPreference,
    setMotionPreference,
    dark,
  } = useAppPreferences();
  const [mode, setMode] = useState<WorkMode>("Ask");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [promptAttachments, setPromptAttachments] = useState<AttachmentPreview[]>([]);
  const [isImportingPromptFiles, setIsImportingPromptFiles] = useState(false);
  const promptImportLockRef = useRef(false);
  const { toast, showToast, clearToast } = useToast();
  const {
    providerAccounts,
    providerAccountsLoading,
    providerAccountsError,
    models,
    modelsLoadingByAccount,
    modelErrorsByAccount,
    selectedModel,
    setSelectedModel,
    refreshProviderModels,
    refreshProviderAccounts,
    saveProviderAccount,
    removeProviderAccount,
    setDefaultProviderAccount,
  } = useProviderAccounts({ onToast: showToast });
  const {
    projects,
    setProjects,
    conversations,
    setConversations,
    archivedConversations,
    setArchivedConversations,
    attachments,
    setAttachments,
    refreshConversations,
    refreshArchivedConversations,
    refreshProjects,
    refreshAttachments,
  } = useWorkspaceCollections();
  const {
    searchOpen,
    setSearchOpen,
    searchQuery,
    setSearchQuery,
    searchDialogRef,
    searchInputRef,
    openSearch,
    closeSearch,
  } = useSearchPalette();
  const [runtimeInfo, setRuntimeInfo] = useState<NativeRuntimeInfo | null>(null);
  const [providerStatus, setProviderStatus] = useState<ProviderStatus | null>(null);
  const [storageStatus, setStorageStatus] = useState<StorageStatus | null>(null);
  const [workspaceLoadStatus, setWorkspaceLoadStatus] = useState<"loading" | "ready" | "unavailable" | "error">("loading");
  const [workspaceLoadError, setWorkspaceLoadError] = useState<string | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [workspaceRestoreComplete, setWorkspaceRestoreComplete] = useState(false);
  useWorkspacePersistence({ activeProjectId, activeConversationId, restoreComplete: workspaceRestoreComplete });
  const {
    activeRequestId,
    setActiveRequestId,
    sendMessage,
    stopMessage,
  } = useChatStreaming({
    activeConversationId,
    activeProjectId,
    messages,
    models,
    providerAccounts,
    nativeRuntimeReady: runtimeInfo?.nativeRuntime === true,
    storageReady: storageStatus?.ready === true,
    refreshConversations,
    setActiveConversationId,
    setMessages,
    onToast: showToast,
    onMessageAccepted: () => setPromptAttachments([]),
  });
  const { openConversation, startNewChat } = useConversationActions({
    activeRequestId,
    activeProjectId,
    storageReady: storageStatus?.ready === true,
    refreshConversations,
    setActiveConversationId,
    setActiveProjectId,
    setMessages,
    setActivePage,
    setActiveRequestId,
    setMode,
    setSearchOpen,
    onToast: showToast,
  });
  const {
    backupDatabase,
    checkDatabaseIntegrity,
    verifyDatabaseBackup,
    stageDatabaseRestore,
    cancelDatabaseRestore,
  } = useDatabaseMaintenance();



  const { chooseProjectFolder, createProject, openProject } = useProjectActions({
    activeRequestId,
    openConversation,
    refreshConversations,
    refreshProjects,
    setActiveRequestId,
    setActiveProjectId,
    setActiveConversationId,
    setMessages,
    setActivePage,
    setSearchOpen,
    showToast,
  });
  const { importLibraryFiles, removeLibraryAttachment } = useLibraryActions({
    refreshAttachments,
    onToast: showToast,
  });

  async function retryWorkspaceCollections() {
    setWorkspaceLoadStatus("loading");
    setWorkspaceLoadError(null);
    try {
      const info = await invokeTyped(invoke, "get_runtime_info", {});
      if (!info.nativeRuntime) throw new Error("Workspace data requires the native Xyloraq desktop app.");
      const storage = await invokeTyped(invoke, "get_storage_status", {});
      if (!storage.ready) throw new Error("Local database is not ready.");
      setRuntimeInfo(info);
      setStorageStatus(storage);

      const recovery = await invokeTyped(invoke, "recover_agent_runtime", {});
      if (
        recovery.interruptedTasks > 0
        || recovery.interruptedSteps > 0
        || recovery.unknownToolOutcomes > 0
        || recovery.unstartedActionsCancelled > 0
        || recovery.pendingApprovalsCancelled > 0
      ) {
        showToast(`Agent recovery: ${recovery.interruptedTasks} interrupted tasks, ${recovery.unknownToolOutcomes} uncertain outcomes, ${recovery.unstartedActionsCancelled} unclaimed actions cancelled, ${recovery.pendingApprovalsCancelled} pending approvals cancelled. Review before continuing.`);
      }

      const [projectList, conversationList, archivedConversationList, attachmentList] = await Promise.all([
        refreshProjects(),
        refreshConversations(),
        refreshArchivedConversations(),
        refreshAttachments(),
      ]);
      setProjects(projectList);
      setConversations(conversationList);
      setArchivedConversations(archivedConversationList);
      setAttachments(attachmentList);

      const { initialConversation, savedProject } = resolveInitialWorkspaceSelection(projectList, conversationList);
      if (initialConversation) {
        const conversation = await invokeTyped(invoke, "load_conversation", { conversationId: initialConversation.id });
        setActiveConversationId(conversation.conversation.id);
        setActiveProjectId(conversation.conversation.projectId);
        setMessages(mapPersistedMessages(conversation));
        for (const message of conversation.messages.filter((item) => item.status === "streaming")) {
          await invokeTyped(invoke, "update_message", {
            messageId: message.id,
            content: message.content,
            status: "error",
            errorMessage: "Xyloraq was closed before this response finished. The saved partial output is preserved.",
          }).catch(() => undefined);
        }
      } else {
        setActiveConversationId(null);
        setActiveProjectId(savedProject?.id ?? null);
        setMessages([]);
      }
      setWorkspaceRestoreComplete(true);
      setWorkspaceLoadStatus("ready");
    } catch (error) {
      const message = errorText(error);
      setWorkspaceLoadError(message);
      setWorkspaceLoadStatus("error");
      showToast(`Workspace lists could not be refreshed: ${message}`);
    }
  }

  useNativeRuntime({
    refreshProviderAccounts,
    setRuntimeInfo,
    setProviderStatus,
    setStorageStatus,
    setWorkspaceLoadStatus,
    setWorkspaceLoadError,
    setProjects,
    setConversations,
    setArchivedConversations,
    setAttachments,
    setActiveConversationId,
    setActiveProjectId,
    setMessages,
    setWorkspaceRestoreComplete,
    onToast: showToast,
  });



  const { navigate, returnToPersonalWorkspace } = useAppNavigation({
    setActivePage,
    setActiveProjectId,
    setActiveConversationId,
    setMessages,
    setSearchOpen,
  });
  const recordUiEvent = (action: UiDiagnosticAction) => {
    if (runtimeInfo?.nativeRuntime !== true) return;
    void invokeTyped(invoke, "record_ui_event", { action }).catch(() => undefined);
  };
  const handleNavigate = (page: Page) => {
    recordUiEvent("navigate");
    navigate(page);
  };

  const handleOpenSettingsSection = (section: "diagnostics" | "about") => {
    setSettingsSectionTarget(section);
    handleNavigate("settings");
  };

  useEffect(() => {
    if (activePage !== "settings" || !settingsSectionTarget) return;
    const targetId = settingsSectionTarget === "diagnostics" ? "settings-diagnostics" : "settings-about";
    const target = document.getElementById(targetId);
    if (!target) return;
    const reduceMotion = motionPreference === "reduced"
      || (motionPreference !== "full" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    target.focus({ preventScroll: true });
    target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    setSettingsSectionTarget(null);
  }, [activePage, settingsSectionTarget, motionPreference]);
  const handleOpenSearch = () => {
    recordUiEvent("search_open");
    openSearch();
  };
  const handleStartNewChat = () => {
    recordUiEvent("new_chat");
    return startNewChat();
  };

  const refreshConversationLists = async () => {
    await Promise.all([refreshConversations(), refreshArchivedConversations()]);
  };

  const handleRenameConversation = async (conversationId: string, title: string) => {
    try {
      await invokeTyped(invoke, "rename_conversation", { conversationId, title });
      await refreshConversationLists();
      showToast("Conversation renamed.");
    } catch (error) {
      showToast(`Could not rename conversation: ${errorText(error)}`);
    }
  };

  const handleTogglePinConversation = async (conversationId: string, pinned: boolean) => {
    try {
      await invokeTyped(invoke, "set_conversation_pinned", { conversationId, pinned });
      await refreshConversationLists();
      showToast(pinned ? "Conversation pinned." : "Conversation unpinned.");
    } catch (error) {
      showToast(`Could not update pin: ${errorText(error)}`);
    }
  };

  const handleArchiveConversation = async (conversationId: string, archived: boolean) => {
    try {
      await invokeTyped(invoke, "set_conversation_archived", { conversationId, archived });
      await refreshConversationLists();
      showToast(archived ? "Conversation archived." : "Conversation restored.");
    } catch (error) {
      showToast(`Could not ${archived ? "archive" : "restore"} conversation: ${errorText(error)}`);
    }
  };

  const handleToggleConversationLock = async (conversationId: string, locked: boolean) => {
    try {
      await invokeTyped(invoke, "set_conversation_locked", { conversationId, locked });
      await refreshConversationLists();
      showToast(locked
        ? "Conversation locked read-only. This does not encrypt or password-protect its contents."
        : "Conversation unlocked.");
    } catch (error) {
      showToast(`Could not ${locked ? "lock" : "unlock"} conversation: ${errorText(error)}`);
    }
  };

  const handleMoveConversation = async (conversationId: string, projectId: string | null) => {
    try {
      if (activeRequestId && activeConversationId === conversationId) {
        throw new Error("Stop the active response before moving this conversation.");
      }
      await invokeTyped(invoke, "move_conversation_to_project", { conversationId, projectId });
      await refreshConversationLists();
      if (activeConversationId === conversationId) await openConversation(conversationId);
      const destination = projects.find((project) => project.id === projectId)?.name ?? "Personal workspace";
      showToast(`Conversation moved to ${destination}.`);
    } catch (error) {
      showToast(`Could not move conversation: ${errorText(error)}`);
    }
  };

  const handleShareConversation = async (conversationId: string) => {
    try {
      const exportedPath = await invokeTyped(invoke, "export_conversation_markdown", { conversationId });
      if (exportedPath) showToast(`Conversation exported to ${exportedPath}`);
    } catch (error) {
      showToast(`Could not export conversation: ${errorText(error)}`);
    }
  };

  const handleDeleteConversation = async (conversationId: string) => {
    try {
      if (activeRequestId && activeConversationId === conversationId) {
        throw new Error("Stop the active response before deleting this conversation.");
      }
      await invokeTyped(invoke, "delete_conversation", { conversationId });
      await refreshConversationLists();
      if (activeConversationId === conversationId) await startNewChat();
      showToast("Conversation deleted.");
    } catch (error) {
      showToast(`Could not delete conversation: ${errorText(error)}`);
    }
  };
  const handleAgentSend = async (goal: string, modelKey = selectedModel, workspaceScopeId: string | null = null): Promise<string | null> => {
    if (runtimeInfo?.nativeRuntime !== true || storageStatus?.ready !== true) {
      showToast("Agent execution requires the native desktop runtime and ready local storage.");
      return null;
    }
    if (!activeProjectId) {
      showToast("Create or select a project before using Agent. Agent tools are scoped to a project.");
      return null;
    }
    const model = models.find((item) => item.key === modelKey);
    if (!model) {
      showToast("Select a connected model before using Agent.");
      return null;
    }
    let taskId: string | null = null;
    try {
      let conversationId = activeConversationId;
      if (!conversationId) {
        const conversation = await invokeTyped(invoke, "create_conversation", { projectId: activeProjectId });
        conversationId = conversation.id;
        setActiveConversationId(conversationId);
      }
      const task = await invokeTyped(invoke, "create_agent_task", {
        projectId: activeProjectId,
        conversationId,
        title: goal.trim().slice(0, 160),
        goal: goal.trim(),
        mode: "agent",
        workspaceScopeId,
      });
      taskId = task.id;
      const selectedProjectRoot = projects.find((project) => project.id === activeProjectId)?.rootPath ?? null;
      if (selectedProjectRoot && !workspaceScopeId) {
        const isGitRepository = await invokeTyped(invoke, "git_worktree_is_repository", {
          repositoryPath: selectedProjectRoot,
        });
        if (isGitRepository) {
          const worktree = await invokeTyped(invoke, "git_worktree_create", {
            repositoryPath: selectedProjectRoot,
            taskId: task.id,
          });
          try {
            await invokeTyped(invoke, "bind_agent_task_to_git_worktree", {
              taskId: task.id,
              worktreePath: worktree.path,
            });
          } catch (bindingError) {
            // No Agent tool has run yet. Remove only the clean worktree created
            // in this request; if cleanup cannot be verified, preserve it.
            await invokeTyped(invoke, "git_worktree_remove", {
              repositoryPath: selectedProjectRoot,
              taskId: task.id,
              force: false,
            }).catch(() => undefined);
            throw bindingError;
          }
          showToast(`Agent isolated in ${worktree.branch}; its file operations will use the task-owned worktree.`);
        }
      }
      const messageId = `agent-task-${task.id}`;
      const createdAt = Date.now();
      await invokeTyped(invoke, "save_message", {
        input: {
          id: messageId,
          conversationId,
          role: "user",
          content: goal.trim(),
          status: "complete",
          model: modelKey,
          createdAt,
        },
      });
      setMessages((current) => [...current, {
        id: messageId, role: "user", content: goal.trim(), createdAt, status: "complete",
      }]);
      const conversationList = await refreshConversations();
      setConversations(conversationList);
      try {
        const desktop = await invokeTyped(invoke, "computer_get_status", {});
        if (desktop.supported && desktop.stopped) {
          showToast("Desktop control was emergency-stopped. Agent will continue without desktop tools.");
        } else if (desktop.supported && !desktop.enabled) {
          await invokeTyped(invoke, "computer_set_enabled", {
            enabled: true,
            expectedGeneration: desktop.generation,
          });
        }
        await invokeTyped(invoke, "generate_agent_plan", {
          taskId, provider: model.provider, accountId: model.accountId, model: model.id,
        });
        const run = await invokeTyped(invoke, "start_agent_run", {
          taskId,
          provider: model.provider,
          accountId: model.accountId,
          model: model.id,
          maxActions: 10000,
          maxDurationMs: 0,
          maxTokens: 0,
          maxCostMicrousd: 0,
          promptPricePerToken: model.promptPrice ?? null,
          completionPricePerToken: model.completionPrice ?? null,
        });
        showToast(`Agent started · ${run.maxActions} action limit. Activity will appear in this conversation.`);
      } catch (error) {
        showToast("The task was saved, but Agent could not start its plan/run: " + errorText(error));
      }
      return taskId;
    } catch (error) {
      showToast((taskId ? "The Agent task was created, but " : "Could not create Agent task: ") + errorText(error));
      return taskId;
    }
  };
  const handleSendMessage = async (message: string, modelKey: string, workspaceScopeId: string | null = null): Promise<boolean> => {
    recordUiEvent("chat_submit");
    const outboundMessage = buildMessageWithPromptAttachments(message, promptAttachments);
    const model = models.find((item) => item.key === modelKey);
    if (!model) {
      showToast("The selected model is no longer available. Refresh its provider catalog and try again.");
      return false;
    }

    const recentContext = messages.slice(-8).map((item) =>
      `${item.role.toUpperCase()}: ${item.content.slice(0, 1_200)}`
    ).join("\n\n");
    const routingContext = [
      recentContext ? "RECENT CONVERSATION:\n" + recentContext : "",
      "CURRENT USER REQUEST:\n" + message,
    ].filter(Boolean).join("\n\n");

    try {
      const route = await invokeTyped(invoke, "route_chat_intent", {
        provider: model.provider,
        accountId: model.accountId,
        model: model.id,
        message: routingContext,
      });
      if (route === "execute") {
        const taskId = await handleAgentSend(outboundMessage, modelKey, workspaceScopeId);
        return taskId !== null;
      }
      if (route !== "conversation") {
        throw new Error("The intent router returned an unsupported route.");
      }
      return await sendMessage(outboundMessage, modelKey);
    } catch (error) {
      showToast("Could not route this Chat request safely: " + errorText(error));
      return false;
    }
  };
  const handleAddLibraryFileToPrompt = async (attachmentId: string) => {
    if (runtimeInfo?.nativeRuntime !== true) {
      throw new Error("Adding local file context requires the native desktop app.");
    }
    const attachment = await invokeTyped(invoke, "read_attachment_preview", { attachmentId });
    const result = addPromptAttachment(promptAttachments, attachment);
    if (result.error) throw new Error(result.error);
    if (result.attachments === promptAttachments) {
      showToast(attachment.displayName + " is already in the composer.");
      return;
    }
    setPromptAttachments(result.attachments);
    handleNavigate("chat");
    showToast(attachment.displayName + " added. Its contents will only be sent when you submit a message.");
  };
  const handleImportFilesToPrompt = async () => {
    if (runtimeInfo?.nativeRuntime !== true) {
      showToast("Local file selection requires the native desktop app.");
      return;
    }
    if (promptImportLockRef.current) return;

    promptImportLockRef.current = true;
    setIsImportingPromptFiles(true);
    try {
      const imported = await importLibraryFiles({ showToast: false });
      if (!imported.length) return;

      let staged = promptAttachments;
      const rejected: string[] = [];
      for (const file of imported) {
        if (staged.length >= 3) {
          rejected.push(file.displayName + " (maximum 3 files per prompt)");
          continue;
        }
        try {
          const preview = await invokeTyped(invoke, "read_attachment_preview", { attachmentId: file.id });
          const result = addPromptAttachment(staged, preview);
          if (result.error) {
            rejected.push(file.displayName + " (" + result.error + ")");
            continue;
          }
          staged = result.attachments;
        } catch (error) {
          rejected.push(file.displayName + " (" + errorText(error) + ")");
        }
      }

      const addedCount = staged.length - promptAttachments.length;
      if (addedCount > 0) setPromptAttachments(staged);
      if (addedCount > 0 || rejected.length > 0) {
        const parts: string[] = [];
        if (addedCount > 0) parts.push(addedCount + " file(s) ready in the composer. Content is sent only after Send.");
        if (rejected.length > 0) {
          const preview = rejected.slice(0, 2).join("; ");
          const remainder = rejected.length > 2 ? " +" + (rejected.length - 2) + " more" : "";
          parts.push("Not attached: " + preview + remainder + ". References remain in Library.");
        }
        showToast(parts.join(" "));
      }
    } catch (error) {
      showToast("Could not import local files: " + errorText(error));
    } finally {
      promptImportLockRef.current = false;
      setIsImportingPromptFiles(false);
    }
  };
  const handleRemovePromptAttachment = (attachmentId: string) => {
    setPromptAttachments((current) => current.filter((item) => item.attachmentId !== attachmentId));
  };
  const handleRetryMessage = (message: string, assistantMessageId: string) => {
    if (!selectedModel) {
      showToast("Choose a connected model before retrying this response.");
      return Promise.resolve(false);
    }
    recordUiEvent("chat_submit");
    return sendMessage(message, selectedModel, assistantMessageId);
  };
  const handleStopMessage = async () => {
    recordUiEvent("stop_generation");
    const errors: string[] = [];
    if (activeConversationId) {
      try {
        const tasks = await invokeTyped(invoke, "list_agent_tasks", {});
        const activeStatuses = new Set(["queued", "planning", "ready", "running", "paused", "awaiting_approval"]);
        const activeTasks = tasks.filter((task) =>
          task.conversationId === activeConversationId && activeStatuses.has(task.status)
        );
        for (const task of activeTasks) {
          try {
            await invokeTyped(invoke, "update_agent_task_action", { taskId: task.id, action: "cancel" });
          } catch (error) {
            errors.push(task.title + ": " + errorText(error));
          }
        }
      } catch (error) {
        errors.push("Could not load Agent tasks: " + errorText(error));
      }
    }
    await stopMessage();
    if (errors.length) showToast("Some Agent work could not be stopped: " + errors.join(" · "));
  };
  const { handleWindowAction } = useWindowActions({ onToast: showToast });

  useGlobalShortcuts({
    openSearch: handleOpenSearch,
    startNewChat: handleStartNewChat,
    nativeRuntimeReady: runtimeInfo?.nativeRuntime === true,
    onToast: showToast,
  });

  const pageEntries = Object.entries(pageLabels) as [Page, string][];
  const { searchActions, runSearchAction } = useSearchPaletteActions({
    activeRequestId,
    activeProjectId,
    activeConversationId,
    sidebarCollapsed,
    startNewChat: handleStartNewChat,
    setSidebarCollapsed,
    stopMessage: handleStopMessage,
    returnToPersonalWorkspace,
    navigate: handleNavigate,
    importLibraryFiles: async () => { await importLibraryFiles(); },
    setThemePreference,
    setMotionPreference,
    closeSearch,
    onToast: showToast,
  });
  const {
    normalizedSearchQuery,
    filteredSearchPages,
    filteredSearchProjects,
    filteredSearchConversations,
    filteredSearchActions,
    searchResultAnnouncement,
  } = buildSearchPaletteResults({
    query: searchQuery,
    pageEntries,
    projects,
    conversations,
    actions: searchActions,
  });
  const activeConversation = conversations.find((item) => item.id === activeConversationId)
    ?? archivedConversations.find((item) => item.id === activeConversationId)
    ?? null;
  const activeConversationTitle = activeConversation?.title ?? "New conversation";
  const conversationReadOnly = activeConversation?.lockedAt != null || activeConversation?.archivedAt != null;
  const conversationReadOnlyReason = activeConversation?.archivedAt != null
    ? "This conversation is archived. Restore it from Archived to continue."
    : activeConversation?.lockedAt != null
      ? "This conversation is locked read-only. Unlock it from the sidebar menu to continue."
      : null;
  const activeProjectName = projects.find((item) => item.id === activeProjectId)?.name ?? null;

  const chatPageProps: AppPageContentProps["chat"] = {
    messages,
    conversationTitle: activeConversationTitle,
    conversationReadOnly,
    readOnlyReason: conversationReadOnlyReason,
    projectName: activeProjectName,
    projectRootPath: projects.find((item) => item.id === activeProjectId)?.rootPath ?? null,
    mode,
    motionPreference,
    onModeChange: setMode,
    onSend: handleSendMessage,
    promptAttachments,
    isImportingAttachments: isImportingPromptFiles,
    onRemovePromptAttachment: handleRemovePromptAttachment,
    onRetry: handleRetryMessage,
    onAttach: handleImportFilesToPrompt,
    libraryAttachments: attachments,
    onAddLibraryFileToPrompt: handleAddLibraryFileToPrompt,
    onNavigate: handleNavigate,
    onToast: showToast,
    runtimeReady: runtimeInfo?.nativeRuntime === true,
    models,
    selectedModel,
    onModelChange: setSelectedModel,
    isStreaming: activeRequestId !== null,
    onStop: handleStopMessage,
    agent: { projectId: activeProjectId, conversationId: activeConversationId, runtimeReady: runtimeInfo?.nativeRuntime === true && storageStatus?.ready === true, disabled: conversationReadOnly },
    onAgentSend: (goal, workspaceScopeId) => handleAgentSend(goal, selectedModel, workspaceScopeId ?? null),
  };
  const tasksPageProps: AppPageContentProps["tasks"] = {
    projects,
    models,
    selectedModel,
    runtimeReady: runtimeInfo?.nativeRuntime === true && storageStatus?.ready === true,
    onToast: showToast,
  };
  const secondaryPageProps: AppPageContentProps["secondary"] = {
    runtimeReady: runtimeInfo?.nativeRuntime === true,
    activeProjectId,
    onToast: showToast,
    providerAccounts,
    providerAccountsLoading,
    providerAccountsError,
    onRetryProviderAccounts: refreshProviderAccounts,
    models,
    providerModelsLoading: modelsLoadingByAccount,
    providerCatalogErrors: modelErrorsByAccount,
    onSaveProviderAccount: saveProviderAccount,
    onRefreshProviderAccount: refreshProviderModels,
    onRemoveProviderAccount: removeProviderAccount,
    onSetDefaultProviderAccount: setDefaultProviderAccount,
    projectsPage: {
      projects,
      loadStatus: workspaceLoadStatus,
      loadError: workspaceLoadError,
      onRetryLoad: retryWorkspaceCollections,
      runtimeReady: runtimeInfo?.nativeRuntime === true,
      onToast: showToast,
      onChooseProjectFolder: chooseProjectFolder,
      onCreateProject: createProject,
      onSelectProject: openProject,
    },
    libraryPage: {
      runtimeReady: runtimeInfo?.nativeRuntime === true,
      onPreviewAttachment: async (attachmentId: string): Promise<AttachmentPreview> => {
        if (runtimeInfo?.nativeRuntime !== true) throw new Error("Local text preview requires the native desktop app.");
        return invokeTyped(invoke, "read_attachment_preview", { attachmentId });
      },
      onOpenAttachment: async (attachmentId: string): Promise<void> => {
        if (runtimeInfo?.nativeRuntime !== true) throw new Error("Opening files requires the native desktop app.");
        return invokeTyped(invoke, "open_attachment", { attachmentId });
      },
      onRevealAttachment: async (attachmentId: string): Promise<void> => {
        if (runtimeInfo?.nativeRuntime !== true) throw new Error("Revealing files requires the native desktop app.");
        return invokeTyped(invoke, "reveal_attachment", { attachmentId });
      },
      onAddToPrompt: handleAddLibraryFileToPrompt,
      attachments,
      loadStatus: workspaceLoadStatus,
      loadError: workspaceLoadError,
      onRetryLoad: retryWorkspaceCollections,
      onToast: showToast,
      onImportFiles: async () => { await importLibraryFiles(); },
      onRemoveAttachment: removeLibraryAttachment,
    },
    settingsPage: {
      dark,
      runtimeReady: runtimeInfo?.nativeRuntime === true,
      updaterConfigured: runtimeInfo?.updaterConfigured === true,
      appVersion: runtimeInfo?.appVersion ?? "1.0.0",
      themePreference,
      onThemePreferenceChange: setThemePreference,
      motionPreference,
      onMotionPreferenceChange: setMotionPreference,
      providerStatus,
      storageStatus,
      onToast: showToast,
      onBackupDatabase: backupDatabase,
      onCheckDatabaseIntegrity: checkDatabaseIntegrity,
      onVerifyDatabaseBackup: verifyDatabaseBackup,
      onStageDatabaseRestore: stageDatabaseRestore,
      onCancelDatabaseRestore: cancelDatabaseRestore,
    },
  };

  return (
    <div className="app-shell" style={{ "--sidebar-expanded-width": `${sidebarWidth}px` } as CSSProperties}>
      <TitleBar
        sidebarCollapsed={sidebarCollapsed}
        versionLabel={runtimeInfo?.appVersion ?? "1.0.0"}
        onToggleSidebar={() => setSidebarCollapsed((value) => !value)}
        onSearch={handleOpenSearch}
        onNotify={() => showToast("Notifications are not available in this release.")}
        onWindowAction={handleWindowAction}
      />

      <div className="app-body">
        <Sidebar
          activePage={activePage}
          collapsed={sidebarCollapsed}
          expandedWidth={sidebarWidth}
          onExpandedWidthChange={setSidebarWidth}
          onNavigate={handleNavigate}
          onNewChat={() => void handleStartNewChat()}
          onSelectConversation={(conversationId) => void openConversation(conversationId).catch((error) => showToast(`Could not open conversation: ${errorText(error)}`))}
          onSelectProject={(projectId) => void openProject(projectId).catch((error) => showToast(`Could not open project: ${errorText(error)}`))}
          onClearProject={returnToPersonalWorkspace}
          activeConversationId={activeConversationId}
          activeProjectId={activeProjectId}
          conversations={conversations}
          archivedConversations={archivedConversations}
          onRenameConversation={handleRenameConversation}
          onTogglePinConversation={handleTogglePinConversation}
          onArchiveConversation={handleArchiveConversation}
          onToggleConversationLock={handleToggleConversationLock}
          onMoveConversation={handleMoveConversation}
          onShareConversation={handleShareConversation}
          onDeleteConversation={handleDeleteConversation}
          projects={projects}
          profileMenuOpen={profileMenuOpen}
          profileMenuAnchorRef={profileMenuAnchorRef}
          profileTriggerRef={profileTriggerRef}
          runtimeReady={runtimeInfo?.nativeRuntime === true}
          configuredProviderAccountCount={providerAccounts.filter((account) => account.credentialConfigured).length}
          availableModelCount={models.length}
          onToggleProfileMenu={() => setProfileMenuOpen((open) => !open)}
          onCloseProfileMenu={() => setProfileMenuOpen(false)}
          onOpenSettingsSection={handleOpenSettingsSection}
          onQuit={() => void handleWindowAction("close")}
        />

        <AppPageContent
          activePage={activePage}
          chat={chatPageProps}
          tasks={tasksPageProps}
          secondary={secondaryPageProps}
        />
      </div>

      <SearchPalette
        open={searchOpen}
        query={searchQuery}
        announcement={searchResultAnnouncement}
        hasQuery={Boolean(normalizedSearchQuery)}
        dialogRef={searchDialogRef}
        inputRef={searchInputRef}
        actions={filteredSearchActions}
        pages={filteredSearchPages}
        projects={filteredSearchProjects}
        conversations={filteredSearchConversations}
        onQueryChange={setSearchQuery}
        onClose={closeSearch}
        onRunAction={runSearchAction}
        onNavigate={handleNavigate}
        onOpenProject={(projectId) => void openProject(projectId).catch((error) => showToast(`Could not open project: ${errorText(error)}`))}
        onOpenConversation={(conversationId) => void openConversation(conversationId).catch((error) => showToast(`Could not open conversation: ${errorText(error)}`))}
      />

      {toast && (
        <div className="toast-message" role="status" key={toast.id}>
          <span className="toast-mark">i</span>
          <span>{toast.text}</span>
          <button type="button" onClick={clearToast} aria-label="Dismiss notification"><X size={15} /></button>
        </div>
      )}
    </div>
  );
}
