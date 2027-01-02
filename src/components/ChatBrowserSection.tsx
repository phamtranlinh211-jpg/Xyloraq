import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Globe, ShieldAlert } from "lucide-react";
import { errorText } from "../lib/errorText";
import {
  invokeTyped,
  type BrowserNavigationRecord,
  type BrowserPageSnapshot,
  type CdpInspectionResult,
  type CdpSessionInfo,
} from "../lib/tauriCommands";

interface ChatBrowserSectionProps {
  taskId: string | null;
  runtimeReady: boolean;
  onToast: (text: string) => void;
}

export default function ChatBrowserSection({ taskId, runtimeReady, onToast }: ChatBrowserSectionProps) {
  const [urlInput, setUrlInput] = useState("");
  const [allowLoopback, setAllowLoopback] = useState(false);
  const [busy, setBusy] = useState(false);
  const [snapshot, setSnapshot] = useState<BrowserPageSnapshot | null>(null);
  const [history, setHistory] = useState<BrowserNavigationRecord[]>([]);
  const [capabilitiesNotice, setCapabilitiesNotice] = useState<string | null>(null);
  const [detectedBrowser, setDetectedBrowser] = useState<string | null>(null);
  const [cdpReady, setCdpReady] = useState(false);
  const [cdpSession, setCdpSession] = useState<CdpSessionInfo | null>(null);
  const [cdpInspection, setCdpInspection] = useState<CdpInspectionResult | null>(null);
  const [cdpScreenshot, setCdpScreenshot] = useState<string | null>(null);
  const [cdpHeadless, setCdpHeadless] = useState(true);
  const [cdpPersistProfile, setCdpPersistProfile] = useState(false);
  const [cdpActionKind, setCdpActionKind] = useState<"click" | "fill" | "submit" | "eval_js">("click");
  const [cdpSelector, setCdpSelector] = useState("");
  const [cdpValue, setCdpValue] = useState("");
  const [pendingActionApproval, setPendingActionApproval] = useState<{
    approvalId: string;
    actionKind: "click" | "fill" | "submit" | "eval_js";
    selector: string;
    value: string;
  } | null>(null);
  const [cdpActionOutput, setCdpActionOutput] = useState<string | null>(null);

  async function refreshHistory(targetTaskId: string | null) {
    if (!runtimeReady) return;
    try {
      const rows = await invokeTyped(invoke, "browser_list_history", { taskId: targetTaskId });
      setHistory(rows);
    } catch {
      // History stays empty if unavailable.
    }
  }

  useEffect(() => {
    setSnapshot(null);
    void refreshHistory(taskId);
    if (!runtimeReady) return;
    void invokeTyped(invoke, "browser_get_capabilities", {})
      .then((caps) => {
        setCapabilitiesNotice(caps.notice);
        setDetectedBrowser(caps.detectedBrowser);
        setCdpReady(caps.interactiveAutomationReady);
      })
      .catch(() => {
        setCapabilitiesNotice(null);
        setDetectedBrowser(null);
        setCdpReady(false);
      });
  }, [taskId, runtimeReady]);

  async function navigate(targetUrl?: string) {
    const url = (targetUrl ?? urlInput).trim();
    if (!runtimeReady || !url || busy) return;
    setBusy(true);
    try {
      const next = await invokeTyped(invoke, "browser_navigate", {
        input: {
          taskId,
          sessionId: snapshot?.session.id ?? null,
          url,
          allowLoopback,
        },
      });
      setSnapshot(next);
      setUrlInput(next.finalUrl);
      await refreshHistory(taskId);
      onToast(`Loaded ${next.title} (${next.statusCode}). Content is marked untrusted data.`);
    } catch (error) {
      onToast("Browser navigation blocked: " + errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function closeSession() {
    if (!snapshot || busy) return;
    setBusy(true);
    try {
      await invokeTyped(invoke, "browser_close_session", { sessionId: snapshot.session.id });
      setSnapshot(null);
      onToast("Browser session closed.");
    } catch (error) {
      onToast("Could not close browser session: " + errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function startOrNavigateCdp() {
    const url = urlInput.trim();
    if (!runtimeReady || !cdpReady || !url || busy) return;
    setBusy(true);
    try {
      const info = cdpSession
        ? await invokeTyped(invoke, "browser_cdp_navigate", {
          sessionId: cdpSession.sessionId,
          url,
          allowLoopback,
        })
        : await invokeTyped(invoke, "browser_cdp_start_session", {
          input: { url, allowLoopback, headless: cdpHeadless, persistProfile: cdpPersistProfile },
        });
      setCdpSession(info);
      setUrlInput(info.currentUrl);
      const inspected = await invokeTyped(invoke, "browser_cdp_inspect", { sessionId: info.sessionId });
      setCdpInspection(inspected);
      onToast(`Isolated ${info.browserName} session loaded '${info.title}'. Downloads denied.`);
    } catch (error) {
      onToast("Isolated CDP browser error: " + errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function inspectCdp() {
    if (!cdpSession || busy) return;
    setBusy(true);
    try {
      setCdpInspection(await invokeTyped(invoke, "browser_cdp_inspect", { sessionId: cdpSession.sessionId }));
    } catch (error) {
      onToast("Could not inspect page DOM/logs: " + errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function captureCdpScreenshot() {
    if (!cdpSession || busy) return;
    setBusy(true);
    try {
      const shot = await invokeTyped(invoke, "browser_cdp_screenshot", { sessionId: cdpSession.sessionId });
      setCdpScreenshot(`data:${shot.mimeType};base64,${shot.base64Data}`);
    } catch (error) {
      onToast("Could not capture browser screenshot: " + errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function prepareCdpAction() {
    if (!cdpSession || busy) return;
    setBusy(true);
    try {
      const approvalId = await invokeTyped(invoke, "browser_cdp_prepare_action", {
        input: {
          sessionId: cdpSession.sessionId,
          actionKind: cdpActionKind,
          selector: cdpSelector.trim(),
          value: cdpValue,
        },
      });
      setPendingActionApproval({
        approvalId,
        actionKind: cdpActionKind,
        selector: cdpSelector.trim(),
        value: cdpValue,
      });
      onToast("Action prepared. Review and explicitly approve or deny it before execution.");
    } catch (error) {
      onToast("Could not prepare browser action: " + errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function decideAndRunCdpAction(approved: boolean) {
    if (!cdpSession || !pendingActionApproval || busy) return;
    const req = pendingActionApproval;
    setBusy(true);
    try {
      await invokeTyped(invoke, "browser_cdp_approve_action", { approvalId: req.approvalId, approved });
      if (!approved) {
        setPendingActionApproval(null);
        onToast("Browser action denied.");
        return;
      }
      const result = await invokeTyped(invoke, "browser_cdp_execute_action", {
        approvalId: req.approvalId,
        sessionId: cdpSession.sessionId,
        actionKind: req.actionKind,
        selector: req.selector,
        value: req.value,
      });
      setPendingActionApproval(null);
      setCdpActionOutput(`${result.actionKind}: ${result.outputJson}`);
      setCdpInspection(await invokeTyped(invoke, "browser_cdp_inspect", { sessionId: cdpSession.sessionId }));
      onToast(`Browser action '${result.actionKind}' executed.`);
    } catch (error) {
      setPendingActionApproval(null);
      onToast("Browser action failed: " + errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function closeCdpSession() {
    if (!cdpSession || busy) return;
    setBusy(true);
    try {
      await invokeTyped(invoke, "browser_cdp_close_session", { sessionId: cdpSession.sessionId });
      setCdpSession(null);
      setCdpInspection(null);
      setCdpScreenshot(null);
      setPendingActionApproval(null);
      setCdpActionOutput(null);
      onToast("Isolated CDP browser closed.");
    } catch (error) {
      onToast("Could not close isolated browser: " + errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="agent-chat-browser" aria-label="Integrated browser">
      <div className="agent-chat-isolated-vm-heading">
        <strong><Globe size={15} /> Integrated browser {cdpReady ? "· Snapshot & Isolated CDP" : "· Read-only HTTP snapshot"}</strong>
        <span>
          {cdpSession
            ? `CDP active · ${cdpSession.origin}`
            : snapshot
              ? `${snapshot.origin} · HTTP ${snapshot.statusCode}`
              : detectedBrowser
                ? `CDP ready · ${detectedBrowser}`
                : "Snapshot mode"}
        </span>
      </div>
      <p>Inspect HTTPS pages or explicit loopback local apps inside this conversation. Redirects, private/metadata IPs, and non-HTTP schemes fail closed.</p>
      {capabilitiesNotice && (
        <div className="agent-chat-browser-untrusted">
          <ShieldAlert size={14} />
          <small>{capabilitiesNotice}</small>
        </div>
      )}
      <label>
        URL
        <input
          value={urlInput}
          onChange={(event) => setUrlInput(event.target.value)}
          placeholder="https://example.com/docs or http://127.0.0.1:5173"
          disabled={busy || !runtimeReady}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void navigate();
            }
          }}
        />
      </label>
      <label className="agent-chat-vm-persistence">
        <input
          type="checkbox"
          checked={allowLoopback}
          onChange={(event) => setAllowLoopback(event.target.checked)}
          disabled={busy || !runtimeReady}
        />
        Allow loopback local app (<code>127.0.0.1</code> / <code>localhost</code>)
      </label>
      {cdpReady && !cdpSession && (
        <div className="agent-chat-isolated-vm-actions">
          <label className="agent-chat-vm-persistence">
            <input type="checkbox" checked={cdpHeadless} onChange={(e) => setCdpHeadless(e.target.checked)} disabled={busy} />
            Headless mode (uncheck for user-consented visible sign-in)
          </label>
          <label className="agent-chat-vm-persistence">
            <input type="checkbox" checked={cdpPersistProfile} onChange={(e) => setCdpPersistProfile(e.target.checked)} disabled={busy} />
            Keep isolated sign-in profile across sessions
          </label>
        </div>
      )}
      <div className="agent-chat-isolated-vm-actions">
        <button type="button" disabled={busy || !runtimeReady || !urlInput.trim()} onClick={() => void navigate()}>
          {busy ? "Loading…" : "Fetch page snapshot"}
        </button>
        {cdpReady && (
          <button type="button" disabled={busy || !runtimeReady || !urlInput.trim()} onClick={() => void startOrNavigateCdp()}>
            {cdpSession ? "Navigate isolated browser" : "Open isolated CDP browser"}
          </button>
        )}
        {cdpSession && (
          <>
            <button type="button" disabled={busy} onClick={() => void inspectCdp()}>Inspect DOM &amp; logs</button>
            <button type="button" disabled={busy} onClick={() => void captureCdpScreenshot()}>Screenshot</button>
            <button type="button" disabled={busy} onClick={() => void closeCdpSession()}>Close CDP browser</button>
          </>
        )}
        {snapshot && (
          <button type="button" disabled={busy} onClick={() => void closeSession()}>
            Close snapshot
          </button>
        )}
      </div>
      {cdpSession && (
        <div className="agent-chat-browser-snapshot" role="region" aria-label="Isolated CDP browser session">
          <div className="agent-chat-browser-untrusted">
            <ShieldAlert size={14} />
            <small>{cdpSession.securityNotice}</small>
          </div>
          <div className="extension-form-grid">
            <label>
              Action (requires single-use approval)
              <select value={cdpActionKind} onChange={(e) => setCdpActionKind(e.target.value as "click" | "fill" | "submit" | "eval_js")} disabled={busy}>
                <option value="click">Click element</option>
                <option value="fill">Fill input</option>
                <option value="submit">Submit form</option>
                <option value="eval_js">Evaluate JS</option>
              </select>
            </label>
            {cdpActionKind !== "eval_js" && (
              <label>CSS selector<input value={cdpSelector} onChange={(e) => setCdpSelector(e.target.value)} placeholder="#submit-btn" disabled={busy} /></label>
            )}
            {(cdpActionKind === "fill" || cdpActionKind === "eval_js") && (
              <label>{cdpActionKind === "fill" ? "Value" : "JavaScript expression"}<input value={cdpValue} onChange={(e) => setCdpValue(e.target.value)} placeholder={cdpActionKind === "fill" ? "hello" : "document.title"} disabled={busy} /></label>
            )}
          </div>
          <div className="agent-chat-isolated-vm-actions">
            <button type="button" disabled={busy || (cdpActionKind !== "eval_js" && !cdpSelector.trim()) || (cdpActionKind === "eval_js" && !cdpValue.trim())} onClick={() => void prepareCdpAction()}>
              Prepare action (approval required)
            </button>
          </div>
          {pendingActionApproval && (
            <div className="agent-chat-approval">
              <strong>Approve browser action: <code>{pendingActionApproval.actionKind}</code></strong>
              <small>Selector: <code>{pendingActionApproval.selector || "(none)"}</code> · Value: <code>{pendingActionApproval.value || "(empty)"}</code></small>
              <div>
                <button type="button" disabled={busy} onClick={() => void decideAndRunCdpAction(true)}>Approve &amp; execute once</button>
                <button type="button" disabled={busy} onClick={() => void decideAndRunCdpAction(false)}>Deny</button>
              </div>
            </div>
          )}
          {cdpActionOutput && <small>Last action output: <code>{cdpActionOutput}</code></small>}
          {cdpScreenshot && (
            <img src={cdpScreenshot} alt="Isolated CDP browser screenshot" style={{ width: "100%", maxHeight: 360, objectFit: "contain", borderRadius: 8, border: "1px solid var(--border)" }} />
          )}
          {cdpInspection && (
            <>
              <strong>{cdpInspection.title}</strong>
              <small>{cdpInspection.url} · {cdpInspection.elements.length} element(s) · {cdpInspection.consoleLogs.length} console · {cdpInspection.networkEvents.length} network</small>
              <pre>{cdpInspection.textExcerpt.slice(0, 8000) || "(no readable text)"}</pre>
              {cdpInspection.elements.length > 0 && (
                <details>
                  <summary>Interactive elements ({cdpInspection.elements.length})</summary>
                  <ul>
                    {cdpInspection.elements.map((el, idx) => (
                      <li key={`${el.selector}:${idx}`}>
                        <button type="button" onClick={() => setCdpSelector(el.selector)}>Use <code>{el.selector}</code></button>
                        <small>{el.tag} ({el.roleOrType}) · {el.text}</small>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {cdpInspection.consoleLogs.length > 0 && (
                <details>
                  <summary>Console logs ({cdpInspection.consoleLogs.length})</summary>
                  <pre>{cdpInspection.consoleLogs.join("\n")}</pre>
                </details>
              )}
              {cdpInspection.networkEvents.length > 0 && (
                <details>
                  <summary>Network responses ({cdpInspection.networkEvents.length})</summary>
                  <pre>{cdpInspection.networkEvents.join("\n")}</pre>
                </details>
              )}
            </>
          )}
        </div>
      )}
      {snapshot && (
        <div className="agent-chat-browser-snapshot" role="region" aria-label="Browser page snapshot">
          <div className="agent-chat-browser-untrusted">
            <ShieldAlert size={14} />
            <small>{snapshot.securityNotice}</small>
          </div>
          <strong>{snapshot.title}</strong>
          <small>
            {snapshot.finalUrl} · {snapshot.contentType} · {snapshot.contentBytes.toLocaleString()} bytes · SHA-256 {snapshot.contentHash.slice(0, 12)}
          </small>
          <pre>{snapshot.textExcerpt.slice(0, 12000) || "(no readable text extracted)"}</pre>
          {snapshot.links.length > 0 && (
            <details>
              <summary>Links ({snapshot.links.length})</summary>
              <ul>
                {snapshot.links.map((link, index) => (
                  <li key={`${link.href}:${index}`}>
                    <button type="button" disabled={busy} onClick={() => void navigate(link.href)}>
                      {link.text}
                    </button>
                    <small>{link.href}</small>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {snapshot.controls.length > 0 && (
            <details>
              <summary>Interactive controls detected ({snapshot.controls.length})</summary>
              <ul>
                {snapshot.controls.map((control, index) => (
                  <li key={`${control.tag}:${index}`}>
                    <code>{control.tag}</code> · {control.roleOrType}{control.label ? ` · ${control.label}` : ""}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
      {history.length > 0 && (
        <details>
          <summary>Navigation audit ({history.length})</summary>
          <ul>
            {history.slice(0, 12).map((item) => (
              <li key={item.id}>
                <code>{item.statusCode ?? "—"}</code> · {item.url}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
