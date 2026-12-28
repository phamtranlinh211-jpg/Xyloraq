export interface CreateTerminalRequest {
  projectId: string;
  shell: string;
  workingDirectory: string | null;
  cols: number;
  rows: number;
  maxLifetimeSeconds?: number | null;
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
