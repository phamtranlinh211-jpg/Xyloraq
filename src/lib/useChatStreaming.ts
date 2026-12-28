import { useCallback, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type {
  AiModel,
  ChatMessage,
  ConversationSummary,
  ProviderAccount,
  StreamCompleteEvent,
  StreamDeltaEvent,
} from "./types";
import { errorText } from "./errorText";
import { invokeTyped } from "./tauriCommands";

interface UseChatStreamingOptions {
  activeConversationId: string | null;
  activeProjectId: string | null;
  messages: ChatMessage[];
  models: AiModel[];
  providerAccounts: ProviderAccount[];
  nativeRuntimeReady: boolean;
  storageReady: boolean;
  refreshConversations: () => Promise<ConversationSummary[]>;
  setActiveConversationId: Dispatch<SetStateAction<string | null>>;
  setMessages: Dispatch<SetStateAction<ChatMessage[]>>;
  onToast: (message: string) => void;
}

export function useChatStreaming({
  activeConversationId,
  activeProjectId,
  messages,
  models,
  providerAccounts,
  nativeRuntimeReady,
  storageReady,
  refreshConversations,
  setActiveConversationId,
  setMessages,
  onToast,
}: UseChatStreamingOptions) {
  const [activeRequestId, setActiveRequestId] = useState<string | null>(null);
  const streamContentRef = useRef<Map<string, string>>(new Map());
  const persistTimersRef = useRef<Map<string, number>>(new Map());
  const persistWritesRef = useRef<Map<string, Promise<void>>>(new Map());

  const sendMessage = useCallback(async (content: string, modelKey: string, retryAssistantId?: string) => {
    const selected = models.find((item) => item.key === modelKey);
    if (!nativeRuntimeReady || !storageReady) {
      onToast("The native desktop runtime and local storage must be ready before sending a real request.");
      return;
    }
    if (!selected) {
      onToast("The selected model is no longer in the catalog. Refresh its provider account and choose a model again.");
      return;
    }
    const account = providerAccounts.find((item) => item.id === selected.accountId && item.provider === selected.provider);
    if (!account?.credentialConfigured) {
      onToast("The selected provider account has no saved API key. Open Accounts to reconnect it.");
      return;
    }

    const retryAssistantIndex = retryAssistantId
      ? messages.findIndex((message) => message.id === retryAssistantId && message.role === "assistant")
      : -1;
    let retryUserIndex = -1;
    if (retryAssistantId && retryAssistantIndex >= 0) {
      for (let index = retryAssistantIndex - 1; index >= 0; index -= 1) {
        if (messages[index].role === "user") {
          retryUserIndex = index;
          break;
        }
      }
    }
    if (retryAssistantId && (retryAssistantIndex < 0 || retryUserIndex < 0)) {
      onToast("The original user message for this retry could not be found. Nothing was sent.");
      return;
    }
    const retriedTurnIds = retryAssistantId
      ? new Set(messages.slice(retryUserIndex, retryAssistantIndex + 1).map((message) => message.id))
      : new Set<string>();

    const requestId = globalThis.crypto?.randomUUID?.() ?? `request-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const userId = `user-${requestId}`;
    const assistantId = `assistant-${requestId}`;
    const now = Date.now();
    const userMessage: ChatMessage = {
      id: userId,
      role: "user",
      content,
      createdAt: now,
      status: "complete",
    };
    const assistantMessage: ChatMessage = {
      id: assistantId,
      role: "assistant",
      content: "",
      createdAt: now + 1,
      status: "streaming",
    };

    let conversationId = activeConversationId;
    let invoke: typeof import("@tauri-apps/api/core").invoke;
    try {
      const core = await import("@tauri-apps/api/core");
      invoke = core.invoke;
      if (!conversationId) {
        const conversation = await invokeTyped(invoke, "create_conversation", { projectId: activeProjectId });
        conversationId = conversation.id;
        setActiveConversationId(conversationId);
      }

      await invokeTyped(invoke, "save_message", {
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
      await invokeTyped(invoke, "save_message", {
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
    } catch (error) {
      onToast(`Could not save this message locally: ${errorText(error)}`);
      return;
    }

    const history = [
      ...messages
        .filter((message) => !retriedTurnIds.has(message.id)
          && message.content.trim()
          && message.status !== "error"
          && message.status !== "cancelled")
        .slice(-48)
        .map((message) => ({ role: message.role, content: message.content })),
      { role: "user", content },
    ];

    setMessages((current) => [...current, userMessage, assistantMessage]);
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
        .then(() => invokeTyped(invoke, "update_message", {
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

      await invokeTyped(invoke, "send_provider_message", {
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
  }, [
    activeConversationId,
    activeProjectId,
    messages,
    models,
    nativeRuntimeReady,
    onToast,
    providerAccounts,
    refreshConversations,
    setActiveConversationId,
    setMessages,
    storageReady,
  ]);

  const stopMessage = useCallback(async () => {
    if (!activeRequestId) return;
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invokeTyped(invoke, "cancel_provider_request", { requestId: activeRequestId });
    } catch (error) {
      onToast(`Could not stop the response: ${errorText(error)}`);
    }
  }, [activeRequestId, onToast]);

  return { activeRequestId, setActiveRequestId, sendMessage, stopMessage };
}
