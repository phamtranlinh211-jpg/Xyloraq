import { useEffect } from "react";
import type { Dispatch, SetStateAction } from "react";
import { resolveInitialWorkspaceSelection } from "./useWorkspacePersistence";
import { errorText } from "./errorText";
import { mapPersistedMessages } from "./mapPersistedMessages";
import type {
  AttachmentRecord,
  ConversationData,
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
  setProjects: Dispatch<SetStateAction<ProjectRecord[]>>;
  setConversations: Dispatch<SetStateAction<ConversationSummary[]>>;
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
  setProjects,
  setConversations,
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
        const recovery = await invoke<{
          interruptedTasks: number;
          interruptedSteps: number;
          unknownToolOutcomes: number;
          unstartedActionsCancelled: number;
          pendingApprovalsCancelled: number;
        }>("recover_agent_runtime");
        if (
          recovery.interruptedTasks > 0
          || recovery.interruptedSteps > 0
          || recovery.unknownToolOutcomes > 0
          || recovery.unstartedActionsCancelled > 0
          || recovery.pendingApprovalsCancelled > 0
        ) {
          onToast(`Agent recovery: ${recovery.interruptedTasks} interrupted tasks, ${recovery.unknownToolOutcomes} uncertain outcomes, ${recovery.unstartedActionsCancelled} unclaimed actions cancelled, ${recovery.pendingApprovalsCancelled} pending approvals cancelled. Review before continuing.`);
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

        const { initialConversation, savedProject } = resolveInitialWorkspaceSelection(projectList, conversationList);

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
        } else if (savedProject) {
          setActiveProjectId(savedProject.id);
        }
        if (!active) return;
        setWorkspaceRestoreComplete(true);
      } catch (error) {
        if (active) {
          setStorageStatus(null);
          onToast(`Local storage could not be initialized: ${errorText(error)}`);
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
    setMessages,
    setProjects,
    setProviderStatus,
    setRuntimeInfo,
    setStorageStatus,
    setWorkspaceRestoreComplete,
  ]);
}
