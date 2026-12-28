import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  AlertOctagon,
  Camera,
  CheckCircle2,
  Clock3,
  Eye,
  MousePointer2,
  Monitor,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
  SquareTerminal,
  XCircle,
} from "lucide-react";
import PageHeading from "./PageHeading";
import PageStateNotice from "./PageStateNotice";

interface ComputerControlPanelProps {
  runtimeReady: boolean;
  captureRequested: boolean;
  onCaptureRequestHandled: () => void;
  onToast: (message: string) => void;
}

interface ComputerStatus {
  supported: boolean;
  enabled: boolean;
  stopped: boolean;
  pendingActions: number;
  generation: number;
}

interface ScreenCapture {
  dataUrl: string;
  width: number;
  height: number;
  originX: number;
  originY: number;
  capturedAt: number;
  format: string;
}

interface UiElementSummary {
  depth: number;
  name: string;
  controlType: string;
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

interface UiTreeSnapshot {
  capturedAt: number;
  itemCount: number;
  truncated: boolean;
  items: UiElementSummary[];
}

interface PreparedAction {
  id: string;
  summary: string;
  preview: string | null;
  expiresAt: number;
}

interface ActionResult {
  message: string;
  dispatched: boolean;
  verification: string;
  cursorX: number;
  cursorY: number;
}

type ActionKind = "click" | "typeText" | "pressKey" | "scroll";

const keyOptions = ["ENTER", "ESCAPE", "TAB", "BACKSPACE", "DELETE", "HOME", "END", "PAGE_UP", "PAGE_DOWN", "LEFT", "RIGHT", "UP", "DOWN", "SPACE", "INSERT", "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11"];

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function ComputerControlPanel({ runtimeReady, captureRequested, onCaptureRequestHandled, onToast }: ComputerControlPanelProps) {
  const [status, setStatus] = useState<ComputerStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [capture, setCapture] = useState<ScreenCapture | null>(null);
  const [tree, setTree] = useState<UiTreeSnapshot | null>(null);
  const [busy, setBusy] = useState("");
  const [stopping, setStopping] = useState(false);
  const [kind, setKind] = useState<ActionKind>("click");
  const [x, setX] = useState("0");
  const [y, setY] = useState("0");
  const [button, setButton] = useState("left");
  const [text, setText] = useState("");
  const [key, setKey] = useState("ENTER");
  const [delta, setDelta] = useState("120");
  const [prepared, setPrepared] = useState<PreparedAction | null>(null);
  const preparedRef = useRef<PreparedAction | null>(null);
  const observationEpochRef = useRef(0);
  // Ignore status and action responses that belong to a control session which
  // has since been disabled or emergency-stopped.
  const controlEpochRef = useRef(0);
  const statusRequestRef = useRef(0);
  const [lastResult, setLastResult] = useState<ActionResult | null>(null);

  const clearObservationData = useCallback(() => {
    // Ignore any capture/tree response that was still in flight when Stop or
    // Disable was requested, and release the in-memory preview immediately.
    observationEpochRef.current += 1;
    setCapture(null);
    setTree(null);
    setLastResult(null);
  }, []);

  const invoke = useCallback(async <T,>(command: string, args?: Record<string, unknown>): Promise<T> => {
    const { invoke: tauriInvoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) throw new Error("This action is available only in the native Windows desktop app.");
    return tauriInvoke<T>(command, args);
  }, []);

  const refreshStatus = useCallback(async () => {
    if (!runtimeReady) {
      setStatusLoading(false);
      return;
    }
    const requestEpoch = ++statusRequestRef.current;
    const controlEpoch = controlEpochRef.current;
    setStatusLoading(true);
    setStatusError(null);
    try {
      const next = await invoke<ComputerStatus>("computer_get_status");
      if (requestEpoch !== statusRequestRef.current || controlEpoch !== controlEpochRef.current) return;
      setStatus(next);
      if (!next.enabled || next.stopped) {
        preparedRef.current = null;
        setPrepared(null);
        clearObservationData();
      }
    } catch (error) {
      if (requestEpoch === statusRequestRef.current && controlEpoch === controlEpochRef.current) {
        const message = errorMessage(error);
        setStatusError(message);
        onToast(`Computer Control status could not be loaded: ${message}`);
      }
    } finally {
      if (requestEpoch === statusRequestRef.current) setStatusLoading(false);
    }
  }, [clearObservationData, invoke, onToast, runtimeReady]);

  useEffect(() => {
    void refreshStatus();
    const handleEmergencyStop = () => {
      controlEpochRef.current += 1;
      statusRequestRef.current += 1;
      preparedRef.current = null;
      setPrepared(null);
      clearObservationData();
      setStatus((current) => current ? { ...current, enabled: false, stopped: true, pendingActions: 0 } : current);
      void refreshStatus();
    };
    window.addEventListener("xyloraq-computer-stop", handleEmergencyStop);
    return () => window.removeEventListener("xyloraq-computer-stop", handleEmergencyStop);
  }, [refreshStatus]);

  useEffect(() => () => {
    const pending = preparedRef.current;
    if (pending) {
      void invoke<void>("computer_discard_action", { actionId: pending.id }).catch(() => undefined);
    }
  }, [invoke]);

  const canControl = runtimeReady && status?.supported === true && status.enabled && !status.stopped;

  const captureRequestConsumedRef = useRef(false);

  useEffect(() => {
    if (!captureRequested) {
      captureRequestConsumedRef.current = false;
      return;
    }
    if (captureRequestConsumedRef.current) return;
    captureRequestConsumedRef.current = true;
    onCaptureRequestHandled();
    if (!status) {
      onToast("Computer Control status is not ready. Refresh status before capturing the desktop.");
      return;
    }
    if (!canControl) {
      onToast("Enable Computer Control first. Capture remains a manual, one-time action.");
      return;
    }
    void takeCapture();
  }, [captureRequested, status, canControl, onCaptureRequestHandled, onToast]); // takeCapture is a local event handler declared below.

  const cursorPosition = useMemo(() => {
    if (!capture || !lastResult) return null;
    const px = lastResult.cursorX - capture.originX;
    const py = lastResult.cursorY - capture.originY;
    if (px < 0 || py < 0 || px >= capture.width || py >= capture.height) return null;
    return { left: `${(px / capture.width) * 100}%`, top: `${(py / capture.height) * 100}%` };
  }, [capture, lastResult]);

  async function toggleControl() {
    const controlEpoch = ++controlEpochRef.current;
    const statusEpoch = ++statusRequestRef.current;
    setBusy("toggle");
    try {
      if (!status) throw new Error("Computer Control status is not ready. Refresh and try again.");
      const next = await invoke<ComputerStatus>("computer_set_enabled", {
        enabled: !status.enabled || status.stopped,
        expectedGeneration: status.generation,
      });
      if (controlEpoch !== controlEpochRef.current || statusEpoch !== statusRequestRef.current) return;
      setStatus(next);
      preparedRef.current = null;
      setPrepared(null);
      if (!next.enabled || next.stopped) clearObservationData();
      onToast(next.enabled ? "Computer Control enabled. Actions still require individual approval." : "Computer Control disabled.");
    } catch (error) {
      if (controlEpoch === controlEpochRef.current && statusEpoch === statusRequestRef.current) onToast(errorMessage(error));
    } finally {
      setBusy("");
    }
  }

  async function emergencyStop() {
    if (stopping) return;
    const controlEpoch = ++controlEpochRef.current;
    const statusEpoch = ++statusRequestRef.current;
    setStopping(true);
    clearObservationData();
    preparedRef.current = null;
    setPrepared(null);
    try {
      const next = await invoke<ComputerStatus>("computer_emergency_stop");
      if (controlEpoch === controlEpochRef.current && statusEpoch === statusRequestRef.current) setStatus(next);
      preparedRef.current = null;
      setPrepared(null);
      if (controlEpoch === controlEpochRef.current) onToast("Emergency stop active. Pending actions were discarded.");
    } catch (error) {
      if (controlEpoch === controlEpochRef.current) onToast(`Emergency stop failed: ${errorMessage(error)}`);
    } finally {
      setStopping(false);
    }
  }

  async function takeCapture() {
    if (!canControl || stopping || busy !== "" || !status) return;
    setBusy("capture");
    const observationEpoch = observationEpochRef.current;
    try {
      const next = await invoke<ScreenCapture>("computer_capture_screen", { expectedGeneration: status.generation });
      if (observationEpoch === observationEpochRef.current) setCapture(next);
    } catch (error) {
      if (observationEpoch === observationEpochRef.current) onToast(`Screen capture failed: ${errorMessage(error)}`);
    } finally {
      setBusy("");
    }
  }

  async function inspectUi() {
    if (!canControl || stopping || busy !== "" || !status) return;
    setBusy("inspect");
    const observationEpoch = observationEpochRef.current;
    try {
      const next = await invoke<UiTreeSnapshot>("computer_inspect_ui_tree", { expectedGeneration: status.generation });
      if (observationEpoch === observationEpochRef.current) setTree(next);
    } catch (error) {
      if (observationEpoch === observationEpochRef.current) onToast(`UI inspection failed: ${errorMessage(error)}`);
    } finally {
      setBusy("");
    }
  }

  async function discardPreparedAction() {
    const pending = preparedRef.current;
    preparedRef.current = null;
    setPrepared(null);
    if (!pending) return;
    const statusEpoch = ++statusRequestRef.current;
    const controlEpoch = controlEpochRef.current;
    try {
      const next = await invoke<ComputerStatus>("computer_discard_action", { actionId: pending.id });
      if (statusEpoch === statusRequestRef.current && controlEpoch === controlEpochRef.current) setStatus(next);
    } catch (error) {
      if (statusEpoch === statusRequestRef.current && controlEpoch === controlEpochRef.current) onToast(`Could not discard the prepared action: ${errorMessage(error)}`);
    }
  }

  async function prepareAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canControl || stopping || busy !== "" || !status) return;
    const controlEpoch = controlEpochRef.current;
    const expectedGeneration = status.generation;
    setBusy("prepare");
    if (preparedRef.current) {
      const oldId = preparedRef.current.id;
      const statusEpoch = ++statusRequestRef.current;
      try {
        const nextStatus = await invoke<ComputerStatus>("computer_discard_action", { actionId: oldId });
        if (controlEpoch === controlEpochRef.current && statusEpoch === statusRequestRef.current) setStatus(nextStatus);
      } catch (error) {
        if (controlEpoch === controlEpochRef.current && statusEpoch === statusRequestRef.current) onToast(`Could not replace the previous approval: ${errorMessage(error)}`);
        setBusy("");
        return;
      }
      preparedRef.current = null;
      setPrepared(null);
    }
    const action: Record<string, unknown> = { kind };
    if (kind === "click" || kind === "scroll") {
      action.x = Number(x);
      action.y = Number(y);
    }
    if (kind === "click") action.button = button;
    if (kind === "typeText") action.text = text;
    if (kind === "pressKey") action.key = key;
    if (kind === "scroll") action.delta = Number(delta);
    try {
      const next = await invoke<PreparedAction>("computer_prepare_action", { action, expectedGeneration });
      if (controlEpoch !== controlEpochRef.current) {
        void invoke<ComputerStatus>("computer_discard_action", { actionId: next.id }).catch(() => undefined);
        return;
      }
      preparedRef.current = next;
      setPrepared(next);
      await refreshStatus();
      if (controlEpoch === controlEpochRef.current) onToast("Action prepared. Review the exact operation before approving it.");
    } catch (error) {
      if (controlEpoch === controlEpochRef.current) onToast(`Could not prepare action: ${errorMessage(error)}`);
    } finally {
      setBusy("");
    }
  }

  async function approveAction() {
    if (!prepared || stopping || busy !== "") return;
    const controlEpoch = controlEpochRef.current;
    setBusy("approve");
    if (kind === "typeText" || kind === "pressKey" || kind === "scroll") {
      onToast("Approved. Switch to the target application now; input starts after a 2.5-second handoff.");
    }
    try {
      const result = await invoke<ActionResult>("computer_approve_action", { actionId: prepared.id });
      preparedRef.current = null;
      setPrepared(null);
      if (controlEpoch !== controlEpochRef.current) return;
      setLastResult(result);
      await refreshStatus();
      if (controlEpoch === controlEpochRef.current) onToast(result.message);
    } catch (error) {
      // The backend consumes an approval before dispatch. Discard is harmless if
      // the failure happened earlier and prevents a stale local approval on retry.
      preparedRef.current = null;
      setPrepared(null);
      const statusEpoch = ++statusRequestRef.current;
      void invoke<ComputerStatus>("computer_discard_action", { actionId: prepared.id })
        .then((next) => {
          if (statusEpoch === statusRequestRef.current && controlEpoch === controlEpochRef.current) setStatus(next);
        })
        .catch(() => undefined);
      if (controlEpoch === controlEpochRef.current) onToast(`Action was not confirmed. Check the target application before retrying: ${errorMessage(error)}`);
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="secondary-page computer-page">
      <div className="secondary-page-scroll computer-page-scroll">
        <PageHeading className="secondary-page-heading" eyebrow="WINDOWS DESKTOP · USER-OPERATED" title="Computer Control" description="Observe the desktop, inspect accessible UI elements and prepare bounded input actions. Every input action requires a fresh, one-time approval." />
        {!runtimeReady ? (
          <PageStateNotice kind="unavailable" title="Native Windows runtime required" description="Computer Control can only capture and interact with the Windows desktop from the installed native Xyloraq app." />
        ) : statusLoading && !status ? (
          <PageStateNotice kind="loading" title="Loading Computer Control status" description="Checking the native control state. Control remains disabled until the status is known." />
        ) : statusError ? (
          <PageStateNotice kind="error" title="Computer Control status is unavailable" description={statusError} onRetry={() => void refreshStatus()} retryLabel="Refresh status" />
        ) : null}

        {!runtimeReady ? (
          <div className="computer-callout warning"><Monitor size={18} /><div><strong>Native desktop runtime required</strong><span>Run Xyloraq as a Windows desktop application. Browser preview cannot capture the Windows desktop or send native input.</span></div></div>
        ) : status?.supported === false ? (
          <div className="computer-callout warning"><Monitor size={18} /><div><strong>Windows only</strong><span>Computer Control is available only in the Windows build.</span></div></div>
        ) : null}

        <div className="computer-control-bar">
          <div className="computer-control-state" role="status" aria-live="polite" aria-atomic="true">
            <span className={`computer-state-dot ${canControl ? "active" : ""}`} aria-hidden="true" />
            <div><strong>{statusLoading && !status ? "Loading status…" : statusError && !status ? "Status unavailable" : status?.stopped ? "Emergency stop active" : status?.enabled ? "Control enabled" : "Control disabled"}</strong><span>{status ? `${status.pendingActions} pending approvals · disabled by default on startup` : statusError ? "Refresh status to retry" : "Waiting for native status"}</span></div>
          </div>
          <div className="computer-control-actions">
            <button className="secondary-button" type="button" onClick={() => void refreshStatus()} disabled={!runtimeReady || statusLoading || busy !== "" || stopping} aria-label="Refresh Computer Control status" title="Refresh status"><RefreshCw size={14} className={statusLoading ? "spin" : ""} /> Refresh</button>
            <button className="secondary-button" type="button" onClick={() => void toggleControl()} disabled={!runtimeReady || status?.supported === false || busy !== "" || stopping}>
              {status?.enabled && !status.stopped ? <ShieldOff size={14} /> : <ShieldCheck size={14} />}
              {status?.enabled && !status.stopped ? "Disable" : "Enable control"}
            </button>
            <button className="danger-quiet-button" type="button" onClick={() => void emergencyStop()} disabled={!runtimeReady || stopping}>
              <AlertOctagon size={14} /> Stop now
            </button>
          </div>
        </div>

        <div className="computer-safety-strip">
          <ShieldCheck size={15} />
          <span>F12 triggers emergency stop while the Xyloraq window is focused. This is an application hotkey, not a system-wide hotkey.</span>
        </div>

        <div className="computer-work-grid">
          <section className="computer-card computer-screen-card">
            <div className="computer-card-heading"><div><span className="computer-card-icon"><Camera size={16} /></span><div><strong>Desktop preview</strong><small>Manual capture · memory only</small></div></div><button className="secondary-button" type="button" onClick={() => void takeCapture()} disabled={!canControl || busy !== "" || stopping}><RefreshCw size={13} className={busy === "capture" ? "spin" : ""} /> Capture</button></div>
            {capture ? (
              <div className="computer-image-wrap">
                <img src={capture.dataUrl} alt="Manually captured Windows desktop preview" />
                {cursorPosition && <span className="computer-cursor-marker" style={cursorPosition}><i /></span>}
              </div>
            ) : (
              <div className="computer-empty-preview"><Monitor size={34} /><strong>No desktop capture yet</strong><span>Enable control, then press Capture to request a one-time preview.</span></div>
            )}
            {capture && <div className="computer-image-meta"><span>{capture.width} × {capture.height}px</span><span>Virtual origin ({capture.originX}, {capture.originY})</span><span>{new Date(capture.capturedAt).toLocaleTimeString()}</span></div>}
          </section>

          <section className="computer-card computer-actions-card">
            <div className="computer-card-heading"><div><span className="computer-card-icon"><MousePointer2 size={16} /></span><div><strong>Prepare an action</strong><small>No input is sent until approval</small></div></div></div>
            <form className="computer-action-form" onSubmit={(event) => void prepareAction(event)}>
              <label>Action type<select value={kind} onChange={(event) => { void discardPreparedAction(); setKind(event.target.value as ActionKind); }} disabled={!canControl || busy !== "" || stopping || prepared !== null}><option value="click">Mouse click</option><option value="typeText">Type text</option><option value="pressKey">Press key</option><option value="scroll">Scroll wheel</option></select></label>
              {(kind === "click" || kind === "scroll") && <div className="computer-form-row"><label>X coordinate<input type="number" value={x} onChange={(event) => setX(event.target.value)} disabled={!canControl || busy !== "" || stopping || prepared !== null} /></label><label>Y coordinate<input type="number" value={y} onChange={(event) => setY(event.target.value)} disabled={!canControl || busy !== "" || stopping || prepared !== null} /></label></div>}
              {kind === "click" && <label>Mouse button<select value={button} onChange={(event) => setButton(event.target.value)} disabled={!canControl || busy !== "" || stopping || prepared !== null}><option value="left">Left</option><option value="right">Right</option></select></label>}
              {kind === "typeText" && <><label>Text to type<textarea value={text} maxLength={4096} onChange={(event) => setText(event.target.value)} placeholder="Text is sent literally, without interpreting key syntax." disabled={!canControl || busy !== "" || stopping || prepared !== null} rows={4} /></label><small className="computer-handoff-note">After approval, switch to the target application within 2.5 seconds. Input is blocked if Xyloraq still owns the foreground window.</small></>}
              {kind === "pressKey" && <><label>Key<select value={key} onChange={(event) => setKey(event.target.value)} disabled={!canControl || busy !== "" || stopping || prepared !== null}>{keyOptions.map((option) => <option key={option} value={option}>{option}</option>)}</select></label><small className="computer-handoff-note">After approval, switch to the target application within 2.5 seconds. Input is blocked if Xyloraq still owns the foreground window.</small></>}
              {kind === "scroll" && <><label>Wheel delta<select value={delta} onChange={(event) => setDelta(event.target.value)} disabled={!canControl || busy !== "" || stopping || prepared !== null}><option value="120">Up one step</option><option value="240">Up two steps</option><option value="-120">Down one step</option><option value="-240">Down two steps</option></select></label><small className="computer-handoff-note">After approval, switch to the target application within 2.5 seconds. Scrolling is refused unless the pointer target belongs to the active external application.</small></>}
              <button className="primary-button computer-prepare-button" type="submit" disabled={!canControl || busy !== "" || stopping || prepared !== null || (kind === "typeText" && text.length === 0)}><ShieldCheck size={14} /> Prepare for approval</button>
            </form>
            {prepared && <div className="computer-approval-card" role="region" aria-labelledby="computer-approval-heading"><div className="computer-approval-top"><span id="computer-approval-heading" role="status" aria-live="polite" aria-atomic="true"><Clock3 size={13} aria-hidden="true" /> One-time approval</span><button type="button" onClick={() => void discardPreparedAction()} aria-label="Discard prepared action"><XCircle size={15} /></button></div><strong>{prepared.summary}</strong>{prepared.preview !== null && <pre className="computer-approval-preview">{prepared.preview}</pre>}<small>Expires {new Date(prepared.expiresAt).toLocaleTimeString()}. Review the complete text above; this approval cannot be reused.</small><button type="button" className="primary-button" onClick={() => void approveAction()} disabled={busy !== "" || stopping}><CheckCircle2 size={14} /> Approve & run once</button></div>}
            {lastResult && <div className="computer-result" role="status" aria-live="polite" aria-atomic="true"><div><CheckCircle2 size={14} aria-hidden="true" /><strong>Input dispatched</strong></div><span>{lastResult.verification}</span><small>Pointer: ({lastResult.cursorX}, {lastResult.cursorY})</small></div>}
          </section>
        </div>

        <section className="computer-card computer-tree-card">
          <div className="computer-card-heading"><div><span className="computer-card-icon"><Eye size={16} /></span><div><strong>Windows UI Automation tree</strong><small>Read-only element metadata · no field values</small></div></div><button className="secondary-button" type="button" onClick={() => void inspectUi()} disabled={!canControl || busy !== "" || stopping}><RefreshCw size={13} className={busy === "inspect" ? "spin" : ""} /> Inspect UI</button></div>
          {tree ? <>
            <div className="computer-tree-meta">{tree.itemCount} elements · captured {new Date(tree.capturedAt).toLocaleTimeString()}{tree.truncated ? " · output capped" : ""}</div>
            <div className="computer-tree-list">{tree.items.map((item, index) => <div className="computer-tree-row" key={`${item.depth}-${item.automationId}-${index}`} style={{ paddingLeft: `${10 + item.depth * 18}px` }}><span className="computer-tree-type">{item.controlType}</span><span className="computer-tree-name">{item.password ? "[password field — value hidden]" : item.valueHidden ? "[input value hidden]" : item.name || item.className || "Unnamed element"}</span><span className="computer-tree-bounds">{item.left},{item.top} · {item.right - item.left}×{item.bottom - item.top}</span></div>)}</div>
          </> : <div className="computer-tree-empty"><SquareTerminal size={20} /><span>Inspect UI to list visible accessibility elements. Password field values are never requested.</span></div>}
        </section>

        <div className="computer-callout"><ShieldCheck size={18} /><div><strong>Control boundaries</strong><span>Computer Control does not run an autonomous agent loop, does not capture in the background, does not save screenshots or UI trees to SQLite, and does not bypass Windows UAC or the secure desktop. Windows may block input to elevated applications. Typing and key input are blocked when the focused UI Automation element is marked as a password field.</span></div></div>
      </div>
    </section>
  );
}
