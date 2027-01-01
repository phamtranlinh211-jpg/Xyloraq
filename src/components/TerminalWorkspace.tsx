import { useCallback, useEffect, useRef, useState } from "react";
import type { ChangeEvent, CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { invokeTyped } from "../lib/tauriCommands";
import { errorText } from "../lib/errorText";
import type { AvailableProjectCheck, DeveloperCommandResult, ProjectCheckProposal, TerminalEvent, TerminalOutputSnapshot, TerminalSessionInfo } from "../lib/ipcTypes";
import { listen } from "@tauri-apps/api/event";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  CircleStop,
  Clock3,
  Command,
  FileCode2,
  GitBranch,
  GitCompareArrows,
  History,
  LoaderCircle,
  Play,
  RefreshCw,
  ShieldAlert,
  TerminalSquare,
  X,
} from "lucide-react";
import type { ProjectRecord } from "../lib/types";
import { dismissDialogOnEscape, trapDialogTab } from "../lib/dialogKeyboard";
import { restoreFocus } from "../lib/focusManagement";
import PageHeading from "./PageHeading";
import Tooltip from "./Tooltip";

const TERMINAL_PANEL_HEIGHT_KEY = "xyloraq.terminal-panel-height";
const TERMINAL_PANEL_MIN_HEIGHT = 260;
const TERMINAL_PANEL_MAX_HEIGHT = 620;
const TERMINAL_PANEL_DEFAULT_HEIGHT = 380;

function clampTerminalPanelHeight(height: number): number {
  if (!Number.isFinite(height)) return TERMINAL_PANEL_DEFAULT_HEIGHT;
  return Math.round(Math.min(TERMINAL_PANEL_MAX_HEIGHT, Math.max(TERMINAL_PANEL_MIN_HEIGHT, height)));
}

function readTerminalPanelHeight(): number {
  try {
    const stored = window.localStorage.getItem(TERMINAL_PANEL_HEIGHT_KEY);
    if (stored === null || stored.trim() === "") return TERMINAL_PANEL_DEFAULT_HEIGHT;
    const parsed = Number(stored);
    return Number.isFinite(parsed) ? clampTerminalPanelHeight(parsed) : TERMINAL_PANEL_DEFAULT_HEIGHT;
  } catch {
    return TERMINAL_PANEL_DEFAULT_HEIGHT;
  }
}

interface TerminalWorkspaceProps {
  projects: ProjectRecord[];
  activeProjectId: string | null;
  onSelectProject: (projectId: string) => Promise<void>;
  dark: boolean;
  visible: boolean;
  runtimeReady: boolean;
  onToast: (message: string) => void;
}

function decodeBase64(value: string): Uint8Array {
  const binary = window.atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function formatDuration(milliseconds: number): string {
  if (milliseconds < 1000) return `${milliseconds} ms`;
  return `${(milliseconds / 1000).toFixed(1)} s`;
}

export default function TerminalWorkspace({
  projects,
  activeProjectId,
  onSelectProject,
  dark,
  visible,
  runtimeReady,
  onToast,
}: TerminalWorkspaceProps) {
  const [selectedProjectId, setSelectedProjectId] = useState(activeProjectId ?? "");
  const selectedProjectIdRef = useRef(selectedProjectId);
  selectedProjectIdRef.current = selectedProjectId;
  const gitRequestRef = useRef(0);
  const projectCheckRequestRef = useRef(0);
  const [shell, setShell] = useState("powershell");
  const [workingDirectory, setWorkingDirectory] = useState("");
  const [terminalPanelHeight, setTerminalPanelHeightState] = useState<number>(readTerminalPanelHeight);
  const terminalResizePointerStartRef = useRef<{ pointerId: number; startY: number; startHeight: number } | null>(null);
  const setTerminalPanelHeight = (height: number) => setTerminalPanelHeightState(clampTerminalPanelHeight(height));

  const handleTerminalResizeKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 36 : 12;
    let nextHeight: number | null = null;
    if (event.key === "ArrowUp" || event.key === "ArrowLeft") nextHeight = terminalPanelHeight - step;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") nextHeight = terminalPanelHeight + step;
    if (event.key === "Home") nextHeight = TERMINAL_PANEL_MIN_HEIGHT;
    if (event.key === "End") nextHeight = TERMINAL_PANEL_MAX_HEIGHT;
    if (nextHeight === null) return;
    event.preventDefault();
    setTerminalPanelHeight(nextHeight);
  };

  const handleTerminalResizePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const panel = event.currentTarget.previousElementSibling;
    if (!(panel instanceof HTMLElement)) return;
    const bounds = panel.getBoundingClientRect();
    terminalResizePointerStartRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startHeight: bounds.height,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleTerminalResizePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = terminalResizePointerStartRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    setTerminalPanelHeight(drag.startHeight + event.clientY - drag.startY);
  };

  const handleTerminalResizePointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = terminalResizePointerStartRef.current;
    if (drag?.pointerId === event.pointerId) terminalResizePointerStartRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  useEffect(() => {
    try {
      window.localStorage.setItem(TERMINAL_PANEL_HEIGHT_KEY, String(terminalPanelHeight));
    } catch {
      // Keep the in-memory height when browser storage is unavailable.
    }
  }, [terminalPanelHeight]);
  const [session, setSession] = useState<TerminalSessionInfo | null>(null);
  const [terminalSessions, setTerminalSessions] = useState<TerminalSessionInfo[]>([]);
  const [sessionBusy, setSessionBusy] = useState(false);
  const [checks, setChecks] = useState<AvailableProjectCheck[]>([]);
  const [checksBusy, setChecksBusy] = useState(false);
  const checksRequestRef = useRef(0);
  const [proposal, setProposal] = useState<ProjectCheckProposal | null>(null);
  const [checkBusy, setCheckBusy] = useState(false);
  const [result, setResult] = useState<DeveloperCommandResult | null>(null);
  const [resultBusy, setResultBusy] = useState<string | null>(null);
  const [sessionRestoreBusy, setSessionRestoreBusy] = useState(false);
  const terminalHostRef = useRef<HTMLDivElement | null>(null);
  const approvalDialogRef = useRef<HTMLDivElement | null>(null);
  const approvalCancelRef = useRef<HTMLButtonElement | null>(null);
  const approvalReturnFocusRef = useRef<HTMLElement | null>(null);
  const projectChecksFallbackRef = useRef<HTMLElement | null>(null);
  const terminalRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const renderedOutputOffsetRef = useRef(0);
  const terminalEventListenerReadyRef = useRef<Promise<boolean>>(Promise.resolve(false));
  const pendingStartRef = useRef(false);
  const pendingEventsRef = useRef<Map<string, TerminalEvent[]>>(new Map());
  const inputQueueRef = useRef<Promise<void>>(Promise.resolve());
  const sessionRef = useRef<TerminalSessionInfo | null>(null);
  const visibleRef = useRef(visible);

  const sessionRunning = session?.status === "running";

  useEffect(() => {
    visibleRef.current = visible;
  }, [visible]);

  useEffect(() => {
    if (!proposal) return;
    const dialog = approvalDialogRef.current;
    if (!dialog) return;
    const activeDialog: HTMLDivElement = dialog;

    approvalCancelRef.current?.focus();

    function keepApprovalFocusInside(event: KeyboardEvent) {
      if (dismissDialogOnEscape(event, () => setProposal(null), true)) return;
      trapDialogTab(event, activeDialog, document.activeElement);
    }

    activeDialog.addEventListener("keydown", keepApprovalFocusInside);
    return () => {
      activeDialog.removeEventListener("keydown", keepApprovalFocusInside);
      const returnTarget = approvalReturnFocusRef.current;
      approvalReturnFocusRef.current = null;
      restoreFocus(returnTarget, projectChecksFallbackRef.current);
    };
  }, [proposal]);

  useEffect(() => {
    if (!sessionRunning && !sessionBusy && !sessionRestoreBusy && !checkBusy && resultBusy === null && activeProjectId) {
      setSelectedProjectId(activeProjectId);
    }
  }, [activeProjectId, sessionRunning, sessionBusy, sessionRestoreBusy, checkBusy, resultBusy]);

  useEffect(() => {
    sessionRef.current = session;
    sessionIdRef.current = session?.sessionId ?? null;
  }, [session]);

  const appendSequencedOutput = useCallback((dataBase64: string, sequenceStart: number | null) => {
    const terminal = terminalRef.current;
    if (!terminal) return;
    const bytes = decodeBase64(dataBase64);
    if (sequenceStart === null) {
      terminal.write(bytes);
      renderedOutputOffsetRef.current += bytes.length;
      return;
    }
    const currentOffset = renderedOutputOffsetRef.current;
    const endOffset = sequenceStart + bytes.length;
    if (endOffset <= currentOffset) return;
    if (sequenceStart > currentOffset) {
      terminal.writeln(`\r\n\x1b[33m[Terminal output gap: ${sequenceStart - currentOffset} bytes were not received.]\x1b[0m`);
    }
    const skipBytes = Math.max(0, currentOffset - sequenceStart);
    if (skipBytes < bytes.length) terminal.write(bytes.subarray(skipBytes));
    renderedOutputOffsetRef.current = Math.max(currentOffset, endOffset);
  }, []);

  const handleTerminalEvent = useCallback((event: TerminalEvent) => {
    const terminal = terminalRef.current;
    if (event.eventType === "output" && event.dataBase64) {
      appendSequencedOutput(event.dataBase64, event.sequenceStart);
      return;
    }
    if (event.eventType === "warning" || event.eventType === "readError") {
      if (event.message) terminal?.writeln(`\r\n\x1b[33m${event.message}\x1b[0m`);
      return;
    }
    if (event.eventType === "exit") {
      terminal?.writeln(`\r\n\x1b[90m[Session ${event.message ?? "ended"}${event.exitCode === null ? "" : ` · exit ${event.exitCode}`} ]\x1b[0m`);
      const nextStatus = event.message ?? "exited";
      setSession((current) => current?.sessionId === event.sessionId
        ? { ...current, status: nextStatus }
        : current);
      setTerminalSessions((current) => current.map((item) => item.sessionId === event.sessionId
        ? { ...item, status: nextStatus }
        : item));
    }
  }, [appendSequencedOutput]);

  useEffect(() => {
    let disposed = false;
    if (!runtimeReady || !terminalHostRef.current) return;
    const terminal = new Terminal({
      cursorBlink: true,
      convertEol: false,
      scrollback: 5000,
      fontFamily: "'JetBrains Mono', 'Cascadia Code', Consolas, monospace",
      fontSize: 12,
      lineHeight: 1.35,
      theme: dark
        ? { background: "#111722", foreground: "#E7ECF4", cursor: "#93B4F4", selectionBackground: "#38527C", black: "#151C28", brightBlack: "#66758C" }
        : { background: "#FBFCFE", foreground: "#263247", cursor: "#456FBE", selectionBackground: "#CADAF6", black: "#263247", brightBlack: "#71809A" },
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.open(terminalHostRef.current);
    terminal.writeln("\x1b[1;34mXyloraq Developer Terminal\x1b[0m");
    terminal.writeln("Select a project and start PowerShell or Command Prompt.");
    terminal.writeln("\x1b[33mInteractive shells run with your Windows user privileges; the project folder is a working directory, not a sandbox.\x1b[0m\r\n");
    terminalRef.current = terminal;
    fitAddonRef.current = fit;

    const dataDisposable = terminal.onData((data) => {
      const sessionId = sessionIdRef.current;
      if (!sessionId || sessionRef.current?.status !== "running") return;
      inputQueueRef.current = inputQueueRef.current
        .then(async () => {
          const listenerReady = await terminalEventListenerReadyRef.current;
          if (!listenerReady) throw new Error("The native terminal event stream is unavailable; input was not sent.");
          await invokeTyped(invoke, "write_terminal_input", { sessionId, data });
        })
        .catch((error: unknown) => onToast(`Terminal input failed: ${errorText(error)}`));
    });

    let unlisten: (() => void) | undefined;
    let observer: ResizeObserver | undefined;
    let resolveListenerReady: ((ready: boolean) => void) | null = null;
    terminalEventListenerReadyRef.current = new Promise<boolean>((resolve) => {
      resolveListenerReady = resolve;
    });
    void listen<TerminalEvent>("terminal-event", ({ payload }) => {
      // Keep background session tabs accurate even while another PTY is active.
      if (payload.eventType === "exit") {
        const nextStatus = payload.message ?? "exited";
        setTerminalSessions((current) => current.map((item) => item.sessionId === payload.sessionId
          ? { ...item, status: nextStatus }
          : item));
      }
      const currentId = sessionIdRef.current;
      if (currentId === payload.sessionId) {
        handleTerminalEvent(payload);
      } else if (pendingStartRef.current) {
        const pending = pendingEventsRef.current.get(payload.sessionId) ?? [];
        if (pending.length < 1000) pending.push(payload);
        pendingEventsRef.current.set(payload.sessionId, pending);
      }
    }).then((stop) => {
      if (disposed) stop();
      else unlisten = stop;
      resolveListenerReady?.(true);
    }).catch((error: unknown) => {
      onToast(`Terminal event listener failed: ${errorText(error)}`);
      resolveListenerReady?.(false);
    });

    observer = new ResizeObserver(() => {
      if (disposed || !visibleRef.current) return;
      try {
        fit.fit();
        const current = sessionRef.current;
        if (current?.status === "running") {
          void invokeTyped(invoke, "resize_terminal_session", {
            sessionId: current.sessionId,
            cols: terminal.cols,
            rows: terminal.rows,
          }).catch(() => undefined);
        }
      } catch {
        // The host can briefly have zero size while its page is hidden.
      }
    });
    observer.observe(terminalHostRef.current);

    return () => {
      disposed = true;
      dataDisposable.dispose();
      observer?.disconnect();
      unlisten?.();
      terminal.dispose();
      terminalRef.current = null;
      fitAddonRef.current = null;
    };
  }, [runtimeReady, handleTerminalEvent, onToast]);

  useEffect(() => {
    if (!runtimeReady) {
      setSessionRestoreBusy(false);
      return;
    }
    if (!selectedProjectId) {
      sessionIdRef.current = null;
      sessionRef.current = null;
      setSession(null);
      setTerminalSessions([]);
      renderedOutputOffsetRef.current = 0;
      pendingEventsRef.current.clear();
      setSessionRestoreBusy(false);
      return;
    }
    if (sessionRef.current?.status === "running") {
      setSessionRestoreBusy(false);
      return;
    }
    let cancelled = false;
    // A restored page must not keep routing events to an older, now detached tab.
    sessionIdRef.current = null;
    sessionRef.current = null;
    setSession(null);
    setTerminalSessions([]);
    renderedOutputOffsetRef.current = 0;
    pendingStartRef.current = true;
    pendingEventsRef.current.clear();
    setSessionRestoreBusy(true);

    const restoreSession = async () => {
      try {
        // Subscribe before listing/replaying so output produced during the
        // snapshot request is queued and merged by byte sequence afterwards.
        const listenerReady = await terminalEventListenerReadyRef.current;
        if (cancelled) return;
        if (!listenerReady) throw new Error("The native terminal event stream is unavailable; the session was not attached.");
        const sessions = await invokeTyped(invoke, "list_terminal_sessions", {});
        if (cancelled) return;
        const candidates = sessions
          .filter((item) => item.projectId === selectedProjectId)
          .sort((left, right) => right.startedAt - left.startedAt);
        setTerminalSessions(candidates);
        const existing = candidates.find((item) => item.status === "running") ?? candidates[0];
        if (!existing) {
          terminalRef.current?.clear();
          terminalRef.current?.writeln("No retained terminal session for this project. Start a new terminal when ready.");
          pendingEventsRef.current.clear();
          return;
        }

        const snapshot = await invokeTyped(invoke, "get_terminal_output_snapshot", {
          sessionId: existing.sessionId,
        });
        if (cancelled) return;

        terminalRef.current?.clear();
        terminalRef.current?.writeln(`\x1b[1;34mRestored ${existing.shell === "cmd" ? "Command Prompt" : "PowerShell"} session · ${existing.status}\x1b[0m`);
        terminalRef.current?.writeln(`\x1b[90mWorking directory: ${existing.workingDirectory}\x1b[0m`);
        if (snapshot.truncated) {
          terminalRef.current?.writeln("\x1b[33m[Earlier output omitted; only the latest 512 KiB is retained in memory.]\x1b[0m");
        }
        renderedOutputOffsetRef.current = snapshot.fromSequence;
        if (snapshot.dataBase64) terminalRef.current?.write(decodeBase64(snapshot.dataBase64));
        renderedOutputOffsetRef.current = snapshot.throughSequence;

        sessionRef.current = existing;
        setSession(existing);
        while (pendingEventsRef.current.has(existing.sessionId)) {
          const pending = pendingEventsRef.current.get(existing.sessionId) ?? [];
          pendingEventsRef.current.delete(existing.sessionId);
          pending.forEach(handleTerminalEvent);
        }
        pendingEventsRef.current.clear();
        // Start routing new events only after the snapshot and all queued events
        // are merged, so live output cannot overtake the replayed byte range.
        sessionIdRef.current = existing.sessionId;
        terminalRef.current?.focus();
        onToast(existing.status === "running"
          ? "Reconnected to the running terminal session."
          : "Restored the most recent terminal session output.");
      } catch (error) {
        if (!cancelled) {
          setTerminalSessions([]);
          terminalRef.current?.clear();
          terminalRef.current?.writeln(`\x1b[31mCould not restore terminal session: ${errorText(error)}\x1b[0m`);
          onToast(`Could not restore the existing terminal session: ${errorText(error)}`);
        }
      } finally {
        if (!cancelled) {
          pendingStartRef.current = false;
          setSessionRestoreBusy(false);
        }
      }
    };

    void restoreSession();
    return () => {
      cancelled = true;
      pendingStartRef.current = false;
      pendingEventsRef.current.clear();
    };
  }, [runtimeReady, selectedProjectId, invoke, handleTerminalEvent, onToast]);

  useEffect(() => {
    if (terminalRef.current) {
      terminalRef.current.options.theme = dark
        ? { background: "#111722", foreground: "#E7ECF4", cursor: "#93B4F4", selectionBackground: "#38527C", black: "#151C28", brightBlack: "#66758C" }
        : { background: "#FBFCFE", foreground: "#263247", cursor: "#456FBE", selectionBackground: "#CADAF6", black: "#263247", brightBlack: "#71809A" };
    }
  }, [dark]);

  useEffect(() => {
    if (!visible || !fitAddonRef.current || !terminalRef.current) return;
    const timer = window.setTimeout(() => {
      try {
        fitAddonRef.current?.fit();
        const current = sessionRef.current;
        if (current?.status === "running") {
          void invokeTyped(invoke, "resize_terminal_session", {
            sessionId: current.sessionId,
            cols: terminalRef.current?.cols ?? 120,
            rows: terminalRef.current?.rows ?? 36,
          }).catch(() => undefined);
        }
        terminalRef.current?.focus();
      } catch {
        // Ignore hidden-window sizing transitions.
      }
    }, 80);
    return () => window.clearTimeout(timer);
  }, [visible]);

  const refreshChecks = useCallback(async (projectId: string) => {
    const requestId = ++checksRequestRef.current;
    if (!runtimeReady || !projectId) {
      setChecks([]);
      setChecksBusy(false);
      return;
    }
    setChecksBusy(true);
    try {
      const list = await invokeTyped(invoke, "list_available_project_checks", { projectId });
      if (requestId === checksRequestRef.current) setChecks(list);
    } catch (error) {
      if (requestId === checksRequestRef.current) {
        setChecks([]);
        onToast(`Could not inspect project check options: ${errorText(error)}`);
      }
    } finally {
      if (requestId === checksRequestRef.current) setChecksBusy(false);
    }
  }, [invoke, runtimeReady, onToast]);

  useEffect(() => {
    gitRequestRef.current += 1;
    projectCheckRequestRef.current += 1;
    setResultBusy(null);
    setCheckBusy(false);
    void refreshChecks(selectedProjectId);
    setProposal(null);
    setResult(null);
  }, [selectedProjectId, refreshChecks]);

  async function changeProject(projectId: string) {
    const previousProjectId = selectedProjectId;
    if (!projectId) {
      setSelectedProjectId("");
      return;
    }
    try {
      await onSelectProject(projectId);
      setSelectedProjectId(projectId);
    } catch (error) {
      setSelectedProjectId(previousProjectId);
      onToast(`Could not switch project: ${errorText(error)}`);
    }
  }

  async function startSession() {
    if (!selectedProjectId || sessionBusy || sessionRestoreBusy || !runtimeReady) return;
    const previous = sessionRef.current;
    const preservePrevious = previous !== null;
    setSessionBusy(true);
    setResult(null);
    setProposal(null);
    pendingStartRef.current = true;
    pendingEventsRef.current.clear();
    if (preservePrevious) {
      // Keep the previous shell's rendered screen while routing its incoming
      // events into the replay queue until the newly created session is ready.
      sessionIdRef.current = null;
    } else {
      renderedOutputOffsetRef.current = 0;
      terminalRef.current?.clear();
      terminalRef.current?.writeln(`\x1b[90mStarting ${shell === "powershell" ? "PowerShell" : "Command Prompt"}...\x1b[0m`);
    }

    let created: TerminalSessionInfo | null = null;
    try {
      const listenerReady = await terminalEventListenerReadyRef.current;
      if (!listenerReady) throw new Error("The native terminal event stream is unavailable; a shell was not started.");
      const info = await invokeTyped(invoke, "create_terminal_session", {
        request: {
          projectId: selectedProjectId,
          shell,
          workingDirectory: workingDirectory.trim() || null,
          cols: Math.max(20, terminalRef.current?.cols ?? 120),
          rows: Math.max(5, terminalRef.current?.rows ?? 36),
          maxLifetimeSeconds: 7200,
        },
      });
      created = info;

      let snapshot: TerminalOutputSnapshot | null = null;
      try {
        snapshot = await invokeTyped(invoke, "get_terminal_output_snapshot", { sessionId: info.sessionId });
      } catch (snapshotError) {
        onToast(`Terminal started, but its initial output snapshot could not be loaded: ${errorText(snapshotError)}`);
      }

      terminalRef.current?.clear();
      terminalRef.current?.writeln(`\x1b[1;34m${info.shell === "cmd" ? "Command Prompt" : "PowerShell"} · running\x1b[0m`);
      terminalRef.current?.writeln(`\x1b[90mWorking directory: ${info.workingDirectory}\x1b[0m`);
      if (snapshot?.truncated) {
        terminalRef.current?.writeln("\x1b[33m[Earlier output omitted; only the latest 512 KiB is retained in memory.]\x1b[0m");
      }
      renderedOutputOffsetRef.current = snapshot?.fromSequence ?? 0;
      if (snapshot?.dataBase64) terminalRef.current?.write(decodeBase64(snapshot.dataBase64));
      renderedOutputOffsetRef.current = snapshot?.throughSequence ?? 0;

      sessionRef.current = info;
      setSession(info);
      setTerminalSessions((current) => [
        info,
        ...current.filter((item) => item.sessionId !== info.sessionId),
      ].sort((left, right) => right.startedAt - left.startedAt).slice(0, 12));

      while (pendingEventsRef.current.has(info.sessionId)) {
        const pending = pendingEventsRef.current.get(info.sessionId) ?? [];
        pendingEventsRef.current.delete(info.sessionId);
        pending.forEach(handleTerminalEvent);
      }
      pendingEventsRef.current.clear();
      sessionIdRef.current = info.sessionId;
      terminalRef.current?.focus();
    } catch (error) {
      if (!created && previous) {
        // The prior terminal was not cleared. Restore routing and replay any
        // output that arrived while the new session was being created.
        sessionRef.current = previous;
        setSession(previous);
        while (pendingEventsRef.current.has(previous.sessionId)) {
          const pending = pendingEventsRef.current.get(previous.sessionId) ?? [];
          pendingEventsRef.current.delete(previous.sessionId);
          pending.forEach(handleTerminalEvent);
        }
        sessionIdRef.current = previous.sessionId;
      } else {
        terminalRef.current?.writeln(`\r\n\x1b[31m${errorText(error)}\x1b[0m`);
      }
      pendingEventsRef.current.clear();
      onToast(`Could not start terminal: ${errorText(error)}`);
    } finally {
      pendingStartRef.current = false;
      setSessionBusy(false);
    }
  }

  async function stopSession() {
    const current = sessionRef.current;
    const selectedStatus = terminalSessions.find((item) => item.sessionId === current?.sessionId)?.status;
    if (!current || current.status !== "running" || selectedStatus === "stopping" || sessionBusy || sessionRestoreBusy) return;
    setSessionBusy(true);
    try {
      const requested = await invokeTyped(invoke, "stop_terminal_session", { sessionId: current.sessionId });
      if (!requested) {
        const latest = await invokeTyped(invoke, "list_terminal_sessions", {});
        const projectSessions = latest.filter((item) => item.projectId === selectedProjectIdRef.current);
        const latestCurrent = projectSessions.find((item) => item.sessionId === current.sessionId) ?? null;
        setTerminalSessions(projectSessions);
        sessionRef.current = latestCurrent;
        sessionIdRef.current = latestCurrent?.sessionId ?? null;
        setSession(latestCurrent);
        onToast("Terminal session was already stopping or had exited.");
        return;
      }
      setTerminalSessions((items) => items.map((item) => item.sessionId === current.sessionId
        ? { ...item, status: "stopping" }
        : item));
      terminalRef.current?.writeln("\r\n\x1b[33mStop requested...\x1b[0m");
    } catch (error) {
      onToast(`Could not stop terminal: ${errorText(error)}`);
    } finally {
      setSessionBusy(false);
    }
  }

  async function closeSession() {
    const current = sessionRef.current;
    if (!current || current.status === "running" || sessionBusy || sessionRestoreBusy) return;
    setSessionBusy(true);
    try {
      await invokeTyped(invoke, "close_terminal_session", { sessionId: current.sessionId });
      setTerminalSessions((items) => items.filter((item) => item.sessionId !== current.sessionId));
      sessionIdRef.current = null;
      sessionRef.current = null;
      renderedOutputOffsetRef.current = 0;
      setSession(null);
      terminalRef.current?.clear();
      terminalRef.current?.writeln("Terminal session closed. Start a new session when ready.");
    } catch (error) {
      onToast(`Could not close terminal session: ${errorText(error)}`);
    } finally {
      setSessionBusy(false);
    }
  }

  async function switchSession(target: TerminalSessionInfo) {
    if (target.sessionId === sessionRef.current?.sessionId || sessionBusy || sessionRestoreBusy) return;
    setSessionRestoreBusy(true);
    pendingStartRef.current = true;
    pendingEventsRef.current.clear();
    try {
      const listenerReady = await terminalEventListenerReadyRef.current;
      if (!listenerReady) throw new Error("The native terminal event stream is unavailable; the session was not switched.");
      const allSessions = await invokeTyped(invoke, "list_terminal_sessions", {});
      const freshTarget = allSessions.find((item) => item.sessionId === target.sessionId);
      if (!freshTarget) throw new Error("The selected terminal session is no longer retained.");
      const snapshot = await invokeTyped(invoke, "get_terminal_output_snapshot", {
        sessionId: freshTarget.sessionId,
      });

      setTerminalSessions(allSessions
        .filter((item) => item.projectId === freshTarget.projectId)
        .sort((left, right) => right.startedAt - left.startedAt));
      terminalRef.current?.clear();
      terminalRef.current?.writeln(`\x1b[1;34m${freshTarget.shell === "cmd" ? "Command Prompt" : "PowerShell"} · ${freshTarget.status}\x1b[0m`);
      terminalRef.current?.writeln(`\x1b[90mWorking directory: ${freshTarget.workingDirectory}\x1b[0m`);
      if (snapshot.truncated) {
        terminalRef.current?.writeln("\x1b[33m[Earlier output omitted; only the latest 512 KiB is retained in memory.]\x1b[0m");
      }
      renderedOutputOffsetRef.current = snapshot.fromSequence;
      if (snapshot.dataBase64) terminalRef.current?.write(decodeBase64(snapshot.dataBase64));
      renderedOutputOffsetRef.current = snapshot.throughSequence;

      sessionRef.current = freshTarget;
      setSession(freshTarget);
      // Events for this session may have arrived while its snapshot was being
      // fetched. Drain them before routing new live output directly to xterm.
      while (pendingEventsRef.current.has(freshTarget.sessionId)) {
        const pending = pendingEventsRef.current.get(freshTarget.sessionId) ?? [];
        pendingEventsRef.current.delete(freshTarget.sessionId);
        pending.forEach(handleTerminalEvent);
      }
      pendingEventsRef.current.clear();
      sessionIdRef.current = freshTarget.sessionId;
      terminalRef.current?.focus();
    } catch (error) {
      onToast(`Could not switch terminal session: ${errorText(error)}`);
    } finally {
      pendingStartRef.current = false;
      setSessionRestoreBusy(false);
    }
  }

  async function runGit(operation: "status" | "diff" | "log") {
    const projectId = selectedProjectIdRef.current;
    if (!projectId || resultBusy !== null) return;
    const requestId = ++gitRequestRef.current;
    setResultBusy(operation);
    setResult(null);
    try {
      const value = await invokeTyped(invoke, "inspect_project_git", {
        projectId,
        operation,
      });
      if (requestId === gitRequestRef.current && projectId === selectedProjectIdRef.current) {
        setResult(value);
      }
    } catch (error) {
      if (requestId === gitRequestRef.current && projectId === selectedProjectIdRef.current) {
        onToast(`Git ${operation} failed: ${errorText(error)}`);
      }
    } finally {
      if (requestId === gitRequestRef.current) setResultBusy(null);
    }
  }

  async function prepareCheck(action: string) {
    const projectId = selectedProjectIdRef.current;
    if (!projectId || checkBusy) return;
    const requestId = ++projectCheckRequestRef.current;
    const activeElement = document.activeElement;
    approvalReturnFocusRef.current = activeElement instanceof HTMLElement && activeElement !== document.body
      ? activeElement
      : null;
    setCheckBusy(true);
    setProposal(null);
    try {
      const value = await invokeTyped(invoke, "prepare_project_check", { projectId, action });
      if (requestId === projectCheckRequestRef.current && projectId === selectedProjectIdRef.current) {
        setProposal(value);
      }
    } catch (error) {
      if (requestId === projectCheckRequestRef.current && projectId === selectedProjectIdRef.current) {
        onToast(`Could not prepare project check: ${errorText(error)}`);
      }
    } finally {
      if (requestId === projectCheckRequestRef.current) setCheckBusy(false);
    }
  }

  async function runCheck() {
    if (!proposal || checkBusy) return;
    const requestId = ++projectCheckRequestRef.current;
    const projectId = selectedProjectIdRef.current;
    setCheckBusy(true);
    setProposal(null);
    setResult(null);
    try {
      const value = await invokeTyped(invoke, "run_prepared_project_check", { proposalId: proposal.proposalId });
      if (requestId === projectCheckRequestRef.current && projectId === selectedProjectIdRef.current) {
        setResult(value);
        onToast(value.success ? `${value.commandLabel} completed.` : `${value.commandLabel} finished with an error.`);
      }
    } catch (error) {
      if (requestId === projectCheckRequestRef.current && projectId === selectedProjectIdRef.current) {
        onToast(`Project check failed: ${errorText(error)}`);
      }
    } finally {
      if (requestId === projectCheckRequestRef.current) {
        setCheckBusy(false);
        await refreshChecks(selectedProjectIdRef.current);
      }
    }
  }

  function appendResultToTerminal() {
    if (!result || !terminalRef.current) return;
    terminalRef.current.writeln(`\r\n\x1b[1;36m${result.commandLabel}\x1b[0m`);
    if (result.stdout) terminalRef.current.write(result.stdout.replace(/\r?\n/g, "\r\n"));
    if (result.stderr) terminalRef.current.writeln(`\r\n\x1b[31m${result.stderr.replace(/\r?\n/g, "\r\n")}\x1b[0m`);
  }

  return (
    <section className="terminal-workspace">
      <PageHeading
        className="terminal-page-header"
        contentClassName="terminal-page-heading"
        eyebrow="DEVELOPER ENVIRONMENT"
        eyebrowClassName="page-eyebrow"
        title="Terminal"
        description="Interactive Windows shell, Git diagnostics and explicitly approved project checks."
      >
        <div className="terminal-page-status">
          <span className={`status-dot ${runtimeReady ? "connected" : "muted"}`} />
          {runtimeReady ? "Native runtime ready" : "Desktop runtime required"}
        </div>
      </PageHeading>

      <div className="terminal-toolbar">
        <label className="terminal-select-wrap">
          <span>Project</span>
          <select value={selectedProjectId} onChange={(event: ChangeEvent<HTMLSelectElement>) => void changeProject(event.target.value)} disabled={!projects.length || sessionRunning || sessionBusy || sessionRestoreBusy || checkBusy || resultBusy !== null}>
            <option value="">Select project...</option>
            {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
          </select>
          <ChevronDown size={13} />
        </label>
        <label className="terminal-select-wrap terminal-shell-select">
          <span>Shell</span>
          <select value={shell} onChange={(event: ChangeEvent<HTMLSelectElement>) => setShell(event.target.value)} disabled={sessionBusy || sessionRestoreBusy}>
            <option value="powershell">PowerShell</option>
            <option value="cmd">Command Prompt</option>
          </select>
          <ChevronDown size={13} />
        </label>
        <label className="terminal-cwd-field">
          <span>Subfolder</span>
          <input value={workingDirectory} onChange={(event: ChangeEvent<HTMLInputElement>) => setWorkingDirectory(event.target.value)} placeholder="Project root (optional)" disabled={sessionBusy || sessionRestoreBusy} />
        </label>
        <button className="primary-button terminal-start-button" type="button" onClick={() => void startSession()} disabled={!runtimeReady || !selectedProjectId || sessionBusy || sessionRestoreBusy || terminalSessions.filter((item) => item.status === "running" || item.status === "stopping").length >= 3}>
          {sessionBusy || sessionRestoreBusy ? <LoaderCircle size={14} className="spin" /> : <Play size={14} />}
          {sessionRestoreBusy ? "Reconnecting..." : sessionRunning ? "New terminal" : terminalSessions.some((item) => item.status === "running") ? "Start another" : "Start terminal"}
        </button>
        {sessionRunning && (
          <button className="danger-button terminal-start-button" type="button" onClick={() => void stopSession()} disabled={sessionBusy || sessionRestoreBusy || terminalSessions.some((item) => item.sessionId === session?.sessionId && item.status === "stopping")}>
            {sessionBusy ? <LoaderCircle size={14} className="spin" /> : <CircleStop size={14} />} Stop current
          </button>
        )}
        {session && !sessionRunning && (
          <button className="secondary-button" type="button" onClick={() => void closeSession()} disabled={sessionBusy || sessionRestoreBusy}><X size={13} /> Close current</button>
        )}
      </div>
      {terminalSessions.length > 0 && (
        <div className="terminal-session-tabs" role="group" aria-label="Terminal sessions for selected project">
          {terminalSessions.map((item) => (
            <button
              key={item.sessionId}
              type="button"
              className={`terminal-session-tab ${session?.sessionId === item.sessionId ? "active" : ""}`}
              onClick={() => void switchSession(item)}
              disabled={sessionBusy || sessionRestoreBusy || session?.sessionId === item.sessionId}
              title={`${item.workingDirectory} · PID ${item.processId}`}
              aria-pressed={session?.sessionId === item.sessionId}
            >
              <span className={`terminal-session-indicator ${item.status === "running" ? "running" : ""}`} aria-hidden="true" />
              <span className="terminal-session-tab-copy">
                <strong>{item.shell === "cmd" ? "Command Prompt" : "PowerShell"}</strong>
                <small>PID {item.processId} · {item.status}</small>
              </span>
            </button>
          ))}
        </div>
      )}

      <div className="terminal-warning">
        <ShieldAlert size={15} />
        <div>
          <strong>Shells are not sandboxed.</strong>
          <span>Interactive commands run as your current Windows user and can access files outside this project. Xyloraq does not inherit common provider-key environment variables, but this does not replace Windows security boundaries.</span>
        </div>
      </div>

      <div
        id="terminal-panel"
        className="terminal-card"
        style={{ "--terminal-panel-height": `${terminalPanelHeight}px` } as CSSProperties}
      >
        <div className="terminal-card-header">
          <div className="terminal-card-title"><TerminalSquare size={15} /><strong>{session ? `${session.shell === "cmd" ? "Command Prompt" : "PowerShell"} · ${session.status}` : "Terminal session"}</strong></div>
          <div className="terminal-card-meta">
            {session && <><span>PID {session.processId}</span><span><Clock3 size={12} /> {(session.maxLifetimeSeconds / 3600).toFixed(session.maxLifetimeSeconds % 3600 ? 1 : 0)}h max</span></>}
            <span className={`terminal-session-indicator ${sessionRunning ? "running" : "idle"}`} />
          </div>
        </div>
        <div ref={terminalHostRef} className="terminal-xterm-host" role="region" aria-label="Interactive terminal" />
      </div>
      <div
        className="terminal-resize-handle"
        role="separator"
        aria-label="Resize terminal panel"
        aria-controls="terminal-panel"
        aria-orientation="horizontal"
        aria-valuemin={TERMINAL_PANEL_MIN_HEIGHT}
        aria-valuemax={TERMINAL_PANEL_MAX_HEIGHT}
        aria-valuenow={terminalPanelHeight}
        aria-valuetext={`${terminalPanelHeight} pixels tall`}
        tabIndex={0}
        title="Resize terminal panel (arrow keys; Shift for larger steps)"
        onKeyDown={handleTerminalResizeKeyDown}
        onPointerDown={handleTerminalResizePointerDown}
        onPointerMove={handleTerminalResizePointerMove}
        onPointerUp={handleTerminalResizePointerEnd}
        onPointerCancel={handleTerminalResizePointerEnd}
        onDoubleClick={() => setTerminalPanelHeight(TERMINAL_PANEL_DEFAULT_HEIGHT)}
      />

      <div className="developer-tools-grid">
        <section className="developer-tool-card">
          <div className="developer-tool-heading"><GitBranch size={16} /><div><strong>Git diagnostics</strong><span>Read-only commands</span></div></div>
          <div className="developer-tool-actions">
            <button type="button" className="secondary-button" onClick={() => void runGit("status")} disabled={!selectedProjectId || resultBusy !== null}><GitBranch size={13} /> Status</button>
            <button type="button" className="secondary-button" onClick={() => void runGit("diff")} disabled={!selectedProjectId || resultBusy !== null}><GitCompareArrows size={13} /> Diff</button>
            <button type="button" className="secondary-button" onClick={() => void runGit("log")} disabled={!selectedProjectId || resultBusy !== null}><History size={13} /> Log</button>
          </div>
        </section>
        <section ref={projectChecksFallbackRef} className="developer-tool-card" tabIndex={-1} aria-labelledby="project-checks-heading" aria-busy={checksBusy}>
          <div className="developer-tool-heading"><FileCode2 size={16} /><div><strong id="project-checks-heading">Project checks</strong><span>Detected from project files</span></div><Tooltip label="Refresh available project checks"><button type="button" className="subtle-icon-button" onClick={() => void refreshChecks(selectedProjectId)} disabled={!selectedProjectId || checksBusy} aria-label="Refresh project checks"><RefreshCw size={13} className={checksBusy ? "spin" : ""} /></button></Tooltip></div>
          {checksBusy ? <div className="developer-empty" role="status" aria-live="polite" aria-atomic="true"><LoaderCircle size={15} className="spin" aria-hidden="true" /> Inspecting project...</div> : checks.length ? (
            <div className="developer-check-list">
              {checks.map((check) => (
                <div className="developer-check-row" key={check.id}>
                  <div><strong>{check.label}</strong><code>{check.commandPreview}</code></div>
                  <button type="button" className="secondary-button" onClick={() => void prepareCheck(check.id)} disabled={checkBusy || resultBusy !== null}>Review & run</button>
                </div>
              ))}
            </div>
          ) : <div className="developer-empty" role="status" aria-live="polite" aria-atomic="true">No supported test/build script was detected for this project.</div>}
        </section>
      </div>

      {proposal && (
        <div ref={approvalDialogRef} className="developer-approval-card" role="dialog" aria-modal="true" aria-label="Approve project check" tabIndex={-1}>
          <div className="developer-approval-icon"><AlertTriangle size={18} /></div>
          <div className="developer-approval-copy">
            <strong>Review before running</strong>
            <p>This command can execute project-defined code with your Windows user privileges.</p>
            <code>{proposal.commandPreview}</code>
            <small>{proposal.warning}</small>
            <small>Approval expires in 90 seconds. Only this exact check can be run with this approval.</small>
            <div className="developer-approval-actions">
              <button ref={approvalCancelRef} className="secondary-button" type="button" onClick={() => setProposal(null)} disabled={checkBusy}>Cancel</button>
              <button className="danger-button" type="button" onClick={() => void runCheck()} disabled={checkBusy}>{checkBusy ? <LoaderCircle size={13} className="spin" /> : <Play size={13} />} Approve and run</button>
            </div>
          </div>
        </div>
      )}

      {result && (
        <section className={`developer-result-card developer-result-${result.success ? "succeeded" : result.timedOut ? "timed-out" : "failed"}`} aria-label="Project check result" aria-live="polite">
          <div className="developer-result-heading">
            <div className="developer-tool-heading">
              {result.success ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
              <div><strong>{result.commandLabel}</strong><span className={`developer-result-status developer-result-status-${result.success ? "succeeded" : result.timedOut ? "timed-out" : "failed"}`}>{result.success ? "Completed successfully" : result.timedOut ? "Timed out" : `Exited with code ${result.exitCode ?? "unknown"}`}</span></div>
            </div>
            <div className="developer-result-meta"><span>{formatDuration(result.durationMs)}</span><Tooltip label="Dismiss result"><button type="button" className="subtle-icon-button" onClick={() => setResult(null)} aria-label="Dismiss result"><X size={14} /></button></Tooltip></div>
          </div>
          {result.truncated && <div className="developer-truncated-note">Output was truncated at 1.5 MB to keep memory use bounded.</div>}
          <pre className="developer-result-output" aria-label="Captured project check output">{[result.stdout, result.stderr].filter(Boolean).join("\n\n[stderr]\n") || (result.success ? "Command completed with no output." : "No output was captured.")}</pre>
          <div className="developer-result-actions"><button type="button" className="secondary-button" onClick={appendResultToTerminal} disabled={!terminalRef.current}><Command size={13} /> Copy output to terminal</button></div>
        </section>
      )}

      <div className="terminal-footer-note"><AlertTriangle size={13} /> Agent tools cannot access this interactive shell in v0.5.0. AI-driven command execution will be added later with separate execute permission and per-command approval.</div>
    </section>
  );
}
