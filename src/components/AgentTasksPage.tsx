import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CirclePause,
  CirclePlay,
  Clock3,
  ListTodo,
  LoaderCircle,
  FileText,
  FolderOpen,
  Search,
  Plug,
  Wrench,
  Plus,
  RefreshCw,
  ShieldCheck,
  Square,
  X,
} from "lucide-react";
import type { AiModel, ProjectRecord } from "../lib/types";
import PageHeading from "./PageHeading";
import PageEmptyState from "./PageEmptyState";
import Tooltip from "./Tooltip";
import { buildWorkspaceTextDiff, describeToolExecution, formatToolExecutionElapsed, getAgentStepResultTone, groupToolExecutionsByStep } from "../lib/agentJournal";
import { invokeTyped } from "../lib/tauriCommands";
import { DEFAULT_AGENT_BUDGET } from "../lib/agentBudgets";
import { errorText } from "../lib/errorText";
import AutomationInboxPanel from "./AutomationInboxPanel";
import type { AgentRunEvent, AgentRunSnapshot } from "../lib/agentTypes";
import type {
  AgentStepRecord,
  AgentTaskDetail,
  AgentTaskSummary,
  ToolApprovalRecord,
  ToolExecutionRecord,
} from "../lib/agentTypes";

const DEFAULT_RUN_ACTIONS_BUDGET = DEFAULT_AGENT_BUDGET.maxActions;
const MAX_FILE_APPROVAL_PREVIEW_CHARS = 12_000;

interface WorkspaceUpdatePreview {
  path: string;
  expectedSha256: string;
  beforeContent: string | null;
  beforeBytes: number | null;
  proposedBytes: number;
  proposedContent: string;
}

function getWorkspaceUpdatePreview(
  approval: ToolApprovalRecord,
  executions: ToolExecutionRecord[],
): WorkspaceUpdatePreview | null {
  if (approval.toolName !== "workspace.update_file") return null;
  try {
    const args = JSON.parse(approval.argumentsJson) as Record<string, unknown>;
    if (
      typeof args.path !== "string"
      || typeof args.expectedSha256 !== "string"
      || typeof args.content !== "string"
    ) return null;

    const path = args.path.replaceAll("\\", "/");
    const expectedSha256 = args.expectedSha256.toLowerCase();
    const matchingRead = [...executions].reverse().find((execution) => {
      if (execution.toolName !== "workspace.read_file" || execution.status !== "succeeded" || !execution.resultJson) return false;
      try {
        const result = JSON.parse(execution.resultJson) as Record<string, unknown>;
        return typeof result.relativePath === "string"
          && result.relativePath.replaceAll("\\", "/") === path
          && typeof result.sha256 === "string"
          && result.sha256.toLowerCase() === expectedSha256;
      } catch {
        return false;
      }
    });
    let beforeContent: string | null = null;
    let beforeBytes: number | null = null;
    if (matchingRead?.resultJson) {
      const result = JSON.parse(matchingRead.resultJson) as Record<string, unknown>;
      if (typeof result.content === "string") beforeContent = result.content;
      if (typeof result.bytes === "number" && Number.isFinite(result.bytes) && result.bytes >= 0) beforeBytes = result.bytes;
    }
    return {
      path,
      expectedSha256,
      beforeContent,
      beforeBytes,
      proposedBytes: new TextEncoder().encode(args.content).length,
      proposedContent: args.content,
    };
  } catch {
    return null;
  }
}

function boundedFilePreview(value: string): string {
  return value.length > MAX_FILE_APPROVAL_PREVIEW_CHARS
    ? `${value.slice(0, MAX_FILE_APPROVAL_PREVIEW_CHARS)}\n… Preview truncated at 12,000 characters.`
    : value;
}

function getWorkspaceCreateDirectoryPath(approval: ToolApprovalRecord): string | null {
  if (approval.toolName !== "workspace.create_directory") return null;
  try {
    const args = JSON.parse(approval.argumentsJson) as Record<string, unknown>;
    if (typeof args.path !== "string" || !args.path.trim()) return null;
    return args.path.replaceAll("\\", "/");
  } catch {
    return null;
  }
}

function getWorkspaceCreateFilePreview(approval: ToolApprovalRecord): { path: string; content: string } | null {
  if (approval.toolName !== "workspace.create_file") return null;
  try {
    const args = JSON.parse(approval.argumentsJson) as Record<string, unknown>;
    if (typeof args.path !== "string" || !args.path.trim() || typeof args.content !== "string") return null;
    return { path: args.path.replaceAll("\\", "/"), content: args.content };
  } catch {
    return null;
  }
}

function getWorkspaceMovePreview(approval: ToolApprovalRecord): { sourcePath: string; destinationPath: string } | null {
  if (approval.toolName !== "workspace.move_entry") return null;
  try {
    const args = JSON.parse(approval.argumentsJson) as Record<string, unknown>;
    if (
      typeof args.sourcePath !== "string" || !args.sourcePath.trim()
      || typeof args.destinationPath !== "string" || !args.destinationPath.trim()
    ) return null;
    return {
      sourcePath: args.sourcePath.replaceAll("\\", "/"),
      destinationPath: args.destinationPath.replaceAll("\\", "/"),
    };
  } catch {
    return null;
  }
}

function getWorkspaceDeletePath(approval: ToolApprovalRecord): string | null {
  if (approval.toolName !== "workspace.delete_entry") return null;
  try {
    const args = JSON.parse(approval.argumentsJson) as Record<string, unknown>;
    return typeof args.path === "string" && args.path.trim() ? args.path.replaceAll("\\", "/") : null;
  } catch {
    return null;
  }
}

function getWorkspaceRestoreId(approval: ToolApprovalRecord): string | null {
  if (approval.toolName !== "workspace.restore_entry") return null;
  try {
    const args = JSON.parse(approval.argumentsJson) as Record<string, unknown>;
    return typeof args.trashId === "string" && args.trashId.trim() ? args.trashId : null;
  } catch {
    return null;
  }
}

function getWorkspaceRestoreOriginalPath(
  approval: ToolApprovalRecord,
  executions: ToolExecutionRecord[],
): string | null {
  const trashId = getWorkspaceRestoreId(approval);
  if (!trashId) return null;
  for (const execution of [...executions].reverse()) {
    if (execution.toolName !== "workspace.list_trash" || execution.status !== "succeeded" || !execution.resultJson) continue;
    try {
      const result = JSON.parse(execution.resultJson) as Record<string, unknown>;
      if (!Array.isArray(result.entries)) continue;
      const match = result.entries.find((entry) => {
        if (typeof entry !== "object" || entry === null || Array.isArray(entry)) return false;
        const value = entry as Record<string, unknown>;
        return value.trashId === trashId && typeof value.originalPath === "string";
      }) as Record<string, unknown> | undefined;
      if (typeof match?.originalPath === "string") return match.originalPath;
    } catch {
      continue;
    }
  }
  return null;
}

interface WorkspaceTrashEntryPreview {
  trashId: string;
  originalPath: string;
  kind: "file" | "directory";
  deletedAt: number;
}

function getWorkspaceTrashEntries(resultJson: string | null): WorkspaceTrashEntryPreview[] | null {
  if (!resultJson) return null;
  try {
    const result = JSON.parse(resultJson) as Record<string, unknown>;
    if (!Array.isArray(result.entries)) return null;
    return result.entries.flatMap((entry): WorkspaceTrashEntryPreview[] => {
      if (typeof entry !== "object" || entry === null || Array.isArray(entry)) return [];
      const value = entry as Record<string, unknown>;
      if (
        typeof value.trashId !== "string"
        || typeof value.originalPath !== "string"
        || (value.kind !== "file" && value.kind !== "directory")
        || typeof value.deletedAt !== "number"
        || !Number.isFinite(value.deletedAt)
      ) return [];
      return [{
        trashId: value.trashId,
        originalPath: value.originalPath,
        kind: value.kind,
        deletedAt: value.deletedAt,
      }];
    });
  } catch {
    return null;
  }
}


interface AgentTasksPageProps {
  projects: ProjectRecord[];
  models: AiModel[];
  selectedModel: string;
  runtimeReady: boolean;
  onToast: (message: string) => void;
}

function statusLabel(status: string): string {
  return status.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function isTerminal(status: string): boolean {
  return ["completed", "failed", "cancelled", "interrupted"].includes(status);
}

function formatApprovalArguments(approval: ToolApprovalRecord): string {
  try {
    const parsed = JSON.parse(approval.argumentsJson) as Record<string, unknown>;
    if (approval.toolName.startsWith("computer.")) {
      if (
        typeof parsed.controlGeneration !== "number"
        || typeof parsed.arguments !== "object"
        || parsed.arguments === null
        || Array.isArray(parsed.arguments)
      ) {
        return "The stored Computer Control approval envelope is invalid. Do not approve this action; refresh the task.";
      }
      return JSON.stringify(parsed.arguments, null, 2);
    }
    return JSON.stringify(parsed, null, 2);
  } catch {
    return "Arguments could not be formatted.";
  }
}

function isWin32Coordinate(value: unknown): value is number {
  return typeof value === "number"
    && Number.isInteger(value)
    && value >= -2147483648
    && value <= 2147483647;
}

function isAgentComputerUiaTarget(value: unknown, allowEdit: boolean): boolean {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const target = value as Record<string, unknown>;
  const role = typeof target.controlType === "string" ? target.controlType.trim().toLowerCase() : "";
  const allowed = ["button", "checkbox", "check box", "radiobutton", "radio button", "menuitem", "menu item", "tabitem", "tab item", "hyperlink"];
  if (allowEdit) allowed.push("edit");
  return typeof target.name === "string"
    && target.name.trim().length > 0
    && target.name.length <= 160
    && allowed.includes(role)
    && isWin32Coordinate(target.left)
    && isWin32Coordinate(target.top)
    && isWin32Coordinate(target.right)
    && isWin32Coordinate(target.bottom)
    && target.right > target.left
    && target.bottom > target.top
    && Object.keys(target).length === 6;
}

function isComputerApprovalEnvelopeValid(approval: ToolApprovalRecord): boolean {
  if (!approval.toolName.startsWith("computer.")) return true;
  try {
    const parsed = JSON.parse(approval.argumentsJson) as Record<string, unknown>;
    if (
      !Number.isSafeInteger(parsed.controlGeneration)
      || typeof parsed.controlGeneration !== "number"
      || parsed.controlGeneration < 0
      || typeof parsed.arguments !== "object"
      || parsed.arguments === null
      || Array.isArray(parsed.arguments)
    ) return false;
    const args = parsed.arguments as Record<string, unknown>;
    if (approval.toolName === "computer.observe") return Object.keys(args).length === 0;
    if (approval.toolName === "computer.analyze_screen") {
      return typeof args.objective === "string" && args.objective.trim().length > 0
        && args.objective.length <= 2000 && Object.keys(args).length === 1;
    }
    const validGuestToken = typeof args.observationId === "string"
      && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(args.observationId)
      && Number.isSafeInteger(args.observationCapturedAt)
      && typeof args.observationCapturedAt === "number"
      && args.observationCapturedAt > 0
      && Number.isSafeInteger(args.x)
      && typeof args.x === "number" && args.x >= 0
      && Number.isSafeInteger(args.y)
      && typeof args.y === "number" && args.y >= 0;
    if (approval.toolName === "computer.guest_click") {
      return validGuestToken && ["left", "right", "middle"].includes(String(args.button))
        && Object.keys(args).length === 5;
    }
    if (approval.toolName === "computer.guest_scroll") {
      return validGuestToken
        && Number.isSafeInteger(args.deltaX) && typeof args.deltaX === "number" && args.deltaX >= -10 && args.deltaX <= 10
        && Number.isSafeInteger(args.deltaY) && typeof args.deltaY === "number" && args.deltaY >= -10 && args.deltaY <= 10
        && (args.deltaX !== 0 || args.deltaY !== 0)
        && Object.keys(args).length === 6;
    }
    if (approval.toolName === "computer.guest_type_text") {
      return validGuestToken && typeof args.text === "string"
        && args.text.length > 0 && args.text.length <= 2000
        && /^[\x20-\x7E\n\r\t]+$/.test(args.text)
        && Object.keys(args).length === 5;
    }
    if (approval.toolName === "computer.guest_press_key") {
      return validGuestToken
        && ["enter", "tab", "escape", "backspace", "delete", "up", "down", "left", "right", "home", "end", "pageup", "pagedown", "space"].includes(String(args.key))
        && Object.keys(args).length === 5;
    }
    if (approval.toolName === "computer.invoke_control") {
      return typeof args.observationId === "string"
        && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(args.observationId)
        && Number.isSafeInteger(args.observationCapturedAt)
        && typeof args.observationCapturedAt === "number"
        && args.observationCapturedAt > 0
        && isAgentComputerUiaTarget(args.target, false)
        && Object.keys(args).length === 3;
    }
    if (approval.toolName === "computer.set_value") {
      return typeof args.observationId === "string"
        && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(args.observationId)
        && Number.isSafeInteger(args.observationCapturedAt)
        && typeof args.observationCapturedAt === "number"
        && args.observationCapturedAt > 0
        && isAgentComputerUiaTarget(args.target, true)
        && (args.target as Record<string, unknown>).controlType?.toString().toLowerCase() === "edit"
        && typeof args.value === "string"
        && args.value.length <= 8192
        && Object.keys(args).length === 4;
    }
    return false;
  } catch {
    return false;
  }
}

function getComputerApprovalDisclosure(approval: ToolApprovalRecord): string | null {
  if (approval.toolName === "computer.observe") {
    return "This captures one paired Windows observation. Only bounded visible UI labels, control types, bounds and monitor geometry enter Agent history. Mouse coordinates, screenshot pixels and password/hidden-field values are excluded. Visible UI metadata may be sent to the selected model on a later Agent turn.";
  }
  if (approval.toolName === "computer.analyze_screen") {
    return "This captures the active isolated QEMU guest when one is running; otherwise it captures the Windows desktop. Screenshot pixels are sent to the selected AI provider for vision analysis. Private content visible on screen may be exposed. Nothing is captured or transferred until you approve.";
  }
  if (approval.toolName === "computer.guest_click") {
    return "This clicks only inside the isolated QEMU guest at the exact coordinates shown. The screenshot token is single-use and expires after 60 seconds. Your Windows mouse is not moved.";
  }
  if (approval.toolName === "computer.guest_scroll") {
    return "This scrolls only inside the isolated QEMU guest by the exact wheel steps shown. It does not move or scroll your Windows desktop.";
  }
  if (approval.toolName === "computer.guest_type_text") {
    return "This clicks inside the isolated QEMU guest and types the exact ASCII text shown in the approval. It does not type into Windows or use the host keyboard.";
  }
  if (approval.toolName === "computer.guest_press_key") {
    return "This clicks inside the isolated QEMU guest and presses the exact key shown. It does not send input to Windows.";
  }
  if (approval.toolName === "computer.invoke_control") {
    return "This invokes one exact control from the latest task observation through Windows UI Automation. It does not move the physical pointer or inject mouse/keyboard input. The target must still be unique and unchanged when the action runs.";
  }
  if (approval.toolName === "computer.set_value") {
    return "This sets the exact text shown above in one observed non-password Edit control through UI Automation. It does not move the physical pointer or inject keyboard input. Hidden, password, read-only or stale controls are rejected.";
  }
  return null;
}

export default function AgentTasksPage({ projects, models, selectedModel, runtimeReady, onToast }: AgentTasksPageProps) {
  const [tasks, setTasks] = useState<AgentTaskSummary[]>([]);
  const [approvals, setApprovals] = useState<ToolApprovalRecord[]>([]);
  const [selectedTask, setSelectedTask] = useState<AgentTaskDetail | null>(null);
  const [latestRun, setLatestRun] = useState<AgentRunSnapshot | null>(null);
  const [selectedProject, setSelectedProject] = useState("");
  const [title, setTitle] = useState("");
  const [goal, setGoal] = useState("");
  const [stepTitle, setStepTitle] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const createTaskTriggerRef = useRef<HTMLButtonElement | null>(null);
  const createTaskProjectRef = useRef<HTMLSelectElement | null>(null);
  const previousShowCreateRef = useRef(false);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [planInFlight, setPlanInFlight] = useState(false);
  const [toolTurnInFlight, setToolTurnInFlight] = useState(false);
  const [toolRunProgress, setToolRunProgress] = useState(0);
  useEffect(() => {
    if (showCreate) {
      createTaskProjectRef.current?.focus();
    } else if (previousShowCreateRef.current) {
      createTaskTriggerRef.current?.focus();
    }
    previousShowCreateRef.current = showCreate;
  }, [showCreate]);

  const plannerModel = models.find((model) => model.key === selectedModel) ?? null;
  const executionJournalGroups = selectedTask
    ? groupToolExecutionsByStep(selectedTask.steps, selectedTask.toolExecutions)
    : [];

  const refresh = useCallback(async () => {
    if (!runtimeReady) return;
    setLoading(true);
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const [taskList, approvalList] = await Promise.all([
        invokeTyped(invoke, "list_agent_tasks", {}),
        invokeTyped(invoke, "list_pending_tool_approvals", {}),
      ]);
      setTasks(taskList);
      setApprovals(approvalList);
    } catch (error) {
      onToast(`Could not refresh agent tasks: ${errorText(error)}`);
    } finally {
      setLoading(false);
    }
  }, [runtimeReady, onToast]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let disposed = false;
    void import("@tauri-apps/api/event").then(({ listen }) => listen<AgentRunEvent>("xyloraq-agent-run", async ({ payload }) => {
      setToolRunProgress(payload.turn);
      setLatestRun({
        id: payload.runId,
        taskId: payload.taskId,
        status: payload.status,
        currentTurn: payload.turn,
        actionsCompleted: payload.actionsCompleted,
        maxActions: payload.maxActions,
        message: payload.message,
        updatedAt: Date.now(),
      });
      setToolTurnInFlight(payload.status === "running");
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        const detail = await invokeTyped(invoke, "load_agent_task", { taskId: payload.taskId });
        setSelectedTask((current) => current?.task.id === payload.taskId ? detail : current);
        const [taskList, approvalList] = await Promise.all([
          invokeTyped(invoke, "list_agent_tasks", {}),
          invokeTyped(invoke, "list_pending_tool_approvals", {}),
        ]);
        setTasks(taskList);
        setApprovals(approvalList);
      } catch (error) {
        onToast(`Could not refresh Agent run status: ${errorText(error)}`);
      }
      if (payload.status !== "running") {
        setToolRunProgress(payload.turn);
        onToast(payload.message);
      }
    })).then((handler) => {
      if (disposed) handler();
      else unlisten = handler;
    }).catch((error) => onToast(`Could not subscribe to Agent run events: ${errorText(error)}`));
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [onToast]);


  async function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedProject || !title.trim() || !goal.trim() || busyAction || planInFlight || toolTurnInFlight) return;
    setBusyAction("create");
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const task = await invokeTyped(invoke, "create_agent_task", {
        projectId: selectedProject,
        conversationId: null,
        title: title.trim(),
        goal: goal.trim(),
        mode: "plan",
        workspaceScopeId: null,
      });
      const detail = await invokeTyped(invoke, "load_agent_task", { taskId: task.id });
      setSelectedTask(detail);
      setTitle("");
      setGoal("");
      setShowCreate(false);
      await refreshListOnly();
      onToast("Task saved. Generate an AI plan from the task details when you are ready.");
    } catch (error) {
      onToast(`Could not create task: ${errorText(error)}`);
    } finally {
      setBusyAction(null);
    }
  }

  async function refreshListOnly() {
    const { invoke } = await import("@tauri-apps/api/core");
    const [taskList, approvalList] = await Promise.all([
      invokeTyped(invoke, "list_agent_tasks", {}),
      invokeTyped(invoke, "list_pending_tool_approvals", {}),
    ]);
    setTasks(taskList);
    setApprovals(approvalList);
  }

  async function openTask(taskId: string) {
    if (planInFlight || toolTurnInFlight || busyAction) return;
    setBusyAction(`open:${taskId}`);
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const detail = await invokeTyped(invoke, "load_agent_task", { taskId });
      setSelectedTask(detail);
      const run = await invokeTyped(invoke, "load_latest_agent_run", { taskId });
      setLatestRun(run);
      setToolRunProgress(run?.currentTurn ?? 0);
      setToolTurnInFlight(run?.status === "running");
    } catch (error) {
      onToast(`Could not open task: ${errorText(error)}`);
    } finally {
      setBusyAction(null);
    }
  }

  async function taskAction(action: "pause" | "resume" | "complete" | "cancel") {
    if (!selectedTask || busyAction || ((planInFlight || toolTurnInFlight) && action !== "pause" && action !== "cancel")) return;
    setBusyAction(action);
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invokeTyped(invoke, "update_agent_task_action", { taskId: selectedTask.task.id, action });
      const detail = await invokeTyped(invoke, "load_agent_task", { taskId: selectedTask.task.id });
      setSelectedTask(detail);
      await refreshListOnly();
    } catch (error) {
      onToast(`Could not ${action} task: ${errorText(error)}`);
    } finally {
      setBusyAction(null);
    }
  }

  async function generatePlan() {
    if (!selectedTask || !plannerModel || busyAction || planInFlight) {
      if (!plannerModel) onToast("Select a connected model in the chat composer before generating a plan.");
      return;
    }
    setPlanInFlight(true);
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const detail = await invokeTyped(invoke, "generate_agent_plan", {
        taskId: selectedTask.task.id,
        provider: plannerModel.provider,
        accountId: plannerModel.accountId,
        model: plannerModel.id,
      });
      setSelectedTask(detail);
      await refreshListOnly();
      onToast(`AI plan generated with ${plannerModel.name}. Review the steps before proposing any actions.`);
    } catch (error) {
      onToast(`Could not generate the AI plan: ${errorText(error)}`);
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        setSelectedTask(await invokeTyped(invoke, "load_agent_task", { taskId: selectedTask.task.id }));
        await refreshListOnly();
      } catch (refreshError) {
        onToast(`Could not refresh task state: ${errorText(refreshError)}`);
      }
    } finally {
      setPlanInFlight(false);
    }
  }

  async function askNextAction() {
    if (!selectedTask || !plannerModel || busyAction || planInFlight || toolTurnInFlight) {
      if (!plannerModel) onToast("Select a connected model in the chat composer before running the Agent.");
      return;
    }
    const taskId = selectedTask.task.id;
    setToolTurnInFlight(true);
    setToolRunProgress(0);
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const run = await invokeTyped(invoke, "start_agent_run", {
        taskId,
        provider: plannerModel.provider,
        accountId: plannerModel.accountId,
        model: plannerModel.id,
        maxActions: DEFAULT_AGENT_BUDGET.maxActions,
        maxDurationMs: DEFAULT_AGENT_BUDGET.timeMinutes * 60_000,
        maxTokens: DEFAULT_AGENT_BUDGET.maxTokens,
        maxCostMicrousd: Math.ceil(DEFAULT_AGENT_BUDGET.costUsd * 1_000_000),
        promptPricePerToken: plannerModel.promptPrice ?? null,
        completionPricePerToken: plannerModel.completionPrice ?? null,
      });
      setLatestRun({ id: run.runId, taskId, status: run.status, currentTurn: 0, actionsCompleted: 0, maxActions: run.maxActions, message: "Agent run started.", updatedAt: Date.now() });
      onToast(`Agent run started (${run.maxActions} action limit) with ${plannerModel.name}. The Rust runtime now owns the run; you can navigate away from this page.`);
      try {
        const detail = await invokeTyped(invoke, "load_agent_task", { taskId });
        setSelectedTask(detail);
        await refreshListOnly();
      } catch (refreshError) {
        onToast(`The Agent run has started, but the task view could not refresh: ${errorText(refreshError)}`);
      }
    } catch (error) {
      setToolTurnInFlight(false);
      onToast(`Could not start the Agent run: ${errorText(error)}`);
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        setSelectedTask(await invokeTyped(invoke, "load_agent_task", { taskId }));
        await refreshListOnly();
      } catch (refreshError) {
        onToast(`Could not refresh task state: ${errorText(refreshError)}`);
      }
    }
  }

  async function resumeInterruptedRun() {
    if (!selectedTask || !latestRun || latestRun.status !== "interrupted" || busyAction || toolTurnInFlight) return;
    const taskId = selectedTask.task.id;
    setBusyAction("resume-agent-run");
    setToolTurnInFlight(true);
    setToolRunProgress(latestRun.currentTurn);
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const run = await invokeTyped(invoke, "resume_agent_run", { runId: latestRun.id });
      setLatestRun({ ...latestRun, status: run.status, message: run.status === "limit_reached" ? "The prior run reached its turn limit; the task is ready for a new run." : "Resumed after checking the execution journal.", updatedAt: Date.now() });
      if (run.status === "limit_reached") {
        setToolTurnInFlight(false);
        onToast(`The previous run had reached its configured ${latestRun.maxActions}-action limit. The task is ready; start a new Agent run to continue.`);
      } else {
        setToolTurnInFlight(true);
        onToast(`Resumed the previous Agent run at turn ${latestRun.currentTurn + 1}/${run.maxActions}. No uncertain or unstarted tool action was replayed.`);
      }
      try {
        const detail = await invokeTyped(invoke, "load_agent_task", { taskId });
        setSelectedTask(detail);
        await refreshListOnly();
      } catch (refreshError) {
        onToast(`The previous Agent run has resumed, but the task view could not refresh: ${errorText(refreshError)}`);
      }
    } catch (error) {
      setToolTurnInFlight(false);
      onToast(`Could not safely resume the Agent run: ${errorText(error)}`);
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        setSelectedTask(await invokeTyped(invoke, "load_agent_task", { taskId }));
        setLatestRun(await invokeTyped(invoke, "load_latest_agent_run", { taskId }));
        await refreshListOnly();
      } catch (refreshError) {
        onToast(`Could not refresh interrupted run state: ${errorText(refreshError)}`);
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function addStep(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedTask || !stepTitle.trim() || busyAction || planInFlight || toolTurnInFlight) return;
    setBusyAction("add-step");
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invokeTyped(invoke, "add_agent_step", {
        taskId: selectedTask.task.id,
        title: stepTitle.trim(),
        description: "",
      });
      setStepTitle("");
      setSelectedTask(await invokeTyped(invoke, "load_agent_task", { taskId: selectedTask.task.id }));
      await refreshListOnly();
    } catch (error) {
      onToast(`Could not add task step: ${errorText(error)}`);
    } finally {
      setBusyAction(null);
    }
  }

  async function markStep(step: AgentStepRecord, nextStatus: "completed" | "skipped") {
    if (!selectedTask || busyAction || planInFlight || toolTurnInFlight) return;
    setBusyAction(`step:${step.id}`);
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invokeTyped(invoke, "update_agent_step_status", {
        stepId: step.id,
        status: nextStatus,
        resultSummary: nextStatus === "completed" ? "Marked complete by the user." : "Skipped by the user.",
      });
      setSelectedTask(await invokeTyped(invoke, "load_agent_task", { taskId: selectedTask.task.id }));
      await refreshListOnly();
    } catch (error) {
      onToast(`Could not update step: ${errorText(error)}`);
    } finally {
      setBusyAction(null);
    }
  }

  async function resolveApproval(approval: ToolApprovalRecord, approved: boolean) {
    if (busyAction) return;
    setBusyAction(`approval:${approval.id}`);
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invokeTyped(invoke, "decide_tool_approval", { approvalId: approval.id, approved });
      if (approved) {
        const result = await invokeTyped(invoke, "execute_project_tool", { executionId: approval.toolExecutionId });
        if (result.status === "succeeded") onToast(`Approved action completed: ${approval.summary}`);
        else if (result.status === "unknown") onToast(`Action outcome is uncertain: ${approval.summary}. Verify its effect before proposing another action.`);
        else onToast(`Approved action failed: ${result.errorMessage ?? "Unknown error"}`);
      } else {
        onToast("Action denied. The task has been paused for review.");
      }
      if (selectedTask?.task.id === approval.taskId) {
        setSelectedTask(await invokeTyped(invoke, "load_agent_task", { taskId: approval.taskId }));
      }
      await refreshListOnly();
    } catch (error) {
      onToast(`Could not resolve approval: ${errorText(error)}`);
      try {
        if (selectedTask?.task.id === approval.taskId) {
          const { invoke } = await import("@tauri-apps/api/core");
          setSelectedTask(await invokeTyped(invoke, "load_agent_task", { taskId: approval.taskId }));
        }
        await refreshListOnly();
      } catch (refreshError) {
        onToast(`Could not refresh approval state: ${errorText(refreshError)}`);
      }
    } finally {
      setBusyAction(null);
    }
  }

  if (!runtimeReady) {
    return (
      <div className="secondary-page"><div className="secondary-page-scroll">
        <PageHeading eyebrow="AGENT RUNTIME" title="Tasks" description="Persistent task records and approval review." />
        <div className="empty-page-card"><div className="empty-page-icon"><ListTodo size={23} /></div><h3>Native runtime required</h3><p>Open Xyloraq as a Windows desktop app to create and manage persisted agent tasks.</p></div>
      </div></div>
    );
  }

  return (
    <div className="secondary-page">
      <div className="secondary-page-scroll">
        <PageHeading
          eyebrow="AGENT RUNTIME"
          title="Tasks"
          description="Turn a project goal into a reviewable plan. The selected model may propose bounded workspace actions and, while Windows Computer Control is enabled, one desktop observation or one click at a time. Computer actions always require separate approval; workspace read/write permissions remain enforced independently."
        />

        {!selectedTask ? (
          <>
            <div className="section-toolbar">
              <div className="toolbar-label"><ListTodo size={14} /> {tasks.length} saved task{tasks.length === 1 ? "" : "s"} · {approvals.length} pending approval{approvals.length === 1 ? "" : "s"}</div>
              <div className="task-toolbar-actions">
                <button className="secondary-button" type="button" onClick={() => void refresh()} disabled={loading}><RefreshCw size={14} className={loading ? "spin" : ""} /> Refresh</button>
                <button ref={createTaskTriggerRef} className="primary-button" type="button" onClick={() => setShowCreate((value) => !value)} aria-expanded={showCreate} aria-controls="agent-task-create-form"><Plus size={15} /> New task</button>
              </div>
            </div>

            {loading && (
              <div className="inline-loading-status" role="status" aria-live="polite" aria-atomic="true">
                <LoaderCircle size={15} className="spin" aria-hidden="true" />
                {tasks.length ? "Refreshing saved tasks…" : "Loading saved tasks…"}
              </div>
            )}

            <form id="agent-task-create-form" className="task-create-card" aria-labelledby="agent-task-create-title" onSubmit={(event) => void createTask(event)} hidden={!showCreate}>
                <div className="task-create-title"><ListTodo size={17} /><div><strong id="agent-task-create-title">Create a task record</strong><small>Choose a project workspace. This creates a persistent plan record, not an autonomous run.</small></div></div>
                <label htmlFor="agent-task-project">Project workspace</label>
                <select ref={createTaskProjectRef} id="agent-task-project" value={selectedProject} onChange={(event) => setSelectedProject(event.target.value)} required>
                  <option value="">Select a project</option>
                  {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
                </select>
                <label htmlFor="agent-task-title">Task title</label>
                <input id="agent-task-title" value={title} maxLength={160} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Review authentication module" required />
                <label htmlFor="agent-task-goal">Goal and expected result</label>
                <textarea id="agent-task-goal" value={goal} maxLength={12000} rows={4} onChange={(event) => setGoal(event.target.value)} placeholder="Describe what should be achieved and how the result should be verified." required />
                {projects.length === 0 && <div className="task-inline-warning"><AlertTriangle size={14} /> Create a project first; tasks are always scoped to a project.</div>}
                <div className="project-form-actions">
                  <button className="secondary-button" type="button" onClick={() => setShowCreate(false)}>Cancel</button>
                  <button className="primary-button" type="submit" disabled={busyAction === "create" || !selectedProject || !title.trim() || !goal.trim()}>{busyAction === "create" ? "Saving..." : "Create task"}</button>
                </div>
            </form>

            {approvals.length > 0 && (
              <section className="task-approval-section">
                <div className="section-subheading"><div><h2>Actions awaiting approval</h2><p>Approving runs the already-recorded action once. Denying pauses its task.</p></div></div>
                {approvals.map((approval) => (
                  <article className="task-approval-card" key={approval.id}>
                    <div className="task-approval-icon"><ShieldCheck size={17} /></div>
                    <div className="task-approval-copy"><strong>{approval.summary}</strong><small>{approval.toolName} · Task {approval.taskId.slice(0, 8)}</small>
                      <details className="approval-details"><summary>Review exact action arguments</summary><pre>{formatApprovalArguments(approval)}</pre></details>
                      {getComputerApprovalDisclosure(approval) && <p className="computer-agent-approval-note">{getComputerApprovalDisclosure(approval)}</p>}
                    </div>
                    <button className="secondary-button" type="button" disabled={busyAction === `approval:${approval.id}`} onClick={() => void resolveApproval(approval, false)}><X size={13} /> Deny</button>
                    <button className="primary-button" type="button" disabled={busyAction === `approval:${approval.id}` || !isComputerApprovalEnvelopeValid(approval)} onClick={() => void resolveApproval(approval, true)}><Check size={13} /> Approve & run</button>
                  </article>
                ))}
              </section>
            )}

            {tasks.length > 0 ? (
              <div className="agent-task-list" aria-busy={loading}>
                {tasks.map((task) => {
                  const progress = task.stepCount > 0 ? Math.max(0, Math.min(100, Math.round((task.completedSteps / task.stepCount) * 100))) : 0;
                  return (
                    <button className="agent-task-card" type="button" key={task.id} onClick={() => void openTask(task.id)} disabled={busyAction === `open:${task.id}`}>
                      <div className="agent-task-card-top"><span className={`agent-task-status status-${task.status}`}>{statusLabel(task.status)}</span><span>{new Date(task.updatedAt).toLocaleString()}</span></div>
                      <strong>{task.parentTaskId ? "↳ " : ""}{task.title}</strong>
                      {task.parentTaskId && <small className="agent-task-parent-label">Child Agent · parent {task.parentTaskId.slice(0, 8)}</small>}
                      <p>{task.goal}</p>
                      <div className="agent-task-card-bottom"><span>{task.projectName} · {task.stepCount} steps · {task.pendingApprovals} approvals</span><span>{progress}%</span></div>
                      <div className="agent-progress-track"><span style={{ transform: `scaleX(${progress / 100})` }} /></div>
                    </button>
                  );
                })}
              </div>
            ) : loading ? null : (
              <PageEmptyState icon={<ListTodo size={23} />} title="No tasks yet" description="Create a task under a project to start recording its goal, plan steps and tool approvals.">
                <button className="secondary-button" type="button" onClick={() => setShowCreate(true)}><Plus size={14} /> Create first task</button>
              </PageEmptyState>
            )}
          </>
        ) : (
          <>
            <div className="section-toolbar task-detail-toolbar">
              <button className="secondary-button" type="button" disabled={planInFlight || !!busyAction} onClick={() => { setSelectedTask(null); setLatestRun(null); void refreshListOnly().catch((error) => onToast(errorText(error))); }}><ArrowLeft size={14} /> All tasks</button>
              <div className="task-toolbar-actions">
                {selectedTask.steps.length === 0 && ["queued", "ready"].includes(selectedTask.task.status) && (
                  <button className="primary-button" type="button" disabled={!!busyAction || planInFlight || !plannerModel} onClick={() => void generatePlan()} title={plannerModel ? `Generate a plan with ${plannerModel.name}` : "Select a model in the chat composer first"}>
                    {planInFlight ? <RefreshCw size={13} className="spin" /> : <ListTodo size={14} />}
                    {planInFlight ? "Generating plan..." : "Generate AI plan"}
                  </button>
                )}
                {selectedTask.steps.some((step) => ["pending", "running"].includes(step.status)) && ["ready", "running"].includes(selectedTask.task.status) && (
                  <button className="primary-button" type="button" disabled={!!busyAction || planInFlight || toolTurnInFlight || !plannerModel || selectedTask.approvals.some((approval) => approval.status === "pending") || selectedTask.toolExecutions.some((tool) => ["proposed", "awaiting_approval", "approved", "running", "unknown"].includes(tool.status))} onClick={() => void askNextAction()} title={plannerModel ? `Run up to ${DEFAULT_RUN_ACTIONS_BUDGET} bounded Agent tool turns (${DEFAULT_AGENT_BUDGET.timeMinutes}m / ${DEFAULT_AGENT_BUDGET.maxTokens.toLocaleString()} tokens default budget) with ${plannerModel.name}` : "Select a model in the chat composer first"}>
                    {toolTurnInFlight ? <RefreshCw size={13} className="spin" /> : <ShieldCheck size={14} />}
                    {toolTurnInFlight ? `Agent turn ${toolRunProgress}/${latestRun?.maxActions ?? DEFAULT_RUN_ACTIONS_BUDGET}...` : `Run Agent (${DEFAULT_RUN_ACTIONS_BUDGET} actions)`}
                  </button>
                )}
                {selectedTask.task.status === "interrupted" && latestRun?.status === "interrupted" && (
                  <button className="secondary-button" type="button" disabled={!!busyAction || planInFlight || toolTurnInFlight || selectedTask.approvals.some((approval) => approval.status === "pending") || selectedTask.toolExecutions.some((tool) => ["proposed", "awaiting_approval", "approved", "running", "unknown"].includes(tool.status))} onClick={() => void resumeInterruptedRun()} title="Resume only if startup recovery left no unresolved or uncertain tool action">
                    {busyAction === "resume-agent-run" ? <RefreshCw size={13} className="spin" /> : <CirclePlay size={14} />}
                    Resume safely
                  </button>
                )}
                {selectedTask.task.status === "paused" && <button className="secondary-button" type="button" disabled={!!busyAction || planInFlight} onClick={() => void taskAction("resume")}><CirclePlay size={14} /> Resume</button>}
                {["queued", "planning", "ready", "running"].includes(selectedTask.task.status) && <button className="secondary-button" type="button" disabled={!!busyAction} onClick={() => void taskAction("pause")}><CirclePause size={14} /> Pause</button>}
                {!isTerminal(selectedTask.task.status) && <button className="secondary-button danger-outline" type="button" disabled={!!busyAction} onClick={() => void taskAction("cancel")}><Square size={12} /> Cancel</button>}
              </div>
            </div>
            <section className="task-detail-card">
              <div className="task-detail-heading"><div><span className={`agent-task-status status-${selectedTask.task.status}`}>{statusLabel(selectedTask.task.status)}</span><h2>{selectedTask.task.title}</h2></div><span className="task-mode-tag">{selectedTask.task.mode.toUpperCase()}</span></div>
              <p className="task-goal-text">{selectedTask.task.goal}</p>
              {selectedTask.task.status === "interrupted" && latestRun?.status === "interrupted" && (
                <div className="task-inline-warning"><ShieldCheck size={14} /> The Agent run stopped when Xyloraq closed. Previous tool actions are not replayed; resolve pending approvals and verify uncertain outcomes before continuing.</div>
              )}
              {planInFlight && ["paused", "cancelled"].includes(selectedTask.task.status) && (
                <div className="task-inline-warning">
                  <ShieldCheck size={14} />
                  The provider request is still finishing. Its plan will be discarded because this task is {selectedTask.task.status}; no steps or tools will be executed.
                </div>
              )}
              {selectedTask.steps.length === 0 && ["queued", "ready"].includes(selectedTask.task.status) && (
                <div className="task-inline-warning">
                  <ShieldCheck size={14} />
                  {plannerModel
                    ? `Generate an ordered plan using ${plannerModel.name}. The task goal and project instructions will be sent to ${plannerModel.providerName}; no files or tools will be changed.`
                    : "Select a connected model in the chat composer to generate a plan. No project files are sent at this stage."}
                </div>
              )}
              {selectedTask.steps.some((step) => ["pending", "running"].includes(step.status)) && ["ready", "running"].includes(selectedTask.task.status) && (
                <div className="task-inline-warning"><ShieldCheck size={14} /> Asking the Agent to continue sends the task, current step, project instructions, available tool schemas and recent tool results (which can include file text) to {plannerModel?.providerName ?? "the selected provider"}. If trusted/enabled Skills are selected, their metadata is sent first and the selected SKILL.md instructions are sent in a follow-up request. Review both project content and enabled Skills before continuing.</div>
              )}
              {toolTurnInFlight && ["paused", "cancelled"].includes(selectedTask.task.status) && (
                <div className="task-inline-warning"><ShieldCheck size={14} /> The provider request may still be finishing. Its proposed action will be discarded because the task is {selectedTask.task.status}; no tool will be executed.</div>
              )}
              <div className="task-detail-meta"><span><Clock3 size={13} /> Updated {new Date(selectedTask.task.updatedAt).toLocaleString()}</span><span>{selectedTask.steps.filter((step) => step.status === "completed").length}/{selectedTask.steps.length} steps completed</span></div>
            </section>

            {selectedTask.toolExecutions.some((tool) => tool.status === "unknown") && (
              <div className="task-recovery-warning" role="alert"><AlertTriangle size={16} /><div><strong>Uncertain action outcome</strong><p>An action was running when Xyloraq closed. Verify whether its side effect occurred before proposing or running another action. Xyloraq will not replay it automatically.</p></div></div>
            )}

            {toolTurnInFlight && <div className="task-inline-warning"><RefreshCw size={14} className="spin" /> The Rust Agent runtime is running within your configured budget (turn {toolRunProgress}/{latestRun?.maxActions ?? DEFAULT_RUN_ACTIONS_BUDGET}). Workspace read tools follow project permissions; mutations and external MCP calls pause for explicit approval. AI Computer Use runs only inside the isolated QEMU guest — never on the Windows host.</div>}

            {selectedTask.approvals.some((approval) => approval.status === "pending") && (
              <section className="task-approval-section">
                <div className="section-subheading"><div><h2>Action awaiting approval</h2><p>Review the exact arguments. Approving executes this recorded action once; denying pauses the task.</p></div></div>
                {selectedTask.approvals.filter((approval) => approval.status === "pending").map((approval) => (
                  <article className="task-approval-card" key={approval.id}>
                    <div className="task-approval-icon"><ShieldCheck size={17} /></div>
                    <div className="task-approval-copy"><strong>{approval.summary}</strong><small>{approval.toolName}</small>
                      <details className="approval-details"><summary>Review exact action arguments</summary><pre>{formatApprovalArguments(approval)}</pre></details>
                      {getComputerApprovalDisclosure(approval) && <p className="computer-agent-approval-note">{getComputerApprovalDisclosure(approval)}</p>}
                      {(() => {
                        const preview = getWorkspaceCreateFilePreview(approval);
                        if (!preview) return null;
                        return (
                          <details className="approval-details" open>
                            <summary>New file creation impact</summary>
                            <p>Target file: <code>{preview.path}</code></p>
                            <p>Proposed content: {new TextEncoder().encode(preview.content).length.toLocaleString()} bytes. Existing entries are never replaced; the operation fails if the target already exists.</p>
                            <strong>Proposed file contents</strong>
                            <pre>{boundedFilePreview(preview.content)}</pre>
                          </details>
                        );
                      })()}
                      {(() => {
                        const path = getWorkspaceCreateDirectoryPath(approval);
                        if (!path) return null;
                        return (
                          <details className="approval-details" open>
                            <summary>Directory creation impact</summary>
                            <p>Target directory: <code>{path}</code></p>
                            <p>This creates exactly one new directory level. Its parent must already exist inside the registered project.</p>
                            <p>Existing files or directories are not merged, replaced, or overwritten. If the target already exists, the operation fails.</p>
                          </details>
                        );
                      })()}
                      {(() => {
                        const preview = getWorkspaceMovePreview(approval);
                        if (!preview) return null;
                        return (
                          <details className="approval-details" open>
                            <summary>Move impact</summary>
                            <p>Source: <code>{preview.sourcePath}</code></p>
                            <p>Destination: <code>{preview.destinationPath}</code></p>
                            <p>The source must be a regular file or directory. Symbolic links and reparse points are blocked.</p>
                            <p>The destination parent must already exist inside the registered project. Existing destinations are never replaced or merged; cross-volume moves may fail without changing the source.</p>
                          </details>
                        );
                      })()}
                      {(() => {
                        const path = getWorkspaceDeletePath(approval);
                        if (!path) return null;
                        return (
                          <details className="approval-details" open>
                            <summary>Recoverable deletion impact</summary>
                            <p>Entry: <code>{path}</code></p>
                            <p>This moves the file or directory into the project's private recovery bin. It is not permanently deleted and can be restored to its original path.</p>
                            <p>Restore will fail safely if the original destination is occupied. Internal recovery data and sensitive paths cannot be deleted through this tool.</p>
                          </details>
                        );
                      })()}
                      {(() => {
                        const trashId = getWorkspaceRestoreId(approval);
                        if (!trashId) return null;
                        const originalPath = getWorkspaceRestoreOriginalPath(approval, selectedTask.toolExecutions);
                        return (
                          <details className="approval-details" open>
                            <summary>Recovery restore impact</summary>
                            <p>Recovery item: <code>{trashId}</code></p>
                            {originalPath && <p>Recorded original path: <code>{originalPath}</code></p>}
                            <p>The item is restored to its recorded original project-relative path. If that path already exists, nothing is overwritten and the recovery item remains available.</p>
                          </details>
                        );
                      })()}
                      {(() => {
                        const preview = getWorkspaceUpdatePreview(approval, selectedTask.toolExecutions);
                        if (!preview) return null;
                        return (
                          <details className="approval-details">
                            <summary>Preview current and proposed file contents</summary>
                            <p>Path: <code>{preview.path}</code></p>
                            <p>Expected current SHA-256: <code>{preview.expectedSha256}</code></p>
                            <p>
                              Proposed size: {preview.proposedBytes.toLocaleString()} bytes
                              {preview.beforeBytes !== null && (
                                <> · current size: {preview.beforeBytes.toLocaleString()} bytes · delta: {preview.proposedBytes - preview.beforeBytes > 0 ? "+" : ""}{(preview.proposedBytes - preview.beforeBytes).toLocaleString()} bytes</>
                              )}
                            </p>
                            {preview.beforeContent !== null && (
                              <>
                                <strong>Bounded text diff</strong>
                                <pre>{boundedFilePreview(buildWorkspaceTextDiff(preview.path, preview.beforeContent, preview.proposedContent, MAX_FILE_APPROVAL_PREVIEW_CHARS))}</pre>
                              </>
                            )}
                            {preview.beforeContent === null
                              ? <p>The matching read snapshot is not available in this task history. The backend will still verify the expected SHA-256 before replacing the file.</p>
                              : <><strong>Current version</strong><pre>{boundedFilePreview(preview.beforeContent)}</pre></>}
                            <strong>Proposed replacement</strong><pre>{boundedFilePreview(preview.proposedContent)}</pre>
                          </details>
                        );
                      })()}
                    </div>
                    <button className="secondary-button" type="button" disabled={!!busyAction || toolTurnInFlight} onClick={() => void resolveApproval(approval, false)}><X size={13} /> Deny</button>
                    <button className="primary-button" type="button" disabled={!!busyAction || toolTurnInFlight || !isComputerApprovalEnvelopeValid(approval)} onClick={() => void resolveApproval(approval, true)}><Check size={13} /> Approve & run</button>
                  </article>
                ))}
              </section>
            )}

            {selectedTask.steps.length > 0
              && selectedTask.steps.every((step) => ["completed", "skipped"].includes(step.status))
              && selectedTask.approvals.every((approval) => approval.status !== "pending")
              && selectedTask.toolExecutions.every((tool) => !["proposed", "awaiting_approval", "approved", "running", "unknown"].includes(tool.status))
              && ["ready", "running", "paused"].includes(selectedTask.task.status)
              && <div className="task-complete-row"><span>All recorded plan steps are resolved. Review the result before closing this task.</span><button className="primary-button" type="button" disabled={!!busyAction} onClick={() => void taskAction("complete")}><Check size={14} /> Mark task complete</button></div>}

            {selectedTask.task.status === "interrupted" && !selectedTask.toolExecutions.some((tool) => tool.status === "unknown") && <div className="task-recovery-warning" role="alert"><AlertTriangle size={15} /><div><strong>Manual recovery required</strong><p>This task cannot be resumed automatically. Resolve any uncertain tool outcomes and create a reviewed continuation rather than replaying prior actions.</p></div></div>}

            <section className="task-steps-section">
              <div className="section-subheading"><div><h2>Plan steps</h2><p>Steps are persistent and reviewed manually. A Run Agent request is managed by the Rust runtime using the shared default budget ({DEFAULT_RUN_ACTIONS_BUDGET} actions · {DEFAULT_AGENT_BUDGET.timeMinutes}m · {DEFAULT_AGENT_BUDGET.maxTokens.toLocaleString()} tokens; configurable in Chat). State-changing actions always require explicit approval.</p></div></div>
              {selectedTask.steps.length > 0 ? selectedTask.steps.map((step) => (
                <article className="task-step-row" key={step.id}>
                  <span className={`task-step-number step-${step.status}`}>{step.status === "completed" ? <Check size={13} /> : step.position}</span>
                  <div className="task-step-copy"><strong>{step.title}</strong>{step.description && <small>{step.description}</small>}{step.resultSummary && (
                    <small className={"task-step-result task-step-result-" + getAgentStepResultTone(step.status)}>
                      <span className="task-step-result-marker" aria-hidden="true" />
                      {step.resultSummary}
                    </small>
                  )}</div>
                  <span className={`agent-task-status status-${step.status}`}>{statusLabel(step.status)}</span>
                  {["pending", "running"].includes(step.status) && <Tooltip label="Mark step complete"><button className="icon-action-button" type="button" aria-label="Mark step complete" disabled={!!busyAction || toolTurnInFlight || planInFlight} onClick={() => void markStep(step, "completed")}><Check size={14} /></button></Tooltip>}
                  {["pending", "running"].includes(step.status) && <Tooltip label="Skip step"><button className="icon-action-button" type="button" aria-label="Skip step" disabled={!!busyAction || toolTurnInFlight || planInFlight} onClick={() => void markStep(step, "skipped")}><X size={14} /></button></Tooltip>}
                </article>
              )) : <div className="task-empty-steps">No steps recorded. Generate an AI plan above or add the first step below.</div>}
              {["queued", "planning", "ready", "running", "paused"].includes(selectedTask.task.status) && (
                <form className="task-add-step-form" onSubmit={(event) => void addStep(event)}>
                  <input value={stepTitle} onChange={(event) => setStepTitle(event.target.value)} maxLength={180} placeholder="Add a plan step..." aria-label="New plan step title" />
                  <button className="secondary-button" type="submit" disabled={!stepTitle.trim() || !!busyAction || planInFlight || toolTurnInFlight}><Plus size={13} /> Add step</button>
                </form>
              )}
            </section>

            {selectedTask.toolExecutions.length > 0 && (
              <section className="task-steps-section">
                <div className="section-subheading"><div><h2>Execution journal</h2><p>Intent and outcome are recorded before and after tool execution.</p></div></div>
                <div className="task-journal-groups">
                  {executionJournalGroups.map((group) => (
                    <div className="task-journal-group" key={group.id}>
                      <div className="task-journal-group-heading">
                        <strong>{group.title}</strong>
                        <span>{group.executions.length} {group.executions.length === 1 ? "action" : "actions"}</span>
                      </div>
                      {group.executions.map((tool) => {
                        const presentation = describeToolExecution(tool);
                        const ToolIcon = presentation.kind === "file"
                          ? FileText
                          : presentation.kind === "directory"
                            ? FolderOpen
                            : presentation.kind === "search"
                              ? Search
                              : presentation.kind === "recovery"
                                ? RefreshCw
                                : presentation.kind === "integration"
                                  ? Plug
                                  : Wrench;
                        return (
                          <article className={"task-result-card task-result-" + presentation.statusKey} key={tool.id}>
                            <span className={"task-result-kind-icon task-result-kind-" + presentation.kind}>
                              <ToolIcon size={16} aria-hidden="true" />
                            </span>
                            <div className="task-result-main">
                              <div className="task-result-heading">
                                <div className="task-result-title">
                                  <strong>{presentation.title}</strong>
                                  <span className={"task-result-status task-result-status-" + presentation.statusKey}>
                                    <span className={`journal-status journal-${tool.status}`} aria-hidden="true" />
                                    <span className={`journal-status-label journal-label-${tool.status}`}>{presentation.statusLabel}</span>
                                  </span>
                                </div>
                                <div className="task-result-meta">
                                  <time>{new Date(tool.createdAt).toLocaleString()}</time>
                                  {formatToolExecutionElapsed(tool) && (
                                    <span
                                      className="task-result-elapsed"
                                      title="Time between native execution start and the recorded finish or uncertainty transition"
                                    >
                                      Elapsed {formatToolExecutionElapsed(tool)}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <p className="task-result-summary">{presentation.summary}</p>
                              {tool.errorMessage && (
                                <small className={`task-journal-message journal-label-${tool.status}`}>{tool.errorMessage}</small>
                              )}
                              {presentation.unknownOutcome && (
                                <p className="task-result-unknown" role="alert">
                                  Do not retry automatically. Verify the file/project state and resolve this uncertain outcome first.
                                </p>
                              )}
                              {tool.toolName === "workspace.list_trash" && (() => {
                                const entries = getWorkspaceTrashEntries(tool.resultJson);
                                if (!entries) return null;
                                return (
                                  <section className="task-recovery-list" aria-label="Recoverable project entries">
                                    <strong>Recoverable items · {entries.length} shown</strong>
                                    {entries.length === 0 ? (
                                      <p>The recovery bin is empty.</p>
                                    ) : (
                                      <ul>
                                        {entries.map((entry) => (
                                          <li key={entry.trashId}>
                                            <span><strong>{entry.originalPath}</strong><small>{entry.kind} · {new Date(entry.deletedAt).toLocaleString()}</small></span>
                                            <code>{entry.trashId}</code>
                                            <button
                                              className="secondary-button"
                                              type="button"
                                              onClick={() => {
                                                if (!navigator.clipboard?.writeText) {
                                                  onToast("Clipboard access is unavailable. Select and copy the recovery ID manually.");
                                                  return;
                                                }
                                                void navigator.clipboard.writeText(entry.trashId)
                                                  .then(() => onToast("Recovery ID copied."))
                                                  .catch(() => onToast("Could not copy the recovery ID. Select it and copy manually."));
                                              }}
                                            >
                                              Copy ID
                                            </button>
                                          </li>
                                        ))}
                                      </ul>
                                    )}
                                    {entries.length >= 100 && (
                                      <p role="status">The recovery bin is at its 100-item capacity. Restore an item before deleting another entry.</p>
                                    )}
                                    <p>To restore an item, ask the Agent to restore its recovery ID. It will request approval before changing the project.</p>
                                  </section>
                                );
                              })()}
                              {tool.resultJson && (
                                <details className="task-result-details">
                                  <summary>View recorded output</summary>
                                  <pre>{(() => {
                                    try {
                                      return JSON.stringify(JSON.parse(tool.resultJson), null, 2);
                                    } catch {
                                      return tool.resultJson;
                                    }
                                  })()}</pre>
                                </details>
                              )}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
      <AutomationInboxPanel
        projectId={selectedProject || null}
        runtimeReady={runtimeReady}
        plannerModel={plannerModel}
        onOpenTask={(taskId) => { void openTask(taskId); }}
        onToast={onToast}
      />
    </div>
  );
}
