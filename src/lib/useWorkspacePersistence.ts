import { useEffect } from "react";
import type { ConversationSummary, ProjectRecord } from "./types";

const LAST_PROJECT_STORAGE_KEY = "xyloraq.last-project-id";
const LAST_CONVERSATION_STORAGE_KEY = "xyloraq.last-conversation-id";

export interface InitialWorkspaceSelection {
  initialConversation: ConversationSummary | undefined;
  savedProject: ProjectRecord | undefined;
}

export function resolveInitialWorkspaceSelection(
  projectList: ProjectRecord[],
  conversationList: ConversationSummary[],
): InitialWorkspaceSelection {
  let preferredConversationId: string | null = null;
  let preferredProjectId: string | null = null;
  try {
    preferredConversationId = window.localStorage.getItem(LAST_CONVERSATION_STORAGE_KEY)?.trim() || null;
    preferredProjectId = window.localStorage.getItem(LAST_PROJECT_STORAGE_KEY)?.trim() || null;
  } catch {
    // Startup still falls back to the newest available conversation when storage is unavailable.
  }

  const savedConversation = preferredConversationId
    ? conversationList.find((conversation) => conversation.id === preferredConversationId)
    : undefined;
  const savedProjectConversation = !savedConversation && preferredProjectId
    ? conversationList.find((conversation) => conversation.projectId === preferredProjectId)
    : undefined;
  const initialConversation = savedConversation ?? savedProjectConversation ?? conversationList[0];
  const savedProject = preferredProjectId
    ? projectList.find((project) => project.id === preferredProjectId)
    : undefined;

  return { initialConversation, savedProject };
}

interface WorkspacePersistenceOptions {
  activeProjectId: string | null;
  activeConversationId: string | null;
  restoreComplete: boolean;
}

export function useWorkspacePersistence({
  activeProjectId,
  activeConversationId,
  restoreComplete,
}: WorkspacePersistenceOptions): void {
  useEffect(() => {
    if (!restoreComplete) return;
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
  }, [restoreComplete, activeProjectId, activeConversationId]);
}
