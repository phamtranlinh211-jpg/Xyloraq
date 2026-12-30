import { useEffect } from "react";
import type { Dispatch, SetStateAction } from "react";
import { resolveInitialWorkspaceSelection } from "./useWorkspacePersistence";
import { errorText } from "./errorText";
import { mapPersistedMessages } from "./mapPersistedMessages";
import { invokeTyped } from "./tauriCommands";
import type {
  AttachmentRecord,
  ConversationSummary,
  NativeRuntimeInfo,
  ProjectRecord,
  ProviderStatus,
  StorageStatus,
  ChatMessage,
} from "./types";

interface UseNativeRuntimeOptions {
  refreshProviderAccounts: () => Promise<unknown>;
  setRuntimeInfo: Dispatch<SetStateAction<NativeRuntimeInfo | null>>;
  setProviderStatus: Dispatch<SetStateAction<ProviderStatus | null>>;
  setStorageStatus: Dispatch<SetStateAction<StorageStatus | null>>;
  setWorkspaceLoadStatus: Dispatch<SetStateAction<"loading" | "ready" | "unavailable" | "error">>;
  setWorkspaceLoadError: Dispatch<SetStateAction<string | null>>;
  setProjects: Dispatch<SetStateAction<ProjectRecord[]>>;
  setConversations: Dispatch<SetStateAction<ConversationSummary[]>>;
  setArchivedConversations: Dispatch<SetStateAction<ConversationSummary[]>>;
  setAttachments: Dispatch<SetStateAction<AttachmentRecord[]>>;
  setActiveConversationId: Dispatch<SetStateAction<string | null>>;
  setActiveProjectId: Dispatch<SetStateAction<string | null>>;
  setMessages: Dispatch<SetStateAction<ChatMessage[]>>;
  setWorkspaceRestoreComplete: Dispatch<SetStateAction<boolean>>;
  onToast: (message: string) => void;
}

export function useNativeRuntime({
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
  onToast,
}: UseNativeRuntimeOptions): void {
  useEffect(() => {
    let active = true;

    async function initializeNativeRuntime() {
      let invoke: typeof import("@tauri-apps/api/core").invoke;
      try {
        const core = await import("@tauri-apps/api/core");
        if (!core.isTauri()) {
          setWorkspaceLoadStatus("unavailable");
          setWorkspaceLoadError(null);
          void refreshProviderAccounts().catch(() => undefined);
          return;
        }
        invoke = core.invoke;
        const info = await invokeTyped(invoke, "get_runtime_info", {});
        if (!active) return;
        setRuntimeInfo(info);
      } catch (error) {
        if (active) {
          setRuntimeInfo(null);
          setWorkspaceLoadStatus("error");
          setWorkspaceLoadError(errorText(error));
          void refreshProviderAccounts().catch(() => undefined);
        }
        return;
      }

      try {
        const status = await invokeTyped(invoke, "get_storage_status", {});
        if (!active) return;
        setStorageStatus(status);
        const recovery = await invokeTyped(invoke, "recover_agent_runtime", {});
        if (
          recovery.interruptedTasks > 0
          || recovery.interruptedSteps > 0
          || recovery.unknownToolOutcomes > 0
          || recovery.unstartedActionsCancelled > 0
          || recovery.pendingApprovalsCancelled > 0
        ) {
          onToast(`Agent recovery: ${recovery.interruptedTasks} interrupted tasks, ${recovery.unknownToolOutcomes} uncertain outcomes, ${recovery.unstartedActionsCancelled} unclaimed actions cancelled, ${recovery.pendingApprovalsCancelled} pending approvals cancelled. Review before continuing.`);
        }
        const [projectList, conversationList, archivedConversationList, attachmentList] = await Promise.all([
          invokeTyped(invoke, "list_projects", {}),
          invokeTyped(invoke, "list_conversations", { projectId: null }),
          invokeTyped(invoke, "list_archived_conversations", { projectId: null }),
          invokeTyped(invoke, "list_attachments", {}),
        ]);
        if (!active) return;
        setProjects(projectList);
        setConversations(conversationList);
        setArchivedConversations(archivedConversationList);
        setAttachments(attachmentList);
        setWorkspaceLoadError(null);
        setWorkspaceLoadStatus("ready");

        const { initialConversation, savedProject } = resolveInitialWorkspaceSelection(projectList, conversationList);

        if (initialConversation) {
          const conversation = await invokeTyped(invoke, "load_conversation", { conversationId: initialConversation.id });
          if (!active) return;
          const restored = mapPersistedMessages(conversation);
          setActiveConversationId(conversation.conversation.id);
          setActiveProjectId(conversation.conversation.projectId);
          setMessages(restored);
          const interrupted = conversation.messages.filter((message) => message.status === "streaming");
          for (const message of interrupted) {
            await invokeTyped(invoke, "update_message", {
              messageId: message.id,
              content: message.content,
              status: "error",
              errorMessage: "Xyloraq was closed before this response finished. The saved partial output is preserved.",
            }).catch(() => undefined);
          }
        } else if (savedProject) {
          setActiveProjectId(savedProject.id);
        }
        if (!active) return;
        setWorkspaceRestoreComplete(true);
      } catch (error) {
        if (active) {
          const message = errorText(error);
          setStorageStatus(null);
          setWorkspaceLoadError(message);
          setWorkspaceLoadStatus("error");
          onToast(`Local storage could not be initialized: ${message}`);
        }
      }

      try {
        const status = await invokeTyped(invoke, "get_provider_status", {});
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
        if (active) onToast(`Provider accounts could not be loaded: ${errorText(error)}`);
      }
    }

    void initializeNativeRuntime();
    return () => { active = false; };
  }, [
    onToast,
    refreshProviderAccounts,
    setActiveConversationId,
    setActiveProjectId,
    setAttachments,
    setConversations,
    setArchivedConversations,
    setMessages,
    setProjects,
    setProviderStatus,
    setRuntimeInfo,
    setStorageStatus,
    setWorkspaceLoadStatus,
    setWorkspaceLoadError,
    setWorkspaceRestoreComplete,
  ]);
}
