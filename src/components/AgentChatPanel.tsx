import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, CircleStop, LoaderCircle, ShieldCheck } from "lucide-react";
import { invokeTyped } from "../lib/tauriCommands";
import type { AgentRunEvent, AgentRunSnapshot, AgentTaskDetail } from "../lib/agentTypes";
import { errorText } from "../lib/errorText";

function formatExecutionResult(toolName: string, resultJson: string): string {
  try {
    const result = JSON.parse(resultJson) as Record<string, unknown>;
    if (toolName === "terminal.run_command") {
      const stdout = typeof result.stdout === "string" ? result.stdout : "";
      const stderr = typeof result.stderr === "string" ? result.stderr : "";
      const exitCode = typeof result.exitCode === "number" ? result.exitCode : "unknown";
      const sections = [stdout, stderr ? "STDERR:\n" + stderr : ""].filter(Boolean);
      return (sections.join("\n") || "(no output)") + "\n\nExit code: " + exitCode;
    }
    return JSON.stringify(result, null, 2);
  } catch {
    return resultJson;
  }
}

interface AgentChatPanelProps {
  taskId: string | null;
  runtimeReady: boolean;
  disabled: boolean;
  onToast: (message: string) => void;
}

export default function AgentChatPanel({ taskId, runtimeReady, disabled, onToast }: AgentChatPanelProps) {
  const [detail, setDetail] = useState<AgentTaskDetail | null>(null);
  const [run, setRun] = useState<AgentRunSnapshot | null>(null);
  const [busy, setBusy] = useState(false);

  async function refresh(id: string) {
    const [nextDetail, nextRun] = await Promise.all([
      invokeTyped(invoke, "load_agent_task", { taskId: id }),
      invokeTyped(invoke, "load_latest_agent_run", { taskId: id }),
    ]);
    setDetail(nextDetail);
    setRun(nextRun);
  }

  useEffect(() => {
    setDetail(null);
    setRun(null);
    if (!taskId || !runtimeReady) return;
    let disposed = false;
    void refresh(taskId).catch((error) => onToast("Could not load Agent timeline: " + errorText(error)));
    let unlisten: (() => void) | undefined;
    void import("@tauri-apps/api/event").then(({ listen }) =>
      listen<AgentRunEvent>("xyloraq-agent-run", ({ payload }) => {
        if (payload.taskId !== taskId) return;
        setRun({
          id: payload.runId, taskId: payload.taskId, status: payload.status,
          currentTurn: payload.turn, actionsCompleted: payload.actionsCompleted,
          maxActions: payload.maxActions, message: payload.message, updatedAt: Date.now(),
        });
        void refresh(taskId).catch((error) => onToast("Could not refresh Agent timeline: " + errorText(error)));
      }),
    ).then((handler) => { if (disposed) handler(); else unlisten = handler; })
      .catch((error) => onToast("Could not subscribe to Agent activity: " + errorText(error)));
    return () => { disposed = true; unlisten?.(); };
  }, [taskId, runtimeReady, onToast]);

  async function stopAgent() {
    if (!taskId || busy) return;
    setBusy(true);
    try {
      await invokeTyped(invoke, "update_agent_task_action", { taskId, action: "cancel" });
      await refresh(taskId);
    } catch (error) {
      onToast("Could not stop Agent: " + errorText(error));
    } finally { setBusy(false); }
  }

  async function decideApproval(approvalId: string, approved: boolean, executionId: string) {
    if (!taskId || busy) return;
    setBusy(true);
    try {
      await invokeTyped(invoke, "decide_tool_approval", { approvalId, approved });
      if (approved) await invokeTyped(invoke, "execute_project_tool", { executionId });
      await refresh(taskId);
    } catch (error) {
      onToast("Could not process Agent approval: " + errorText(error));
    } finally { setBusy(false); }
  }

  if (!taskId) return null;
  const active = run?.status === "running" || run?.status === "awaiting_approval";
  return (
    <section className="agent-chat-panel" aria-label="Agent activity" aria-live="polite">
      <div className="agent-chat-panel-heading">
        <span><ShieldCheck size={15} /> Agent activity</span>
        {run && <span className={active ? "agent-status-running" : "agent-status-idle"}>{run.status.replaceAll("_", " ")}</span>}
      </div>
      {!detail ? <div className="agent-chat-progress"><LoaderCircle size={14} className="spin" /> Loading task activity…</div> : <>
        <div className="agent-chat-task-title">{detail.task.title}</div>
        <div className="agent-chat-progress">{run?.message ?? detail.task.status}{run ? ` · Turn ${run.currentTurn}/${run.maxActions}` : ""}</div>
        <ol className="agent-chat-steps">
          {detail.steps.map((step) => <li key={step.id} data-status={step.status}>
            <span>{step.status === "completed" ? <Check size={13} /> : <span className="agent-step-dot" />}</span>
            <span><strong>{step.title}</strong>{step.description && <small>{step.description}</small>}</span>
          </li>)}
        </ol>
        {detail.toolExecutions.length > 0 && <div className="agent-chat-tools">
          {detail.toolExecutions.slice(-8).map((execution) => <div key={execution.id}>
            <code>{execution.toolName}</code><span>{execution.status}</span>
            {execution.errorMessage && <small>{execution.errorMessage}</small>}
            {execution.resultJson && <pre>{formatExecutionResult(execution.toolName, execution.resultJson).slice(0, 6000)}</pre>}
          </div>)}
        </div>}
        {detail.approvals.filter((item) => item.status === "pending").map((approval) => <div className="agent-chat-approval" key={approval.id}>
          <strong>{approval.summary}</strong><small>{approval.toolName}</small>
          <div><button type="button" disabled={busy || disabled} onClick={() => void decideApproval(approval.id, true, approval.toolExecutionId)}>Approve</button>
            <button type="button" disabled={busy || disabled} onClick={() => void decideApproval(approval.id, false, approval.toolExecutionId)}>Reject</button></div>
        </div>)}
        <div className="agent-chat-controls">
          <button type="button" disabled={busy || disabled || !active} onClick={() => void stopAgent()}><CircleStop size={14} /> Stop Agent</button>
        </div>
      </>}
    </section>
  );
}
