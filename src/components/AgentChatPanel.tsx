import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, CircleStop, LoaderCircle, Play, ShieldCheck } from "lucide-react";
import { invokeTyped } from "../lib/tauriCommands";
import type { AiModel } from "../lib/types";
import type { AgentRunEvent, AgentRunSnapshot, AgentTaskDetail } from "../lib/agentTypes";
import { errorText } from "../lib/errorText";

interface AgentChatPanelProps {
  projectId: string | null;
  conversationId: string | null;
  models: AiModel[];
  selectedModel: string;
  runtimeReady: boolean;
  disabled: boolean;
  onToast: (message: string) => void;
}

export default function AgentChatPanel({
  projectId, conversationId, models, selectedModel, runtimeReady, disabled, onToast,
}: AgentChatPanelProps) {
  const [goal, setGoal] = useState("");
  const [detail, setDetail] = useState<AgentTaskDetail | null>(null);
  const [run, setRun] = useState<AgentRunSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const model = models.find((item) => item.key === selectedModel) ?? null;
  const refresh = async (taskId: string) => {
    const [nextDetail, nextRun] = await Promise.all([
      invokeTyped(invoke, "load_agent_task", { taskId }),
      invokeTyped(invoke, "load_latest_agent_run", { taskId }),
    ]);
    setDetail(nextDetail);
    setRun(nextRun);
  };

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void import("@tauri-apps/api/event").then(({ listen }) =>
      listen<AgentRunEvent>("xyloraq-agent-run", ({ payload }) => {
        if (payload.taskId !== detail?.task.id) return;
        setRun({
          id: payload.runId, taskId: payload.taskId, status: payload.status,
          currentTurn: payload.turn, actionsCompleted: payload.actionsCompleted,
          maxActions: payload.maxActions, message: payload.message, updatedAt: Date.now(),
        });
        void refresh(payload.taskId).catch((error) => onToast("Could not refresh Agent timeline: " + errorText(error)));
      }),
    ).then((handler) => {
      if (disposed) handler();
      else unlisten = handler;
    }).catch((error) => onToast("Could not subscribe to Agent activity: " + errorText(error)));
    return () => { disposed = true; unlisten?.(); };
  }, [detail?.task.id, onToast]);

  async function startAgent() {
    const objective = goal.trim();
    if (!objective || busy || disabled) return;
    if (!runtimeReady) { onToast("Agent execution requires the native desktop runtime."); return; }
    if (!projectId) { onToast("Create or select a project before starting an Agent task. Agent tools are scoped to a project."); return; }
    if (!conversationId) { onToast("Send a message first so the Agent task can be attached to this conversation."); return; }
    if (!model) { onToast("Select a connected model before starting Agent."); return; }
    setBusy(true);
    try {
      const task = await invokeTyped(invoke, "create_agent_task", {
        projectId, conversationId, title: objective.slice(0, 160), goal: objective, mode: "agent",
      });
      const planned = await invokeTyped(invoke, "generate_agent_plan", {
        taskId: task.id, provider: model.provider, accountId: model.accountId, model: model.id,
      });
      setDetail(planned);
      const started = await invokeTyped(invoke, "start_agent_run", {
        taskId: task.id, provider: model.provider, accountId: model.accountId, model: model.id,
      });
      setRun({
        id: started.runId, taskId: task.id, status: started.status, currentTurn: 0,
        actionsCompleted: 0, maxActions: started.maxActions, message: "Agent run started.", updatedAt: Date.now(),
      });
      setGoal("");
    } catch (error) {
      onToast("Could not start Agent: " + errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function stopAgent() {
    if (!detail || busy) return;
    setBusy(true);
    try {
      await invokeTyped(invoke, "update_agent_task_action", { taskId: detail.task.id, action: "cancel" });
      await refresh(detail.task.id);
    } catch (error) {
      onToast("Could not stop Agent: " + errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function decideApproval(approvalId: string, approved: boolean, executionId: string) {
    if (busy || !detail) return;
    setBusy(true);
    try {
      await invokeTyped(invoke, "decide_tool_approval", { approvalId, approved });
      if (approved) await invokeTyped(invoke, "execute_project_tool", { executionId });
      await refresh(detail.task.id);
    } catch (error) {
      onToast("Could not process Agent approval: " + errorText(error));
    } finally {
      setBusy(false);
    }
  }

  const active = run?.status === "running" || run?.status === "awaiting_approval";
  return (
    <section className="agent-chat-panel" aria-label="Agent activity">
      <div className="agent-chat-panel-heading">
        <span><ShieldCheck size={15} /> Agent</span>
        {run && <span className={active ? "agent-status-running" : "agent-status-idle"}>{run.status.replaceAll("_", " ")}</span>}
      </div>
      {!detail ? (
        <div className="agent-chat-start">
          <textarea value={goal} onChange={(event) => setGoal(event.target.value)} rows={2}
            placeholder="Describe a task for Agent to plan and execute in this project…"
            aria-label="Agent task objective" disabled={disabled || busy} />
          <button type="button" onClick={() => void startAgent()} disabled={disabled || busy || !goal.trim() || !model}>
            {busy ? <LoaderCircle size={14} className="spin" /> : <Play size={14} />} Plan &amp; run
          </button>
        </div>
      ) : (
        <>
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
              {execution.resultJson && <pre>{execution.resultJson.slice(0, 1600)}</pre>}
            </div>)}
          </div>}
          {detail.approvals.filter((item) => item.status === "pending").map((approval) => <div className="agent-chat-approval" key={approval.id}>
            <strong>{approval.summary}</strong><small>{approval.toolName}</small>
            <div><button type="button" disabled={busy} onClick={() => void decideApproval(approval.id, true, approval.toolExecutionId)}>Approve</button>
              <button type="button" disabled={busy} onClick={() => void decideApproval(approval.id, false, approval.toolExecutionId)}>Reject</button></div>
          </div>)}
          <div className="agent-chat-controls">
            <button type="button" disabled={busy || !active} onClick={() => void stopAgent()}><CircleStop size={14} /> Stop Agent</button>
            <button type="button" disabled={busy} onClick={() => { setDetail(null); setRun(null); }} >New task</button>
          </div>
        </>
      )}
    </section>
  );
}
