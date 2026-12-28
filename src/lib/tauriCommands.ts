import type {
  AiModel,
  AttachmentRecord,
  ChatMessage,
  ConversationData,
  ConversationSummary,
  NativeRuntimeInfo,
  ProjectRecord,
  ProviderAccount,
  ProviderStatus,
  SaveProviderAccountInput,
  StorageStatus,
  WorkspaceFolder,
} from "./types";

type NoArgs = Record<string, never>;

export interface AgentRecoveryReport {
  interruptedTasks: number;
  interruptedSteps: number;
  unknownToolOutcomes: number;
  unstartedActionsCancelled: number;
  pendingApprovalsCancelled: number;
}

export interface ProviderChatRequest {
  requestId: string;
  provider: string;
  accountId: string;
  model: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
}

export interface TauriCommandMap {
  get_runtime_info: { args: NoArgs; result: NativeRuntimeInfo };
  get_storage_status: { args: NoArgs; result: StorageStatus };
  recover_agent_runtime: { args: NoArgs; result: AgentRecoveryReport };
  get_provider_status: { args: NoArgs; result: ProviderStatus };
  list_provider_accounts: { args: NoArgs; result: ProviderAccount[] };
  fetch_provider_models: { args: { provider: string; accountId: string }; result: AiModel[] };
  save_provider_account: { args: { input: SaveProviderAccountInput }; result: ProviderAccount };
  remove_provider_account: { args: { provider: string; accountId: string }; result: void };
  set_default_provider_account: { args: { provider: string; accountId: string }; result: void };
  list_projects: { args: NoArgs; result: ProjectRecord[] };
  list_conversations: { args: { projectId: string | null }; result: ConversationSummary[] };
  list_attachments: { args: NoArgs; result: AttachmentRecord[] };
  choose_project_folder: { args: NoArgs; result: WorkspaceFolder | null };
  create_project: { args: { name: string; rootPath: string; instructions: string | null }; result: ProjectRecord };
  mark_project_opened: { args: { projectId: string }; result: void };
  create_conversation: { args: { projectId: string | null }; result: ConversationSummary };
  load_conversation: { args: { conversationId: string }; result: ConversationData };
  save_message: {
    args: {
      input: {
        id: string;
        conversationId: string;
        role: "user" | "assistant";
        content: string;
        status: "streaming" | "complete" | "error" | "cancelled";
        model: string | null;
        createdAt: number;
      };
    };
    result: void;
  };
  update_message: {
    args: {
      messageId: string;
      content: string;
      status: "streaming" | "complete" | "error" | "cancelled";
      errorMessage: string | null;
    };
    result: void;
  };
  import_library_files: { args: { projectId: string | null }; result: AttachmentRecord[] };
  remove_attachment: { args: { attachmentId: string }; result: void };
  send_provider_message: { args: { request: ProviderChatRequest }; result: void };
  cancel_provider_request: { args: { requestId: string }; result: boolean };
}

export type TauriCommandName = keyof TauriCommandMap;
export type TauriInvokeFunction = typeof import("@tauri-apps/api/core").invoke;

export function invokeTyped<K extends TauriCommandName>(
  invoke: TauriInvokeFunction,
  command: K,
  args: TauriCommandMap[K]["args"],
): Promise<TauriCommandMap[K]["result"]> {
  return invoke<TauriCommandMap[K]["result"]>(
    command,
    args as Record<string, unknown>,
  );
}
