import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import PageStateNotice from "./PageStateNotice";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  FileCode2,
  FolderOpen,
  LoaderCircle,
  Plug,
  Plus,
  Power,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TerminalSquare,
  Trash2,
  X,
} from "lucide-react";

type ExtensionTab = "mcp" | "skills";

interface McpServerRecord {
  id: string;
  name: string;
  transport: string;
  command: string;
  args: string[];
  workingDirectory: string | null;
  envKeys: string[];
  enabled: boolean;
  trusted: boolean;
  connected: boolean;
  toolCount: number;
  createdAt: number;
  updatedAt: number;
}

interface McpToolRecord {
  id: string;
  serverId: string;
  toolName: string;
  title: string | null;
  description: string | null;
  inputSchema: Record<string, unknown>;
  annotations: Record<string, unknown> | null;
  discoveredAt: number;
}

interface McpApprovalRecord {
  id: string;
  serverId: string;
  toolName: string;
  argumentsJson: string;
  status: string;
  resultJson: string | null;
  errorMessage: string | null;
  createdAt: number;
  updatedAt: number;
}

interface SkillRecord {
  id: string;
  name: string;
  description: string;
  scope: "user" | "project" | "app";
  projectId: string | null;
  sourcePath: string;
  trusted: boolean;
  enabled: boolean;
  compatibility: string | null;
  lastScannedAt: number;
}

interface SkillContent {
  skill: SkillRecord;
  content: string;
}

interface PluginsPanelProps {
  runtimeReady: boolean;
  activeProjectId: string | null;
  openServerFormRequested: boolean;
  onOpenServerFormRequestHandled: () => void;
  scanSkillsRequested: boolean;
  onScanSkillsRequestHandled: () => void;
  onToast: (message: string) => void;
}

function errorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  return String(error);
}

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleString();
}

function formatJsonPreview(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

function formatMcpArgv(command: string, args: string[], pretty = false): string {
  return JSON.stringify([command, ...args], null, pretty ? 2 : undefined);
}

function parseArgumentList(raw: string): string[] {
  const parsed: unknown = JSON.parse(raw || "[]");
  if (!Array.isArray(parsed) || parsed.length > 64 || parsed.some((item) => typeof item !== "string" || item.length > 4096)) {
    throw new Error("Arguments must be a JSON array of up to 64 strings, each no longer than 4,096 characters.");
  }
  return parsed;
}

function parseEnvironment(raw: string): Record<string, string> {
  // Trim only the variable name; preserve the exact value, including any
  // intentional trailing spaces after the first equals sign.
  const entries = raw.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (entries.length > 32) throw new Error("At most 32 environment variables can be added.");
  const output: Record<string, string> = {};
  for (const line of entries) {
    const separator = line.indexOf("=");
    if (separator < 1) throw new Error(`Invalid environment entry: ${line}`);
    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1);
    if (!/^[A-Z_][A-Z0-9_]{0,79}$/.test(key)) throw new Error(`Invalid environment variable name: ${key}`);
    if (Object.hasOwn(output, key)) throw new Error(`Duplicate environment variable: ${key}`);
    if (value.length * 2 > 2400) throw new Error(`Environment value for ${key} exceeds the Windows credential-store limit.`);
    output[key] = value;
  }
  return output;
}

export default function PluginsPanel({
  runtimeReady,
  activeProjectId,
  openServerFormRequested,
  onOpenServerFormRequestHandled,
  scanSkillsRequested,
  onScanSkillsRequestHandled,
  onToast,
}: PluginsPanelProps) {
  const [tab, setTab] = useState<ExtensionTab>("mcp");
  const [busy, setBusy] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [serverLoadError, setServerLoadError] = useState<string | null>(null);
  const [skillsLoadError, setSkillsLoadError] = useState<string | null>(null);
  const [servers, setServers] = useState<McpServerRecord[]>([]);
  const [skills, setSkills] = useState<SkillRecord[]>([]);
  const [selectedServerId, setSelectedServerId] = useState("");
  const [tools, setTools] = useState<McpToolRecord[]>([]);
  const [history, setHistory] = useState<McpApprovalRecord[]>([]);
  const [selectedToolId, setSelectedToolId] = useState("");
  const [toolQuery, setToolQuery] = useState("");
  const [showServerForm, setShowServerForm] = useState(false);
  const [pendingConnectServer, setPendingConnectServer] = useState<McpServerRecord | null>(null);
  const [serverName, setServerName] = useState("");
  const [serverCommand, setServerCommand] = useState("");
  const [serverArgs, setServerArgs] = useState("[]");
  const [serverWorkingDirectory, setServerWorkingDirectory] = useState("");
  const [serverEnvironment, setServerEnvironment] = useState("");
  const [savingServer, setSavingServer] = useState(false);
  const [toolArguments, setToolArguments] = useState("{}");
  const [pendingApproval, setPendingApproval] = useState<McpApprovalRecord | null>(null);
  const [runningApproval, setRunningApproval] = useState(false);
  const [skillPreview, setSkillPreview] = useState<SkillContent | null>(null);
  const [skillSearch, setSkillSearch] = useState("");
  const [scanWarnings, setScanWarnings] = useState<string[]>([]);
  const mcpServerDetailRef = useRef<HTMLDivElement | null>(null);
  const serverNameInputRef = useRef<HTMLInputElement | null>(null);
  const mcpLaunchCancelRef = useRef<HTMLButtonElement | null>(null);
  const mcpLaunchReturnFocusRef = useRef<HTMLElement | null>(null);

  const selectedServer = servers.find((server) => server.id === selectedServerId) ?? null;
  const selectedTool = tools.find((tool) => tool.id === selectedToolId) ?? null;

  function handleExtensionTabKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const tabs: ExtensionTab[] = ["mcp", "skills"];
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
    event.preventDefault();

    const currentIndex = tabs.indexOf(tab);
    const nextIndex = event.key === "Home"
      ? 0
      : event.key === "End"
        ? tabs.length - 1
        : event.key === "ArrowRight"
          ? (currentIndex + 1) % tabs.length
          : (currentIndex - 1 + tabs.length) % tabs.length;
    const nextTab = tabs[nextIndex];
    setTab(nextTab);
    event.currentTarget.querySelector<HTMLButtonElement>(`#extension-tab-${nextTab}`)?.focus();
  }

  useEffect(() => {
    if (!pendingConnectServer) return;
    mcpLaunchCancelRef.current?.focus();
    return () => {
      const returnTarget = mcpLaunchReturnFocusRef.current;
      mcpLaunchReturnFocusRef.current = null;
      if (returnTarget?.isConnected && !(returnTarget instanceof HTMLButtonElement && returnTarget.disabled)) {
        returnTarget.focus();
      } else {
        mcpServerDetailRef.current?.focus();
      }
    };
  }, [pendingConnectServer]);

  useEffect(() => {
    if (!pendingConnectServer || busy) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPendingConnectServer(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [pendingConnectServer, busy]);

  const refreshServers = useCallback(async () => {
    const next = await invoke<McpServerRecord[]>("list_mcp_servers");
    setServers(next);
    setSelectedServerId((current) => next.some((server) => server.id === current) ? current : next[0]?.id ?? "");
    return next;
  }, []);

  const refreshSkills = useCallback(async () => {
    const next = await invoke<SkillRecord[]>("list_skills", { projectId: activeProjectId });
    setSkills(next);
    return next;
  }, [activeProjectId]);

  const refreshServerDetails = useCallback(async (serverId: string) => {
    if (!serverId) {
      setTools([]);
      setHistory([]);
      setSelectedToolId("");
      return;
    }
    const [nextTools, nextHistory] = await Promise.all([
      invoke<McpToolRecord[]>("list_mcp_tools", { serverId }),
      invoke<McpApprovalRecord[]>("list_mcp_approval_history", { serverId }),
    ]);
    setTools(nextTools);
    setHistory(nextHistory);
    setSelectedToolId((current) => nextTools.some((tool) => tool.id === current) ? current : "");
  }, []);

  const refreshAll = useCallback(async () => {
    if (!runtimeReady || !isTauri()) {
      setInitialLoading(false);
      return;
    }
    setBusy(true);
    setServerLoadError(null);
    setSkillsLoadError(null);
    try {
      const [serverResult, skillsResult] = await Promise.allSettled([refreshServers(), refreshSkills()]);
      const errors: string[] = [];
      if (serverResult.status === "rejected") {
        const message = errorText(serverResult.reason);
        setServerLoadError(message);
        errors.push(`MCP servers: ${message}`);
      }
      if (skillsResult.status === "rejected") {
        const message = errorText(skillsResult.reason);
        setSkillsLoadError(message);
        errors.push(`Skills: ${message}`);
      }
      if (errors.length) onToast(`Could not load extensions — ${errors.join(" · ")}`);
    } finally {
      setBusy(false);
      setInitialLoading(false);
    }
  }, [runtimeReady, refreshServers, refreshSkills, onToast]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (!runtimeReady || !selectedServerId) {
      setTools([]);
      setHistory([]);
      setSelectedToolId("");
      return;
    }
    let cancelled = false;
    void Promise.all([
      invoke<McpToolRecord[]>("list_mcp_tools", { serverId: selectedServerId }),
      invoke<McpApprovalRecord[]>("list_mcp_approval_history", { serverId: selectedServerId }),
    ]).then(([nextTools, nextHistory]) => {
      if (cancelled) return;
      setTools(nextTools);
      setHistory(nextHistory);
      setSelectedToolId((current) => nextTools.some((tool) => tool.id === current) ? current : "");
    }).catch((error) => {
      if (!cancelled) onToast(`Could not load MCP tools: ${errorText(error)}`);
    });
    return () => { cancelled = true; };
  }, [runtimeReady, selectedServerId, onToast]);

  async function createServer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingServer) return;
    if (!runtimeReady || !isTauri()) {
      onToast("MCP servers can only be configured in the native desktop app.");
      return;
    }
    setSavingServer(true);
    try {
      const args = parseArgumentList(serverArgs);
      const environment = parseEnvironment(serverEnvironment);
      const created = await invoke<McpServerRecord>("save_mcp_server", {
        input: {
          name: serverName.trim(),
          command: serverCommand.trim(),
          args,
          workingDirectory: serverWorkingDirectory.trim() || null,
          environment,
        },
      });
      setServers((current) => [created, ...current]);
      setSelectedServerId(created.id);
      setServerName("");
      setServerCommand("");
      setServerArgs("[]");
      setServerWorkingDirectory("");
      setServerEnvironment("");
      setShowServerForm(false);
      onToast("MCP server configuration saved. It has not been started or trusted.");
    } catch (error) {
      onToast(`Could not save MCP server: ${errorText(error)}`);
    } finally {
      setSavingServer(false);
    }
  }

  function connectServer(server: McpServerRecord) {
    const activeElement = document.activeElement;
    mcpLaunchReturnFocusRef.current = activeElement instanceof HTMLElement && activeElement !== document.body
      ? activeElement
      : null;
    setPendingConnectServer(server);
  }

  async function startMcpServer(server: McpServerRecord) {
    setPendingConnectServer(null);
    setBusy(true);
    try {
      const discovered = await invoke<McpToolRecord[]>("connect_mcp_server", { serverId: server.id });
      setTools(discovered);
      setSelectedToolId("");
      await refreshServers();
      await refreshServerDetails(server.id);
      onToast(`Connected to ${server.name}. Review its ${discovered.length} discovered tool(s) before trusting or enabling it.`);
    } catch (error) {
      onToast(`Could not connect MCP server: ${errorText(error)}`);
      await refreshServers().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }

  async function disconnectServer(server: McpServerRecord) {
    try {
      await invoke("disconnect_mcp_server", { serverId: server.id });
      setPendingApproval((current) => current?.serverId === server.id ? null : current);
      await refreshServers();
      await refreshServerDetails(server.id);
      onToast(`${server.name} disconnected.`);
    } catch (error) {
      onToast(`Could not disconnect MCP server: ${errorText(error)}`);
    }
  }

  async function trustServer(server: McpServerRecord, trusted: boolean) {
    try {
      await invoke("set_mcp_server_trust", { serverId: server.id, trusted });
      if (!trusted) setPendingApproval((current) => current?.serverId === server.id ? null : current);
      await refreshServers();
      await refreshServerDetails(server.id);
      onToast(trusted ? "MCP server marked as trusted. Enable it separately after reviewing its tools." : "MCP server trust revoked and disabled; unclaimed approvals were cancelled.");
    } catch (error) {
      onToast(`Could not update MCP trust: ${errorText(error)}`);
    }
  }

  async function toggleServer(server: McpServerRecord, enabled: boolean) {
    try {
      await invoke("set_mcp_server_enabled", { serverId: server.id, enabled });
      if (!enabled) setPendingApproval((current) => current?.serverId === server.id ? null : current);
      await refreshServers();
      await refreshServerDetails(server.id);
      onToast(enabled ? "MCP server enabled." : "MCP server disabled; unclaimed approvals were cancelled.");
    } catch (error) {
      onToast(`Could not update MCP status: ${errorText(error)}`);
    }
  }

  async function removeServer(server: McpServerRecord) {
    if (!window.confirm(`Remove ${server.name} and its saved MCP configuration? This does not uninstall software installed on your computer.`)) return;
    try {
      await invoke("remove_mcp_server", { serverId: server.id });
      if (selectedServerId === server.id) {
        setTools([]);
        setHistory([]);
        setSelectedToolId("");
      }
      await refreshServers();
      onToast("MCP server configuration removed.");
    } catch (error) {
      onToast(`Could not remove MCP server: ${errorText(error)}`);
    }
  }

  async function refreshCatalog(server: McpServerRecord) {
    setBusy(true);
    try {
      await invoke<McpToolRecord[]>("refresh_mcp_tools", { serverId: server.id });
      setPendingApproval((current) => current?.serverId === server.id ? null : current);
      await refreshServerDetails(server.id);
      await refreshServers();
      onToast("MCP tool catalog refreshed.");
    } catch (error) {
      onToast(`Could not refresh MCP tools: ${errorText(error)}`);
      setPendingApproval((current) => current?.serverId === server.id ? null : current);
      await Promise.all([refreshServers(), refreshServerDetails(server.id)]).catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }

  async function prepareToolCall(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedServer || !selectedTool) return;
    try {
      const args: unknown = JSON.parse(toolArguments);
      if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error("Tool arguments must be a JSON object.");
      const approval = await invoke<McpApprovalRecord>("prepare_mcp_tool_call", {
        input: { serverId: selectedServer.id, toolName: selectedTool.toolName, arguments: args },
      });
      setPendingApproval(approval);
      onToast("Tool call prepared. Review the exact arguments before allowing execution.");
    } catch (error) {
      onToast(`Could not prepare MCP tool call: ${errorText(error)}`);
    }
  }

  async function decideToolCall(approved: boolean) {
    if (!pendingApproval || runningApproval) return;
    setRunningApproval(true);
    try {
      await invoke("decide_mcp_tool_approval", { approvalId: pendingApproval.id, approved });
      if (approved) {
        const result = await invoke<McpApprovalRecord>("execute_approved_mcp_tool", { approvalId: pendingApproval.id });
        onToast(result.status === "succeeded" ? "MCP tool completed." : `MCP tool ${result.status}: ${result.errorMessage || "No additional detail."}`);
      } else {
        onToast("MCP tool call denied. It was not executed.");
      }
      setPendingApproval(null);
      if (selectedServerId) await refreshServerDetails(selectedServerId);
    } catch (error) {
      onToast(`MCP approval/action failed: ${errorText(error)}`);
      if (selectedServerId) await refreshServerDetails(selectedServerId).catch(() => undefined);
    } finally {
      setRunningApproval(false);
    }
  }

  async function scanSkills() {
    if (!runtimeReady || !isTauri()) return;
    setBusy(true);
    try {
      const warnings = await invoke<string[]>("scan_skills", { projectId: activeProjectId });
      setScanWarnings(warnings);
      await refreshSkills();
      onToast(warnings.length ? `Skill scan completed with ${warnings.length} warning(s).` : "Skill scan completed.");
    } catch (error) {
      onToast(`Could not scan skills: ${errorText(error)}`);
    } finally {
      setBusy(false);
    }
  }

  async function previewSkill(skill: SkillRecord) {
    try {
      const preview = await invoke<SkillContent>("preview_skill_content", { skillId: skill.id });
      setSkillPreview(preview);
    } catch (error) {
      onToast(`Could not preview skill: ${errorText(error)}`);
      await refreshSkills().catch(() => undefined);
    }
  }

  async function setSkillPermissions(skill: SkillRecord, trusted: boolean, enabled: boolean) {
    try {
      const updated = await invoke<SkillRecord>("set_skill_state", { skillId: skill.id, trusted, enabled });
      setSkills((current) => current.map((item) => item.id === updated.id ? updated : item));
      onToast(enabled ? "Skill enabled. Its instructions can now be loaded by the agent runtime." : trusted ? "Skill reviewed and trusted, but not enabled." : "Skill trust revoked and disabled.");
    } catch (error) {
      onToast(`Could not update skill state: ${errorText(error)}`);
      await refreshSkills().catch(() => undefined);
    }
  }

  async function removeSkill(skill: SkillRecord) {
    if (!window.confirm(`Remove ${skill.name} from Xyloraq's local catalog? The source SKILL.md will not be deleted.`)) return;
    try {
      await invoke("remove_skill", { skillId: skill.id });
      setSkills((current) => current.filter((item) => item.id !== skill.id));
      if (skillPreview?.skill.id === skill.id) setSkillPreview(null);
    } catch (error) {
      onToast(`Could not remove skill: ${errorText(error)}`);
    }
  }

  const filteredTools = useMemo(() => {
    const query = toolQuery.trim().toLowerCase();
    if (!query) return tools;
    return tools.filter((tool) => `${tool.toolName} ${tool.title ?? ""} ${tool.description ?? ""}`.toLowerCase().includes(query));
  }, [tools, toolQuery]);

  const filteredSkills = useMemo(() => {
    const query = skillSearch.trim().toLowerCase();
    if (!query) return skills;
    return skills.filter((skill) => `${skill.name} ${skill.description} ${skill.scope}`.toLowerCase().includes(query));
  }, [skills, skillSearch]);

  useEffect(() => {
    if (!openServerFormRequested) return;
    onOpenServerFormRequestHandled();
    setTab("mcp");
    setShowServerForm(true);
  }, [openServerFormRequested, onOpenServerFormRequestHandled]);

  useEffect(() => {
    if (showServerForm) serverNameInputRef.current?.focus();
  }, [showServerForm]);

  useEffect(() => {
    if (!scanSkillsRequested) return;
    onScanSkillsRequestHandled();
    setTab("skills");
    void scanSkills();
  }, [scanSkillsRequested, onScanSkillsRequestHandled]);

  if (!runtimeReady || !isTauri()) {
    return (
      <div className="extension-empty-state">
        <Plug size={24} />
        <h3>Native desktop runtime required</h3>
        <p>MCP processes and local Skills folders are available only inside the installed Xyloraq desktop application.</p>
      </div>
    );
  }

  return (
    <div className="extensions-workspace">
      <div className="extension-tabs">
        <div className="extension-tablist" role="tablist" aria-label="Extension types" onKeyDown={handleExtensionTabKeyDown}>
          <button id="extension-tab-mcp" type="button" role="tab" aria-controls="extension-panel-mcp" aria-selected={tab === "mcp"} tabIndex={tab === "mcp" ? 0 : -1} className={tab === "mcp" ? "active" : ""} onClick={() => setTab("mcp")}><Plug size={15} /> MCP servers <span>{servers.length}</span></button>
          <button id="extension-tab-skills" type="button" role="tab" aria-controls="extension-panel-skills" aria-selected={tab === "skills"} tabIndex={tab === "skills" ? 0 : -1} className={tab === "skills" ? "active" : ""} onClick={() => setTab("skills")}><Sparkles size={15} /> Skills <span>{skills.length}</span></button>
        </div>
        <button type="button" className="extension-refresh" onClick={() => void refreshAll()} disabled={busy} aria-label="Refresh extensions" title="Refresh extensions"><RefreshCw size={15} className={busy ? "spinning" : ""} /></button>
      </div>

      <div id="extension-panel-mcp" role="tabpanel" aria-labelledby="extension-tab-mcp" tabIndex={0} hidden={tab !== "mcp"}>
      {tab === "mcp" && (
        <section className="extension-panel">
          <div className="extension-panel-heading">
            <div><h2>MCP servers</h2><p>Connect local MCP servers, inspect their tools, then trust and enable them individually.</p></div>
            <button type="button" className="primary-button" onClick={() => setShowServerForm((value) => !value)}><Plus size={15} /> Add server</button>
          </div>

          {(initialLoading || (busy && !servers.length)) && !servers.length ? (
            <PageStateNotice kind="loading" title="Loading MCP servers" description="Reading local server configuration and discovered extension records." />
          ) : serverLoadError ? (
            <PageStateNotice kind="error" title="MCP server data could not be refreshed" description={serverLoadError} onRetry={() => void refreshAll()} retryLabel="Retry loading" />
          ) : null}

          <div className="extension-security-note warning">
            <AlertTriangle size={17} />
            <p><strong>Starting an MCP server runs a local process.</strong> It runs with your Windows account permissions. Xyloraq never starts saved servers automatically; connect only commands you understand and trust.</p>
          </div>

          {showServerForm && (
            <form className="extension-form-card" onSubmit={(event) => void createServer(event)}>
              <div className="extension-form-title"><TerminalSquare size={16} /><div><strong>New local MCP server</strong><small>Stdio only in this release. Xyloraq calls a native executable (.exe) directly, such as node.exe with a server script path; it does not automatically invoke a shell for .cmd/.bat aliases.</small></div></div>
              <div className="extension-form-grid">
                <label>Display name<input ref={serverNameInputRef} value={serverName} onChange={(event) => setServerName(event.target.value)} maxLength={80} placeholder="Filesystem tools" required /></label>
                <label>Executable / command<input value={serverCommand} onChange={(event) => setServerCommand(event.target.value)} maxLength={512} placeholder="C:\\Program Files\\nodejs\\node.exe or C:\\Tools\\server.exe" required /></label>
              </div>
              <label>Arguments as JSON array<textarea rows={3} value={serverArgs} onChange={(event) => setServerArgs(event.target.value)} spellCheck={false} placeholder='["C:\\\\Path\\\\to\\\\server\\\\dist\\\\index.js"]' /></label>
              <label>Working directory <span className="field-optional">(optional)</span><input value={serverWorkingDirectory} onChange={(event) => setServerWorkingDirectory(event.target.value)} placeholder="C:\\Projects" /></label>
              <label>Environment variables <span className="field-optional">(optional; one KEY=value per line)</span><textarea rows={3} value={serverEnvironment} onChange={(event) => setServerEnvironment(event.target.value)} spellCheck={false} placeholder="GITHUB_TOKEN=your-token&#10;SERVICE_URL=https://example.invalid" /></label>
              <div className="extension-form-footnote"><ShieldCheck size={14} /> Environment values are stored in the Windows credential store. Only variable names are saved in SQLite.</div>
              <div className="extension-form-actions"><button type="button" className="secondary-button" onClick={() => setShowServerForm(false)}>Cancel</button><button type="submit" className="primary-button" disabled={savingServer}>{savingServer ? <LoaderCircle size={14} className="spinning" /> : <Plus size={14} />} Save configuration</button></div>
            </form>
          )}

          {servers.length ? (
            <div className="mcp-layout">
              <div className="mcp-server-list">
                {servers.map((server) => (
                  <button type="button" key={server.id} className={`mcp-server-card ${selectedServerId === server.id ? "selected" : ""}`} onClick={() => { setSelectedServerId(server.id); setPendingApproval(null); }}>
                    <span className="mcp-server-icon"><Plug size={17} /></span>
                    <span className="mcp-server-copy">
                      <strong>{server.name}</strong>
                      <small>Configured · {server.connected ? "Connected" : "Disconnected"}</small>
                      <small>{server.trusted ? "Trusted" : "Not trusted"} · Tools {server.enabled ? "enabled" : "disabled"}</small>
                    </span>
                    <span className={`extension-state-dot ${server.enabled ? "enabled" : server.trusted ? "trusted" : "disabled"}`} aria-hidden="true" />
                    <ChevronRight size={14} />
                  </button>
                ))}
              </div>

              {selectedServer ? (
                <div ref={mcpServerDetailRef} className="mcp-server-detail" tabIndex={-1}>
                  <div className="mcp-detail-title"><div><h3>{selectedServer.name}</h3><small>{selectedServer.transport.toUpperCase()} · Added {formatDate(selectedServer.createdAt)}</small></div><button type="button" className="icon-danger-button" onClick={() => void removeServer(selectedServer)} aria-label="Remove MCP server" title="Remove server"><Trash2 size={15} /></button></div>
                  <div className="mcp-command-preview"><span>EXECUTABLE / ARGV (JSON)</span><code>{formatMcpArgv(selectedServer.command, selectedServer.args)}</code>{selectedServer.workingDirectory && <small>Working directory: {selectedServer.workingDirectory}</small>}{selectedServer.envKeys.length > 0 && <small>Credential variables: {selectedServer.envKeys.join(", ")}</small>}</div>
                  <div className="mcp-status-actions">
                    {!selectedServer.connected ? <button type="button" className="secondary-button" onClick={() => void connectServer(selectedServer)} disabled={busy}><Plug size={14} /> Connect & inspect</button> : <button type="button" className="secondary-button" onClick={() => void disconnectServer(selectedServer)}><Power size={14} /> Disconnect</button>}
                    <button type="button" className="secondary-button" onClick={() => void refreshCatalog(selectedServer)} disabled={!selectedServer.connected || busy}><RefreshCw size={14} /> Refresh tools</button>
                  </div>
                  <div className="mcp-trust-row">
                    <div><strong>{selectedServer.trusted ? "Trusted server" : "Not trusted"}</strong><small>{selectedServer.trusted ? "Reviewed by the user." : "Inspect the command and discovered tool list before trusting."}</small></div>
                    <button type="button" className={selectedServer.trusted ? "secondary-button" : "primary-button"} onClick={() => void trustServer(selectedServer, !selectedServer.trusted)} disabled={!selectedServer.connected && !selectedServer.trusted}>{selectedServer.trusted ? "Revoke trust" : "Trust server"}</button>
                  </div>
                  <div className="mcp-trust-row">
                    <div><strong>{selectedServer.enabled ? "Tools enabled" : "Tools disabled"}</strong><small>Only trusted, connected and enabled servers can have tools invoked.</small></div>
                    <button type="button" className={selectedServer.enabled ? "secondary-button" : "primary-button"} onClick={() => void toggleServer(selectedServer, !selectedServer.enabled)} disabled={!selectedServer.connected || !selectedServer.trusted}>{selectedServer.enabled ? "Disable" : "Enable tools"}</button>
                  </div>

                  <div className="extension-subsection-heading"><div><h4>Discovered tools</h4><small>{tools.length} tool(s) from this server</small></div><div className="extension-search"><Search size={13} /><input value={toolQuery} onChange={(event) => setToolQuery(event.target.value)} placeholder="Filter tools" aria-label="Filter MCP tools" /></div></div>
                  {filteredTools.length ? <div className="mcp-tool-list">{filteredTools.map((tool) => <button type="button" key={tool.id} className={`mcp-tool-row ${selectedToolId === tool.id ? "selected" : ""}`} onClick={() => { setSelectedToolId(tool.id); setToolArguments("{}"); }}><span><strong>{tool.title || tool.toolName}</strong><small>{tool.toolName}{tool.description ? ` · ${tool.description}` : ""}</small></span><ChevronDown size={14} /></button>)}</div> : <p className="extension-muted">Connect the server to discover tools. Discovery does not execute them.</p>}

                  {selectedTool && (
                    <form className="mcp-tool-call-card" onSubmit={(event) => void prepareToolCall(event)}>
                      <div><strong>Review tool call · {selectedTool.toolName}</strong><p>{selectedTool.description || "No description provided by this server."}</p></div>
                      <label>Arguments (JSON object)<textarea rows={5} value={toolArguments} onChange={(event) => setToolArguments(event.target.value)} spellCheck={false} /></label>
                      <button type="submit" className="primary-button" disabled={!selectedServer.enabled || !selectedServer.trusted || !selectedServer.connected}><ShieldCheck size={14} /> Request approval</button>
                    </form>
                  )}

                  {pendingApproval?.serverId === selectedServer.id && (
                    <div className="mcp-approval-card">
                      <div className="mcp-approval-heading"><ShieldAlert size={17} /><strong>Human approval required</strong><span className="status-chip pending">Pending</span></div>
                      <p>Review the exact action. Allowing it sends this request to the selected MCP server.</p>
                      <strong>{pendingApproval.toolName}</strong>
                      <pre>{formatJsonPreview(pendingApproval.argumentsJson)}</pre>
                      <div className="extension-form-actions"><button type="button" className="secondary-button" onClick={() => void decideToolCall(false)} disabled={runningApproval}><X size={14} /> Deny</button><button type="button" className="primary-button" onClick={() => void decideToolCall(true)} disabled={runningApproval}>{runningApproval ? <LoaderCircle size={14} className="spinning" /> : <Check size={14} />} Allow & run once</button></div>
                    </div>
                  )}

                  <div className="extension-subsection-heading history-heading"><div><h4>Recent tool activity</h4><small>Calls are never replayed automatically after interruption.</small></div></div>
                  {history.length ? <div className="mcp-history-list">{history.slice(0, 8).map((entry) => <div className="mcp-history-row" key={entry.id}><div><strong>{entry.toolName}</strong><small>{formatDate(entry.createdAt)} · {entry.status}</small>{entry.errorMessage && <small className="danger-text">{entry.errorMessage}</small>}{entry.resultJson && <details className="mcp-result-details"><summary>View result</summary><pre>{formatJsonPreview(entry.resultJson)}</pre></details>}</div><span className={`status-chip ${entry.status === "succeeded" ? "ready" : entry.status === "pending" || entry.status === "approved" ? "pending" : "danger"}`}>{entry.status}</span></div>)}</div> : <p className="extension-muted">No calls have been made from this server.</p>}
                </div>
              ) : (
                <div className="extension-empty-state compact"><Plug size={22} /><h3>Select an MCP server</h3><p>Choose a server to inspect its configuration, tools and permission state.</p></div>
              )}
            </div>
          ) : !initialLoading && !serverLoadError && !busy ? (
            <div className="extension-empty-state compact"><Plug size={22} /><h3>No MCP servers configured</h3><p>Add a local stdio MCP server. Its tools will remain unavailable until you inspect, trust and enable the server.</p><button type="button" className="secondary-button" onClick={() => setShowServerForm(true)}><Plus size={14} /> Add your first server</button></div>
          ) : null}
        </section>
      )}
      </div>

      <div id="extension-panel-skills" role="tabpanel" aria-labelledby="extension-tab-skills" tabIndex={0} hidden={tab !== "skills"}>
      {tab === "skills" && (
        <section className="extension-panel">
          <div className="extension-panel-heading">
            <div><h2>Agent Skills</h2><p>Discover reusable instructions from user, application and current-project folders.</p></div>
            <button type="button" className="primary-button" onClick={() => void scanSkills()} disabled={busy}><RefreshCw size={14} className={busy ? "spinning" : ""} /> Scan folders</button>
          </div>
          <div className="extension-security-note"><ShieldCheck size={17} /><p><strong>Skills are instructions, not isolated code.</strong> A skill may contain prompts that influence an agent. New skills are untrusted and disabled until you preview and approve them.</p></div>
          <div className="skills-location-card"><FolderOpen size={15} /><span><strong>User:</strong> ~/.agents/skills</span><span><strong>Project:</strong> .agents/skills</span><span><strong>App:</strong> Local app-data/skills</span></div>
          {scanWarnings.length > 0 && <div className="extension-warning-list"><strong>Scan warnings</strong>{scanWarnings.slice(0, 8).map((warning, index) => <small key={`${index}-${warning}`}>{warning}</small>)}{scanWarnings.length > 8 && <small>And {scanWarnings.length - 8} more warning(s).</small>}</div>}
          <div className="skills-list-toolbar"><div className="extension-search"><Search size={13} /><input value={skillSearch} onChange={(event) => setSkillSearch(event.target.value)} placeholder="Search skills" aria-label="Search skills" /></div><span>{skills.length} skill(s)</span></div>
          {(initialLoading || (busy && !skills.length)) && !skills.length ? (
            <PageStateNotice kind="loading" title="Loading Skills" description="Reading the registered local Skills catalog." />
          ) : skillsLoadError ? (
            <PageStateNotice kind="error" title="Skills could not be refreshed" description={skillsLoadError} onRetry={() => void refreshAll()} retryLabel="Retry loading" />
          ) : null}
          {filteredSkills.length ? <div className="skills-list">{filteredSkills.map((skill) => <article className="skill-card" key={skill.id}>
            <div className="skill-card-main"><span className="skill-card-icon"><FileCode2 size={18} /></span><div><strong>{skill.name}</strong><small>{skill.description}</small><span className="skill-meta">{skill.scope} scope{skill.compatibility ? ` · ${skill.compatibility}` : ""}</span></div></div>
            <div className="skill-card-actions"><span className={`status-chip ${skill.enabled ? "ready" : skill.trusted ? "pending" : "danger"}`}>{skill.enabled ? "Enabled" : skill.trusted ? "Trusted · Off" : "Untrusted"}</span><button type="button" className="secondary-button" onClick={() => void previewSkill(skill)}>Preview</button>{!skill.trusted ? <button type="button" className="primary-button" onClick={() => void setSkillPermissions(skill, true, false)}>Trust</button> : <><button type="button" className="secondary-button" onClick={() => void setSkillPermissions(skill, false, false)}>Revoke</button><button type="button" className={skill.enabled ? "secondary-button" : "primary-button"} onClick={() => void setSkillPermissions(skill, true, !skill.enabled)}>{skill.enabled ? "Disable" : "Enable"}</button></>}<button type="button" className="icon-danger-button" onClick={() => void removeSkill(skill)} aria-label={`Remove ${skill.name} from catalog`} title="Remove from catalog"><Trash2 size={14} /></button></div>
          </article>)}</div> : !initialLoading && !skillsLoadError && !busy ? <div className="extension-empty-state compact"><Sparkles size={23} /><h3>{skills.length ? "No matching skills" : "No skills discovered"}</h3><p>{skills.length ? "Try a different search term to find another skill." : "Place a folder containing a valid SKILL.md in one of the supported locations, then scan again."}</p><button type="button" className="secondary-button" onClick={() => void scanSkills()} disabled={busy}><RefreshCw size={14} /> Scan skill folders</button></div> : null}
          {skillPreview && <div className="skill-preview-card"><div className="skill-preview-header"><div><strong>{skillPreview.skill.name}</strong><small>{skillPreview.skill.trusted ? "Trusted skill" : "Untrusted preview · instructions are not activated"}</small></div><button type="button" className="icon-button" onClick={() => setSkillPreview(null)} aria-label="Close skill preview"><X size={15} /></button></div><pre>{skillPreview.content}</pre></div>}
        </section>
      )}
      </div>

      {pendingConnectServer && (
        <div className="mcp-launch-backdrop">
          <section
            className="mcp-launch-dialog"
            role="dialog"
            tabIndex={-1}
            aria-modal="true"
            aria-labelledby="mcp-launch-dialog-title"
            aria-describedby="mcp-launch-dialog-warning"
            onKeyDown={(event) => {
              if (event.key !== "Tab") return;
              const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not([disabled])");
              const first = buttons.item(0);
              const last = buttons.item(buttons.length - 1);
              if (!first || !last) return;
              if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
              } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
              }
            }}
          >
            <div className="mcp-launch-dialog-heading">
              <div><strong id="mcp-launch-dialog-title">Review local MCP process launch</strong><small>{pendingConnectServer.name} · This starts code on your computer</small></div>
              <button type="button" className="icon-button" onClick={() => setPendingConnectServer(null)} aria-label="Cancel MCP launch"><X size={15} /></button>
            </div>
            <p className="mcp-launch-dialog-label">Exact executable and argv · JSON array</p>
            <pre className="mcp-launch-argv">{formatMcpArgv(pendingConnectServer.command, pendingConnectServer.args, true)}</pre>
            <div className="mcp-launch-metadata">
              <span><strong>Working directory</strong>{pendingConnectServer.workingDirectory || "Inherited app working directory"}</span>
              <span><strong>Configured environment names</strong>{pendingConnectServer.envKeys.length ? pendingConnectServer.envKeys.join(", ") : "None"}</span>
            </div>
            <p className="mcp-launch-warning" id="mcp-launch-dialog-warning"><AlertTriangle size={16} /> The process runs with your Windows user permissions and is not sandboxed. Command and argument values are stored in local SQLite without application-level encryption. Do not put secrets there; use credential-backed environment fields. Environment values are not displayed. Review the entire scrollable JSON array before continuing.</p>
            <div className="extension-form-actions">
              <button ref={mcpLaunchCancelRef} type="button" className="secondary-button" onClick={() => setPendingConnectServer(null)}>Cancel</button>
              <button type="button" className="primary-button" onClick={() => void startMcpServer(pendingConnectServer)} disabled={busy}><Plug size={14} /> Start this process</button>
            </div>
          </section>
        </div>
      )}

      <div className="extension-footer-note"><CircleHelp size={14} /><span>MCP stdio only in this milestone. Streamable HTTP, automatic agent tool routing, plugin code execution and skill resource loading are deferred. No extension is run automatically at startup.</span></div>
    </div>
  );
}
