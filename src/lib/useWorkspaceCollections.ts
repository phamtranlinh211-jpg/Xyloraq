import { useCallback, useState } from "react";
import type { AttachmentRecord, ConversationSummary, ProjectRecord } from "./types";
import { invokeTyped } from "./tauriCommands";

export function useWorkspaceCollections() {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [archivedConversations, setArchivedConversations] = useState<ConversationSummary[]>([]);
  const [attachments, setAttachments] = useState<AttachmentRecord[]>([]);

  const refreshConversations = useCallback(async () => {
    const { invoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) return [] as ConversationSummary[];
    const list = await invokeTyped(invoke, "list_conversations", { projectId: null });
    setConversations(list);
    return list;
  }, []);

  const refreshArchivedConversations = useCallback(async () => {
    const { invoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) return [] as ConversationSummary[];
    const list = await invokeTyped(invoke, "list_archived_conversations", { projectId: null });
    setArchivedConversations(list);
    return list;
  }, []);

  const refreshProjects = useCallback(async () => {
    const { invoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) return [] as ProjectRecord[];
    const list = await invokeTyped(invoke, "list_projects", {});
    setProjects(list);
    return list;
  }, []);

  const refreshAttachments = useCallback(async () => {
    const { invoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) return [] as AttachmentRecord[];
    const list = await invokeTyped(invoke, "list_attachments", {});
    setAttachments(list);
    return list;
  }, []);

  return {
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
  };
}
