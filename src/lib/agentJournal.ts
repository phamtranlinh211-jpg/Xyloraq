import type { AgentStepRecord, ToolExecutionRecord } from "./agentTypes";

export interface ToolExecutionGroup {
  id: string;
  title: string;
  executions: ToolExecutionRecord[];
}

/**
 * Keep each tool call attached to the plan step it was recorded against.
 * Missing/retired step references remain visible in a separate final group.
 */
export function groupToolExecutionsByStep(
  steps: AgentStepRecord[],
  executions: ToolExecutionRecord[],
): ToolExecutionGroup[] {
  const groups: ToolExecutionGroup[] = [];
  const knownStepIds = new Set(steps.map((step) => step.id));

  for (const step of steps) {
    const linkedExecutions = executions
      .filter((execution) => execution.stepId === step.id)
      .slice()
      .sort((left, right) => left.createdAt - right.createdAt);
    if (linkedExecutions.length > 0) {
      groups.push({
        id: step.id,
        title: step.title,
        executions: linkedExecutions,
      });
    }
  }

  const unlinkedExecutions = executions
    .filter((execution) => execution.stepId === null || !knownStepIds.has(execution.stepId))
    .slice()
    .sort((left, right) => left.createdAt - right.createdAt);

  if (unlinkedExecutions.length > 0) {
    groups.push({
      id: "unlinked",
      title: "Unlinked actions",
      executions: unlinkedExecutions,
    });
  }

  return groups;
}


export type ToolExecutionKind = "file" | "directory" | "search" | "recovery" | "integration" | "tool";
export type ToolExecutionStatusKey =
  | "awaiting_approval"
  | "approved"
  | "running"
  | "succeeded"
  | "failed"
  | "denied"
  | "cancelled"
  | "unknown"
  | "recorded";

export interface ToolExecutionPresentation {
  kind: ToolExecutionKind;
  statusKey: ToolExecutionStatusKey;
  title: string;
  statusLabel: string;
  summary: string;
  unknownOutcome: boolean;
}

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseResultObject(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isJsonObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function boundedPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const path = value.trim();
  if (!path || path.length > 360) return null;
  return path;
}

function formatResultBytes(value: unknown): string | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  if (value < 1024) return Math.round(value) + " B";
  if (value < 1024 * 1024) return (value / 1024).toFixed(1) + " KB";
  return (value / (1024 * 1024)).toFixed(1) + " MB";
}

function toolExecutionKind(toolName: string): ToolExecutionKind {
  if (toolName === "workspace.create_file" || toolName === "workspace.update_file" || toolName === "workspace.read_file") return "file";
  if (toolName === "workspace.create_directory" || toolName === "workspace.list_directory" || toolName === "workspace.move_entry") return "directory";
  if (toolName === "workspace.list_trash" || toolName === "workspace.delete_entry" || toolName === "workspace.restore_entry") return "recovery";
  if (toolName === "workspace.search_text") return "search";
  if (toolName === "mcp.call") return "integration";
  return "tool";
}

function toolExecutionTitle(toolName: string): string {
  switch (toolName) {
    case "workspace.create_file": return "Create file";
    case "workspace.update_file": return "Update file";
    case "workspace.read_file": return "Read file";
    case "workspace.create_directory": return "Create directory";
    case "workspace.move_entry": return "Move file or directory";
    case "workspace.list_trash": return "List recoverable items";
    case "workspace.delete_entry": return "Move to recovery bin";
    case "workspace.restore_entry": return "Restore recovery item";
    case "workspace.list_directory": return "List directory";
    case "workspace.search_text": return "Search project";
    case "mcp.call": return "MCP tool call";
    default: return toolName.replaceAll(".", " · ").replaceAll("_", " ");
  }
}

function toolExecutionStatus(status: string): { key: ToolExecutionStatusKey; label: string } {
  switch (status) {
    case "proposed":
    case "awaiting_approval":
      return { key: "awaiting_approval", label: "Awaiting approval" };
    case "approved":
      return { key: "approved", label: "Approved · not run yet" };
    case "running":
      return { key: "running", label: "Running" };
    case "succeeded":
    case "completed":
      return { key: "succeeded", label: "Completed" };
    case "failed":
      return { key: "failed", label: "Failed" };
    case "denied":
      return { key: "denied", label: "Denied" };
    case "cancelled":
      return { key: "cancelled", label: "Cancelled" };
    case "unknown":
      return { key: "unknown", label: "Unknown outcome" };
    default:
      return { key: "recorded", label: status.replaceAll("_", " ") || "Recorded" };
  }
}

/**
 * Build one bounded unified-diff hunk for an approval preview.
 * Only the first maxChars of each input are considered; truncation is explicit.
 */
export function buildWorkspaceTextDiff(
  relativePath: string,
  before: string,
  after: string,
  maxChars = 12_000,
): string {
  if (before === after) return "No text changes are proposed.";
  const limit = Number.isFinite(maxChars) ? Math.max(256, Math.min(24_000, Math.floor(maxChars))) : 12_000;
  const beforeTruncated = before.length > limit;
  const afterTruncated = after.length > limit;
  const oldSample = before.slice(0, limit);
  const newSample = after.slice(0, limit);
  const oldLines = oldSample.length > 0 ? oldSample.split("\n") : [];
  const newLines = newSample.length > 0 ? newSample.split("\n") : [];

  let prefix = 0;
  while (
    prefix < oldLines.length
    && prefix < newLines.length
    && oldLines[prefix] === newLines[prefix]
  ) prefix += 1;

  let suffix = 0;
  while (
    suffix < oldLines.length - prefix
    && suffix < newLines.length - prefix
    && oldLines[oldLines.length - 1 - suffix] === newLines[newLines.length - 1 - suffix]
  ) suffix += 1;

  const contextBefore = Math.min(3, prefix);
  const oldStart = prefix - contextBefore;
  const newStart = oldStart;
  const contextAfter = Math.min(3, suffix);
  const oldChangeEnd = oldLines.length - suffix;
  const newChangeEnd = newLines.length - suffix;
  const oldEnd = oldLines.length - suffix + contextAfter;
  const newEnd = newLines.length - suffix + contextAfter;
  const oldCount = oldEnd - oldStart;
  const newCount = newEnd - newStart;
  const oldRangeStart = oldCount === 0 ? oldStart : oldStart + 1;
  const newRangeStart = newCount === 0 ? newStart : newStart + 1;

  const diffLines = [
    `--- a/${relativePath}`,
    `+++ b/${relativePath}`,
    `@@ -${oldRangeStart},${oldCount} +${newRangeStart},${newCount} @@`,
    ...oldLines.slice(oldStart, prefix).map((line) => " " + line),
    ...oldLines.slice(prefix, oldChangeEnd).map((line) => "-" + line),
    ...newLines.slice(prefix, newChangeEnd).map((line) => "+" + line),
    ...oldLines.slice(oldChangeEnd, oldEnd).map((line) => " " + line),
  ];
  if (beforeTruncated) diffLines.push("… Current file preview truncated after " + limit + " characters.");
  if (afterTruncated) diffLines.push("… Proposed file preview truncated after " + limit + " characters.");
  return diffLines.join("\n");
}

/**
 * Convert the native SQLite journal record into a truthful, bounded summary.
 * This is presentation only: it never infers success from a result payload or creates actions.
 */
export function describeToolExecution(execution: ToolExecutionRecord): ToolExecutionPresentation {
  const kind = toolExecutionKind(execution.toolName);
  const status = toolExecutionStatus(execution.status);
  const result = parseResultObject(execution.resultJson);
  const unknownOutcome = status.key === "unknown";

  let summary = "No structured result was recorded.";
  if (unknownOutcome) {
    summary = "The effect may have occurred. Verify the project state before retrying.";
  } else if (execution.errorMessage) {
    summary = "The native tool reported an error. Review the recorded message below.";
  } else if (result && execution.toolName === "workspace.create_file") {
    const path = boundedPath(result.relativePath);
    const bytes = formatResultBytes(result.bytes);
    if (result.created === true && result.overwroteExistingFile === false && path) {
      summary = "Created new file · " + path + (bytes ? " · " + bytes : "");
    } else {
      summary = "A file result was recorded. Open details to inspect the native output.";
    }
  } else if (result && execution.toolName === "workspace.update_file") {
    const path = boundedPath(result.relativePath);
    const bytes = formatResultBytes(result.bytes);
    const delta = typeof result.deltaBytes === "number" && Number.isFinite(result.deltaBytes)
      ? result.deltaBytes
      : null;
    if (status.key === "succeeded" && result.updated === true && path) {
      const sizeChange = delta === null ? "" : delta === 0
        ? " · same size"
        : " · " + (delta > 0 ? "+" : "") + delta + " bytes";
      summary = "Updated existing file · " + path + (bytes ? " · " + bytes : "") + sizeChange;
    } else {
      summary = "A file-update result was recorded. Open details to inspect the native output.";
    }
  } else if (result && execution.toolName === "workspace.delete_entry") {
    const path = boundedPath(result.originalPath);
    const kind = result.kind === "file" || result.kind === "directory" ? result.kind : null;
    const trashId = boundedPath(result.trashId);
    if (status.key === "succeeded" && result.deleted === true && result.recoverable === true && path && trashId && kind) {
      summary = `Moved ${kind} to recovery bin · ${path} · ID ${trashId}`;
    } else {
      summary = "A recovery-bin move was recorded. Open details to inspect the native output.";
    }
  } else if (result && execution.toolName === "workspace.restore_entry") {
    const path = boundedPath(result.relativePath);
    const kind = result.kind === "file" || result.kind === "directory" ? result.kind : null;
    if (status.key === "succeeded" && result.restored === true && result.replacedExistingEntry === false && path && kind) {
      summary = `Restored ${kind} · ${path}`;
    } else {
      summary = "A recovery restore was recorded. Open details to inspect the native output.";
    }
  } else if (result && execution.toolName === "workspace.list_trash") {
    const entries = Array.isArray(result.entries) ? result.entries : null;
    const validEntries = entries?.filter((entry) =>
      isJsonObject(entry)
      && typeof entry.trashId === "string"
      && typeof entry.originalPath === "string"
      && (entry.kind === "file" || entry.kind === "directory")
      && typeof entry.deletedAt === "number"
      && Number.isFinite(entry.deletedAt),
    ) ?? [];
    summary = status.key === "succeeded" && entries && validEntries.length === entries.length
      ? `${validEntries.length} recoverable ${validEntries.length === 1 ? "item" : "items"} available.`
      : "A recovery-bin listing was recorded. Open details to inspect the native output.";
  } else if (result && execution.toolName === "workspace.move_entry") {
    const sourcePath = boundedPath(result.sourcePath);
    const destinationPath = boundedPath(result.destinationPath);
    const kind = result.kind === "file" || result.kind === "directory" ? result.kind : null;
    if (status.key === "succeeded" && result.moved === true && result.replacedExistingEntry === false && sourcePath && destinationPath && kind) {
      summary = `Moved ${kind} · ${sourcePath} → ${destinationPath}`;
    } else {
      summary = "A move result was recorded. Open details to inspect the native output.";
    }
  } else if (result && execution.toolName === "workspace.create_directory") {
    const path = boundedPath(result.relativePath);
    if (status.key === "succeeded" && result.created === true && result.kind === "directory" && result.replacedExistingEntry === false && path) {
      summary = "Created new directory · " + path;
    } else {
      summary = "A directory-creation result was recorded. Open details to inspect the native output.";
    }
  } else if (result && execution.toolName === "workspace.read_file") {
    const path = boundedPath(result.relativePath);
    const bytes = formatResultBytes(result.bytes);
    summary = path
      ? "Read " + path + (bytes ? " · " + bytes : "")
      : "A file-read result was recorded. Open details to inspect the native output.";
  } else if (result && execution.toolName === "workspace.list_directory") {
    const entries = Array.isArray(result.entries) ? result.entries.length : null;
    const limit = typeof result.limit === "number" && Number.isFinite(result.limit) ? result.limit : null;
    summary = entries === null
      ? "A directory result was recorded. Open details to inspect the native output."
      : String(entries) + (limit !== null && entries >= limit ? " or more" : "") + " entries returned";
  } else if (result && execution.toolName === "workspace.search_text") {
    const matches = Array.isArray(result.matches) ? result.matches.length : null;
    const filesScanned = typeof result.filesScanned === "number" ? result.filesScanned : null;
    if (matches !== null) {
      summary = String(matches) + " matches"
        + (filesScanned !== null ? " across " + filesScanned + " files" : "")
        + (result.truncated === true ? " · results capped" : "");
    } else {
      summary = "A search result was recorded. Open details to inspect the native output.";
    }
  } else if (execution.resultJson) {
    summary = "The native tool returned a result. Open details to inspect its output.";
  } else if (status.key === "awaiting_approval") {
    summary = "This action is saved and waiting for your approval.";
  } else if (status.key === "approved") {
    summary = "Approval was recorded; native execution has not yet been confirmed.";
  } else if (status.key === "running") {
    summary = "The native tool is still running.";
  } else if (status.key === "failed") {
    summary = "The native tool did not complete successfully.";
  } else if (status.key === "denied") {
    summary = "Approval was denied; the action was not executed.";
  } else if (status.key === "cancelled") {
    summary = "The action was cancelled.";
  }

  return {
    kind,
    statusKey: status.key,
    title: toolExecutionTitle(execution.toolName),
    statusLabel: status.label,
    summary,
    unknownOutcome,
  };
}


/**
 * Format elapsed time only when the native journal recorded both endpoints.
 * Unknown outcomes use the recorded interval to the uncertainty transition; the
 * neutral label does not imply that the operation completed.
 */
export function formatToolExecutionElapsed(execution: ToolExecutionRecord): string | null {
  const startedAt = execution.startedAt;
  const finishedAt = execution.finishedAt;
  if (
    typeof startedAt !== "number"
    || !Number.isFinite(startedAt)
    || typeof finishedAt !== "number"
    || !Number.isFinite(finishedAt)
    || finishedAt < startedAt
  ) {
    return null;
  }

  const elapsedMs = Math.round(finishedAt - startedAt);
  if (elapsedMs < 1_000) return elapsedMs + " ms";
  if (elapsedMs < 60_000) return (elapsedMs / 1_000).toFixed(1) + " s";

  const totalSeconds = Math.floor(elapsedMs / 1_000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) return minutes + "m " + seconds + "s";

  const hours = Math.floor(minutes / 60);
  return hours + "h " + (minutes % 60) + "m";
}


export type AgentStepResultTone = "success" | "danger" | "warning" | "info" | "muted";

/** Map persisted step states to a restrained semantic tone for optional result summaries. */
export function getAgentStepResultTone(status: string): AgentStepResultTone {
  switch (status) {
    case "completed": return "success";
    case "failed": return "danger";
    case "interrupted":
    case "awaiting_approval": return "warning";
    case "running": return "info";
    case "pending":
    case "skipped":
    default: return "muted";
  }
}
