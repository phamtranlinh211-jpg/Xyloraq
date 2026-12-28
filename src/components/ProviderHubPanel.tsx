import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  Star,
  Trash2,
} from "lucide-react";
import PageStateNotice from "./PageStateNotice";
import type { AiModel, ProviderAccount, SaveProviderAccountInput } from "../lib/types";

type Feedback = { kind: "success" | "error" | "info"; message: string } | null;

const PROVIDER_OPTIONS = [
  { id: "openai", name: "OpenAI", mark: "O", description: "Responses API and GPT models" },
  { id: "gemini", name: "Google Gemini", mark: "G", description: "Gemini GenerateContent text chat" },
  { id: "anthropic", name: "Anthropic Claude", mark: "A", description: "Claude Messages text chat" },
  { id: "groq", name: "Groq", mark: "G", description: "OpenAI-compatible hosted inference" },
  { id: "openrouter", name: "OpenRouter", mark: "R", description: "Multi-provider model catalog and routing" },
  { id: "custom", name: "Custom endpoint", mark: "+", description: "Custom OpenAI-compatible API endpoint" },
] as const;

interface ProviderHubPanelProps {
  runtimeReady: boolean;
  focusSetupRequested: boolean;
  onFocusSetupRequestHandled: () => void;
  accounts: ProviderAccount[];
  accountsLoading: boolean;
  accountsError: string | null;
  onRetryAccounts: () => void;
  models: AiModel[];
  loadingByAccount: Record<string, boolean>;
  errorsByAccount: Record<string, string>;
  onSave: (input: SaveProviderAccountInput) => Promise<ProviderAccount>;
  onRefresh: (account: ProviderAccount) => Promise<number>;
  onRemove: (account: ProviderAccount) => Promise<void>;
  onSetDefault: (account: ProviderAccount) => Promise<void>;
}

export default function ProviderHubPanel({
  runtimeReady,
  focusSetupRequested,
  onFocusSetupRequestHandled,
  accounts,
  accountsLoading,
  accountsError,
  onRetryAccounts,
  models,
  loadingByAccount,
  errorsByAccount,
  onSave,
  onRefresh,
  onRemove,
  onSetDefault,
}: ProviderHubPanelProps) {
  const [provider, setProvider] = useState<string>("openai");
  const [existingAccountId, setExistingAccountId] = useState<string>("");
  const [label, setLabel] = useState("OpenAI default");
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState("https://example.com/v1");
  const [makeDefault, setMakeDefault] = useState(true);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const providerSelectRef = useRef<HTMLSelectElement | null>(null);

  useEffect(() => {
    if (!focusSetupRequested) return;
    onFocusSetupRequestHandled();
    if (runtimeReady) providerSelectRef.current?.focus();
  }, [focusSetupRequested, onFocusSetupRequestHandled, runtimeReady]);

  const providerAccounts = useMemo(() => accounts.filter((account) => account.provider === provider), [accounts, provider]);
  const selectedExisting = providerAccounts.find((account) => account.id === existingAccountId) ?? null;
  const providerInfo = PROVIDER_OPTIONS.find((item) => item.id === provider) ?? PROVIDER_OPTIONS[0];

  function changeProvider(nextProvider: string) {
    setProvider(nextProvider);
    setExistingAccountId("");
    setApiKey("");
    setVisible(false);
    setLabel(`${PROVIDER_OPTIONS.find((item) => item.id === nextProvider)?.name ?? nextProvider} account`);
    setMakeDefault(accounts.filter((account) => account.provider === nextProvider && account.credentialConfigured).length === 0);
    setFeedback(null);
  }

  function changeExistingAccount(id: string) {
    setExistingAccountId(id);
    const account = providerAccounts.find((item) => item.id === id);
    if (account) {
      setLabel(account.label);
      setBaseUrl(account.baseUrl);
      setMakeDefault(account.isDefault);
    } else {
      setLabel(`${providerInfo.name} account`);
      setBaseUrl("https://example.com/v1");
      setMakeDefault(providerAccounts.filter((account) => account.credentialConfigured).length === 0);
    }
    setApiKey("");
    setFeedback(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !apiKey.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const payload: SaveProviderAccountInput = {
        id: existingAccountId || null,
        provider,
        label: label.trim(),
        apiKey,
        baseUrl: provider === "custom" ? baseUrl.trim() : null,
        isDefault: makeDefault,
      };
      const saved = await onSave(payload);
      setApiKey("");
      setExistingAccountId(saved.id);
      setFeedback({ kind: "success", message: `${saved.label} was saved to the operating-system credential store. Refresh its catalog to verify access or replace the key later.` });
    } catch (error) {
      setFeedback({ kind: "error", message: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(false);
    }
  }

  async function refresh(account: ProviderAccount) {
    setActionBusy(`refresh:${account.id}`);
    try {
      const count = await onRefresh(account);
      setFeedback({ kind: "success", message: `${account.label}: loaded ${count.toLocaleString()} models.` });
    } catch (error) {
      setFeedback({ kind: "error", message: error instanceof Error ? error.message : String(error) });
    } finally {
      setActionBusy(null);
    }
  }

  async function remove(account: ProviderAccount) {
    if (!window.confirm(`Remove ${account.label} and delete its saved API key from Windows Credential Manager?`)) return;
    setActionBusy(`remove:${account.id}`);
    try {
      await onRemove(account);
      if (existingAccountId === account.id) {
        setExistingAccountId("");
        setApiKey("");
      }
      setFeedback({ kind: "success", message: `${account.label} was removed.` });
    } catch (error) {
      setFeedback({ kind: "error", message: error instanceof Error ? error.message : String(error) });
    } finally {
      setActionBusy(null);
    }
  }

  async function setDefault(account: ProviderAccount) {
    setActionBusy(`default:${account.id}`);
    try {
      await onSetDefault(account);
      setFeedback({ kind: "success", message: `${account.label} is now the default ${account.provider} account.` });
    } catch (error) {
      setFeedback({ kind: "error", message: error instanceof Error ? error.message : String(error) });
    } finally {
      setActionBusy(null);
    }
  }

  return (
    <div className="provider-hub">
      {!runtimeReady ? (
        <div className="provider-inline-notice warning"><ShieldCheck size={16} /><span>Provider credentials require the native Xyloraq desktop app. Browser preview cannot save API keys.</span></div>
      ) : (
        <section className="provider-config-card">
          <div className="provider-config-heading">
            <div className="provider-config-brand">
              <span className={`provider-mark provider-${provider}`}>{providerInfo.mark}</span>
              <div><h3>Connect a provider account</h3><p>Keys are stored by Rust in the Windows credential store.</p></div>
            </div>
            <span className="status-chip ready"><ShieldCheck size={13} /> Local credentials</span>
          </div>
          <form className="provider-key-form provider-hub-form" onSubmit={submit}>
            <div className="provider-form-grid">
              <div className="provider-field">
                <label htmlFor="provider-select">Provider</label>
                <select ref={providerSelectRef} id="provider-select" value={provider} onChange={(event) => changeProvider(event.target.value)} disabled={busy}>
                  {PROVIDER_OPTIONS.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </div>
              <div className="provider-field">
                <label htmlFor="provider-account-select">Account entry</label>
                <select id="provider-account-select" value={existingAccountId} onChange={(event) => changeExistingAccount(event.target.value)} disabled={busy}>
                  <option value="">Add a new account</option>
                  {providerAccounts.map((account) => <option key={account.id} value={account.id}>{account.label}{account.isDefault ? " (default)" : ""}</option>)}
                </select>
              </div>
              <div className="provider-field">
                <label htmlFor="provider-account-label">Account name</label>
                <input id="provider-account-label" value={label} maxLength={80} onChange={(event) => setLabel(event.target.value)} placeholder="Personal / Work / Backup" disabled={busy} />
              </div>
              {provider === "custom" && (
                <div className="provider-field">
                  <label htmlFor="provider-base-url">API base URL</label>
                  <input id="provider-base-url" value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} placeholder="https://host.example/v1" spellCheck={false} disabled={busy} />
                </div>
              )}
            </div>
            <div className="provider-field provider-secret-field">
              <label htmlFor="provider-api-key">API key {selectedExisting?.credentialConfigured ? "(enter a new key to replace)" : ""}</label>
              <div className="provider-key-input-wrap">
                <KeyRound size={16} />
                <input id="provider-api-key" type={visible ? "text" : "password"} value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder="Paste provider API key" autoComplete="off" autoCapitalize="none" spellCheck={false} disabled={busy} />
                <button type="button" onClick={() => setVisible((value) => !value)} aria-label={visible ? "Hide API key" : "Show API key"}>{visible ? <EyeOff size={16} /> : <Eye size={16} />}</button>
              </div>
            </div>
            <label className="provider-default-check"><input type="checkbox" checked={makeDefault} onChange={(event) => setMakeDefault(event.target.checked)} disabled={busy} /> Set as default account for this provider</label>
            <div className="provider-form-actions">
              <button className="primary-button" type="submit" disabled={busy || !apiKey.trim() || !label.trim()}>{busy ? <LoaderCircle className="spin" size={15} /> : <Plus size={15} />} {existingAccountId ? "Replace key & save" : "Add provider account"}</button>
              {selectedExisting?.credentialConfigured && <button type="button" className="secondary-button" onClick={() => void refresh(selectedExisting)} disabled={busy || actionBusy !== null}><RefreshCw size={14} /> Test & refresh</button>}
            </div>
            {provider === "custom" && <p className="provider-form-hint">Use an OpenAI-compatible `/v1` endpoint. HTTPS is required; HTTP is accepted only for localhost services such as a local model server.</p>}
          </form>
        </section>
      )}

      <div className="section-subheading"><div><h2>Connected accounts</h2><p>{!runtimeReady ? "Available in the native desktop app." : accountsLoading ? "Loading the saved account list…" : accountsError ? "The account list needs attention." : `${accounts.length} saved account${accounts.length === 1 ? "" : "s"} · ${models.length.toLocaleString()} catalog models loaded`}</p></div></div>
      {runtimeReady && accountsLoading && <PageStateNotice kind="loading" title={accounts.length ? "Refreshing provider accounts" : "Loading provider accounts"} description={accounts.length ? "The last successfully loaded account list remains visible while it refreshes." : "Reading saved account metadata from the local desktop runtime."} />}
      {runtimeReady && accountsError && <PageStateNotice kind="error" title="Provider accounts could not be loaded" description={accountsError} onRetry={onRetryAccounts} retryLabel="Retry loading" />}
      {runtimeReady && !accountsLoading && !accountsError && accounts.length === 0 && (
        <div className="provider-empty-state"><KeyRound size={18} /><strong>No provider accounts yet</strong><span>Add an API account above to load models.</span></div>
      )}
      {runtimeReady && accounts.length > 0 && (
        <div className="provider-account-list">
          {accounts.map((account) => {
            const info = PROVIDER_OPTIONS.find((item) => item.id === account.provider);
            const modelCount = models.filter((model) => model.accountId === account.id).length;
            const loading = loadingByAccount[account.id] === true;
            const error = errorsByAccount[account.id];
            const busyAction = actionBusy?.endsWith(account.id) ? actionBusy.split(":")[0] : null;
            return (
              <article key={account.id} className="provider-account-row">
                <div className="provider-account-row-main">
                  <span className={`provider-mark provider-${account.provider}`}>{info?.mark ?? "+"}</span>
                  <div className="provider-account-row-copy">
                    <strong>{account.label}</strong>
                    <span>{info?.name ?? account.provider} · {account.credentialConfigured ? "Credential saved" : "Credential missing"} · {modelCount.toLocaleString()} models</span>
                  </div>
                  {account.isDefault && <span className="provider-default-badge"><Star size={11} fill="currentColor" /> Default</span>}
                </div>
                <div className="provider-account-row-actions">
                  <button type="button" className="secondary-button" onClick={() => void refresh(account)} disabled={!account.credentialConfigured || loading || actionBusy !== null}>
                    {loading || busyAction === "refresh" ? <LoaderCircle className="spin" size={13} /> : <RefreshCw size={13} />} Refresh
                  </button>
                  {!account.isDefault && <button type="button" className="secondary-button" onClick={() => void setDefault(account)} disabled={!account.credentialConfigured || actionBusy !== null} title={account.credentialConfigured ? "Make this the default account" : "Save an API key before selecting this account as default"}><Star size={13} /> Default</button>}
                  <button type="button" className="danger-quiet-button" onClick={() => void remove(account)} disabled={actionBusy !== null}><Trash2 size={13} /> Remove</button>
                </div>
                {error && <div className="provider-feedback error" role="alert">{error}</div>}
              </article>
            );
          })}
        </div>
      )}

      {feedback && <div className={`provider-feedback ${feedback.kind}`} role="status">{feedback.message}</div>}
      <div className="info-banner provider-hub-security"><ShieldCheck size={17} /><div><strong>Credential isolation.</strong><span>API keys are never returned to the UI after saving and are not stored in SQLite. Provider catalog metadata is cached only in application memory in this milestone.</span></div></div>
    </div>
  );
}
