import { useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import type { ProviderStatus } from "../lib/types";
import Tooltip from "./Tooltip";

type Feedback = { kind: "success" | "error" | "info"; message: string } | null;

interface ProviderAccountPanelProps {
  runtimeReady: boolean;
  status: ProviderStatus | null;
  modelCount: number;
  modelsLoading: boolean;
  modelCatalogError: string | null;
  onSave: (apiKey: string) => Promise<void>;
  onRefresh: () => Promise<void>;
  onRemove: () => Promise<void>;
}

export default function ProviderAccountPanel({
  runtimeReady,
  status,
  modelCount,
  modelsLoading,
  modelCatalogError,
  onSave,
  onRefresh,
  onRemove,
}: ProviderAccountPanelProps) {
  const [apiKey, setApiKey] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const configured = status?.openaiConfigured === true;
  const storeAvailable = status?.credentialStoreAvailable === true;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!apiKey.trim() || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await onSave(apiKey);
      setApiKey("");
      try {
        await onRefresh();
        setFeedback({ kind: "success", message: "API key saved securely. OpenAI connection verified and model catalog refreshed." });
      } catch (error) {
        setFeedback({
          kind: "info",
          message: "The key was saved securely. The model catalog error below explains why the connection test did not finish.",
        });
      }
    } catch (error) {
      setFeedback({ kind: "error", message: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await onRefresh();
      setFeedback({ kind: "success", message: "OpenAI connection verified and model catalog refreshed." });
    } catch (error) {
      setFeedback({ kind: "error", message: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await onRemove();
      setFeedback({ kind: "success", message: "The saved OpenAI API key was removed from the operating system credential store." });
    } catch (error) {
      setFeedback({ kind: "error", message: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="provider-config-card">
      <div className="provider-config-heading">
        <div className="provider-config-brand">
          <span className="provider-mark provider-openai">O</span>
          <div>
            <h3>OpenAI</h3>
            <p>Responses API · Live model catalog · Streaming</p>
          </div>
        </div>
        <span className={`status-chip ${modelCount > 0 ? "ready" : "pending"}`}>
          {modelCount > 0 ? <><CheckCircle2 size={13} /> Connected</> : modelsLoading ? "Checking" : configured ? "Key saved" : "Not connected"}
        </span>
      </div>

      {!runtimeReady ? (
        <div className="provider-inline-notice warning">
          <ShieldCheck size={16} />
          <span>API-key storage is available only inside the native Xyloraq desktop app. Browser preview cannot save credentials.</span>
        </div>
      ) : !status ? (
        <div className="provider-inline-notice warning">
          <LoaderCircle className="spin" size={16} />
          <span>Checking the operating system credential store...</span>
        </div>
      ) : status.credentialError ? (
        <div className="provider-inline-notice error">
          <ShieldCheck size={16} />
          <span>{status.credentialError} Xyloraq will not fall back to plaintext storage.</span>
        </div>
      ) : !storeAvailable ? (
        <div className="provider-inline-notice error">
          <ShieldCheck size={16} />
          <span>The operating system credential store is unavailable. Xyloraq will not fall back to plaintext storage.</span>
        </div>
      ) : (
        <form className="provider-key-form" onSubmit={submit}>
          <label htmlFor="openai-api-key">OpenAI API key</label>
          <div className="provider-key-input-wrap">
            <KeyRound size={16} />
            <input
              id="openai-api-key"
              type={visible ? "text" : "password"}
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              placeholder={configured ? "Enter a new key to replace the saved key" : "Paste your OpenAI API key"}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              disabled={busy}
            />
            <Tooltip label={visible ? "Hide API key" : "Show API key"}>
              <button type="button" onClick={() => setVisible((value) => !value)} aria-label={visible ? "Hide API key" : "Show API key"}>
                {visible ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </Tooltip>
          </div>
          <div className="provider-form-actions">
            <button className="primary-button" type="submit" disabled={!apiKey.trim() || busy}>
              {busy ? <LoaderCircle className="spin" size={15} /> : <KeyRound size={15} />}
              Save & test
            </button>
            {configured && (
              <>
                <button className="secondary-button" type="button" onClick={() => void refresh()} disabled={busy}>
                  <RefreshCw size={14} /> Refresh models
                </button>
                <button className="danger-quiet-button" type="button" onClick={() => void remove()} disabled={busy}>
                  <Trash2 size={14} /> Remove key
                </button>
              </>
            )}
          </div>
          <p className="provider-form-hint">The key is sent directly to the Rust backend and stored in the operating system credential manager. It is never written to the frontend bundle, SQLite or application logs.</p>
        </form>
      )}

      {modelCatalogError && (
        <div className="provider-feedback error" role="alert">
          Model catalog could not be loaded: {modelCatalogError}
        </div>
      )}

      {configured && (
        <div className="provider-account-meta">
          <span><CheckCircle2 size={14} /> Credential saved on this Windows user profile</span>
          <strong>{modelCount.toLocaleString()} models loaded</strong>
        </div>
      )}

      {feedback && <div className={`provider-feedback ${feedback.kind}`} role="status">{feedback.message}</div>}
    </section>
  );
}
