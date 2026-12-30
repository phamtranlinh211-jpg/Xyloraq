export type Page =
  | "chat"
  | "projects"
  | "library"
  | "plugins"
  | "accounts"
  | "settings"
  | "tasks"
  | "computer"
  | "terminal";

export type WorkMode = "Ask" | "Plan" | "Agent" | "Goal";

export type ThemePreference = "system" | "light" | "dark";
export type MotionPreference = "system" | "reduced" | "full";

export interface SearchPaletteAction {
  id: string;
  label: string;
  detail: string;
  keywords: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: number;
  status?: "streaming" | "complete" | "error" | "cancelled";
  errorMessage?: string;
}

export interface ProviderInfo {
  id: string;
  name: string;
  description: string;
  mark: string;
  status: "not-connected";
}

export interface NativeRuntimeInfo {
  appName: string;
  appVersion: string;
  coreLanguage: string;
  nativeRuntime: boolean;
  updaterConfigured: boolean;
  stage: string;
}

export interface ProviderStatus {
  credentialStoreAvailable: boolean;
  openaiConfigured: boolean;
  credentialError: string | null;
}

export interface AiModel {
  key: string;
  id: string;
  name: string;
  provider: string;
  providerName: string;
  accountId: string;
  accountLabel: string;
  ownedBy: string | null;
  contextLength: number | null;
  inputModalities: string[];
  outputModalities: string[];
  capabilities: {
    textInput: boolean | null;
    textOutput: boolean | null;
    streaming: boolean | null;
    tools: boolean | null;
    vision: boolean | null;
    audioInput: boolean | null;
    audioOutput: boolean | null;
  };
  promptPrice: string | null;
  completionPrice: string | null;
  deprecated: boolean | null;
}

export interface ProviderAccount {
  id: string;
  provider: string;
  label: string;
  baseUrl: string;
  isDefault: boolean;
  credentialConfigured: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface SaveProviderAccountInput {
  id?: string | null;
  provider: string;
  label: string;
  apiKey: string;
  baseUrl?: string | null;
  isDefault?: boolean;
}

export interface StreamDeltaEvent {
  requestId: string;
  delta: string;
}

export interface StreamCompleteEvent {
  requestId: string;
  responseId: string | null;
}

export interface ProjectRecord {
  id: string;
  name: string;
  rootPath: string;
  instructions: string;
  createdAt: number;
  updatedAt: number;
  lastOpenedAt: number | null;
}

export interface ConversationSummary {
  id: string;
  projectId: string | null;
  title: string;
  createdAt: number;
  updatedAt: number;
  messageCount: number;
  preview: string | null;
  pinnedAt: number | null;
  archivedAt: number | null;
  lockedAt: number | null;
}

export interface PersistedMessage extends ChatMessage {
  conversationId: string;
  model: string | null;
  updatedAt: number;
}

export interface ConversationData {
  conversation: ConversationSummary;
  messages: PersistedMessage[];
}

export interface AttachmentRecord {
  id: string;
  projectId: string | null;
  conversationId: string | null;
  displayName: string;
  filePath: string;
  extension: string | null;
  sizeBytes: number;
  mimeType: string | null;
  addedAt: number;
}

export interface AttachmentPreview {
  attachmentId: string;
  displayName: string;
  extension: string;
  sizeBytes: number;
  content: string;
}

export interface WorkspaceFolder {
  path: string;
  folderName: string;
}

export interface StorageStatus {
  ready: boolean;
  databasePath: string;
  schemaVersion: number;
}


export interface SafeDiagnosticEvent {
  timestampMs: number;
  operationId: string;
  subsystem: string;
  operation: string;
  outcome: "started" | "succeeded" | "failed" | "cancelled";
  durationMs: number | null;
}

export interface DiagnosticsPreview {
  generatedAtMs: number;
  appVersion: string;
  releaseChannel: string;
  platform: string;
  architecture: string;
  webviewVersion: string | null;
  updaterConfigured: boolean;
  updaterTarget: string;
  providerCredentialStore: {
    available: boolean;
    legacyOpenaiConfigured: boolean;
  };
  storage: {
    ready: boolean;
    schemaVersion: number | null;
    appliedMigrations: number | null;
    integrityCheck: "not_run";
  };
  counts: {
    providerAccounts: number;
    mcpServers: number;
    enabledMcpServers: number;
    connectedMcpServers: number;
  };
  providerConnectivity: "not_probed";
  recentEvents: SafeDiagnosticEvent[];
  privacy: {
    userContentIncluded: boolean;
    credentialsIncluded: boolean;
    filesystemPathsIncluded: boolean;
    automaticUploadEnabled: boolean;
  };
}
