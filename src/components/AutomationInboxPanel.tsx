import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Bell, Clock, Pause, Play, RefreshCw, Square, Trash2 } from "lucide-react";
import { errorText } from "../lib/errorText";
import {
  invokeTyped,
  type AgentAutomationRecord,
  type AgentInboxSnapshot,
  type BackgroundTaskOverviewItem,
  type TaskMemoryRecord,
} from "../lib/tauriCommands";
import type { AiModel } from "../lib/types";

interface AutomationInboxPanelProps {
  projectId: string | null;
  runtimeReady: boolean;
  plannerModel: AiModel | null;
  onOpenTask: (taskId: string) => void;
  onToast: (text: string) => void;
}

function formatDuration(ms: number): string {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

export default function AutomationInboxPanel({
  projectId,
  runtimeReady,
  plannerModel,
  onOpenTask,
  onToast,
}: AutomationInboxPanelProps) {
  const [overview, setOverview] = useState<BackgroundTaskOverviewItem[]>([]);
  const [inbox, setInbox] = useState<AgentInboxSnapshot>({ pendingApprovals: [], notifications: [] });
  const [automations, setAutomations] = useState<AgentAutomationRecord[]>([]);
  const [memory, setMemory] = useState<TaskMemoryRecord[]>([]);
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState("");
  const [goal, setGoal] = useState("");
  const [scheduleKind, setScheduleKind] = useState<"interval" | "once" | "conditional">("interval");
  const [intervalSeconds, setIntervalSeconds] = useState("3600");
  const [conditionExpr, setConditionExpr] = useState("");
  const [maxActions, setMaxActions] = useState("100");
  const [maxTokens, setMaxTokens] = useState("50000");

  const [memKey, setMemKey] = useState("");
  const [memSummary, setMemSummary] = useState("");

  async function refreshAll() {
    if (!runtimeReady) return;
    try {
      const [nextOverview, nextInbox, nextAutos, nextMem] = await Promise.all([
        invokeTyped(invoke, "list_background_task_overview", {}),
        invokeTyped(invoke, "list_agent_inbox", {}),
        invokeTyped(invoke, "list_agent_automations", { projectId }),
        projectId ? invokeTyped(invoke, "list_task_memory", { projectId }) : Promise.resolve([]),
      ]);
      setOverview(nextOverview);
      setInbox(nextInbox);
      setAutomations(nextAutos);
      setMemory(nextMem);
    } catch (error) {
      onToast("Could not refresh automation state: " + errorText(error));
    }
  }

  useEffect(() => {
    void refreshAll();
  }, [runtimeReady, projectId]);

  async function createAutomation() {
    if (!runtimeReady || !projectId || !plannerModel || busy || !name.trim() || !goal.trim()) return;
    setBusy(true);
    try {
      await invokeTyped(invoke, "create_agent_automation", {
        input: {
          projectId,
          conversationId: null,
          sourceTaskId: null,
          workspaceScopeId: null,
          name: name.trim(),
          goal: goal.trim(),
          scheduleKind,
          intervalSeconds: scheduleKind === "interval" ? Math.max(60, Number(intervalSeconds) || 3600) : 0,
          conditionExpr: scheduleKind === "conditional" ? conditionExpr.trim() || null : null,
          nextRunAt: null,
          provider: plannerModel.provider,
          accountId: plannerModel.accountId,
          model: plannerModel.id,
          maxActions: Math.max(1, Number(maxActions) || 100),
          maxDurationMs: 0,
          maxTokens: Math.max(0, Number(maxTokens) || 0),
          maxCostMicrousd: 0,
        },
      });
      setName("");
      setGoal("");
      setConditionExpr("");
      await refreshAll();
      onToast("Automation scheduled with explicit budgets and project scope.");
    } catch (error) {
      onToast("Could not create automation: " + errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(automationId: string, status: "active" | "paused" | "cancelled") {
    if (!runtimeReady || busy) return;
    setBusy(true);
    try {
      await invokeTyped(invoke, "set_agent_automation_status", { automationId, status });
      await refreshAll();
    } catch (error) {
      onToast("Could not update automation: " + errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function triggerNow(automationId: string | null) {
    if (!runtimeReady || busy) return;
    setBusy(true);
    try {
      const report = await invokeTyped(invoke, "trigger_due_automations", { automationId });
      await refreshAll();
      onToast(`Triggered ${report.triggered} task(s), skipped ${report.skipped}.`);
    } catch (error) {
      onToast("Could not trigger automation: " + errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function removeAutomation(automationId: string) {
    if (!runtimeReady || busy) return;
    setBusy(true);
    try {
      await invokeTyped(invoke, "delete_agent_automation", { automationId });
      await refreshAll();
    } catch (error) {
      onToast("Could not delete automation: " + errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function saveMemory() {
    if (!runtimeReady || !projectId || busy || !memKey.trim() || !memSummary.trim()) return;
    setBusy(true);
    try {
      await invokeTyped(invoke, "save_task_memory", {
        input: {
          projectId,
          conversationId: null,
          sourceTaskId: null,
          memoryKey: memKey.trim(),
          summaryText: memSummary.trim(),
        },
      });
      setMemKey("");
      setMemSummary("");
      await refreshAll();
      onToast("Saved compact task memory.");
    } catch (error) {
      onToast("Could not save task memory: " + errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function removeMemory(memoryId: string) {
    if (!runtimeReady || busy) return;
    setBusy(true);
    try {
      await invokeTyped(invoke, "delete_task_memory", { memoryId });
      await refreshAll();
    } catch (error) {
      onToast("Could not delete task memory: " + errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function dismissNotification(notificationId: string) {
    if (!runtimeReady || busy) return;
    setBusy(true);
    try {
      await invokeTyped(invoke, "dismiss_notification", { notificationId });
      await refreshAll();
    } catch (error) {
      onToast("Could not dismiss notification: " + errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="automation-inbox-panel" aria-label="Background tasks, inbox, and automations">
      <div className="extension-subsection-heading">
        <div>
          <h3><Clock size={16} /> Background Work, Review Inbox &amp; Automation</h3>
          <small>Track elapsed time, budgets, pending approvals, schedules, and reusable project memory. Automations never expand originating scopes.</small>
        </div>
        <button type="button" className="secondary-button" disabled={!runtimeReady || busy} onClick={() => void refreshAll()}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      <div className="automation-section-card">
        <h4><Bell size={14} /> Review inbox · {inbox.pendingApprovals.length} approval(s), {inbox.notifications.length} notification(s)</h4>
        {inbox.pendingApprovals.length > 0 && (
          <ul className="automation-list">
            {inbox.pendingApprovals.map((item) => (
              <li key={item.approvalId}>
                <div>
                  <strong>{item.taskTitle}</strong>
                  <small><code>{item.toolName}</code> · {item.summary}</small>
                </div>
                <button type="button" className="secondary-button" onClick={() => onOpenTask(item.taskId)}>Review</button>
              </li>
            ))}
          </ul>
        )}
        {inbox.notifications.length > 0 ? (
          <ul className="automation-list">
            {inbox.notifications.slice(0, 12).map((item) => (
              <li key={item.id}>
                <div>
                  <strong>{item.title}</strong>
                  <small>{item.body}</small>
                </div>
                <button type="button" className="secondary-button" disabled={busy} onClick={() => void dismissNotification(item.id)}>Dismiss</button>
              </li>
            ))}
          </ul>
        ) : inbox.pendingApprovals.length === 0 ? (
          <small>No pending approvals or unread notifications.</small>
        ) : null}
      </div>

      <div className="automation-section-card">
        <h4>Active &amp; resumable tasks ({overview.length})</h4>
        {overview.length > 0 ? (
          <ul className="automation-list">
            {overview.slice(0, 12).map((item) => (
              <li key={item.taskId}>
                <div>
                  <strong>{item.title}</strong>
                  <small>
                    {item.status} · {item.completedSteps}/{item.totalSteps} steps · elapsed {formatDuration(item.elapsedMs)}
                    {item.currentStepTitle ? ` · ${item.currentStepTitle}` : ""}
                  </small>
                  <small>
                    Budget: {item.actionsCompleted}/{item.maxActions || "—"} actions · {item.usedTokens.toLocaleString()}/{item.maxTokens ? item.maxTokens.toLocaleString() : "∞"} tokens
                  </small>
                </div>
                <button type="button" className="secondary-button" onClick={() => onOpenTask(item.taskId)}>Open</button>
              </li>
            ))}
          </ul>
        ) : (
          <small>No active or interrupted background tasks.</small>
        )}
      </div>

      <div className="automation-section-card">
        <div className="extension-subsection-heading">
          <h4>Scheduled &amp; conditional automations ({automations.length})</h4>
          <button type="button" className="secondary-button" disabled={!runtimeReady || busy} onClick={() => void triggerNow(null)}>
            Run due now
          </button>
        </div>
        <div className="extension-form-grid">
          <label>Name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Daily repository health check" disabled={busy || !runtimeReady} /></label>
          <label>Schedule
            <select value={scheduleKind} onChange={(e) => setScheduleKind(e.target.value as "interval" | "once" | "conditional")} disabled={busy || !runtimeReady}>
              <option value="interval">Interval</option>
              <option value="once">One-time</option>
              <option value="conditional">Conditional (manual/event trigger)</option>
            </select>
          </label>
          {scheduleKind === "interval" && (
            <label>Interval (seconds, 60–604800)<input type="number" min={60} max={604800} value={intervalSeconds} onChange={(e) => setIntervalSeconds(e.target.value)} disabled={busy || !runtimeReady} /></label>
          )}
          {scheduleKind === "conditional" && (
            <label>Condition<input value={conditionExpr} onChange={(e) => setConditionExpr(e.target.value)} placeholder="When main has uncommitted docs changes" disabled={busy || !runtimeReady} /></label>
          )}
          <label>Action budget<input type="number" min={1} max={10000} value={maxActions} onChange={(e) => setMaxActions(e.target.value)} disabled={busy || !runtimeReady} /></label>
          <label>Token budget (0 = unlimited)<input type="number" min={0} value={maxTokens} onChange={(e) => setMaxTokens(e.target.value)} disabled={busy || !runtimeReady} /></label>
        </div>
        <label className="automation-goal-label">Goal<textarea value={goal} onChange={(e) => setGoal(e.target.value)} rows={2} placeholder="Describe the bounded goal to queue on each run..." disabled={busy || !runtimeReady} /></label>
        <div className="extension-form-actions">
          <button type="button" className="primary-button" disabled={busy || !runtimeReady || !projectId || !plannerModel || !name.trim() || !goal.trim()} onClick={() => void createAutomation()}>
            Schedule automation
          </button>
        </div>
        {automations.length > 0 && (
          <ul className="automation-list">
            {automations.map((auto) => (
              <li key={auto.id}>
                <div>
                  <strong>{auto.name}</strong>
                  <small>{auto.status} · {auto.scheduleKind} · {auto.runCount} run(s) · {auto.maxActions} actions / {auto.maxTokens || "∞"} tokens</small>
                  {auto.lastError && <small className="danger-text">{auto.lastError}</small>}
                </div>
                <div className="extension-form-actions">
                  {auto.status === "active" && (
                    <button type="button" className="secondary-button" disabled={busy} onClick={() => void setStatus(auto.id, "paused")}><Pause size={14} /> Pause</button>
                  )}
                  {auto.status === "paused" && (
                    <button type="button" className="secondary-button" disabled={busy} onClick={() => void setStatus(auto.id, "active")}><Play size={14} /> Resume</button>
                  )}
                  {auto.status === "active" && (
                    <button type="button" className="secondary-button" disabled={busy} onClick={() => void triggerNow(auto.id)}>Queue now</button>
                  )}
                  {["active", "paused"].includes(auto.status) && (
                    <button type="button" className="secondary-button danger-outline" disabled={busy} onClick={() => void setStatus(auto.id, "cancelled")}><Square size={14} /> Cancel</button>
                  )}
                  <button type="button" className="secondary-button danger-outline" disabled={busy} onClick={() => void removeAutomation(auto.id)}><Trash2 size={14} /> Delete</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="automation-section-card">
        <h4>Compact task memory ({memory.length})</h4>
        <small>Stored as untrusted project notes (max 8 KiB each, SHA-256 verified).</small>
        <div className="extension-form-grid">
          <label>Key<input value={memKey} onChange={(e) => setMemKey(e.target.value)} placeholder="release-branch-rule" disabled={busy || !runtimeReady || !projectId} /></label>
          <label>Summary<input value={memSummary} onChange={(e) => setMemSummary(e.target.value)} placeholder="Always push to feature/agent-file-operations" disabled={busy || !runtimeReady || !projectId} /></label>
        </div>
        <div className="extension-form-actions">
          <button type="button" className="secondary-button" disabled={busy || !runtimeReady || !projectId || !memKey.trim() || !memSummary.trim()} onClick={() => void saveMemory()}>Save memory</button>
        </div>
        {memory.length > 0 && (
          <ul className="automation-list">
            {memory.map((entry) => (
              <li key={entry.id}>
                <div>
                  <strong>{entry.memoryKey}</strong>
                  <small>{entry.summaryText}</small>
                </div>
                <button type="button" className="secondary-button danger-outline" disabled={busy} onClick={() => void removeMemory(entry.id)}><Trash2 size={14} /> Remove</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
