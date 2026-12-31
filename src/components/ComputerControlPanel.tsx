import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invokeTyped, type TauriCommandMap, type TauriCommandName } from "../lib/tauriCommands";
import type { ComputerActionInput, ComputerActionResult as ActionResult, ComputerPreparedAction as PreparedAction, ComputerStatus, DisplayMonitor, MouseRuntimeSnapshot, ScreenCapture, UiTreeSnapshot } from "../lib/ipcTypes";
import PageHeading from "./PageHeading";
import Tooltip from "./Tooltip";
import type { FormEvent, MouseEvent } from "react";
import type { AiModel, ProviderAccount } from "../lib/types";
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
  ZoomIn,
  ZoomOut,
  Crosshair,
} from "lucide-react";

interface ComputerControlPanelProps {
  runtimeReady: boolean;
  onToast: (message: string) => void;
}

type ActionKind = "click" | "typeText" | "pressKey" | "scroll";

const keyOptions = ["ENTER", "ESCAPE", "TAB", "BACKSPACE", "DELETE", "HOME", "END", "PAGE_UP", "PAGE_DOWN", "LEFT", "RIGHT", "UP", "DOWN", "SPACE", "INSERT", "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11"];

interface DesktopVisionAnalysisView {
  situation: string;
  visible_app: string | null;
  relevant_controls: Array<{ name: string; bounds: number[] | null; confidence: number }>;
  proposed_actions: Array<{ kind: "click"; target_name: string; bounds: [number, number, number, number]; reason: string; confidence: number }>;
  suggested_next_step: string;
  uncertainty: string[];
  safety_notes: string[];
}

function formatDesktopVisionAnalysis(raw: string): string {
  try {
    const result = JSON.parse(raw) as DesktopVisionAnalysisView;
    const controls = result.relevant_controls.map((control) => {
      const bounds = control.bounds ? ` · bounds ${control.bounds.join(", ")}` : "";
      return `- ${control.name}${bounds} · confidence ${Math.round(control.confidence * 100)}%`;
    });
    return [
      `Situation\n${result.situation}`,
      result.visible_app ? `Visible application\n${result.visible_app}` : "",
      controls.length ? `Relevant controls\n${controls.join("\n")}` : "",
      result.proposed_actions?.length ? `Proposed actions (not executed)\n${result.proposed_actions.map((action) => `- Click ${action.target_name} · ${action.reason} · confidence ${Math.round(action.confidence * 100)}%`).join("\n")}` : "Proposed actions\nNo safe, verifiable click proposal.",
      `Suggested next step\n${result.suggested_next_step}`,
      result.uncertainty.length ? `Uncertainty\n${result.uncertainty.map((item) => `- ${item}`).join("\n")}` : "",
      result.safety_notes.length ? `Safety notes\n${result.safety_notes.map((item) => `- ${item}`).join("\n")}` : "",
    ].filter(Boolean).join("\n\n");
  } catch {
    return raw;
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface ViewerRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface ViewerRegion {
  left: number;
  top: number;
  width: number;
  height: number;
}

function getViewerRegion(capture: ScreenCapture, monitorId: string): ViewerRegion {
  const monitor = capture.monitors.find((item) => item.id === monitorId);
  if (!monitor) {
    return { left: capture.originX, top: capture.originY, width: capture.width, height: capture.height };
  }
  const left = Math.max(capture.originX, monitor.left);
  const top = Math.max(capture.originY, monitor.top);
  const right = Math.min(capture.originX + capture.width, monitor.left + monitor.width);
  const bottom = Math.min(capture.originY + capture.height, monitor.top + monitor.height);
  if (right <= left || bottom <= top) {
    return { left: capture.originX, top: capture.originY, width: capture.width, height: capture.height };
  }
  return { left, top, width: right - left, height: bottom - top };
}

function mapViewerPoint(region: ViewerRegion, clientX: number, clientY: number, rect: ViewerRect) {
  if (rect.width <= 0 || rect.height <= 0 || region.width <= 0 || region.height <= 0) return null;
  const relativeX = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  const relativeY = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
  const pixelX = Math.min(region.width - 1, Math.floor(relativeX * region.width));
  const pixelY = Math.min(region.height - 1, Math.floor(relativeY * region.height));
  return {
    x: region.left + pixelX,
    y: region.top + pixelY,
    left: `${relativeX * 100}%`,
    top: `${relativeY * 100}%`,
  };
}

function visibleElementCenter(item: UiTreeSnapshot["items"][number], region: ViewerRegion) {
  const left = Math.max(item.left, region.left);
  const top = Math.max(item.top, region.top);
  const right = Math.min(item.right, region.left + region.width);
  const bottom = Math.min(item.bottom, region.top + region.height);
  if (right <= left || bottom <= top) return null;
  return {
    x: Math.floor((left + right - 1) / 2),
    y: Math.floor((top + bottom - 1) / 2),
  };
}

function monitorForElement(capture: ScreenCapture, item: UiTreeSnapshot["items"][number]): DisplayMonitor | null {
  let best: DisplayMonitor | null = null;
  let bestArea = 0;
  for (const monitor of capture.monitors) {
    const left = Math.max(item.left, monitor.left, capture.originX);
    const top = Math.max(item.top, monitor.top, capture.originY);
    const right = Math.min(item.right, monitor.left + monitor.width, capture.originX + capture.width);
    const bottom = Math.min(item.bottom, monitor.top + monitor.height, capture.originY + capture.height);
    const area = Math.max(0, right - left) * Math.max(0, bottom - top);
    if (area > bestArea) {
      best = monitor;
      bestArea = area;
    }
  }
  return best;
}

function uiElementVisualKind(controlType: string): "action" | "text" | "structure" {
  const role = controlType.toLowerCase();
  if (["button", "check box", "radio button", "menu item", "tab item", "hyperlink", "slider", "combo box"].includes(role)) return "action";
  if (["text", "edit", "document"].some((part) => role.includes(part))) return "text";
  return "structure";
}

export default function ComputerControlPanel({ runtimeReady, onToast }: ComputerControlPanelProps) {
  const [status, setStatus] = useState<ComputerStatus | null>(null);
  const [mouseRuntime, setMouseRuntime] = useState<MouseRuntimeSnapshot | null>(null);
  const [viewerZoom, setViewerZoom] = useState(1);
  const [selectedMonitorId, setSelectedMonitorId] = useState("");
  const [showUiOverlay, setShowUiOverlay] = useState(true);
  const [selectedUiIndex, setSelectedUiIndex] = useState<number | null>(null);
  const [viewerPointer, setViewerPointer] = useState<{ x: number; y: number; left: string; top: string } | null>(null);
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
  const [providerAccounts, setProviderAccounts] = useState<ProviderAccount[]>([]);
  const [analysisAccountId, setAnalysisAccountId] = useState("");
  const [analysisModels, setAnalysisModels] = useState<AiModel[]>([]);
  const [analysisModel, setAnalysisModel] = useState("");
  const [analysisObjective, setAnalysisObjective] = useState("");
  const [analysisResult, setAnalysisResult] = useState("");
  const activeVisionRequestRef = useRef<string | null>(null);

  const selectedMonitor = capture?.monitors.find((monitor) => monitor.id === selectedMonitorId) ?? null;
  const viewerRegion = useMemo(
    () => capture ? getViewerRegion(capture, selectedMonitorId) : null,
    [capture, selectedMonitorId],
  );

  const clearObservationData = useCallback(() => {
    // Ignore any capture/tree response that was still in flight when Stop or
    // Disable was requested, and release the in-memory preview immediately.
    observationEpochRef.current += 1;
    setCapture(null);
    setTree(null);
    setLastResult(null);
    setAnalysisResult("");
    setSelectedUiIndex(null);
    setSelectedMonitorId("");
    setViewerPointer(null);
    setViewerZoom(1);
  }, []);

  const invoke = useCallback(async <K extends TauriCommandName>(command: K, args: TauriCommandMap[K]["args"]): Promise<TauriCommandMap[K]["result"]> => {
    const { invoke: tauriInvoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) throw new Error("This action is available only in the native Windows desktop app.");
    return invokeTyped(tauriInvoke, command, args);
  }, []);

  const refreshStatus = useCallback(async () => {
    if (!runtimeReady) return;
    const requestEpoch = ++statusRequestRef.current;
    const controlEpoch = controlEpochRef.current;
    try {
      const next = await invoke("computer_get_status", {});
      if (requestEpoch !== statusRequestRef.current || controlEpoch !== controlEpochRef.current) return;
      setStatus(next);
      if (!next.enabled || next.stopped) {
        preparedRef.current = null;
        setPrepared(null);
        clearObservationData();
      }
    } catch (error) {
      if (requestEpoch === statusRequestRef.current && controlEpoch === controlEpochRef.current) {
        onToast(`Computer Control status could not be loaded: ${errorMessage(error)}`);
      }
    }
  }, [clearObservationData, invoke, onToast, runtimeReady]);

  useEffect(() => {
    if (!runtimeReady) return;
    void invoke("list_provider_accounts", {}).then((accounts) => {
      const configured = accounts.filter((account) => account.credentialConfigured);
      setProviderAccounts(configured);
      const preferred = configured.find((account) => account.isDefault) ?? configured[0];
      if (preferred) setAnalysisAccountId(preferred.id);
    }).catch((error) => onToast(`Provider accounts could not be loaded: ${errorMessage(error)}`));
  }, [invoke, onToast, runtimeReady]);

  useEffect(() => {
    const account = providerAccounts.find((item) => item.id === analysisAccountId);
    if (!account) { setAnalysisModels([]); setAnalysisModel(""); return; }
    let active = true;
    void invoke("fetch_provider_models", { provider: account.provider, accountId: account.id })
      .then((models) => {
        if (!active) return;
        const usable = models.filter((model) => model.capabilities.textInput !== false && model.capabilities.textOutput !== false && model.capabilities.vision === true);
        setAnalysisModels(usable);
        setAnalysisModel((current) => usable.some((model) => model.id === current) ? current : (usable[0]?.id ?? ""));
      })
      .catch((error) => { if (active) onToast(`Could not load models: ${errorMessage(error)}`); });
    return () => { active = false; };
  }, [analysisAccountId, invoke, onToast, providerAccounts]);

  useEffect(() => {
    if (!runtimeReady) return;
    let active = true;
    const refreshRuntime = async () => {
      try {
        const snapshot = await invoke("computer_get_mouse_runtime_status", {});
        if (active) setMouseRuntime(snapshot);
      } catch {
        // Runtime telemetry is advisory; a status polling failure must not
        // interfere with the explicit Computer Control safety controls.
      }
    };
    void refreshRuntime();
    const timer = window.setInterval(() => void refreshRuntime(), 1200);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [invoke, runtimeReady]);

  useEffect(() => {
    void refreshStatus();
    const handleEmergencyStop = () => {
      // The hotkey/event path must cancel provider work just like the button
      // path; clearing the UI alone would leave a vision request running.
      const requestId = activeVisionRequestRef.current;
      if (requestId) {
        void invoke("cancel_provider_request", { requestId })
          .catch((error) => onToast("Could not signal vision request cancellation: " + errorMessage(error)));
      }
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
  }, [refreshStatus, invoke, onToast]);

  useEffect(() => () => {
    const pending = preparedRef.current;
    if (pending) {
      void invoke("computer_discard_action", { actionId: pending.id }).catch(() => undefined);
    }
    const requestId = activeVisionRequestRef.current;
    if (requestId) {
      void invoke("cancel_provider_request", { requestId }).catch(() => undefined);
      activeVisionRequestRef.current = null;
    }
  }, [invoke]);

  const canControl = runtimeReady && status?.supported === true && status.enabled && !status.stopped;
  const cursorPosition = useMemo(() => {
    if (!capture || !lastResult || !viewerRegion) return null;
    const px = lastResult.cursorX - viewerRegion.left;
    const py = lastResult.cursorY - viewerRegion.top;
    if (px < 0 || py < 0 || px >= viewerRegion.width || py >= viewerRegion.height) return null;
    return { left: `${(px / viewerRegion.width) * 100}%`, top: `${(py / viewerRegion.height) * 100}%` };
  }, [capture, lastResult, viewerRegion]);

  const viewerElements = useMemo(() => {
    if (!capture || !tree || !viewerRegion) return [];
    return tree.items.flatMap((item, index) => {
      const left = Math.max(item.left, viewerRegion.left);
      const top = Math.max(item.top, viewerRegion.top);
      const right = Math.min(item.right, viewerRegion.left + viewerRegion.width);
      const bottom = Math.min(item.bottom, viewerRegion.top + viewerRegion.height);
      if (item.offscreen || item.password || item.valueHidden || right <= left || bottom <= top) return [];
      return [{
        index,
        item,
        style: {
          left: `${((left - viewerRegion.left) / viewerRegion.width) * 100}%`,
          top: `${((top - viewerRegion.top) / viewerRegion.height) * 100}%`,
          width: `${((right - left) / viewerRegion.width) * 100}%`,
          height: `${((bottom - top) / viewerRegion.height) * 100}%`,
        },
      }];
    });
  }, [capture, tree, viewerRegion]);

  const selectedUiElement = selectedUiIndex === null ? null : tree?.items[selectedUiIndex] ?? null;

  function selectUiElement(index: number) {
    if (!capture || !tree) return;
    const item = tree.items[index];
    if (!item || item.offscreen || item.password || item.valueHidden) return;
    const monitor = monitorForElement(capture, item);
    const targetRegion = monitor ? getViewerRegion(capture, monitor.id) : getViewerRegion(capture, "");
    const center = visibleElementCenter(item, targetRegion);
    if (!center) return;
    if (monitor && monitor.id !== selectedMonitorId) {
      setSelectedMonitorId(monitor.id);
      setViewerPointer(null);
    }
    setSelectedUiIndex(index);
    setKind("click");
    setX(String(center.x));
    setY(String(center.y));
  }

  function updateViewerPointer(event: MouseEvent<HTMLDivElement>) {
    if (!capture || !viewerRegion) return;
    const point = mapViewerPoint(viewerRegion, event.clientX, event.clientY, event.currentTarget.getBoundingClientRect());
    if (point) setViewerPointer(point);
  }

  function chooseViewerPoint(event: React.MouseEvent<HTMLDivElement>) {
    if (!capture || !viewerRegion) return;
    updateViewerPointer(event);
    const point = mapViewerPoint(viewerRegion, event.clientX, event.clientY, event.currentTarget.getBoundingClientRect());
    if (!point) return;
    setSelectedUiIndex(null);
    setKind("click");
    setX(String(point.x));
    setY(String(point.y));
  }

  async function cancelVisionRequest() {
    const requestId = activeVisionRequestRef.current;
    if (!requestId) return;
    try { await invoke("cancel_provider_request", { requestId }); }
    catch (error) { onToast("Could not signal vision request cancellation: " + errorMessage(error)); }
  }

  async function cancelQueuedMouseJob(jobId: number) {
    try {
      const cancelled = await invoke("computer_cancel_mouse_job", { jobId });
      const snapshot = await invoke("computer_get_mouse_runtime_status", {});
      setMouseRuntime(snapshot);
      onToast(cancelled
        ? `Queued mouse job #${jobId} marked for cancellation.`
        : `Mouse job #${jobId} already started or is no longer queued.`);
    } catch (error) {
      onToast(`Could not cancel mouse job #${jobId}: ${errorMessage(error)}`);
    }
  }

  async function toggleControl() {
    const controlEpoch = ++controlEpochRef.current;
    const statusEpoch = ++statusRequestRef.current;
    setBusy("toggle");
    try {
      if (!status) throw new Error("Computer Control status is not ready. Refresh and try again.");
      if (status.enabled && !status.stopped) await cancelVisionRequest();
      const next = await invoke("computer_set_enabled", {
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
      await cancelVisionRequest();
      const next = await invoke("computer_emergency_stop", {});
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
    const observationEpoch = ++observationEpochRef.current;
    // Invalidate the previous snapshot before starting a new capture. A failed
    // refresh must not leave an older image visible as if it were current.
    setCapture(null);
    setTree(null);
    setSelectedUiIndex(null);
    setSelectedMonitorId("");
    setViewerPointer(null);
    setViewerZoom(1);
    setAnalysisResult("");
    setLastResult(null);
    try {
      const next = await invoke("computer_capture_screen", { expectedGeneration: status.generation });
      if (observationEpoch === observationEpochRef.current) { setCapture(next); setTree(null); setAnalysisResult(""); }
    } catch (error) {
      if (observationEpoch === observationEpochRef.current) onToast(`Screen capture failed: ${errorMessage(error)}`);
    } finally {
      setBusy("");
    }
  }

  async function inspectUi() {
    if (!canControl || stopping || busy !== "" || !status) return;
    setBusy("inspect");
    const observationEpoch = ++observationEpochRef.current;
    // UI metadata alone is not a vision-ready snapshot; clear both old halves
    // before inspection so a failure cannot expose stale paired data.
    setCapture(null);
    setTree(null);
    setSelectedUiIndex(null);
    setSelectedMonitorId("");
    setViewerPointer(null);
    setAnalysisResult("");
    setLastResult(null);
    try {
      const next = await invoke("computer_inspect_ui_tree", { expectedGeneration: status.generation });
      if (observationEpoch === observationEpochRef.current) { setTree(next); setCapture(null); setAnalysisResult(""); }
    } catch (error) {
      if (observationEpoch === observationEpochRef.current) onToast(`UI inspection failed: ${errorMessage(error)}`);
    } finally {
      setBusy("");
    }
  }

  async function observeDesktop() {
    if (!canControl || stopping || busy !== "" || !status) return;
    setBusy("observe");
    const observationEpoch = ++observationEpochRef.current;
    const controlEpoch = controlEpochRef.current;
    // A new observation attempt invalidates the previous pair immediately.
    // If capture or UI Automation fails, the UI remains explicitly empty.
    setCapture(null);
    setTree(null);
    setSelectedUiIndex(null);
    setSelectedMonitorId("");
    setViewerPointer(null);
    setViewerZoom(1);
    setAnalysisResult("");
    setLastResult(null);
    try {
      const observation = await invoke("computer_observe_desktop", {
        expectedGeneration: status.generation,
      });
      if (observationEpoch !== observationEpochRef.current || controlEpoch !== controlEpochRef.current) return;
      // Publish the paired screenshot and UI tree together. They were captured
      // under one native-operation lease and share a single observation epoch.
      setCapture(observation.screen);
      setTree(observation.uiTree);
      setAnalysisResult("");
      setLastResult(null);
      onToast(`Desktop observed: ${observation.screen.width}×${observation.screen.height}px, ${observation.uiTree.itemCount} UI elements.`);
    } catch (error) {
      if (observationEpoch === observationEpochRef.current && controlEpoch === controlEpochRef.current) {
        onToast(`Desktop observation failed: ${errorMessage(error)}`);
      }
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
      const next = await invoke("computer_discard_action", { actionId: pending.id });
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
        const nextStatus = await invoke("computer_discard_action", { actionId: oldId });
        if (controlEpoch === controlEpochRef.current && statusEpoch === statusRequestRef.current) setStatus(nextStatus);
      } catch (error) {
        if (controlEpoch === controlEpochRef.current && statusEpoch === statusRequestRef.current) onToast(`Could not replace the previous approval: ${errorMessage(error)}`);
        setBusy("");
        return;
      }
      preparedRef.current = null;
      setPrepared(null);
    }
    const action: ComputerActionInput = { kind };
    if (kind === "click" || kind === "scroll") {
      action.x = Number(x);
      action.y = Number(y);
    }
    if (kind === "click") action.button = button;
    if (kind === "typeText") action.text = text;
    if (kind === "pressKey") action.key = key;
    if (kind === "scroll") action.delta = Number(delta);
    try {
      const next = await invoke("computer_prepare_action", { action, expectedGeneration });
      if (controlEpoch !== controlEpochRef.current) {
        void invoke("computer_discard_action", { actionId: next.id }).catch(() => undefined);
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
      const result = await invoke("computer_approve_action", { actionId: prepared.id });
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
      void invoke("computer_discard_action", { actionId: prepared.id })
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
        <PageHeading
          eyebrow="WINDOWS DESKTOP · USER-OPERATED"
          eyebrowClassName="eyebrow-label"
          title="Computer Control"
          description="Observe the desktop, inspect accessible UI elements and prepare bounded input actions. Every input action requires a fresh, one-time approval."
        />

        {!runtimeReady ? (
          <div className="computer-callout warning"><Monitor size={18} /><div><strong>Native desktop runtime required</strong><span>Run Xyloraq as a Windows desktop application. Browser preview cannot capture the Windows desktop or send native input.</span></div></div>
        ) : status?.supported === false ? (
          <div className="computer-callout warning"><Monitor size={18} /><div><strong>Windows only</strong><span>Computer Control is available only in the Windows build.</span></div></div>
        ) : null}

        <div className="computer-control-bar">
          <div className="computer-control-state" role="status" aria-live="polite" aria-atomic="true">
            <span className={`computer-state-dot ${canControl ? "active" : ""}`} aria-hidden="true" />
            <div><strong>{status?.stopped ? "Emergency stop active" : status?.enabled ? "Control enabled" : "Control disabled"}</strong><span>{status?.pendingActions ?? 0} pending approvals · disabled by default on startup</span></div>
          </div>
          <div className="computer-control-actions">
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

        <div className="computer-runtime-strip" role="status" aria-live="polite" aria-atomic="true">
          <div><strong>Mouse runtime</strong><span className={mouseRuntime?.running ? "computer-runtime-live" : "computer-runtime-idle"}>{mouseRuntime?.running ? "Worker online" : "Worker stopped"}</span></div>
          <span>Queue {mouseRuntime?.queued ?? 0}/{mouseRuntime?.queueCapacity ?? 16}</span>
          <span>Active {mouseRuntime?.activeJobId ?? "—"}</span>
          <span>Last done {mouseRuntime?.lastCompletedJobId ?? "—"}</span>
          <span>Cancelled {mouseRuntime?.cancelled ?? 0}</span>
          <span>Rejected {mouseRuntime?.rejected ?? 0}</span>
          {mouseRuntime?.queuedJobIds.map((jobId) => (
            <button key={jobId} type="button" className="computer-runtime-cancel" onClick={() => void cancelQueuedMouseJob(jobId)} disabled={stopping || busy !== ""}>
              Cancel #{jobId}
            </button>
          ))}
        </div>

        <div className="computer-work-grid">
          <section className="computer-card computer-screen-card">
            <div className="computer-card-heading"><div><span className="computer-card-icon"><Camera size={16} /></span><div><strong>Desktop preview</strong><small>Manual capture · memory only</small></div></div><button className="secondary-button" type="button" onClick={() => void observeDesktop()} disabled={!canControl || busy !== "" || stopping}><Eye size={13} className={busy === "observe" ? "spin" : ""} /> Observe desktop</button>
              <button className="secondary-button" type="button" onClick={() => void takeCapture()} disabled={!canControl || busy !== "" || stopping}><RefreshCw size={13} className={busy === "capture" ? "spin" : ""} /> Capture</button></div>
            {capture ? (
              <>
                <div className="computer-viewer-toolbar">
                  <div><strong>Desktop viewer</strong><span>{selectedMonitor ? `${selectedMonitor.name}${selectedMonitor.primary ? " · Primary" : ""} · ${selectedMonitor.width}×${selectedMonitor.height}px · origin (${selectedMonitor.left}, ${selectedMonitor.top})` : `All displays · ${capture.width}×${capture.height}px · virtual origin (${capture.originX}, ${capture.originY})`} · {viewerElements.length} visible UI bounds · {viewerPointer ? `Pointer ${viewerPointer.x}, ${viewerPointer.y}` : "Move over image for coordinates"}</span></div>
                  <div className="computer-viewer-tools">
                    <label className="computer-monitor-picker"><Monitor size={13} /><select aria-label="Display to view" value={selectedMonitorId} onChange={(event) => { setSelectedMonitorId(event.target.value); setSelectedUiIndex(null); setViewerPointer(null); }}><option value="">All displays ({capture.monitors.length})</option>{capture.monitors.map((monitor) => <option key={monitor.id} value={monitor.id}>{monitor.name}{monitor.primary ? " · Primary" : ""} — {monitor.width}×{monitor.height} @ ({monitor.left}, {monitor.top})</option>)}</select></label>
                    <button type="button" className={showUiOverlay ? "active" : ""} onClick={() => setShowUiOverlay((value) => !value)} disabled={!tree} aria-pressed={showUiOverlay}>UI overlay</button>
                    <button type="button" onClick={() => setViewerZoom((value) => Math.max(0.5, Math.round((value - 0.25) * 100) / 100))} disabled={viewerZoom <= 0.5} aria-label="Zoom out"><ZoomOut size={14} /></button>
                    <span>{Math.round(viewerZoom * 100)}%</span>
                    <button type="button" onClick={() => setViewerZoom((value) => Math.min(2.5, Math.round((value + 0.25) * 100) / 100))} disabled={viewerZoom >= 2.5} aria-label="Zoom in"><ZoomIn size={14} /></button>
                    <button type="button" onClick={() => setViewerZoom(1)}>Reset</button>
                  </div>
                </div>
                <div className="computer-viewer-viewport">
                  <div className="computer-image-wrap" style={{ width: `${viewerZoom * 100}%`, aspectRatio: `${viewerRegion?.width ?? capture.width} / ${viewerRegion?.height ?? capture.height}` }} onMouseMove={updateViewerPointer} onMouseLeave={() => setViewerPointer(null)} onClick={chooseViewerPoint}>
                    <img
                      src={capture.dataUrl}
                      alt={selectedMonitor ? `Captured Windows desktop: ${selectedMonitor.name}` : "Captured Windows virtual desktop"}
                      style={selectedMonitor && viewerRegion ? {
                        position: "absolute",
                        left: `${((capture.originX - viewerRegion.left) / viewerRegion.width) * 100}%`,
                        top: `${((capture.originY - viewerRegion.top) / viewerRegion.height) * 100}%`,
                        width: `${(capture.width / viewerRegion.width) * 100}%`,
                        height: `${(capture.height / viewerRegion.height) * 100}%`,
                        maxHeight: "none",
                        objectFit: "fill",
                        pointerEvents: "none",
                      } : undefined}
                    />
                    {showUiOverlay && viewerElements.map(({ index, item, style }) => (
                      <button
                        key={index}
                        type="button"
                        className={`computer-ui-bound computer-ui-bound-${uiElementVisualKind(item.controlType)} ${selectedUiIndex === index ? "selected" : ""}`}
                        style={style}
                        title={`${item.controlType}: ${item.name || item.className || "Unnamed element"}`}
                        aria-label={`Select ${item.controlType} ${item.name || item.className || "unnamed element"}`}
                        aria-pressed={selectedUiIndex === index}
                        onClick={(event) => { event.stopPropagation(); selectUiElement(index); }}
                      >
                        {selectedUiIndex === index && <span className="computer-ui-bound-label">{item.controlType} · {item.name || item.className || "Unnamed"}</span>}
                      </button>
                    ))}
                    {viewerPointer && <span className="computer-viewer-pointer" style={{ left: viewerPointer.left, top: viewerPointer.top }} />}
                    {cursorPosition && <span className="computer-cursor-marker" style={cursorPosition}><i /></span>}
                  </div>
                </div>
                {selectedUiElement && <div className="computer-viewer-selection"><Crosshair size={14} /><div><strong>{selectedUiElement.controlType}</strong><span>{selectedUiElement.name || "Unnamed element"} · center ({x}, {y})</span><small>{selectedUiElement.className || "No class"}{selectedUiElement.automationId ? ` · Automation ID: ${selectedUiElement.automationId}` : ""} · {selectedUiElement.enabled ? "Enabled" : "Disabled"} · Bounds {selectedUiElement.left},{selectedUiElement.top}–{selectedUiElement.right},{selectedUiElement.bottom}</small></div><button type="button" onClick={() => setSelectedUiIndex(null)}>Clear</button></div>}
              </>
            ) : (
              <div className="computer-empty-preview"><Monitor size={34} /><strong>No desktop capture yet</strong><span>Enable control, then press Capture to request a one-time preview.</span></div>
            )}
            {capture && <div className="computer-image-meta"><span>{capture.width} × {capture.height}px</span><span>Virtual origin ({capture.originX}, {capture.originY})</span><span>{capture.monitors.length} monitor(s) detected</span><span>{new Date(capture.capturedAt).toLocaleTimeString()}</span></div>}
            {tree && <div className="computer-analysis-panel">
              <div className="computer-card-heading"><div><span className="computer-card-icon"><Eye size={15} /></span><div><strong>AI desktop analysis</strong><small>Vision analysis of screenshot + accessibility UI tree</small></div></div></div>
              <label>What should the AI inspect?<textarea value={analysisObjective} maxLength={2000} rows={2} onChange={(event) => setAnalysisObjective(event.target.value)} placeholder="e.g. Identify the active application and locate the Save button." disabled={busy !== "" || stopping} /></label>
              <label>Provider account<select value={analysisAccountId} onChange={(event) => setAnalysisAccountId(event.target.value)} disabled={busy !== "" || stopping}><option value="">Select a configured account</option>{providerAccounts.map((account) => <option key={account.id} value={account.id}>{account.label} · {account.provider}</option>)}</select></label>
              <label>Model<select value={analysisModel} onChange={(event) => setAnalysisModel(event.target.value)} disabled={!analysisAccountId || busy !== "" || stopping}><option value="">Select a model</option>{analysisModels.map((model) => <option key={model.id} value={model.id}>{model.name} ({model.id})</option>)}</select></label>
              <button className="primary-button" type="button" disabled={!canControl || !capture || !analysisObjective.trim() || !analysisAccountId || !analysisModel || busy !== "" || stopping} onClick={() => {
                const account = providerAccounts.find((item) => item.id === analysisAccountId);
                if (!account || !tree || !capture) return;
                const epoch = observationEpochRef.current;
                const controlEpoch = controlEpochRef.current;
                const requestId = "desktop-vision-" + crypto.randomUUID();
                activeVisionRequestRef.current = requestId;
                setBusy("analyze");
                setAnalysisResult("");
                void invoke("computer_analyze_desktop_vision", { objective: analysisObjective.trim(), provider: account.provider, accountId: account.id, model: analysisModel, uiTree: tree, screenshotDataUrl: capture?.dataUrl ?? "", requestId })
                  .then((result) => { if (epoch === observationEpochRef.current && controlEpoch === controlEpochRef.current) setAnalysisResult(result); })
                  .catch((error) => { if (epoch === observationEpochRef.current && controlEpoch === controlEpochRef.current) onToast("Desktop analysis failed: " + errorMessage(error)); })
                  .finally(() => { if (activeVisionRequestRef.current === requestId) activeVisionRequestRef.current = null; setBusy(""); });
              }}>{busy === "analyze" ? "Analyzing…" : "Analyze desktop"}</button>
              {analysisResult && <div className="computer-analysis-result" role="region" aria-label="AI desktop analysis"><pre>{formatDesktopVisionAnalysis(analysisResult)}</pre>{(() => { try { const parsed = JSON.parse(analysisResult) as DesktopVisionAnalysisView; return parsed.proposed_actions?.length ? <div className="computer-proposal-list"><strong>Review proposed click targets</strong>{parsed.proposed_actions.map((action, index) => { const centerX = Math.round((action.bounds[0] + action.bounds[2]) / 2); const centerY = Math.round((action.bounds[1] + action.bounds[3]) / 2); return <div className="computer-proposal-item" key={action.target_name + "-" + index}><span><b>{action.target_name}</b><small>{action.reason} · {Math.round(action.confidence * 100)}% confidence · ({centerX}, {centerY})</small></span><button type="button" className="secondary-button" disabled={!canControl || busy !== "" || stopping || prepared !== null} onClick={() => { setKind("click"); setX(String(centerX)); setY(String(centerY)); onToast("Proposal copied into the manual action form. Review coordinates, then select Prepare for approval."); }}>Review in action form</button></div>; })}<small>Nothing is executed by selecting a proposal. Review the target and coordinates, prepare it, then explicitly approve the one-time action.</small></div> : null; } catch { return null; } })()}<small>AI analysis is advisory. No desktop action was executed.</small></div>}
              <small>AI analysis requires a paired screenshot and UI tree from the same Observe desktop operation. Capture and Inspect UI run independently and clear the other half to prevent mismatched observations. Monitor selection changes the viewer only; AI analysis receives the complete virtual-desktop screenshot and paired UI tree.</small><small>The screenshot and redacted UI tree are sent to the selected vision-capable provider for this request. Password/hidden-value labels are redacted, but other visible control labels may contain personal information; review the desktop before sending.</small>
            </div>}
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
            {prepared && <div className="computer-approval-card" data-action-id={prepared.id} role="region" aria-labelledby="computer-approval-heading"><div className="computer-approval-top"><span id="computer-approval-heading" role="status" aria-live="polite" aria-atomic="true"><Clock3 size={13} aria-hidden="true" /> One-time approval</span><Tooltip label="Discard prepared action"><button type="button" onClick={() => void discardPreparedAction()} aria-label="Discard prepared action"><XCircle size={15} /></button></Tooltip></div><strong>{prepared.summary}</strong>{prepared.preview !== null && <pre className="computer-approval-preview">{prepared.preview}</pre>}<small>Expires {new Date(prepared.expiresAt).toLocaleTimeString()}. Review the complete text above; this approval cannot be reused.</small><button type="button" className="primary-button" onClick={() => void approveAction()} disabled={busy !== "" || stopping}><CheckCircle2 size={14} /> Approve & run once</button></div>}
            {lastResult && <div className="computer-result" role="status" aria-live="polite" aria-atomic="true"><div><CheckCircle2 size={14} aria-hidden="true" /><strong>Input dispatched</strong></div><span>{lastResult.verification}</span><small>Pointer: ({lastResult.cursorX}, {lastResult.cursorY})</small></div>}
          </section>
        </div>

        <section className="computer-card computer-tree-card">
          <div className="computer-card-heading"><div><span className="computer-card-icon"><Eye size={16} /></span><div><strong>Windows UI Automation tree</strong><small>Read-only element metadata · no field values</small></div></div><button className="secondary-button" type="button" onClick={() => void inspectUi()} disabled={!canControl || busy !== "" || stopping}><RefreshCw size={13} className={busy === "inspect" ? "spin" : ""} /> Inspect UI</button></div>
          {tree ? <>
            <div className="computer-tree-meta">{tree.itemCount} elements · captured {new Date(tree.capturedAt).toLocaleTimeString()}{tree.truncated ? " · output capped" : ""}</div>
            <div className="computer-tree-list">{tree.items.map((item, index) => <button type="button" className={`computer-tree-row ${selectedUiIndex === index ? "selected" : ""}`} key={`${item.depth}-${item.automationId}-${index}`} style={{ paddingLeft: `${10 + item.depth * 18}px` }} disabled={!capture || item.offscreen || item.password || item.valueHidden || item.right <= capture.originX || item.left >= capture.originX + capture.width || item.bottom <= capture.originY || item.top >= capture.originY + capture.height} onClick={() => selectUiElement(index)}><span className="computer-tree-type">{item.controlType}</span><span className="computer-tree-name">{item.password ? "[password field — value hidden]" : item.valueHidden ? "[input value hidden]" : item.name || item.className || "Unnamed element"}</span><span className="computer-tree-bounds">{item.left},{item.top} · {item.right - item.left}×{item.bottom - item.top}</span></button>)}</div>
          </> : <div className="computer-tree-empty"><SquareTerminal size={20} /><span>Inspect UI to list visible accessibility elements. Password field values are never requested.</span></div>}
        </section>

        <div className="computer-callout"><ShieldCheck size={18} /><div><strong>Control boundaries</strong><span>Computer Control does not run an autonomous agent loop, does not capture in the background, does not save screenshots or UI trees to SQLite, and does not bypass Windows UAC or the secure desktop. Windows may block input to elevated applications. Typing and key input are blocked when the focused UI Automation element is marked as a password field.</span></div></div>
      </div>
    </section>
  );
}
