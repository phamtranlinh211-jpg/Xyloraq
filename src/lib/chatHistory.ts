import type { ChatMessage } from "./types";

export interface ProviderHistoryMessage {
  role: "user" | "assistant";
  content: string;
}

/**
 * Builds a bounded provider context. A retry replaces the failed assistant
 * turn in provider history rather than sending the same user prompt twice.
 * Returns null when the requested retry target is stale or incomplete.
 */
export function buildProviderHistory(
  messages: ChatMessage[],
  content: string,
  retryAssistantId?: string,
): ProviderHistoryMessage[] | null {
  const retriedTurnIds = new Set<string>();

  if (retryAssistantId) {
    const assistantIndex = messages.findIndex(
      (message) => message.id === retryAssistantId && message.role === "assistant",
    );
    if (assistantIndex < 0) return null;

    const latestAssistantIndex = messages.reduce(
      (latest, message, index) => message.role === "assistant" ? index : latest,
      -1,
    );
    const targetAssistant = messages[assistantIndex];
    if (!targetAssistant || assistantIndex !== latestAssistantIndex
      || (targetAssistant.status !== "error" && targetAssistant.status !== "cancelled")) {
      return null;
    }

    let userIndex = -1;
    for (let index = assistantIndex - 1; index >= 0; index -= 1) {
      if (messages[index].role === "user") {
        userIndex = index;
        break;
      }
    }
    const originalUserMessage = messages[userIndex];
    if (userIndex < 0 || !originalUserMessage || originalUserMessage.content !== content) return null;

    messages.slice(userIndex, assistantIndex + 1).forEach((message) => {
      retriedTurnIds.add(message.id);
    });
  }

  return [
    ...messages
      .filter((message) => !retriedTurnIds.has(message.id)
        && message.content.trim()
        && message.status !== "error"
        && message.status !== "cancelled")
      .slice(-48)
      .map((message) => ({ role: message.role, content: message.content })),
    { role: "user", content },
  ];
}
