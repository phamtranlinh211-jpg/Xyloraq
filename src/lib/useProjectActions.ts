import { useCallback } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { ChatMessage, ConversationSummary, Page, ProjectRecord, WorkspaceFolder } from "./types";
import { invokeTyped } from "./tauriCommands";

interface UseProjectActionsOptions {
  activeRequestId: string | null;
  openConversation: (conversationId: string) => Promise<void>;
  refreshConversations: () => Promise<ConversationSummary[]>;
  refreshProjects: () => Promise<ProjectRecord[]>;
  setActiveRequestId: Dispatch<SetStateAction<string | null>>;
  setActiveProjectId: Dispatch<SetStateAction<string | null>>;
  setActiveConversationId: Dispatch<SetStateAction<string | null>>;
  setMessages: Dispatch<SetStateAction<ChatMessage[]>>;
  setActivePage: Dispatch<SetStateAction<Page>>;
  setSearchOpen: Dispatch<SetStateAction<boolean>>;
  showToast: (message: string) => void;
}

export function useProjectActions({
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
}: UseProjectActionsOptions) {
  const chooseProjectFolder = useCallback(async (): Promise<WorkspaceFolder | null> => {
    const { invoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) throw new Error("Folder selection requires the native desktop app.");
    return invokeTyped(invoke, "choose_project_folder", {});
  }, []);

  const createProject = useCallback(async (name: string, rootPath: string, instructions: string): Promise<ProjectRecord> => {
    const { invoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) throw new Error("Project creation requires the native desktop app.");
    const project = await invokeTyped(invoke, "create_project", { name, rootPath, instructions });
    await refreshProjects();
    showToast(`Project “${name}” was added. Project files remain in their original folder.`);
    return project;
  }, [refreshProjects, showToast]);

  const openProject = useCallback(async (projectId: string) => {
    const { invoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) throw new Error("Opening a project requires the native desktop app.");
    if (activeRequestId) {
      await invokeTyped(invoke, "cancel_provider_request", { requestId: activeRequestId }).catch(() => false);
      setActiveRequestId(null);
    }

    await invokeTyped(invoke, "mark_project_opened", { projectId });
    setActiveProjectId(projectId);
    const projectConversations = await invokeTyped(invoke, "list_conversations", { projectId });
    await refreshProjects();

    if (projectConversations.length) {
      await openConversation(projectConversations[0].id);
    } else {
      const conversation = await invokeTyped(invoke, "create_conversation", { projectId });
      setActiveConversationId(conversation.id);
      setMessages([]);
      await refreshConversations();
      setActivePage("chat");
      setSearchOpen(false);
    }
  }, [
    activeRequestId,
    openConversation,
    refreshConversations,
    refreshProjects,
    setActiveConversationId,
    setActivePage,
    setActiveProjectId,
    setActiveRequestId,
    setMessages,
    setSearchOpen,
  ]);

  const openProjectInTerminal = useCallback(async (projectId: string) => {
    await openProject(projectId);
    setActivePage("terminal");
  }, [openProject, setActivePage]);

  return { chooseProjectFolder, createProject, openProject, openProjectInTerminal };
}
