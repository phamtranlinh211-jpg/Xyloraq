import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Globe, ShieldAlert } from "lucide-react";
import { errorText } from "../lib/errorText";
import { invokeTyped, type BrowserNavigationRecord, type BrowserPageSnapshot } from "../lib/tauriCommands";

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
      })
      .catch(() => {
        setCapabilitiesNotice(null);
        setDetectedBrowser(null);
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

  return (
    <section className="agent-chat-browser" aria-label="Integrated browser">
      <div className="agent-chat-isolated-vm-heading">
        <strong><Globe size={15} /> Integrated browser · Read-only HTTP snapshot</strong>
        <span>{snapshot ? `${snapshot.origin} · HTTP ${snapshot.statusCode}` : detectedBrowser ? `Snapshot mode · ${detectedBrowser} detected` : "Snapshot mode"}</span>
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
      <div className="agent-chat-isolated-vm-actions">
        <button type="button" disabled={busy || !runtimeReady || !urlInput.trim()} onClick={() => void navigate()}>
          {busy ? "Loading…" : "Fetch page snapshot"}
        </button>
        {snapshot && (
          <button type="button" disabled={busy} onClick={() => void closeSession()}>
            Close session
          </button>
        )}
      </div>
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
