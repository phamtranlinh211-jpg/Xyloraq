import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Globe, PackageCheck, RefreshCw, ShieldCheck, ShieldOff, Trash2 } from "lucide-react";
import { errorText } from "../lib/errorText";
import {
  invokeTyped,
  type PluginExecutionRecord,
  type PluginManifestRecord,
  type RemoteMcpEndpointRecord,
} from "../lib/tauriCommands";

interface RemoteExtensionsSectionProps {
  runtimeReady: boolean;
  onToast: (text: string) => void;
}

export default function RemoteExtensionsSection({ runtimeReady, onToast }: RemoteExtensionsSectionProps) {
  const [endpoints, setEndpoints] = useState<RemoteMcpEndpointRecord[]>([]);
  const [plugins, setPlugins] = useState<PluginManifestRecord[]>([]);
  const [busy, setBusy] = useState(false);

  const [mcpName, setMcpName] = useState("");
  const [mcpUrl, setMcpUrl] = useState("");
  const [mcpAllowLoopback, setMcpAllowLoopback] = useState(false);
  const [mcpToken, setMcpToken] = useState("");

  const [pluginName, setPluginName] = useState("");
  const [pluginVersion, setPluginVersion] = useState("1.0.0");
  const [pluginSourceKind, setPluginSourceKind] = useState<"local_manifest" | "remote_https">("local_manifest");
  const [pluginOrigin, setPluginOrigin] = useState("");
  const [pluginHash, setPluginHash] = useState("");
  const [pluginCaps, setPluginCaps] = useState<string[]>(["workspace_read"]);
  const [verifyingPluginId, setVerifyingPluginId] = useState<string | null>(null);
  const [verifyHashDraft, setVerifyHashDraft] = useState("");
  const [runnerPluginId, setRunnerPluginId] = useState<string | null>(null);
  const [runnerActionKind, setRunnerActionKind] = useState<"read_workspace_file" | "fetch_browser_snapshot" | "list_skill_assets">("list_skill_assets");
  const [runnerTargetRef, setRunnerTargetRef] = useState("");
  const [pluginExecutions, setPluginExecutions] = useState<Record<string, PluginExecutionRecord[]>>({});

  async function refreshAll() {
    if (!runtimeReady) return;
    try {
      const [remoteRows, pluginRows] = await Promise.all([
        invokeTyped(invoke, "list_remote_mcp_endpoints", {}),
        invokeTyped(invoke, "list_plugin_manifests", {}),
      ]);
      setEndpoints(remoteRows);
      setPlugins(pluginRows);
    } catch (error) {
      onToast("Could not load remote extensions: " + errorText(error));
    }
  }

  useEffect(() => {
    void refreshAll();
  }, [runtimeReady]);

  async function saveRemoteEndpoint() {
    if (!runtimeReady || busy || !mcpName.trim() || !mcpUrl.trim()) return;
    setBusy(true);
    try {
      const created = await invokeTyped(invoke, "save_remote_mcp_server", {
        input: {
          name: mcpName.trim(),
          endpointUrl: mcpUrl.trim(),
          allowLoopback: mcpAllowLoopback,
          bearerToken: mcpToken.trim() || null,
        },
      });
      setMcpName("");
      setMcpUrl("");
      setMcpToken("");
      setMcpAllowLoopback(false);
      await refreshAll();
      onToast(`Saved remote MCP endpoint '${created.name}' pinned to ${created.allowedOrigin}. It starts untrusted and disabled.`);
    } catch (error) {
      onToast("Could not save remote MCP endpoint: " + errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function setRemoteTrust(serverId: string, trusted: boolean, enabled: boolean) {
    if (!runtimeReady || busy) return;
    setBusy(true);
    try {
      await invokeTyped(invoke, "set_mcp_server_trust", { serverId, trusted });
      await invokeTyped(invoke, "set_mcp_server_enabled", { serverId, enabled });
      await refreshAll();
    } catch (error) {
      onToast("Could not update remote MCP policy: " + errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function refreshRemoteCatalog(serverId: string) {
    if (!runtimeReady || busy) return;
    setBusy(true);
    try {
      const count = await invokeTyped(invoke, "refresh_remote_mcp_tools", { serverId });
      await refreshAll();
      onToast(`Refreshed ${count} remote MCP tool(s). All tool calls remain approval-gated.`);
    } catch (error) {
      onToast("Could not refresh remote MCP catalog: " + errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function removeRemoteEndpoint(serverId: string) {
    if (!runtimeReady || busy) return;
    setBusy(true);
    try {
      await invokeTyped(invoke, "remove_remote_mcp_server", { serverId });
      await refreshAll();
      onToast("Removed remote MCP endpoint and deleted its OS credential entry.");
    } catch (error) {
      onToast("Could not remove remote MCP endpoint: " + errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function registerPlugin() {
    if (!runtimeReady || busy || !pluginName.trim() || !pluginOrigin.trim() || !pluginHash.trim()) return;
    setBusy(true);
    try {
      const created = await invokeTyped(invoke, "register_plugin_manifest", {
        input: {
          name: pluginName.trim(),
          version: pluginVersion.trim() || "1.0.0",
          sourceKind: pluginSourceKind,
          sourceOrigin: pluginOrigin.trim(),
          contentHash: pluginHash.trim(),
          capabilities: pluginCaps,
        },
      });
      setPluginName("");
      setPluginOrigin("");
      setPluginHash("");
      await refreshAll();
      onToast(`Registered plugin '${created.name}' untrusted and disabled. Review provenance before trusting.`);
    } catch (error) {
      onToast("Could not register plugin manifest: " + errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function updatePluginTrust(pluginId: string, trusted: boolean, enabled: boolean) {
    if (!runtimeReady || busy) return;
    setBusy(true);
    try {
      await invokeTyped(invoke, "set_plugin_trust", { pluginId, trusted, enabled });
      await refreshAll();
    } catch (error) {
      onToast("Could not update plugin trust: " + errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function submitPluginHashVerification(pluginId: string) {
    if (!runtimeReady || busy || verifyHashDraft.trim().length !== 64) return;
    setBusy(true);
    try {
      await invokeTyped(invoke, "verify_plugin_manifest_hash", {
        pluginId,
        observedHash: verifyHashDraft.trim(),
      });
      setVerifyingPluginId(null);
      setVerifyHashDraft("");
      await refreshAll();
      onToast("Plugin SHA-256 digest verified successfully.");
    } catch (error) {
      await refreshAll();
      onToast(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function toggleExistingPluginCap(plugin: PluginManifestRecord, cap: string) {
    if (!runtimeReady || busy) return;
    let currentCaps: string[] = [];
    try {
      const parsed = JSON.parse(plugin.capabilitiesJson);
      if (Array.isArray(parsed)) currentCaps = parsed.filter((item): item is string => typeof item === "string");
    } catch {
      currentCaps = [];
    }
    const adding = !currentCaps.includes(cap);
    const nextCaps = adding
      ? [...currentCaps, cap]
      : currentCaps.filter((item) => item !== cap);
    setBusy(true);
    try {
      await invokeTyped(invoke, "update_plugin_capabilities", {
        pluginId: plugin.id,
        capabilities: nextCaps,
      });
      await refreshAll();
      onToast(
        adding
          ? `Added capability '${cap}'. Trust was automatically revoked and the plugin disabled until re-reviewed.`
          : `Revoked capability '${cap}' from '${plugin.name}'.`,
      );
    } catch (error) {
      onToast("Could not update plugin capabilities: " + errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function loadPluginExecutions(pluginId: string) {
    if (!runtimeReady) return;
    try {
      const rows = await invokeTyped(invoke, "list_plugin_executions", { pluginId });
      setPluginExecutions((current) => ({ ...current, [pluginId]: rows }));
    } catch (error) {
      onToast("Could not load plugin execution log: " + errorText(error));
    }
  }

  async function runDeclarativePluginAction(plugin: PluginManifestRecord) {
    if (!runtimeReady || busy || !runnerTargetRef.trim()) return;
    setBusy(true);
    try {
      const result = await invokeTyped(invoke, "execute_plugin_declarative_action", {
        input: {
          pluginId: plugin.id,
          observedHash: plugin.contentHash,
          actionKind: runnerActionKind,
          targetRef: runnerTargetRef.trim(),
        },
      });
      setRunnerTargetRef("");
      await loadPluginExecutions(plugin.id);
      onToast(`Declarative plugin action '${result.actionKind}' completed (${result.status}).`);
    } catch (error) {
      await loadPluginExecutions(plugin.id);
      onToast("Declarative plugin action blocked: " + errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function removePlugin(pluginId: string) {
    if (!runtimeReady || busy) return;
    setBusy(true);
    try {
      await invokeTyped(invoke, "remove_plugin_manifest", { pluginId });
      await refreshAll();
      onToast("Removed plugin manifest.");
    } catch (error) {
      onToast("Could not remove plugin manifest: " + errorText(error));
    } finally {
      setBusy(false);
    }
  }

  const toggleCap = (cap: string) => {
    setPluginCaps((current) =>
      current.includes(cap) ? current.filter((item) => item !== cap) : [...current, cap],
    );
  };

  return (
    <div className="remote-extensions-section">
      <section className="extension-form-card" aria-label="Remote Streamable HTTP MCP">
        <div className="extension-subsection-heading">
          <div>
            <h4><Globe size={15} /> Remote MCP (Streamable HTTP)</h4>
            <small>Origin-pinned HTTPS endpoints (explicit loopback allowed for local dev). Bearer tokens are stored only in OS Credential Manager.</small>
          </div>
          <button type="button" className="secondary-button" disabled={!runtimeReady || busy} onClick={() => void refreshAll()}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
        <div className="extension-form-grid">
          <label>Name<input value={mcpName} onChange={(e) => setMcpName(e.target.value)} placeholder="Internal Docs MCP" disabled={busy || !runtimeReady} /></label>
          <label>Endpoint URL<input value={mcpUrl} onChange={(e) => setMcpUrl(e.target.value)} placeholder="https://mcp.example.com/v1" disabled={busy || !runtimeReady} /></label>
          <label>Bearer token (optional, OS keyring only)<input type="password" value={mcpToken} onChange={(e) => setMcpToken(e.target.value)} placeholder="Stored securely in Credential Manager" disabled={busy || !runtimeReady} /></label>
          <label className="extension-checkbox-row"><input type="checkbox" checked={mcpAllowLoopback} onChange={(e) => setMcpAllowLoopback(e.target.checked)} disabled={busy || !runtimeReady} /> Allow loopback HTTP</label>
        </div>
        <div className="extension-form-actions">
          <button type="button" className="primary-button" disabled={busy || !runtimeReady || !mcpName.trim() || !mcpUrl.trim()} onClick={() => void saveRemoteEndpoint()}>
            Save remote endpoint
          </button>
        </div>
        {endpoints.length > 0 && (
          <div className="mcp-server-list">
            {endpoints.map((ep) => (
              <div className="mcp-server-card" key={ep.serverId}>
                <div>
                  <strong>{ep.name}</strong>
                  <small>{ep.endpointUrl} · pinned origin <code>{ep.allowedOrigin}</code></small>
                  <small>Credential: {ep.hasCredential ? "saved in OS keyring" : "none"} · {ep.trusted ? "trusted" : "untrusted"} · {ep.enabled ? "enabled" : "disabled"}</small>
                </div>
                <div className="extension-form-actions">
                  {!ep.trusted ? (
                    <button type="button" className="secondary-button" disabled={busy} onClick={() => void setRemoteTrust(ep.serverId, true, true)}>
                      <ShieldCheck size={14} /> Trust &amp; enable
                    </button>
                  ) : (
                    <button type="button" className="secondary-button" disabled={busy} onClick={() => void setRemoteTrust(ep.serverId, false, false)}>
                      <ShieldOff size={14} /> Revoke
                    </button>
                  )}
                  <button type="button" className="secondary-button" disabled={busy || !ep.trusted || !ep.enabled} onClick={() => void refreshRemoteCatalog(ep.serverId)}>
                    <RefreshCw size={14} /> Sync tools
                  </button>
                  <button type="button" className="secondary-button danger-outline" disabled={busy} onClick={() => void removeRemoteEndpoint(ep.serverId)}>
                    <Trash2 size={14} /> Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="extension-form-card" aria-label="Plugin manifest trust registry">
        <div className="extension-subsection-heading">
          <div>
            <h4><PackageCheck size={15} /> Plugin manifest registry (no native code execution)</h4>
            <small>Xyloraq separates the <strong>Skill Loader</strong> (Markdown guidance + unexecuted flat assets), this <strong>Plugin Manifest Registry</strong> (SHA-256 provenance, trust/revoke, capability grants), and a future sandboxed plugin runtime (not implemented in this release). Every plugin starts untrusted and disabled; adding capabilities or failing hash verification revokes trust automatically.</small>
          </div>
        </div>
        <div className="extension-form-grid">
          <label>Name<input value={pluginName} onChange={(e) => setPluginName(e.target.value)} placeholder="my-plugin" disabled={busy || !runtimeReady} /></label>
          <label>Version<input value={pluginVersion} onChange={(e) => setPluginVersion(e.target.value)} placeholder="1.0.0" disabled={busy || !runtimeReady} /></label>
          <label>Source kind
            <select value={pluginSourceKind} onChange={(e) => setPluginSourceKind(e.target.value as "local_manifest" | "remote_https")} disabled={busy || !runtimeReady}>
              <option value="local_manifest">Local manifest</option>
              <option value="remote_https">Remote HTTPS</option>
            </select>
          </label>
          <label>Source origin<input value={pluginOrigin} onChange={(e) => setPluginOrigin(e.target.value)} placeholder="https://plugins.example.com/pkg" disabled={busy || !runtimeReady} /></label>
          <label>SHA-256 digest (64 hex chars)<input value={pluginHash} onChange={(e) => setPluginHash(e.target.value)} placeholder="e3b0c442..." disabled={busy || !runtimeReady} /></label>
        </div>
        <div className="extension-form-actions">
          {["workspace_read", "browser_read", "mcp_tools", "skill_bundle"].map((cap) => (
            <label key={cap} className="extension-checkbox-row">
              <input type="checkbox" checked={pluginCaps.includes(cap)} onChange={() => toggleCap(cap)} disabled={busy || !runtimeReady} />
              <code>{cap}</code>
            </label>
          ))}
          <button type="button" className="primary-button" disabled={busy || !runtimeReady || !pluginName.trim() || !pluginOrigin.trim() || pluginHash.trim().length !== 64} onClick={() => void registerPlugin()}>
            Register plugin
          </button>
        </div>
        {plugins.length > 0 && (
          <div className="mcp-server-list">
            {plugins.map((plugin) => {
              let grantedCaps: string[] = [];
              try {
                const parsed = JSON.parse(plugin.capabilitiesJson);
                if (Array.isArray(parsed)) grantedCaps = parsed.filter((item): item is string => typeof item === "string");
              } catch {
                grantedCaps = [];
              }
              return (
              <div className="mcp-server-card" key={plugin.id} style={{ flexWrap: "wrap" }}>
                <div>
                  <strong>{plugin.name} v{plugin.version}</strong>
                  <small>{plugin.sourceKind} · {plugin.sourceOrigin}</small>
                  <small>SHA-256: <code>{plugin.contentHash.slice(0, 16)}…</code> · Status: {plugin.trusted ? "trusted" : "untrusted"} / {plugin.enabled ? "enabled" : "disabled"}</small>
                  <div className="extension-form-actions" style={{ marginTop: 6 }}>
                    {["workspace_read", "browser_read", "mcp_tools", "skill_bundle"].map((cap) => (
                      <label key={cap} className="extension-checkbox-row">
                        <input
                          type="checkbox"
                          checked={grantedCaps.includes(cap)}
                          disabled={busy || !runtimeReady}
                          onChange={() => void toggleExistingPluginCap(plugin, cap)}
                        />
                        <code>{cap}</code>
                      </label>
                    ))}
                  </div>
                </div>
                <div className="extension-form-actions">
                  {!plugin.trusted ? (
                    <button type="button" className="secondary-button" disabled={busy} onClick={() => void updatePluginTrust(plugin.id, true, true)}>
                      <ShieldCheck size={14} /> Trust &amp; enable
                    </button>
                  ) : (
                    <button type="button" className="secondary-button" disabled={busy} onClick={() => void updatePluginTrust(plugin.id, false, false)}>
                      <ShieldOff size={14} /> Revoke
                    </button>
                  )}
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={busy}
                    onClick={() => {
                      if (verifyingPluginId === plugin.id) {
                        setVerifyingPluginId(null);
                        setVerifyHashDraft("");
                      } else {
                        setVerifyingPluginId(plugin.id);
                        setVerifyHashDraft(plugin.contentHash);
                      }
                    }}
                  >
                    <ShieldCheck size={14} /> {verifyingPluginId === plugin.id ? "Close verify" : "Verify SHA-256"}
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={busy}
                    onClick={() => {
                      if (runnerPluginId === plugin.id) {
                        setRunnerPluginId(null);
                      } else {
                        setRunnerPluginId(plugin.id);
                        setRunnerTargetRef("");
                        void loadPluginExecutions(plugin.id);
                      }
                    }}
                  >
                    {runnerPluginId === plugin.id ? "Close actions" : "Run action"}
                  </button>
                  <button type="button" className="secondary-button danger-outline" disabled={busy} onClick={() => void removePlugin(plugin.id)}>
                    <Trash2 size={14} /> Remove
                  </button>
                </div>
                {runnerPluginId === plugin.id && (
                  <div className="extension-form-card" style={{ flexBasis: "100%", marginTop: 8 }}>
                    <small>Declarative capability-scoped action (no native code execution). Fails closed if untrusted, disabled, missing capability, or hash mismatches.</small>
                    <div className="extension-form-grid">
                      <label>
                        Action kind
                        <select value={runnerActionKind} onChange={(e) => setRunnerActionKind(e.target.value as "read_workspace_file" | "fetch_browser_snapshot" | "list_skill_assets")} disabled={busy}>
                          <option value="list_skill_assets">list_skill_assets (skill_bundle)</option>
                          <option value="read_workspace_file">read_workspace_file (workspace_read)</option>
                          <option value="fetch_browser_snapshot">fetch_browser_snapshot (browser_read)</option>
                        </select>
                      </label>
                      <label>
                        Target ({runnerActionKind === "read_workspace_file" ? "projectId:relative/path" : runnerActionKind === "fetch_browser_snapshot" ? "https://example.com" : "skillId"})
                        <input value={runnerTargetRef} onChange={(e) => setRunnerTargetRef(e.target.value)} placeholder={runnerActionKind === "read_workspace_file" ? "proj-id:README.md" : runnerActionKind === "fetch_browser_snapshot" ? "https://example.com" : "skill-id"} disabled={busy} />
                      </label>
                    </div>
                    <div className="extension-form-actions">
                      <button type="button" className="primary-button" disabled={busy || !runnerTargetRef.trim()} onClick={() => void runDeclarativePluginAction(plugin)}>
                        Execute declarative action
                      </button>
                    </div>
                    {(pluginExecutions[plugin.id]?.length ?? 0) > 0 && (
                      <ul className="automation-list">
                        {pluginExecutions[plugin.id].slice(0, 6).map((exec) => (
                          <li key={exec.id}>
                            <div>
                              <strong>{exec.actionKind} · {exec.status}</strong>
                              <small>{exec.targetRef} · {new Date(exec.executedAt).toLocaleString()}</small>
                              {exec.errorMessage && <small className="danger-text">{exec.errorMessage}</small>}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
                {verifyingPluginId === plugin.id && (
                  <div className="extension-form-grid" style={{ flexBasis: "100%", marginTop: 8 }}>
                    <label>
                      Observed SHA-256 hex digest (mismatch revokes trust &amp; disables)
                      <input
                        value={verifyHashDraft}
                        onChange={(event) => setVerifyHashDraft(event.target.value)}
                        placeholder="64-character hex SHA-256 digest"
                        disabled={busy}
                      />
                    </label>
                    <div className="extension-form-actions" style={{ alignSelf: "end" }}>
                      <button
                        type="button"
                        className="primary-button"
                        disabled={busy || verifyHashDraft.trim().length !== 64}
                        onClick={() => void submitPluginHashVerification(plugin.id)}
                      >
                        Verify digest
                      </button>
                    </div>
                  </div>
                )}
              </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
