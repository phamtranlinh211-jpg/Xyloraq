import type { ChatMessage, ConversationData } from "./types";

export function mapPersistedMessages(data: ConversationData): ChatMessage[] {
  return data.messages.map((message) => ({
    id: message.id,
    role: message.role,
    content: message.content,
    createdAt: message.createdAt,
    status: message.status === "streaming" ? "error" : message.status,
    errorMessage: message.status === "streaming"
      ? "Xyloraq was closed before this response finished. The saved partial output is preserved."
      : message.errorMessage ?? undefined,
  }));
}
