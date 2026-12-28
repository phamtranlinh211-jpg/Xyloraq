import { useCallback } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { ChatMessage, ConversationData, ConversationSummary, Page, WorkMode } from "./types";
import { mapPersistedMessages } from "./mapPersistedMessages";
import { errorText } from "./errorText";
import { invokeTyped } from "./tauriCommands";

interface UseConversationActionsOptions {
  activeRequestId: string | null;
  activeProjectId: string | null;
  storageReady: boolean;
  refreshConversations: () => Promise<ConversationSummary[]>;
  setActiveConversationId: Dispatch<SetStateAction<string | null>>;
  setActiveProjectId: Dispatch<SetStateAction<string | null>>;
  setMessages: Dispatch<SetStateAction<ChatMessage[]>>;
  setActivePage: Dispatch<SetStateAction<Page>>;
  setActiveRequestId: Dispatch<SetStateAction<string | null>>;
  setMode: Dispatch<SetStateAction<WorkMode>>;
  setSearchOpen: Dispatch<SetStateAction<boolean>>;
  onToast: (message: string) => void;
}

export function useConversationActions({
  activeRequestId,
  activeProjectId,
  storageReady,
  refreshConversations,
  setActiveConversationId,
  setActiveProjectId: setProjectId,
  setMessages,
  setActivePage,
  setActiveRequestId,
  setMode,
  setSearchOpen,
  onToast,
}: UseConversationActionsOptions) {
  const openConversation = useCallback(async (conversationId: string) => {
    const { invoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) return;
    if (activeRequestId) {
      await invokeTyped(invoke, "cancel_provider_request", { requestId: activeRequestId }).catch(() => false);
    }
    const data = await invokeTyped(invoke, "load_conversation", { conversationId });
    const loadedMessages = mapPersistedMessages(data);
    const interrupted = data.messages.filter((message) => message.status === "streaming");
    for (const message of interrupted) {
      await invokeTyped(invoke, "update_message", {
        messageId: message.id,
        content: message.content,
        status: "error",
        errorMessage: "Xyloraq was closed before this response finished. The saved partial output is preserved.",
      }).catch(() => undefined);
    }
    setActiveConversationId(data.conversation.id);
    setProjectId(data.conversation.projectId);
    setMessages(loadedMessages);
    setActivePage("chat");
    setActiveRequestId(null);
    setMode("Ask");
    setSearchOpen(false);
  }, [
    activeRequestId,
    setActiveConversationId,
    setActivePage,
    setActiveRequestId,
    setMessages,
    setMode,
    setProjectId,
    setSearchOpen,
  ]);

  const startNewChat = useCallback(async () => {
    if (activeRequestId) {
      const { invoke } = await import("@tauri-apps/api/core");
      await invokeTyped(invoke, "cancel_provider_request", { requestId: activeRequestId }).catch(() => false);
    }

    try {
      const { invoke, isTauri } = await import("@tauri-apps/api/core");
      if (isTauri() && storageReady) {
        const conversation = await invokeTyped(invoke, "create_conversation", { projectId: activeProjectId });
        setActiveConversationId(conversation.id);
        await refreshConversations();
      } else {
        setActiveConversationId(null);
      }
    } catch (error) {
      onToast(`Could not create a conversation: ${errorText(error)}`);
      return;
    }

    setMessages([]);
    setMode("Ask");
    setActivePage("chat");
    setSearchOpen(false);
    setActiveRequestId(null);
  }, [
    activeProjectId,
    activeRequestId,
    onToast,
    refreshConversations,
    setActiveConversationId,
    setActivePage,
    setActiveRequestId,
    setMessages,
    setMode,
    setSearchOpen,
    storageReady,
  ]);

  return { openConversation, startNewChat };
}
