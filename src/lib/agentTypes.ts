export interface AgentTaskSummary {
  id: string;
  projectId: string;
  conversationId?: string | null;
  parentTaskId: string | null;
  projectName: string;
  title: string;
  goal: string;
  mode: "plan" | "agent" | "goal";
  status: string;
  stepCount: number;
  completedSteps: number;
  pendingApprovals: number;
  createdAt: number;
  updatedAt: number;
}

export interface AgentTaskRecord {
  id: string;
  projectId: string;
  conversationId: string | null;
  title: string;
  goal: string;
  mode: "plan" | "agent" | "goal";
  status: string;
  createdAt: number;
  updatedAt: number;
  startedAt: number | null;
  finishedAt: number | null;
}

export interface AgentStepRecord {
  id: string;
  taskId: string;
  position: number;
  title: string;
  description: string;
  status: string;
  resultSummary: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface ToolExecutionRecord {
  id: string;
  taskId: string;
  stepId: string | null;
  toolName: string;
  argumentsJson: string;
  status: string;
  resultJson: string | null;
  errorMessage: string | null;
  createdAt: number;
  updatedAt: number;
  startedAt: number | null;
  finishedAt: number | null;
}

export interface ToolApprovalRecord {
  id: string;
  taskId: string;
  toolExecutionId: string;
  toolName: string;
  summary: string;
  status: string;
  createdAt: number;
  decidedAt: number | null;
  argumentsJson: string;
}

export interface AgentHarnessEvent {
  id: string;
  executionId: string;
  eventType: "tool_call" | "tool_approval" | "tool_result" | string;
  toolName: string;
  status: string;
  argumentsJson: string;
  resultJson: string | null;
  errorMessage: string | null;
  occurredAt: number;
}

export interface AgentTaskDetail {
  task: AgentTaskRecord;
  steps: AgentStepRecord[];
  toolExecutions: ToolExecutionRecord[];
  approvals: ToolApprovalRecord[];
  harnessEvents: AgentHarnessEvent[];
}

export interface ToolProposalResult {
  executionId: string;
  toolName: string;
  status: string;
  requiresApproval: boolean;
  approvalId: string | null;
}

export interface AgentToolTurnResult {
  outcome: "no_tool" | "tool_proposed" | "awaiting_approval" | string;
  message: string;
  proposal: ToolProposalResult | null;
  proposals: ToolProposalResult[];
}

export interface ToolExecutionResult {
  executionId: string;
  status: string;
  result: unknown | null;
  errorMessage: string | null;
}

export interface ProjectPermissions {
  projectId: string;
  readAccess: boolean;
  writeAccess: boolean;
  updatedAt: number | null;
}

export interface AgentRunEvent {
  runId: string;
  taskId: string;
  status: string;
  turn: number;
  actionsCompleted: number;
  maxActions: number;
  message: string;
}

export interface AgentRunSnapshot {
  id: string;
  taskId: string;
  provider?: string;
  accountId?: string;
  model?: string;
  status: string;
  currentTurn: number;
  actionsCompleted: number;
  maxActions: number;
  maxDurationMs?: number;
  maxTokens?: number;
  maxCostMicrousd?: number;
  usedTokens?: number;
  usedCostMicrousd?: number;
  usageStatus?: "unavailable" | "measured" | "estimated" | "partial" | string;
  message: string;
  updatedAt: number;
}


export interface WorkspaceToolCatalogEntry {
  name: string;
  description: string;
  requiresApproval: boolean;
  inputSchema: Record<string, unknown>;
}
