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
  arguments: Record<string, unknown>;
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
