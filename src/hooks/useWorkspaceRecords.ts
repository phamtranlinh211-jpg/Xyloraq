import { useCallback, useState } from "react";
import type {
  AttachmentRecord,
  ConversationSummary,
  ProjectRecord,
} from "../lib/types";

interface UseWorkspaceRecordsOptions {
  showToast: (message: string) => void;
}

export function useWorkspaceRecords({ showToast }: UseWorkspaceRecordsOptions) {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [attachments, setAttachments] = useState<AttachmentRecord[]>([]);
  const [workspaceRestoreComplete, setWorkspaceRestoreComplete] = useState(false);
  const [workspaceLoadError, setWorkspaceLoadError] = useState<string | null>(null);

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

  const replaceWorkspaceRecords = useCallback((
    nextProjects: ProjectRecord[],
    nextConversations: ConversationSummary[],
    nextAttachments: AttachmentRecord[],
  ) => {
    setProjects(nextProjects);
    setConversations(nextConversations);
    setAttachments(nextAttachments);
  }, []);

  const completeWorkspaceRestore = useCallback(() => {
    setWorkspaceLoadError(null);
    setWorkspaceRestoreComplete(true);
  }, []);

  const reportWorkspaceLoadError = useCallback((message: string) => {
    setWorkspaceLoadError(message);
  }, []);

  const retryWorkspaceLoad = useCallback(() => {
    void Promise.all([refreshProjects(), refreshConversations(), refreshAttachments()])
      .then(() => {
        completeWorkspaceRestore();
        showToast("Local workspace records refreshed.");
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        setWorkspaceLoadError(message);
        showToast("Workspace refresh failed: " + message);
      });
  }, [completeWorkspaceRestore, refreshProjects, refreshConversations, refreshAttachments, showToast]);

  return {
    projects,
    conversations,
    attachments,
    workspaceRestoreComplete,
    workspaceLoadError,
    refreshConversations,
    refreshProjects,
    refreshAttachments,
    retryWorkspaceLoad,
    replaceWorkspaceRecords,
    completeWorkspaceRestore,
    reportWorkspaceLoadError,
  };
}
