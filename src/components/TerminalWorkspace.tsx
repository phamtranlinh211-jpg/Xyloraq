import { useCallback, useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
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
import PageHeading from "./PageHeading";
import PageStateNotice from "./PageStateNotice";

const TERMINAL_PANEL_HEIGHT_STORAGE_KEY = "xyloraq.terminal-panel-height";
const MIN_TERMINAL_PANEL_HEIGHT = 320;
const MAX_TERMINAL_PANEL_HEIGHT = 640;

function readTerminalPanelHeight(): number | null {
  try {
    const stored = window.localStorage.getItem(TERMINAL_PANEL_HEIGHT_STORAGE_KEY);
    if (stored === null || stored.trim() === "") return null;
    const height = Number(stored);
    return Number.isSafeInteger(height) && height >= MIN_TERMINAL_PANEL_HEIGHT && height <= MAX_TERMINAL_PANEL_HEIGHT
      ? height
      : null;
  } catch {
    return null;
  }
}

function clampTerminalPanelHeight(height: number): number {
  return Math.min(MAX_TERMINAL_PANEL_HEIGHT, Math.max(MIN_TERMINAL_PANEL_HEIGHT, Math.round(height)));
}

function defaultTerminalPanelHeight(viewportHeight: number): number {
  return clampTerminalPanelHeight(Math.min(560, Math.max(320, Math.round(viewportHeight * 0.42))));
}

interface TerminalWorkspaceProps {
  projects: ProjectRecord[];
  activeProjectId: string | null;
  onSelectProject: (projectId: string) => Promise<void>;
  dark: boolean;
  visible: boolean;
  runtimeReady: boolean;
  startSessionRequested: boolean;
  onStartSessionRequestHandled: () => void;
  onToast: (message: string) => void;
}

interface TerminalSessionInfo {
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

interface TerminalEvent {
  sessionId: string;
  eventType: "output" | "exit" | "warning" | "readError";
  dataBase64: string | null;
  message: string | null;
  exitCode: number | null;
}

interface DeveloperCommandResult {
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

interface AvailableProjectCheck {
  id: string;
  label: string;
  commandPreview: string;
  warning: string;
}

interface ProjectCheckProposal {
  proposalId: string;
  projectId: string;
  action: string;
  commandPreview: string;
  warning: string;
  expiresAt: number;
}

function errorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  return String(error);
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
  startSessionRequested,
  onStartSessionRequestHandled,
  onToast,
}: TerminalWorkspaceProps) {
  const [selectedProjectId, setSelectedProjectId] = useState(activeProjectId ?? "");
  const [shell, setShell] = useState("powershell");
  const [workingDirectory, setWorkingDirectory] = useState("");
  const [session, setSession] = useState<TerminalSessionInfo | null>(null);
  const [sessionBusy, setSessionBusy] = useState(false);
  const [checks, setChecks] = useState<AvailableProjectCheck[]>([]);
  const [checksBusy, setChecksBusy] = useState(false);
  const [proposal, setProposal] = useState<ProjectCheckProposal | null>(null);
  const [checkBusy, setCheckBusy] = useState(false);
  const [result, setResult] = useState<DeveloperCommandResult | null>(null);
  const [resultBusy, setResultBusy] = useState<string | null>(null);
  const [terminalPanelPreferredHeight, setTerminalPanelPreferredHeight] = useState<number | null>(readTerminalPanelHeight);
  const terminalPanelPreferredHeightRef = useRef<number | null>(terminalPanelPreferredHeight);
  const [viewportHeight, setViewportHeight] = useState<number>(() => window.innerHeight);
  const terminalPanelHeight = clampTerminalPanelHeight(
    terminalPanelPreferredHeight ?? defaultTerminalPanelHeight(viewportHeight),
  );
  const terminalHostRef = useRef<HTMLDivElement | null>(null);
  const approvalDialogRef = useRef<HTMLDivElement | null>(null);
  const approvalCancelRef = useRef<HTMLButtonElement | null>(null);
  const approvalReturnFocusRef = useRef<HTMLElement | null>(null);
  const terminalRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const pendingStartRef = useRef(false);
  const pendingEventsRef = useRef<Map<string, TerminalEvent[]>>(new Map());
  const inputQueueRef = useRef<Promise<void>>(Promise.resolve());
  const sessionRef = useRef<TerminalSessionInfo | null>(null);
  const visibleRef = useRef(visible);

  const sessionRunning = session?.status === "running";
  const displayedProjectId = session?.projectId ?? selectedProjectId;
  const selectedProjectName = projects.find((project) => project.id === displayedProjectId)?.name
    ?? (displayedProjectId ? "Unknown project" : "No project selected");
  const sessionStatusClass = !session
    ? "idle"
    : sessionRunning
      ? "running"
      : /^(failed|error)/i.test(session.status) ? "error" : "stopped";
  const sessionStatusLabel = session?.status ?? "Idle";

  const updateTerminalPanelHeight = (height: number) => {
    const nextHeight = clampTerminalPanelHeight(height);
    terminalPanelPreferredHeightRef.current = nextHeight;
    setTerminalPanelPreferredHeight(nextHeight);
  };

  const persistTerminalPanelHeight = () => {
    const height = terminalPanelPreferredHeightRef.current;
    if (height === null) return;
    try {
      window.localStorage.setItem(TERMINAL_PANEL_HEIGHT_STORAGE_KEY, String(height));
    } catch {
      // Keep the in-memory terminal panel height when browser storage is unavailable.
    }
  };

  const resetTerminalPanelHeight = () => {
    terminalPanelPreferredHeightRef.current = null;
    setTerminalPanelPreferredHeight(null);
    try {
      window.localStorage.removeItem(TERMINAL_PANEL_HEIGHT_STORAGE_KEY);
    } catch {
      // Keep the in-memory default when browser storage is unavailable.
    }
  };

  useEffect(() => {
    const updateViewportHeight = () => setViewportHeight(window.innerHeight);
    window.addEventListener("resize", updateViewportHeight, { passive: true });
    return () => window.removeEventListener("resize", updateViewportHeight);
  }, []);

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
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setProposal(null);
        return;
      }
      if (event.key !== "Tab") return;

      const focusable = Array.from(activeDialog.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )).filter((element) => element.getAttribute("aria-hidden") !== "true");
      if (!focusable.length) {
        event.preventDefault();
        activeDialog.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === activeDialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !activeDialog.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    }

    activeDialog.addEventListener("keydown", keepApprovalFocusInside);
    return () => {
      activeDialog.removeEventListener("keydown", keepApprovalFocusInside);
      const returnTarget = approvalReturnFocusRef.current;
      approvalReturnFocusRef.current = null;
      if (returnTarget?.isConnected) returnTarget.focus();
    };
  }, [proposal]);

  useEffect(() => {
    if (!sessionRunning && activeProjectId) setSelectedProjectId(activeProjectId);
  }, [activeProjectId, sessionRunning]);

  useEffect(() => {
    sessionRef.current = session;
    sessionIdRef.current = session?.sessionId ?? null;
  }, [session]);

  const handleTerminalEvent = useCallback((event: TerminalEvent) => {
    const terminal = terminalRef.current;
    if (event.eventType === "output" && event.dataBase64) {
      terminal?.write(decodeBase64(event.dataBase64));
      return;
    }
    if (event.eventType === "warning" || event.eventType === "readError") {
      if (event.message) terminal?.writeln(`\r\n\x1b[33m${event.message}\x1b[0m`);
      return;
    }
    if (event.eventType === "exit") {
      terminal?.writeln(`\r\n\x1b[90m[Session ${event.message ?? "ended"}${event.exitCode === null ? "" : ` · exit ${event.exitCode}`} ]\x1b[0m`);
      setSession((current) => current?.sessionId === event.sessionId
        ? { ...current, status: event.message ?? "exited" }
        : current);
    }
  }, []);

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
        .then(() => invoke<void>("write_terminal_input", { sessionId, data }))
        .catch((error: unknown) => onToast(`Terminal input failed: ${errorText(error)}`));
    });

    let unlisten: (() => void) | undefined;
    let observer: ResizeObserver | undefined;
    void listen<TerminalEvent>("terminal-event", ({ payload }) => {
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
    }).catch((error: unknown) => onToast(`Terminal event listener failed: ${errorText(error)}`));

    observer = new ResizeObserver(() => {
      if (disposed || !visibleRef.current) return;
      try {
        fit.fit();
        const current = sessionRef.current;
        if (current?.status === "running") {
          void invoke("resize_terminal_session", {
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
          void invoke("resize_terminal_session", {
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
    if (!runtimeReady || !projectId) {
      setChecks([]);
      return;
    }
    setChecksBusy(true);
    try {
      const list = await invoke<AvailableProjectCheck[]>("list_available_project_checks", { projectId });
      setChecks(list);
    } catch (error) {
      setChecks([]);
      onToast(`Could not inspect project check options: ${errorText(error)}`);
    } finally {
      setChecksBusy(false);
    }
  }, [runtimeReady, onToast]);

  useEffect(() => {
    void refreshChecks(selectedProjectId);
    setProposal(null);
    setResult(null);
  }, [selectedProjectId, refreshChecks]);

  async function changeProject(projectId: string) {
    setSelectedProjectId(projectId);
    if (projectId) {
      try {
        await onSelectProject(projectId);
      } catch (error) {
        onToast(`Could not switch project: ${errorText(error)}`);
      }
    }
  }

  async function startSession() {
    if (!selectedProjectId || sessionBusy || sessionRunning || !runtimeReady) return;
    setSessionBusy(true);
    setResult(null);
    setProposal(null);
    pendingStartRef.current = true;
    terminalRef.current?.clear();
    terminalRef.current?.writeln(`\x1b[90mStarting ${shell === "powershell" ? "PowerShell" : "Command Prompt"}...\x1b[0m`);
    try {
      const previous = sessionRef.current;
      if (previous && previous.status !== "running") {
        await invoke<boolean>("close_terminal_session", { sessionId: previous.sessionId });
        sessionRef.current = null;
        sessionIdRef.current = null;
        setSession(null);
      }
      const info = await invoke<TerminalSessionInfo>("create_terminal_session", {
        request: {
          projectId: selectedProjectId,
          shell,
          workingDirectory: workingDirectory.trim() || null,
          cols: Math.max(20, terminalRef.current?.cols ?? 120),
          rows: Math.max(5, terminalRef.current?.rows ?? 36),
          maxLifetimeSeconds: 7200,
        },
      });
      sessionIdRef.current = info.sessionId;
      sessionRef.current = info;
      setSession(info);
      pendingStartRef.current = false;
      const pending = pendingEventsRef.current.get(info.sessionId) ?? [];
      pendingEventsRef.current.clear();
      pending.forEach(handleTerminalEvent);
      terminalRef.current?.writeln(`\r\n\x1b[90mWorking directory: ${info.workingDirectory}\x1b[0m\r\n`);
      terminalRef.current?.focus();
    } catch (error) {
      pendingEventsRef.current.clear();
      terminalRef.current?.writeln(`\r\n\x1b[31m${errorText(error)}\x1b[0m`);
      onToast(`Could not start terminal: ${errorText(error)}`);
    } finally {
      pendingStartRef.current = false;
      setSessionBusy(false);
    }
  }

  async function stopSession() {
    const current = sessionRef.current;
    if (!current || current.status !== "running" || sessionBusy) return;
    setSessionBusy(true);
    try {
      await invoke<boolean>("stop_terminal_session", { sessionId: current.sessionId });
      terminalRef.current?.writeln("\r\n\x1b[33mStop requested...\x1b[0m");
    } catch (error) {
      onToast(`Could not stop terminal: ${errorText(error)}`);
    } finally {
      setSessionBusy(false);
    }
  }

  async function closeSession() {
    const current = sessionRef.current;
    if (!current || current.status === "running") return;
    try {
      await invoke<boolean>("close_terminal_session", { sessionId: current.sessionId });
      sessionIdRef.current = null;
      sessionRef.current = null;
      setSession(null);
      terminalRef.current?.clear();
      terminalRef.current?.writeln("Terminal session closed. Start a new session when ready.");
    } catch (error) {
      onToast(`Could not close terminal session: ${errorText(error)}`);
    }
  }

  async function runGit(operation: "status" | "diff" | "log") {
    if (!selectedProjectId || resultBusy) return;
    setResultBusy(operation);
    setResult(null);
    try {
      const value = await invoke<DeveloperCommandResult>("inspect_project_git", {
        projectId: selectedProjectId,
        operation,
      });
      setResult(value);
    } catch (error) {
      onToast(`Git ${operation} failed: ${errorText(error)}`);
    } finally {
      setResultBusy(null);
    }
  }

  async function prepareCheck(action: string) {
    if (!selectedProjectId || checkBusy) return;
    const activeElement = document.activeElement;
    approvalReturnFocusRef.current = activeElement instanceof HTMLElement && activeElement !== document.body
      ? activeElement
      : null;
    setCheckBusy(true);
    setProposal(null);
    try {
      const value = await invoke<ProjectCheckProposal>("prepare_project_check", { projectId: selectedProjectId, action });
      setProposal(value);
    } catch (error) {
      onToast(`Could not prepare project check: ${errorText(error)}`);
    } finally {
      setCheckBusy(false);
    }
  }

  async function runCheck() {
    if (!proposal || checkBusy) return;
    setCheckBusy(true);
    setProposal(null);
    setResult(null);
    try {
      const value = await invoke<DeveloperCommandResult>("run_prepared_project_check", { proposalId: proposal.proposalId });
      setResult(value);
      onToast(value.success ? `${value.commandLabel} completed.` : `${value.commandLabel} finished with an error.`);
    } catch (error) {
      onToast(`Project check failed: ${errorText(error)}`);
    } finally {
      setCheckBusy(false);
      await refreshChecks(selectedProjectId);
    }
  }

  const startSessionRequestConsumedRef = useRef(false);

  useEffect(() => {
    if (!startSessionRequested) {
      startSessionRequestConsumedRef.current = false;
      return;
    }
    if (startSessionRequestConsumedRef.current) return;
    startSessionRequestConsumedRef.current = true;
    onStartSessionRequestHandled();
    if (!selectedProjectId) {
      onToast("Select a project in the Terminal toolbar before starting a session.");
      return;
    }
    if (!runtimeReady) {
      onToast("The native desktop runtime is required to start a Terminal session.");
      return;
    }
    if (sessionRunning || sessionBusy) {
      onToast("A Terminal session is already running or starting.");
      return;
    }
    void startSession();
  }, [startSessionRequested, selectedProjectId, runtimeReady, sessionRunning, sessionBusy, onStartSessionRequestHandled, onToast, startSession]);

  function appendResultToTerminal() {
    if (!result || !terminalRef.current) return;
    terminalRef.current.writeln(`\r\n\x1b[1;36m${result.commandLabel}\x1b[0m`);
    if (result.stdout) terminalRef.current.write(result.stdout.replace(/\r?\n/g, "\r\n"));
    if (result.stderr) terminalRef.current.writeln(`\r\n\x1b[31m${result.stderr.replace(/\r?\n/g, "\r\n")}\x1b[0m`);
  }

  return (
    <section className="terminal-workspace">
      <PageHeading className="terminal-page-header" eyebrow="DEVELOPER ENVIRONMENT" title="Terminal" description="Interactive Windows shell, Git diagnostics and explicitly approved project checks." context={projects.find((project) => project.id === selectedProjectId)?.name ?? null} contextLabel="WORKSPACE" trailing={<div className="terminal-page-status"><span className={`status-dot ${runtimeReady ? "connected" : "muted"}`} />{runtimeReady ? "Native runtime ready" : "Desktop runtime required"}</div>} />
      {!runtimeReady ? (
        <PageStateNotice kind="unavailable" title="Native desktop runtime required" description="Interactive shells and project diagnostics are available only in the installed Windows desktop app." />
      ) : !projects.length ? (
        <PageStateNotice kind="empty" title="No project workspace selected" description="Create a project and register an existing local folder before starting a Terminal session." />
      ) : null}

      <div className="terminal-toolbar">
        <label className="terminal-select-wrap">
          <span>Project</span>
          <select value={selectedProjectId} onChange={(event: ChangeEvent<HTMLSelectElement>) => void changeProject(event.target.value)} disabled={!projects.length || sessionRunning}>
            <option value="">Select project...</option>
            {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
          </select>
          <ChevronDown size={13} />
        </label>
        <label className="terminal-select-wrap terminal-shell-select">
          <span>Shell</span>
          <select value={shell} onChange={(event: ChangeEvent<HTMLSelectElement>) => setShell(event.target.value)} disabled={sessionRunning}>
            <option value="powershell">PowerShell</option>
            <option value="cmd">Command Prompt</option>
          </select>
          <ChevronDown size={13} />
        </label>
        <label className="terminal-cwd-field">
          <span>Subfolder</span>
          <input value={workingDirectory} onChange={(event: ChangeEvent<HTMLInputElement>) => setWorkingDirectory(event.target.value)} placeholder="Project root (optional)" disabled={sessionRunning} />
        </label>
        {!sessionRunning ? (
          <button className="primary-button terminal-start-button" type="button" onClick={() => void startSession()} disabled={!runtimeReady || !selectedProjectId || sessionBusy}>
            {sessionBusy ? <LoaderCircle size={14} className="spin" /> : <Play size={14} />} Start terminal
          </button>
        ) : (
          <button className="danger-button terminal-start-button" type="button" onClick={() => void stopSession()} disabled={sessionBusy}>
            {sessionBusy ? <LoaderCircle size={14} className="spin" /> : <CircleStop size={14} />} Stop
          </button>
        )}
        {session && !sessionRunning && (
          <button className="secondary-button" type="button" onClick={() => void closeSession()}><X size={13} /> Close</button>
        )}
      </div>

      <div className="terminal-warning">
        <ShieldAlert size={15} />
        <div>
          <strong>Shells are not sandboxed.</strong>
          <span>Interactive commands run as your current Windows user and can access files outside this project. Xyloraq does not inherit common provider-key environment variables, but this does not replace Windows security boundaries.</span>
        </div>
      </div>

      <div id="terminal-session-panel" className="terminal-card" style={{ height: `${terminalPanelHeight}px` }}>
        <div className="terminal-card-header">
          <div className="terminal-card-title">
            <TerminalSquare size={15} />
            <strong>{session ? (session.shell === "cmd" ? "Command Prompt" : "PowerShell") : "Terminal session"}</strong>
            <span className="terminal-card-project" title={session?.workingDirectory ?? selectedProjectName}>{selectedProjectName}</span>
          </div>
          <div className="terminal-card-meta">
            <span className={`terminal-session-state terminal-session-state-${sessionStatusClass}`}>{sessionStatusLabel}</span>
            <span className={`terminal-session-indicator ${sessionStatusClass}`} aria-hidden="true" />
            {session && <><span>PID {session.processId}</span><span><Clock3 size={12} /> {(session.maxLifetimeSeconds / 3600).toFixed(session.maxLifetimeSeconds % 3600 ? 1 : 0)}h max</span></>}
          </div>
        </div>
        <div ref={terminalHostRef} className="terminal-xterm-host" aria-label="Interactive terminal" />
      </div>
      <div
        className="terminal-resize-handle"
        role="separator"
        aria-label="Resize terminal panel"
        aria-orientation="horizontal"
        aria-controls="terminal-session-panel"
        aria-valuemin={MIN_TERMINAL_PANEL_HEIGHT}
        aria-valuemax={MAX_TERMINAL_PANEL_HEIGHT}
        aria-valuenow={terminalPanelHeight}
        aria-valuetext={`${terminalPanelHeight} pixels high`}
        aria-keyshortcuts="ArrowUp ArrowDown Shift+ArrowUp Shift+ArrowDown Home End"
        tabIndex={visible ? 0 : -1}
        title="Drag or use arrow keys to resize; double-click to reset"
        onPointerDown={(event) => {
          if (!visible) return;
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (!visible || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
          const panel = event.currentTarget.previousElementSibling;
          if (!(panel instanceof HTMLElement)) return;
          updateTerminalPanelHeight(event.clientY - panel.getBoundingClientRect().top);
        }}
        onPointerUp={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
          persistTerminalPanelHeight();
        }}
        onPointerCancel={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
          persistTerminalPanelHeight();
        }}
        onKeyDown={(event) => {
          let nextHeight = terminalPanelHeight;
          if (event.key === "ArrowUp") nextHeight -= event.shiftKey ? 48 : 16;
          else if (event.key === "ArrowDown") nextHeight += event.shiftKey ? 48 : 16;
          else if (event.key === "Home") nextHeight = MIN_TERMINAL_PANEL_HEIGHT;
          else if (event.key === "End") nextHeight = MAX_TERMINAL_PANEL_HEIGHT;
          else return;
          event.preventDefault();
          updateTerminalPanelHeight(nextHeight);
          persistTerminalPanelHeight();
        }}
        onDoubleClick={resetTerminalPanelHeight}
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
        <section className="developer-tool-card" aria-busy={checksBusy}>
          <div className="developer-tool-heading"><FileCode2 size={16} /><div><strong>Project checks</strong><span>Detected from project files</span></div><button type="button" className="subtle-icon-button" onClick={() => void refreshChecks(selectedProjectId)} disabled={!selectedProjectId || checksBusy} aria-label="Refresh project checks" title="Refresh project checks"><RefreshCw size={13} className={checksBusy ? "spin" : ""} /></button></div>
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
        <section className="developer-result-card">
          <div className="developer-result-heading">
            <div className="developer-tool-heading">
              {result.success ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
              <div><strong>{result.commandLabel}</strong><span>{result.success ? "Completed successfully" : result.timedOut ? "Timed out" : `Exited with code ${result.exitCode ?? "unknown"}`}</span></div>
            </div>
            <div className="developer-result-meta"><span>{formatDuration(result.durationMs)}</span><button type="button" className="subtle-icon-button" onClick={() => setResult(null)} aria-label="Dismiss result"><X size={14} /></button></div>
          </div>
          {result.truncated && <div className="developer-truncated-note">Output was truncated at 1.5 MB to keep memory use bounded.</div>}
          <pre className="developer-result-output">{[result.stdout, result.stderr].filter(Boolean).join("\n\n[stderr]\n") || (result.success ? "Command completed with no output." : "No output was captured.")}</pre>
          <div className="developer-result-actions"><button type="button" className="secondary-button" onClick={appendResultToTerminal} disabled={!terminalRef.current}><Command size={13} /> Copy output to terminal</button></div>
        </section>
      )}

      <div className="terminal-footer-note"><AlertTriangle size={13} /> Agent tools cannot access this interactive shell in v0.5.0. AI-driven command execution will be added later with separate execute permission and per-command approval.</div>
    </section>
  );
}
