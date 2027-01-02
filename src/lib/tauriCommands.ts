import type {
  AgentRunSnapshot,
  AgentTaskDetail,
  AgentTaskRecord,
  AgentTaskSummary,
  AgentStepRecord,
  AgentToolTurnResult,
  ProjectPermissions,
  ToolApprovalRecord,
  ToolExecutionResult,
  WorkspaceToolCatalogEntry,
} from "./agentTypes";
import type {
  AvailableProjectCheck,
  ComputerActionInput,
  ComputerActionResult,
  ComputerPreparedAction,
  ComputerStatus,
  MouseRuntimeSnapshot,
  CreateTerminalRequest,
  DeveloperCommandResult,
  FallbackCandidate,
  LegacyOpenAIChatRequest,
  LegacyOpenAIModel,
  McpApprovalRecord,
  McpServerRecord,
  McpToolRecord,
  PrepareMcpToolCallInput,
  ProjectCheckProposal,
  SaveMcpServerInput,
  ScreenCapture,
  DesktopObservation,
  SkillContent,
  SkillRecord,
  TerminalSessionInfo,
  TerminalOutputSnapshot,
  UiTreeSnapshot,
  AgentRunStartResult,
} from "./ipcTypes";
import type {
  AiModel,
  AttachmentPreview,
  AttachmentRecord,
  ConversationData,
  ConversationSummary,
  DiagnosticsPreview,
  NativeRuntimeInfo,
  ProjectRecord,
  ProviderAccount,
  ProviderStatus,
  SaveProviderAccountInput,
  StorageStatus,
  WorkspaceFolder,
} from "./types";

type NoArgs = Record<string, never>;

export interface WorkspaceScopeRecord {
  id: string;
  projectId: string;
  canonicalPath: string;
  displayName: string;
  readAccess: boolean;
  writeAccess: boolean;
  createdAt: number;
  updatedAt: number;
  revokedAt: number | null;
}

export interface AgentTaskGraphNode {
  id: string;
  parentTaskId: string | null;
  projectId: string;
  title: string;
  goal: string;
  mode: string;
  status: string;
  createdAt: number;
  updatedAt: number;
  stepCount: number;
  completedSteps: number;
  latestRunMessage: string | null;
}

export interface AgentTaskDependency {
  taskId: string;
  dependsOnTaskId: string;
  createdAt: number;
}

export interface AgentTaskGraph {
  nodes: AgentTaskGraphNode[];
  dependencies: AgentTaskDependency[];
}

export interface AgentAutomationRecord {
  id: string;
  projectId: string;
  conversationId: string | null;
  sourceTaskId: string | null;
  workspaceScopeId: string | null;
  name: string;
  goal: string;
  scheduleKind: "interval" | "once" | "conditional";
  intervalSeconds: number;
  conditionExpr: string | null;
  nextRunAt: number | null;
  status: "active" | "paused" | "cancelled" | "completed" | "error";
  provider: string;
  accountId: string;
  model: string;
  maxActions: number;
  maxDurationMs: number;
  maxTokens: number;
  maxCostMicrousd: number;
  lastRunAt: number | null;
  lastTaskId: string | null;
  lastError: string | null;
  runCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface AutomationRunRecord {
  id: string;
  automationId: string;
  taskId: string | null;
  status: string;
  message: string;
  attemptCount: number;
  nextRetryAt: number | null;
  triggeredAt: number;
  finishedAt: number | null;
}

export interface BackgroundTaskOverviewItem {
  taskId: string;
  projectId: string;
  title: string;
  status: string;
  mode: string;
  workspaceScopeId: string | null;
  elapsedMs: number;
  completedSteps: number;
  totalSteps: number;
  currentStepTitle: string | null;
  pendingApprovals: number;
  usedTokens: number;
  maxTokens: number;
  usedCostMicrousd: number;
  maxCostMicrousd: number;
  maxActions: number;
  actionsCompleted: number;
  maxDurationMs: number;
  updatedAt: number;
}

export interface AgentNotificationRecord {
  id: string;
  taskId: string | null;
  automationId: string | null;
  kind: string;
  title: string;
  body: string;
  readAt: number | null;
  dismissedAt: number | null;
  createdAt: number;
}

export interface PendingInboxApproval {
  approvalId: string;
  taskId: string;
  taskTitle: string;
  toolName: string;
  summary: string;
  createdAt: number;
}

export interface AgentInboxSnapshot {
  pendingApprovals: PendingInboxApproval[];
  notifications: AgentNotificationRecord[];
}

export interface TaskMemoryRecord {
  id: string;
  projectId: string;
  conversationId: string | null;
  sourceTaskId: string | null;
  memoryKey: string;
  summaryText: string;
  contentHash: string;
  createdAt: number;
  updatedAt: number;
}

export interface BrowserLink {
  text: string;
  href: string;
}

export interface BrowserControlSummary {
  tag: string;
  roleOrType: string;
  label: string;
}

export interface BrowserSessionRecord {
  id: string;
  taskId: string | null;
  currentUrl: string;
  origin: string;
  title: string | null;
  status: string;
  lastFetchedAt: number;
  lastStatusCode: number | null;
  contentHash: string | null;
  updatedAt: number;
}

export interface BrowserNavigationRecord {
  id: string;
  sessionId: string;
  taskId: string | null;
  url: string;
  origin: string;
  method: string;
  statusCode: number | null;
  contentType: string | null;
  contentBytes: number;
  contentHash: string | null;
  errorMessage: string | null;
  createdAt: number;
}

export interface CdpSessionInfo {
  sessionId: string;
  browserName: string;
  headless: boolean;
  persistProfile: boolean;
  allowLoopback: boolean;
  currentUrl: string;
  origin: string;
  title: string;
  untrustedContent: boolean;
  securityNotice: string;
}

export interface CdpInspectionResult {
  sessionId: string;
  url: string;
  origin: string;
  title: string;
  textExcerpt: string;
  elements: Array<{ tag: string; roleOrType: string; text: string; selector: string }>;
  consoleLogs: string[];
  networkEvents: string[];
  untrustedContent: boolean;
  securityNotice: string;
}

export interface BrowserPageSnapshot {
  session: BrowserSessionRecord;
  navigation: BrowserNavigationRecord;
  finalUrl: string;
  origin: string;
  title: string;
  contentType: string;
  statusCode: number;
  contentBytes: number;
  contentHash: string;
  textExcerpt: string;
  links: BrowserLink[];
  controls: BrowserControlSummary[];
  untrustedContent: boolean;
  securityNotice: string;
}

export interface RemoteMcpEndpointRecord {
  serverId: string;
  name: string;
  endpointUrl: string;
  allowedOrigin: string;
  allowLoopback: boolean;
  credentialKey: string | null;
  hasCredential: boolean;
  enabled: boolean;
  trusted: boolean;
  protocolVersion: string | null;
  lastConnectedAt: number | null;
  updatedAt: number;
}

export interface PluginExecutionRecord {
  id: string;
  pluginId: string;
  actionKind: "read_workspace_file" | "fetch_browser_snapshot" | "list_skill_assets";
  targetRef: string;
  status: "succeeded" | "failed" | "denied";
  resultJson: string | null;
  errorMessage: string | null;
  executedAt: number;
}

export interface PluginManifestRecord {
  id: string;
  name: string;
  version: string;
  sourceKind: string;
  sourceOrigin: string;
  contentHash: string;
  capabilitiesJson: string;
  trusted: boolean;
  enabled: boolean;
  installedAt: number;
  updatedAt: number;
}

export interface SkillAssetRecord {
  id: string;
  skillId: string;
  relativePath: string;
  assetKind: string;
  sizeBytes: number;
  contentHash: string;
  provenance: string;
  discoveredAt: number;
}

export interface AgentTaskOutcomeSummary {
  taskId: string;
  provider: string;
  model: string;
  summary: string;
  childCount: number;
  updatedAt: number;
}

export interface AgentChildTaskDraft {
  title: string;
  goal: string;
  dependsOn: number[];
}

export interface AgentRecoveryReport {
  interruptedTasks: number;
  interruptedSteps: number;
  unknownToolOutcomes: number;
  unstartedActionsCancelled: number;
  pendingApprovalsCancelled: number;
  interruptedRuns: number;
}

export interface ProviderChatRequest {
  requestId: string;
  provider: string;
  accountId: string;
  model: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
}

export type UiDiagnosticAction =
  | "navigate"
  | "new_chat"
  | "chat_submit"
  | "stop_generation"
  | "search_open"
  | "diagnostics_preview";

export interface TauriCommandMap {
  record_ui_event: { args: { action: UiDiagnosticAction }; result: void };
  get_diagnostics_preview: { args: NoArgs; result: DiagnosticsPreview };
  export_diagnostics: { args: { confirmed: boolean }; result: string | null };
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
  list_workspace_scopes: { args: { projectId: string }; result: WorkspaceScopeRecord[] };
  choose_and_grant_workspace_scope: { args: { projectId: string; readAccess: boolean; writeAccess: boolean }; result: WorkspaceScopeRecord | null };
  get_agent_task_workspace_scope: { args: { taskId: string }; result: WorkspaceScopeRecord | null };
  bind_agent_task_to_git_worktree: { args: { taskId: string; worktreePath: string }; result: WorkspaceScopeRecord };
  release_agent_task_workspace_scope: { args: { taskId: string; expectedPath: string }; result: void };
  set_workspace_scope_permissions: { args: { scopeId: string; readAccess: boolean; writeAccess: boolean }; result: WorkspaceScopeRecord };
  revoke_workspace_scope: { args: { scopeId: string }; result: WorkspaceScopeRecord };
  list_conversations: { args: { projectId: string | null }; result: ConversationSummary[] };
  list_archived_conversations: { args: { projectId: string | null }; result: ConversationSummary[] };
  set_conversation_pinned: { args: { conversationId: string; pinned: boolean }; result: void };
  set_conversation_archived: { args: { conversationId: string; archived: boolean }; result: void };
  set_conversation_locked: { args: { conversationId: string; locked: boolean }; result: void };
  move_conversation_to_project: { args: { conversationId: string; projectId: string | null }; result: void };
  export_conversation_markdown: { args: { conversationId: string }; result: string | null };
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
  open_attachment: { args: { attachmentId: string }; result: void };
  reveal_attachment: { args: { attachmentId: string }; result: void };
  read_attachment_preview: { args: { attachmentId: string }; result: AttachmentPreview };
  route_chat_intent: { args: { provider: string; accountId: string; model: string; message: string }; result: "conversation" | "execute" };
  send_provider_message: { args: { request: ProviderChatRequest }; result: void };
  cancel_provider_request: { args: { requestId: string }; result: boolean };

  // Agent task and approval lifecycle.
  create_agent_task: { args: { projectId: string; conversationId: string | null; title: string; goal: string; mode: string; workspaceScopeId: string | null }; result: AgentTaskRecord };
  create_child_agent_task: { args: { parentTaskId: string; title: string; goal: string; mode: string; dependsOnTaskIds: string[] }; result: AgentTaskGraphNode };
  add_agent_task_dependency: { args: { taskId: string; dependsOnTaskId: string }; result: void };
  load_agent_task_graph: { args: { parentTaskId: string }; result: AgentTaskGraph };
  load_agent_task_summary: { args: { taskId: string }; result: AgentTaskOutcomeSummary | null };
  plan_agent_child_tasks: { args: { parentTaskId: string; provider: string; accountId: string; model: string; maxTokens: number; maxCostMicrousd: number; promptPricePerToken: string | null; completionPricePerToken: string | null }; result: AgentChildTaskDraft[] };
  synthesize_agent_task_outcomes: { args: { parentTaskId: string; provider: string; accountId: string; model: string }; result: AgentTaskOutcomeSummary };
  list_agent_tasks: { args: NoArgs; result: AgentTaskSummary[] };
  load_agent_task: { args: { taskId: string }; result: AgentTaskDetail };
  update_agent_task_action: { args: { taskId: string; action: string }; result: AgentTaskRecord };
  add_agent_step: { args: { taskId: string; title: string; description: string | null }; result: AgentStepRecord };
  update_agent_step_status: { args: { stepId: string; status: string; resultSummary: string | null }; result: AgentStepRecord };
  get_project_permissions: { args: { projectId: string }; result: ProjectPermissions };
  set_project_permissions: { args: { projectId: string; readAccess: boolean; writeAccess: boolean }; result: ProjectPermissions };
  list_pending_tool_approvals: { args: NoArgs; result: ToolApprovalRecord[] };
  decide_tool_approval: { args: { approvalId: string; approved: boolean }; result: ToolApprovalRecord };
  execute_project_tool: { args: { executionId: string }; result: ToolExecutionResult };
  execute_approved_project_tool_and_continue: { args: { taskId: string; executionId: string }; result: AgentRunStartResult };
  load_latest_agent_run: { args: { taskId: string }; result: AgentRunSnapshot | null };
  generate_agent_plan: { args: { taskId: string; provider: string; accountId: string; model: string }; result: AgentTaskDetail };
  generate_agent_tool_proposal: { args: { taskId: string; provider: string; accountId: string; model: string }; result: AgentToolTurnResult };
  start_agent_run: { args: { taskId: string; provider: string; accountId: string; model: string; maxActions: number; maxDurationMs: number; maxTokens: number; maxCostMicrousd: number; promptPricePerToken: string | null; completionPricePerToken: string | null }; result: AgentRunStartResult };
  resume_agent_run: { args: { runId: string }; result: AgentRunStartResult };
  propose_project_tool: { args: { taskId: string; toolName: string; argumentsJson: string }; result: { executionId: string; toolName: string; status: string; requiresApproval: boolean; approvalId: string | null } };

  // Computer Control.
  computer_get_status: { args: NoArgs; result: ComputerStatus };
  computer_get_mouse_runtime_status: { args: NoArgs; result: MouseRuntimeSnapshot };
  computer_cancel_mouse_job: { args: { jobId: number }; result: boolean };
  computer_set_enabled: { args: { enabled: boolean; expectedGeneration: number }; result: ComputerStatus };
  computer_emergency_stop: { args: NoArgs; result: ComputerStatus };
  computer_discard_action: { args: { actionId: string }; result: ComputerStatus };
  computer_capture_screen: { args: { expectedGeneration: number }; result: ScreenCapture };
  computer_inspect_ui_tree: { args: { expectedGeneration: number }; result: UiTreeSnapshot };
  computer_observe_desktop: { args: { expectedGeneration: number }; result: DesktopObservation };
  computer_analyze_ui_tree: { args: { objective: string; provider: string; accountId: string; model: string; uiTree: UiTreeSnapshot }; result: string };
  computer_analyze_desktop_vision: { args: { objective: string; provider: string; accountId: string; model: string; uiTree: UiTreeSnapshot; screenshotDataUrl: string; requestId: string }; result: string };
  computer_prepare_action: { args: { action: ComputerActionInput; expectedGeneration: number }; result: ComputerPreparedAction };
  computer_approve_action: { args: { actionId: string }; result: ComputerActionResult };
  computer_vm_create_disk: { args: { executablePath: string; diskImagePath: string; sizeGiB: number }; result: { path: string; sizeGiB: number; format: string } };
  computer_vm_check_disk: { args: { executablePath: string; diskImagePath: string }; result: { path: string; consistent: boolean; exitCode: number | null; report: string; repairAttempted: false } };
  computer_vm_backup_disk: { args: { executablePath: string; diskImagePath: string; backupPath: string }; result: { path: string; bytes: number; copyCompleted: true } };
  computer_vm_guest_read_file: { args: { guestPath: string }; result: { fileName: string; contentBase64: string; bytesRead: number; sourceScope: string } };
  computer_vm_guest_write_file: { args: { fileName: string; contentBase64: string }; result: { guestPath: string; bytesWritten: number; destinationScope: string } };
  computer_vm_start: { args: { executablePath: string; diskImagePath: string; firmwarePath: string | null; installationIsoPath: string | null; virtioDriverIsoPath: string | null; memoryMib: number; cpuCount: number; persistDisk: boolean }; result: { running: boolean; provider: string; isolation: string; inputTransport: string; hostInputFallback: false; networkAttached: false; diskWritesPersist: boolean } };
  computer_vm_pause: { args: NoArgs; result: void };
  computer_vm_resume: { args: NoArgs; result: void };
  computer_vm_reset: { args: NoArgs; result: void };
  computer_vm_capture: { args: NoArgs; result: { width: number; height: number; dataUrl: string; source: string } };
  computer_vm_stop: { args: NoArgs; result: void };
  computer_vm_status: { args: NoArgs; result: { running: boolean; provider: string; vmState: string | null; guestOsReady: boolean; guestAgentConnected: boolean; guestAgentStatus: string; guestMessage: string; hostInputFallback: false } };
  sandbox_terminal_start: { args: { taskId: string }; result: { sessionId: string; workspace: string; status: string } };
  sandbox_terminal_validate: { args: { taskId: string }; result: { status: string } };
  sandbox_terminal_run: { args: { taskId: string; command: string; timeoutSeconds: number }; result: { runId: string; command: string; status: string } };
  sandbox_terminal_poll: { args: { taskId: string; runId: string }; result: { runId: string; command: string; status: string; exitCode: number | null; timedOut: boolean; stopped: boolean; truncated: boolean; stdout: string; stderr: string; durationMs: number; currentDirectory: string | null } };
  sandbox_terminal_input: { args: { taskId: string; runId: string; data: string }; result: void };
  sandbox_terminal_stop: { args: { taskId: string; runId: string }; result: void };
  sandbox_terminal_close: { args: { taskId: string }; result: boolean };
  git_worktree_is_repository: { args: { repositoryPath: string }; result: boolean };
  git_worktree_create: { args: { repositoryPath: string; taskId: string }; result: { taskId: string; path: string; branch: string; repository: string } };
  git_worktree_status: { args: { repositoryPath: string; taskId: string }; result: { taskId: string; path: string; branch: string; branches: string[]; aheadBehind: { behind: number; ahead: number } | null; status: string; diffStat: string } };
  git_worktree_checkout: { args: { repositoryPath: string; taskId: string; branch: string }; result: string };
  git_worktree_diff: { args: { repositoryPath: string; taskId: string }; result: string };
  git_worktree_merge_preview: { args: { repositoryPath: string; taskId: string; sourceBranch: string }; result: { clean: boolean; conflictCount: number; exitCode: number | null; output: string; stderr: string } };
  git_worktree_project_merge_preview: { args: { repositoryPath: string; taskId: string }; result: { clean: boolean; conflictCount: number; exitCode: number | null; targetBranch: string; targetHead: string; sourceBranch: string; output: string; stderr: string } };
  git_worktree_merge_into_project: { args: { repositoryPath: string; taskId: string; expectedTargetBranch: string; expectedTargetHead: string }; result: { merged: boolean; targetBranch: string; sourceBranch: string; mergeCommit: string; output: string } };
  git_worktree_remove: { args: { repositoryPath: string; taskId: string; force: boolean }; result: void };

  // MCP servers, catalog, trust and approvals.
  save_mcp_server: { args: { input: SaveMcpServerInput }; result: McpServerRecord };
  list_mcp_servers: { args: NoArgs; result: McpServerRecord[] };
  connect_mcp_server: { args: { serverId: string }; result: McpToolRecord[] };
  disconnect_mcp_server: { args: { serverId: string }; result: void };
  refresh_mcp_tools: { args: { serverId: string }; result: McpToolRecord[] };
  list_mcp_tools: { args: { serverId: string }; result: McpToolRecord[] };
  set_mcp_server_trust: { args: { serverId: string; trusted: boolean }; result: void };
  set_mcp_server_enabled: { args: { serverId: string; enabled: boolean }; result: void };
  remove_mcp_server: { args: { serverId: string }; result: void };
  prepare_mcp_tool_call: { args: { input: PrepareMcpToolCallInput }; result: McpApprovalRecord };
  decide_mcp_tool_approval: { args: { approvalId: string; approved: boolean }; result: void };
  execute_approved_mcp_tool: { args: { approvalId: string }; result: McpApprovalRecord };
  list_mcp_approval_history: { args: { serverId: string }; result: McpApprovalRecord[] };

  // Skills catalog.
  scan_skills: { args: { projectId: string | null }; result: string[] };
  list_skills: { args: { projectId: string | null }; result: SkillRecord[] };
  set_skill_state: { args: { skillId: string; trusted: boolean; enabled: boolean }; result: SkillRecord };
  preview_skill_content: { args: { skillId: string }; result: SkillContent };
  read_skill_content: { args: { skillId: string }; result: SkillContent };
  remove_skill: { args: { skillId: string }; result: void };

  // Terminal and bounded developer tools.
  create_terminal_session: { args: { request: CreateTerminalRequest }; result: TerminalSessionInfo };
  list_terminal_sessions: { args: NoArgs; result: TerminalSessionInfo[] };
  get_terminal_output_snapshot: { args: { sessionId: string }; result: TerminalOutputSnapshot };
  write_terminal_input: { args: { sessionId: string; data: string }; result: void };
  resize_terminal_session: { args: { sessionId: string; cols: number; rows: number }; result: void };
  stop_terminal_session: { args: { sessionId: string }; result: boolean };
  close_terminal_session: { args: { sessionId: string }; result: boolean };
  list_available_project_checks: { args: { projectId: string }; result: AvailableProjectCheck[] };
  inspect_project_git: { args: { projectId: string; operation: string }; result: DeveloperCommandResult };
  prepare_project_check: { args: { projectId: string; action: string }; result: ProjectCheckProposal };
  run_prepared_project_check: { args: { proposalId: string }; result: DeveloperCommandResult };

  // App updater and database maintenance.
  install_signed_update: { args: { expectedVersion: string }; result: void };
  backup_database: { args: NoArgs; result: string };
  check_database_integrity: { args: NoArgs; result: string };
  verify_database_backup: { args: NoArgs; result: string };
  stage_database_restore: { args: NoArgs; result: string };
  cancel_staged_database_restore: { args: NoArgs; result: string };

  // Registered compatibility and less-used persistence commands.
  rank_provider_fallbacks: { args: { requested: AiModel; catalog: AiModel[]; excludedKeys: string[] }; result: FallbackCandidate[] };
  save_openai_api_key: { args: { apiKey: string }; result: void };
  remove_openai_api_key: { args: NoArgs; result: void };
  fetch_openai_models: { args: NoArgs; result: LegacyOpenAIModel[] };
  send_openai_message: { args: { request: LegacyOpenAIChatRequest }; result: void };
  cancel_openai_request: { args: { requestId: string }; result: boolean };
  delete_project: { args: { projectId: string }; result: void };
  rename_conversation: { args: { conversationId: string; title: string }; result: void };
  delete_conversation: { args: { conversationId: string }; result: void };
  save_task_checkpoint: { args: { taskId: string; conversationId: string | null; status: string; stateJson: string }; result: void };
  load_task_checkpoint: { args: { taskId: string }; result: string | null };
  delete_task_checkpoint: { args: { taskId: string }; result: void };
  get_workspace_tool_catalog: { args: { projectId: string }; result: WorkspaceToolCatalogEntry[] };
  browser_get_capabilities: { args: Record<string, never>; result: { snapshotMode: boolean; interactiveAutomationReady: boolean; detectedBrowser: string | null; detectedExecutablePath: string | null; supportedFeatures: string[]; unsupportedFeatures: string[]; notice: string } };
  browser_cdp_start_session: { args: { input: { url: string; allowLoopback?: boolean; headless?: boolean; persistProfile?: boolean } }; result: CdpSessionInfo };
  browser_cdp_navigate: { args: { sessionId: string; url: string; allowLoopback: boolean }; result: CdpSessionInfo };
  browser_cdp_inspect: { args: { sessionId: string }; result: CdpInspectionResult };
  browser_cdp_screenshot: { args: { sessionId: string }; result: { sessionId: string; mimeType: string; base64Data: string; bytesLen: number } };
  browser_cdp_prepare_action: { args: { input: { sessionId: string; actionKind: "click" | "fill" | "submit" | "eval_js"; selector?: string; value?: string } }; result: string };
  browser_cdp_approve_action: { args: { approvalId: string; approved: boolean }; result: void };
  browser_cdp_execute_action: { args: { approvalId: string; sessionId: string; actionKind: "click" | "fill" | "submit" | "eval_js"; selector: string; value: string }; result: { approvalId: string; sessionId: string; actionKind: string; status: string; outputJson: string; untrustedContent: boolean } };
  browser_cdp_close_session: { args: { sessionId: string }; result: void };
  browser_navigate: { args: { input: { taskId: string | null; sessionId: string | null; url: string; allowLoopback: boolean } }; result: BrowserPageSnapshot };
  browser_list_history: { args: { taskId: string | null }; result: BrowserNavigationRecord[] };
  browser_close_session: { args: { sessionId: string }; result: void };
  save_remote_mcp_server: { args: { input: { name: string; endpointUrl: string; allowLoopback: boolean; bearerToken: string | null } }; result: RemoteMcpEndpointRecord };
  list_remote_mcp_endpoints: { args: NoArgs; result: RemoteMcpEndpointRecord[] };
  refresh_remote_mcp_tools: { args: { serverId: string }; result: number };
  prepare_remote_mcp_tool_approval: { args: { serverId: string; toolName: string; argumentsJson: string }; result: string };
  call_remote_mcp_tool: { args: { approvalId: string; serverId: string; toolName: string; argumentsJson: string }; result: { serverId: string; toolName: string; resultJson: string; untrustedData: boolean } };
  remove_remote_mcp_server: { args: { serverId: string }; result: void };
  scan_skill_assets: { args: { skillId: string }; result: SkillAssetRecord[] };
  register_plugin_manifest: { args: { input: { name: string; version: string; sourceKind: string; sourceOrigin: string; contentHash: string; capabilities: string[] } }; result: PluginManifestRecord };
  list_plugin_manifests: { args: NoArgs; result: PluginManifestRecord[] };
  set_plugin_trust: { args: { pluginId: string; trusted: boolean; enabled: boolean }; result: void };
  verify_plugin_manifest_hash: { args: { pluginId: string; observedHash: string }; result: boolean };
  update_plugin_capabilities: { args: { pluginId: string; capabilities: string[] }; result: void };
  execute_plugin_declarative_action: { args: { input: { pluginId: string; observedHash: string; actionKind: "read_workspace_file" | "fetch_browser_snapshot" | "list_skill_assets"; targetRef: string } }; result: PluginExecutionRecord };
  list_plugin_executions: { args: { pluginId: string }; result: PluginExecutionRecord[] };
  remove_plugin_manifest: { args: { pluginId: string }; result: void };
  create_agent_automation: {
    args: {
      input: {
        projectId: string;
        conversationId: string | null;
        sourceTaskId: string | null;
        workspaceScopeId: string | null;
        name: string;
        goal: string;
        scheduleKind: string;
        intervalSeconds: number;
        conditionExpr: string | null;
        nextRunAt: number | null;
        provider: string;
        accountId: string;
        model: string;
        maxActions: number;
        maxDurationMs: number;
        maxTokens: number;
        maxCostMicrousd: number;
      };
    };
    result: AgentAutomationRecord;
  };
  list_agent_automations: { args: { projectId: string | null }; result: AgentAutomationRecord[] };
  set_agent_automation_status: { args: { automationId: string; status: string }; result: AgentAutomationRecord };
  delete_agent_automation: { args: { automationId: string }; result: void };
  trigger_due_automations: { args: { automationId: string | null }; result: { triggered: number; skipped: number; errors: string[] } };
  list_automation_runs: { args: { automationId: string }; result: AutomationRunRecord[] };
  list_background_task_overview: { args: NoArgs; result: BackgroundTaskOverviewItem[] };
  list_agent_inbox: { args: NoArgs; result: AgentInboxSnapshot };
  mark_notification_read: { args: { notificationId: string }; result: void };
  dismiss_notification: { args: { notificationId: string }; result: void };
  save_task_memory: {
    args: {
      input: {
        projectId: string;
        conversationId: string | null;
        sourceTaskId: string | null;
        memoryKey: string;
        summaryText: string;
      };
    };
    result: TaskMemoryRecord;
  };
  list_task_memory: { args: { projectId: string }; result: TaskMemoryRecord[] };
  delete_task_memory: { args: { memoryId: string }; result: void };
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
