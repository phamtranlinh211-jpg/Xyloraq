export interface ComputerStatus {
  supported: boolean;
  enabled: boolean;
  stopped: boolean;
  pendingActions: number;
  generation: number;
}

export interface MouseRuntimeSnapshot {
  running: boolean;
  queueCapacity: number;
  queued: number;
  active: number;
  completed: number;
  rejected: number;
  cancelled: number;
  queuedJobIds: number[];
  activeJobId: number | null;
  lastCompletedJobId: number | null;
  lastSubmittedJobId: number | null;
}

export interface DisplayMonitor {
  id: string;
  name: string;
  left: number;
  top: number;
  width: number;
  height: number;
  primary: boolean;
}

export interface ScreenCapture {
  dataUrl: string;
  width: number;
  height: number;
  originX: number;
  originY: number;
  capturedAt: number;
  format: string;
  monitors: DisplayMonitor[];
}

export interface UiElementSummary {
  depth: number;
  name: string;
  controlType: string;
  automationControlType?: string;
  className: string;
  automationId: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
  enabled: boolean;
  offscreen: boolean;
  password: boolean;
  valueHidden: boolean;
}

export interface UiTreeSnapshot {
  capturedAt: number;
  itemCount: number;
  truncated: boolean;
  items: UiElementSummary[];
}

export interface ComputerPreparedAction {
  id: string;
  summary: string;
  preview: string | null;
  expiresAt: number;
}

export interface DesktopObservation {
  capturedAt: number;
  screen: ScreenCapture;
  uiTree: UiTreeSnapshot;
}

export interface ComputerActionResult {
  message: string;
  dispatched: boolean;
  verification: string;
  cursorX: number;
  cursorY: number;
}

export interface ComputerActionInput {
  kind: "click" | "typeText" | "pressKey" | "scroll";
  x?: number | null;
  y?: number | null;
  button?: string | null;
  text?: string | null;
  key?: string | null;
  delta?: number | null;
}

export interface McpServerRecord {
  id: string;
  name: string;
  transport: string;
  command: string;
  args: string[];
  workingDirectory: string | null;
  envKeys: string[];
  enabled: boolean;
  trusted: boolean;
  connected: boolean;
  toolCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface McpToolRecord {
  id: string;
  serverId: string;
  toolName: string;
  title: string | null;
  description: string | null;
  inputSchema: Record<string, unknown>;
  annotations: Record<string, unknown> | null;
  discoveredAt: number;
}

export interface McpApprovalRecord {
  id: string;
  serverId: string;
  toolName: string;
  argumentsJson: string;
  status: string;
  resultJson: string | null;
  errorMessage: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface SaveMcpServerInput {
  name: string;
  command: string;
  args: string[];
  workingDirectory: string | null;
  environment: Record<string, string>;
}

export interface PrepareMcpToolCallInput {
  serverId: string;
  toolName: string;
  arguments: unknown;
}

export interface SkillRecord {
  id: string;
  name: string;
  description: string;
  scope: "user" | "project" | "app";
  projectId: string | null;
  sourcePath: string;
  trusted: boolean;
  enabled: boolean;
  compatibility: string | null;
  lastScannedAt: number;
}

export interface SkillContent {
  skill: SkillRecord;
  content: string;
}

export interface TerminalSessionInfo {
  sessionId: string;
  projectId: string;
  shell: string;
  workingDirectory: string;
  processId: number;
  status: string;
  startedAt: number;
  maxLifetimeSeconds: number;
  outputBytes: number;
}

export interface TerminalEvent {
  sessionId: string;
  eventType: "output" | "exit" | "warning" | "readError";
  dataBase64: string | null;
  message: string | null;
  exitCode: number | null;
  sequenceStart: number | null;
}

export interface TerminalOutputSnapshot {
  sessionId: string;
  fromSequence: number;
  throughSequence: number;
  dataBase64: string;
  truncated: boolean;
}

export interface CreateTerminalRequest {
  projectId: string;
  shell: string;
  workingDirectory: string | null;
  cols: number;
  rows: number;
  maxLifetimeSeconds: number | null;
}

export interface DeveloperCommandResult {
  projectId: string;
  action: string;
  commandLabel: string;
  exitCode: number | null;
  success: boolean;
  timedOut: boolean;
  truncated: boolean;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export interface AvailableProjectCheck {
  id: string;
  label: string;
  commandPreview: string;
  warning: string;
}

export interface ProjectCheckProposal {
  proposalId: string;
  projectId: string;
  action: string;
  commandPreview: string;
  warning: string;
  expiresAt: number;
}

export interface AgentRunStartResult {
  runId: string;
  taskId: string;
  maxActions: number;
  status: string;
}

export type DatabaseMaintenanceCommand =
  | "backup_database"
  | "check_database_integrity"
  | "verify_database_backup"
  | "stage_database_restore"
  | "cancel_staged_database_restore";

export interface FallbackCandidate {
  provider: string;
  accountId: string;
  accountLabel: string;
  modelId: string;
  modelName: string;
  reason: string;
}

export interface LegacyOpenAIModel {
  id: string;
  object: string;
  created: number | null;
  ownedBy: string | null;
  shutdownDate: string | null;
}

export interface LegacyOpenAIChatRequest {
  requestId: string;
  model: string;
  messages: Array<{ role: string; content: string }>;
}
