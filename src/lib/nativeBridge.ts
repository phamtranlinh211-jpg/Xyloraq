import type {
  AiModel,
  AttachmentRecord,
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
import type {
  AgentRunEvent,
  AgentRunSnapshot,
  AgentRunStartResult,
  AgentStepRecord,
  AgentTaskDetail,
  AgentTaskRecord,
  AgentTaskSummary,
  ToolApprovalRecord,
  ToolExecutionResult,
} from "./agentTypes";
import type { ProjectPermissions } from "./agentTypes";
import type { ComputerAction, ComputerActionResult, ComputerStatus, PreparedComputerAction, ScreenCapture, UiTreeSnapshot } from "./computerTypes";
import type {
  McpApprovalRecord,
  McpServerRecord,
  McpToolRecord,
  PrepareMcpToolCallInput,
  SaveMcpServerInput,
  SkillContent,
  SkillRecord,
} from "./pluginTypes";
import type {
  AvailableProjectCheck,
  CreateTerminalRequest,
  DeveloperCommandResult,
  ProjectCheckProposal,
  TerminalSessionInfo,
} from "./terminalTypes";

export interface AgentRecoveryReport {
  interruptedTasks: number;
  interruptedSteps: number;
  unknownToolOutcomes: number;
  unstartedActionsCancelled: number;
  pendingApprovalsCancelled: number;
}

interface NativeMessageSaveInput {
  id: string;
  conversationId: string;
  role: "user" | "assistant";
  content: string;
  status: "streaming" | "complete" | "error" | "cancelled";
  model: string;
  createdAt: number;
}

interface NativeProviderMessageInput {
  requestId: string;
  provider: string;
  accountId: string;
  model: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
}

type NativeCommandContract<Args, Result> = {
  args: Args;
  result: Result;
};

export interface NativeCommandMap {
  get_runtime_info: NativeCommandContract<undefined, NativeRuntimeInfo>;
  get_storage_status: NativeCommandContract<undefined, StorageStatus>;
  recover_agent_runtime: NativeCommandContract<undefined, AgentRecoveryReport>;
  list_projects: NativeCommandContract<undefined, ProjectRecord[]>;
  list_conversations: NativeCommandContract<{ projectId: string | null }, ConversationSummary[]>;
  list_attachments: NativeCommandContract<undefined, AttachmentRecord[]>;
  load_conversation: NativeCommandContract<{ conversationId: string }, ConversationData>;
  update_message: NativeCommandContract<{
    messageId: string;
    content: string;
    status: "streaming" | "complete" | "error" | "cancelled";
    errorMessage?: string | null;
  }, void>;
  get_provider_status: NativeCommandContract<undefined, ProviderStatus>;
  list_provider_accounts: NativeCommandContract<undefined, ProviderAccount[]>;
  fetch_provider_models: NativeCommandContract<{ provider: string; accountId: string }, AiModel[]>;
  save_provider_account: NativeCommandContract<{ input: SaveProviderAccountInput }, ProviderAccount>;
  remove_provider_account: NativeCommandContract<{ provider: string; accountId: string }, void>;
  set_default_provider_account: NativeCommandContract<{ provider: string; accountId: string }, void>;
  create_conversation: NativeCommandContract<{ projectId: string | null }, ConversationSummary>;
  choose_project_folder: NativeCommandContract<undefined, WorkspaceFolder | null>;
  create_project: NativeCommandContract<{ name: string; rootPath: string; instructions: string }, ProjectRecord>;
  mark_project_opened: NativeCommandContract<{ projectId: string }, void>;
  import_library_files: NativeCommandContract<{ projectId: string | null }, AttachmentRecord[]>;
  remove_attachment: NativeCommandContract<{ attachmentId: string }, void>;
  save_message: NativeCommandContract<{ input: NativeMessageSaveInput }, void>;
  send_provider_message: NativeCommandContract<{ request: NativeProviderMessageInput }, void>;
  cancel_provider_request: NativeCommandContract<{ requestId: string }, boolean>;
  get_project_permissions: NativeCommandContract<{ projectId: string }, ProjectPermissions>;
  set_project_permissions: NativeCommandContract<{ projectId: string; readAccess: boolean; writeAccess: boolean }, ProjectPermissions>;
  install_signed_update: NativeCommandContract<{ expectedVersion: string }, void>;
  write_terminal_input: NativeCommandContract<{ sessionId: string; data: string }, void>;
  resize_terminal_session: NativeCommandContract<{ sessionId: string; cols: number; rows: number }, void>;
  list_available_project_checks: NativeCommandContract<{ projectId: string }, AvailableProjectCheck[]>;
  close_terminal_session: NativeCommandContract<{ sessionId: string }, boolean>;
  create_terminal_session: NativeCommandContract<{ request: CreateTerminalRequest }, TerminalSessionInfo>;
  stop_terminal_session: NativeCommandContract<{ sessionId: string }, boolean>;
  inspect_project_git: NativeCommandContract<{ projectId: string; operation: "status" | "diff" | "log" }, DeveloperCommandResult>;
  prepare_project_check: NativeCommandContract<{ projectId: string; action: string }, ProjectCheckProposal>;
  run_prepared_project_check: NativeCommandContract<{ proposalId: string }, DeveloperCommandResult>;
  computer_get_status: NativeCommandContract<undefined, ComputerStatus>;
  computer_set_enabled: NativeCommandContract<{ enabled: boolean; expectedGeneration: number }, ComputerStatus>;
  computer_emergency_stop: NativeCommandContract<undefined, ComputerStatus>;
  computer_discard_action: NativeCommandContract<{ actionId: string }, ComputerStatus>;
  computer_capture_screen: NativeCommandContract<{ expectedGeneration: number }, ScreenCapture>;
  computer_inspect_ui_tree: NativeCommandContract<{ expectedGeneration: number }, UiTreeSnapshot>;
  computer_prepare_action: NativeCommandContract<{ action: ComputerAction; expectedGeneration: number }, PreparedComputerAction>;
  computer_approve_action: NativeCommandContract<{ actionId: string }, ComputerActionResult>;
  list_agent_tasks: NativeCommandContract<undefined, AgentTaskSummary[]>;
  list_pending_tool_approvals: NativeCommandContract<undefined, ToolApprovalRecord[]>;
  load_agent_task: NativeCommandContract<{ taskId: string }, AgentTaskDetail>;
  create_agent_task: NativeCommandContract<{ projectId: string; conversationId: string | null; title: string; goal: string; mode: "plan" | "agent" | "goal" }, AgentTaskRecord>;
  load_latest_agent_run: NativeCommandContract<{ taskId: string }, AgentRunSnapshot | null>;
  update_agent_task_action: NativeCommandContract<{ taskId: string; action: "pause" | "resume" | "complete" | "cancel" }, AgentTaskRecord>;
  generate_agent_plan: NativeCommandContract<{ taskId: string; provider: string; accountId: string; model: string }, AgentTaskDetail>;
  start_agent_run: NativeCommandContract<{ taskId: string; provider: string; accountId: string; model: string }, AgentRunStartResult>;
  resume_agent_run: NativeCommandContract<{ runId: string }, AgentRunStartResult>;
  add_agent_step: NativeCommandContract<{ taskId: string; title: string; description?: string | null }, AgentStepRecord>;
  update_agent_step_status: NativeCommandContract<{ stepId: string; status: "running" | "completed" | "failed" | "skipped"; resultSummary?: string | null }, AgentStepRecord>;
  decide_tool_approval: NativeCommandContract<{ approvalId: string; approved: boolean }, ToolApprovalRecord>;
  execute_project_tool: NativeCommandContract<{ executionId: string }, ToolExecutionResult>;
  save_mcp_server: NativeCommandContract<{ input: SaveMcpServerInput }, McpServerRecord>;
  list_mcp_servers: NativeCommandContract<undefined, McpServerRecord[]>;
  connect_mcp_server: NativeCommandContract<{ serverId: string }, McpToolRecord[]>;
  disconnect_mcp_server: NativeCommandContract<{ serverId: string }, void>;
  refresh_mcp_tools: NativeCommandContract<{ serverId: string }, McpToolRecord[]>;
  list_mcp_tools: NativeCommandContract<{ serverId: string }, McpToolRecord[]>;
  set_mcp_server_trust: NativeCommandContract<{ serverId: string; trusted: boolean }, void>;
  set_mcp_server_enabled: NativeCommandContract<{ serverId: string; enabled: boolean }, void>;
  remove_mcp_server: NativeCommandContract<{ serverId: string }, void>;
  prepare_mcp_tool_call: NativeCommandContract<{ input: PrepareMcpToolCallInput }, McpApprovalRecord>;
  decide_mcp_tool_approval: NativeCommandContract<{ approvalId: string; approved: boolean }, void>;
  execute_approved_mcp_tool: NativeCommandContract<{ approvalId: string }, McpApprovalRecord>;
  list_mcp_approval_history: NativeCommandContract<{ serverId: string }, McpApprovalRecord[]>;
  scan_skills: NativeCommandContract<{ projectId: string | null }, string[]>;
  list_skills: NativeCommandContract<{ projectId: string | null }, SkillRecord[]>;
  set_skill_state: NativeCommandContract<{ skillId: string; trusted: boolean; enabled: boolean }, SkillRecord>;
  preview_skill_content: NativeCommandContract<{ skillId: string }, SkillContent>;
  read_skill_content: NativeCommandContract<{ skillId: string }, SkillContent>;
  remove_skill: NativeCommandContract<{ skillId: string }, void>;
  backup_database: NativeCommandContract<undefined, string>;
  check_database_integrity: NativeCommandContract<undefined, string>;
  verify_database_backup: NativeCommandContract<undefined, string>;
  stage_database_restore: NativeCommandContract<undefined, string>;
  cancel_staged_database_restore: NativeCommandContract<undefined, string>;
}

export type NativeCommandName = keyof NativeCommandMap;
export type DatabaseMaintenanceCommand =
  | "backup_database"
  | "check_database_integrity"
  | "verify_database_backup"
  | "stage_database_restore"
  | "cancel_staged_database_restore";

export type NativeCommandArgs<K extends NativeCommandName> = NativeCommandMap[K]["args"];
export type NativeInvokeArgs<K extends NativeCommandName> =
  NativeCommandArgs<K> extends undefined
    ? [args?: undefined]
    : [args: NativeCommandArgs<K>];

export type NativeCommandResult<K extends NativeCommandName> = NativeCommandMap[K]["result"];

export type NativeInvoke = <K extends NativeCommandName>(
  command: K,
  ...args: NativeInvokeArgs<K>
) => Promise<NativeCommandMap[K]["result"]>;

export interface NativeBridge {
  isTauri: () => boolean;
  invoke: NativeInvoke;
}

export const invokeNative: NativeInvoke = (async (command: NativeCommandName, args?: unknown) => {
  const bridge = await loadNativeBridge();
  return bridge.invoke(command, args as never);
}) as NativeInvoke;

export async function loadNativeBridge(): Promise<NativeBridge> {
  const core = await import("@tauri-apps/api/core");
  const invoke = ((command: NativeCommandName, args?: unknown) =>
    core.invoke(command, args as never)) as NativeInvoke;

  return {
    isTauri: core.isTauri,
    invoke,
  };
}
