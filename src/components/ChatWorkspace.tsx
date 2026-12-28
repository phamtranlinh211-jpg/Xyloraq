import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  ArrowUp,
  ArrowDown,
  Copy,
  RefreshCw,
  FileText,
  Bot,
  LoaderCircle,
  Square,
  ChevronDown,
  Code2,
  Layers,
  Plus,
  ShieldCheck,
  Sparkles,
  Terminal,
  Workflow,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { starterPrompts } from "../lib/data";
import type { AiModel, ChatMessage, Page, WorkMode } from "../lib/types";

interface ChatWorkspaceProps {
  messages: ChatMessage[];
  conversationTitle: string;
  projectName: string | null;
  mode: WorkMode;
  onModeChange: (mode: WorkMode) => void;
  onSend: (message: string, model: string) => void;
  onRetry: (assistantMessage: ChatMessage, userMessage: ChatMessage) => void;
  libraryItemCount: number;
  onImportLibraryFiles: () => Promise<void>;
  onNavigate: (page: Page) => void;
  onToast: (message: string) => void;
  runtimeReady: boolean;
  models: AiModel[];
  selectedModel: string;
  onModelChange: (model: string) => void;
  isStreaming: boolean;
  onStop: () => void;
}

const promptIcons: Record<string, LucideIcon> = {
  code: Code2,
  terminal: Terminal,
  layers: Layers,
  workflow: Workflow,
};

const modes: { name: WorkMode; description: string; available: boolean; actionPage?: Page }[] = [
  { name: "Ask", description: "Send a normal model conversation", available: true },
  { name: "Plan", description: "Create a persistent task and generate a reviewable plan in Tasks", available: false, actionPage: "tasks" },
  { name: "Agent", description: "Run a bounded, approval-gated Agent task in Tasks", available: false, actionPage: "tasks" },
  { name: "Goal", description: "Goal orchestration is not available in this release", available: false },
];

export default function ChatWorkspace({
  messages,
  conversationTitle,
  projectName,
  mode,
  onModeChange,
  onSend,
  onRetry,
  libraryItemCount,
  onImportLibraryFiles,
  onNavigate,
  onToast,
  runtimeReady,
  models,
  selectedModel,
  onModelChange,
  isStreaming,
  onStop,
}: ChatWorkspaceProps) {
  const [draft, setDraft] = useState("");
  const [libraryImportBusy, setLibraryImportBusy] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [modelSearch, setModelSearch] = useState("");
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [showScrollToLatest, setShowScrollToLatest] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const shouldAutoScrollRef = useRef(true);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const modelSelectorRef = useRef<HTMLButtonElement>(null);
  const modeSelectorRef = useRef<HTMLButtonElement>(null);
  const modelMenuRef = useRef<HTMLDivElement>(null);
  const modeMenuRef = useRef<HTMLDivElement>(null);
  const modelSearchRef = useRef<HTMLInputElement>(null);
  const hasMessages = messages.length > 0;
  const filteredModels = models.filter((model) =>
    [model.id, model.name, model.providerName, model.accountLabel].some((value) => value.toLowerCase().includes(modelSearch.toLowerCase())),
  );
  const selectedModelInfo = models.find((model) => model.key === selectedModel) ?? null;

  useEffect(() => {
    if (!modelMenuOpen) return;
    const search = modelSearchRef.current;
    if (search) {
      search.focus();
      return;
    }
    modelMenuRef.current?.querySelector<HTMLButtonElement>("button:not([disabled])")?.focus();
  }, [modelMenuOpen]);

  useEffect(() => {
    if (!modeMenuOpen) return;
    modeMenuRef.current?.querySelector<HTMLButtonElement>("button:not([disabled])")?.focus();
  }, [modeMenuOpen]);

  useEffect(() => {
    if (!modelMenuOpen && !modeMenuOpen) return;

    function dismissPopoverOnOutsidePointer(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;

      if (modelMenuOpen && !modelMenuRef.current?.contains(target) && !modelSelectorRef.current?.contains(target)) {
        setModelMenuOpen(false);
      }
      if (modeMenuOpen && !modeMenuRef.current?.contains(target) && !modeSelectorRef.current?.contains(target)) {
        setModeMenuOpen(false);
      }
    }

    document.addEventListener("pointerdown", dismissPopoverOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", dismissPopoverOnOutsidePointer);
  }, [modelMenuOpen, modeMenuOpen]);

  useEffect(() => {
    const container = chatScrollRef.current;
    if (!container) return;

    if (!hasMessages) {
      container.scrollTo({ top: 0, behavior: "auto" });
      shouldAutoScrollRef.current = true;
      setShowScrollToLatest(false);
      return;
    }

    if (!shouldAutoScrollRef.current) {
      setShowScrollToLatest(true);
      return;
    }

    // Streaming updates arrive frequently. Instant follow avoids repeatedly
    // restarting a smooth animation and preserves the user's scroll intent.
    container.scrollTo({ top: container.scrollHeight, behavior: "auto" });
    setShowScrollToLatest(false);
  }, [messages, hasMessages]);

  function scrollToLatest() {
    const container = chatScrollRef.current;
    if (!container) return;
    shouldAutoScrollRef.current = true;
    setShowScrollToLatest(false);
    container.scrollTo({ top: container.scrollHeight, behavior: "auto" });
  }

  async function importLibraryReferences() {
    if (libraryImportBusy) return;
    setLibraryImportBusy(true);
    try {
      await onImportLibraryFiles();
    } catch (error) {
      onToast(error instanceof Error ? error.message : String(error));
    } finally {
      setLibraryImportBusy(false);
    }
  }

  async function copyMessage(content: string) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard access is unavailable.");
      await navigator.clipboard.writeText(content);
      onToast("Message copied to clipboard.");
    } catch {
      onToast("Could not access the clipboard. Select the message text and copy it manually.");
    }
  }

  function submit(event?: FormEvent) {
    event?.preventDefault();
    const value = draft.trim();
    if (!value || isStreaming) return;
    if (!selectedModel) {
      onToast("Choose an available model first. Connect a provider account or refresh its catalog in Accounts.");
      return;
    }
    onSend(value, selectedModel);
    setDraft("");
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  }

  function choosePrompt(prompt: string) {
    setDraft(prompt);
    textareaRef.current?.focus();
  }

  return (
    <div className="chat-workspace">
      <div className="chat-context-bar">
        <div className="context-left">
          <span className="context-icon"><Sparkles size={14} /></span>
          <span className="context-title">{conversationTitle}</span>
          <span className="context-divider">/</span>
          <span className="context-muted">{projectName ? `Project · ${projectName}` : "Personal workspace"}</span>
        </div>
        <div className="context-right">
          <span className={`local-status ${runtimeReady ? "runtime-ready" : ""}`} title={runtimeReady ? "Rust desktop runtime connected" : "Browser preview or native runtime not detected"}><span /> {runtimeReady ? "Desktop runtime" : "Local preview"}</span>
        </div>
      </div>

      <div
        ref={chatScrollRef}
        className={`chat-scroll ${hasMessages ? "chat-scroll-with-messages" : ""}`}
        onScroll={(event) => {
          const container = event.currentTarget;
          const distanceFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight;
          const isAwayFromLatest = distanceFromBottom > 64;
          shouldAutoScrollRef.current = !isAwayFromLatest;
          setShowScrollToLatest((visible) => visible === isAwayFromLatest ? visible : isAwayFromLatest);
        }}
      >
        {!hasMessages ? (
          <div className="welcome-state">
            <div className="welcome-emblem">
              <div className="welcome-emblem-inner"><Sparkles size={27} strokeWidth={1.55} /></div>
              <span className="emblem-orbit orbit-one" />
              <span className="emblem-orbit orbit-two" />
            </div>
            <div className="welcome-copy">
              <span className="eyebrow">YOUR AI WORKSPACE</span>
              <h1>What are we working on?</h1>
              <p>Bring an idea, a question, or a project. Xyloraq gives you one workspace to think and build.</p>
            </div>

            <div className="starter-grid">
              {starterPrompts.map((item) => {
                const Icon = promptIcons[item.icon];
                return (
                  <button key={item.title} className="starter-card" type="button" onClick={() => choosePrompt(item.prompt)}>
                    <span className="starter-card-icon"><Icon size={17} /></span>
                    <span className="starter-card-copy">
                      <strong>{item.title}</strong>
                      <small>{item.description}</small>
                    </span>
                    <span className="starter-arrow">↗</span>
                  </button>
                );
              })}
            </div>

            <div className="connection-notice">
              <span className="notice-icon"><ShieldCheck size={16} /></span>
              <span>
                <strong>Local-first by design.</strong>{" "}
                {models.length > 0
                  ? `${models.length.toLocaleString()} models across connected providers are available. Select one below to start a real AI session.`
                  : "No provider is connected yet. Add an API account to start a real AI session."}
              </span>
              <button type="button" onClick={() => onNavigate("accounts")}>{models.length > 0 ? "Manage accounts" : "Set up"} <span>→</span></button>
            </div>
          </div>
        ) : (
          <div className="message-list">
            {messages.map((message, index) => {
              const previousMessage = index > 0 ? messages[index - 1] : undefined;
              const canRetry = index === messages.length - 1
                && (message.status === "error" || message.status === "cancelled");
              const canCopy = Boolean(message.content.trim()) && message.status !== "streaming";
              return (
                <article key={message.id} className={`message-row ${message.role}`}>
                  <div className={`message-avatar ${message.role}`}>
                    {message.role === "user" ? "B" : <Sparkles size={15} />}
                  </div>
                  <div className="message-body">
                    <div className="message-author">{message.role === "user" ? "You" : "Xyloraq"}{message.status === "streaming" && <span className="message-streaming-label"><LoaderCircle size={11} /> Generating</span>}</div>
                    <div className={`message-text ${message.status === "error" ? "message-error" : ""}`}>{message.content || (message.status === "streaming" ? "Thinking..." : "")}</div>
                    {message.status === "cancelled" && <div className="message-status-note">Response stopped by you. Partial output is preserved.</div>}
                    {message.status === "error" && <div className="message-status-note error">{message.errorMessage || "The response did not complete successfully."}</div>}
                    {(canCopy || (message.role === "assistant" && canRetry && previousMessage?.role === "user")) && (
                      <div className="message-actions">
                        {canCopy && (
                          <button type="button" className="message-action-button" aria-label="Copy message" title="Copy message" onClick={() => void copyMessage(message.content)}>
                            <Copy size={13} /> Copy
                          </button>
                        )}
                        {message.role === "assistant" && canRetry && previousMessage?.role === "user" && (
                          <button type="button" className="message-action-button" aria-label="Retry response" title="Retry the latest response" onClick={() => onRetry(message, previousMessage)}>
                            <RefreshCw size={13} /> Retry
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
        {hasMessages && showScrollToLatest && (
          <button type="button" className="chat-jump-to-latest" onClick={scrollToLatest}>
            <ArrowDown size={14} /> Jump to latest
          </button>
        )}
      </div>

      <div className="composer-zone">
        <form className="composer" onSubmit={submit}>
          <textarea
            ref={textareaRef}
            value={draft}
            rows={1}
            placeholder="Message Xyloraq..."
            aria-label="Message Xyloraq"
            onChange={(event) => {
              setDraft(event.target.value);
            }}
            onKeyDown={handleKeyDown}
          />
          <div className="composer-toolbar">
            <div className="composer-tools-left">
              <button
                type="button"
                className="composer-icon-button"
                aria-label="Add local files to Library"
                title="Choose files to add to the local Library. File contents are not attached to this message or sent to a model."
                onClick={() => void importLibraryReferences()}
                disabled={libraryImportBusy}
                aria-busy={libraryImportBusy}
              >
                {libraryImportBusy ? <LoaderCircle size={16} /> : <Plus size={18} />}
              </button>
              <span className="toolbar-divider" />

              <div className="popover-anchor">
                <button
                  ref={modelSelectorRef}
                  type="button"
                  className={`selector-button ${modelMenuOpen ? "selector-open" : ""}`}
                  aria-expanded={modelMenuOpen}
                  aria-controls="xyloraq-model-menu"
                  onClick={() => { setModelMenuOpen(!modelMenuOpen); setModelSearch(""); setModeMenuOpen(false); }}
                >
                  <span className="model-symbol"><Sparkles size={13} /></span>
                  <span>{selectedModelInfo?.name ?? "Select model"}</span>
                  <ChevronDown size={13} />
                </button>
                {modelMenuOpen && (
                  <div
                    ref={modelMenuRef}
                    id="xyloraq-model-menu"
                    className="popover-menu model-menu"
                    onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
                      if (event.key === "Escape") {
                        event.preventDefault();
                        setModelMenuOpen(false);
                        modelSelectorRef.current?.focus();
                      }
                    }}
                  >
                    <div className="popover-heading">Choose a model</div>
                    <button type="button" className="popover-option disabled-option" disabled>
                      <span className="option-icon auto-icon"><Sparkles size={15} /></span>
                      <span><strong>Auto</strong><small>Automatic model routing is not enabled yet. Choose a specific connected model for this request.</small></span>
                      <span className="planned-tag">Preview only</span>
                    </button>
                    <div className="model-list-heading">CONNECTED MODELS · {models.length.toLocaleString()}</div>
                    {models.length > 0 && <input ref={modelSearchRef} className="model-search-input" value={modelSearch} onChange={(event) => setModelSearch(event.target.value)} placeholder="Filter model, provider or account..." aria-label="Filter connected models" />}
                    <div className="model-list-scroll">
                      {filteredModels.length ? filteredModels.slice(0, 250).map((model) => (
                        <button key={model.key} type="button" className={`popover-option model-option ${selectedModel === model.key ? "selected" : ""}`} onClick={() => { onModelChange(model.key); setModelMenuOpen(false); modelSelectorRef.current?.focus(); }}>
                          <span className={`option-icon provider-model-mark provider-${model.provider}`}><Bot size={15} /></span>
                          <span><strong>{model.name || model.id}</strong><small>{model.providerName} · {model.accountLabel}{model.contextLength ? ` · ${model.contextLength.toLocaleString()} context` : ""}</small></span>
                          {selectedModel === model.key && <span className="option-check">✓</span>}
                        </button>
                      )) : (
                        <div className="popover-empty">
                          <Bot size={18} />
                          <span>{models.length ? "No matching models." : "No models loaded yet."}</span>
                          <small>{models.length ? "Try another search term." : "Connect an account and refresh its model catalog in Accounts."}</small>
                        </div>
                      )}
                    </div>
                    <button type="button" className="popover-footer-action" onClick={() => { setModelMenuOpen(false); onNavigate("accounts"); }}>Manage providers <span>→</span></button>
                  </div>
                )}
              </div>

              <div className="popover-anchor">
                <button
                  ref={modeSelectorRef}
                  type="button"
                  className={`selector-button mode-selector ${modeMenuOpen ? "selector-open" : ""}`}
                  aria-expanded={modeMenuOpen}
                  aria-controls="xyloraq-mode-menu"
                  onClick={() => { setModeMenuOpen(!modeMenuOpen); setModelMenuOpen(false); }}
                >
                  <span className="mode-indicator" />
                  <span>{mode}</span>
                  <ChevronDown size={13} />
                </button>
                {modeMenuOpen && (
                  <div
                    ref={modeMenuRef}
                    id="xyloraq-mode-menu"
                    className="popover-menu mode-menu"
                    onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
                      if (event.key === "Escape") {
                        event.preventDefault();
                        setModeMenuOpen(false);
                        modeSelectorRef.current?.focus();
                      }
                    }}
                  >
                    <div className="popover-heading">Work mode</div>
                    {modes.map((item) => (
                      <button
                        key={item.name}
                        type="button"
                        disabled={!item.available && !item.actionPage}
                        className={`popover-option ${mode === item.name ? "selected" : ""} ${!item.available && !item.actionPage ? "disabled-option" : ""} ${item.actionPage ? "navigation-option" : ""}`}
                        onClick={() => {
                          if (item.actionPage) {
                            onNavigate(item.actionPage);
                            setModeMenuOpen(false);
                            return;
                          }
                          if (item.available) onModeChange(item.name);
                          setModeMenuOpen(false);
                          modeSelectorRef.current?.focus();
                        }}
                      >
                        <span className="mode-option-icon">{item.name === "Ask" ? <Bot size={15} /> : item.name === "Plan" ? <Layers size={15} /> : item.name === "Agent" ? <Zap size={15} /> : <Workflow size={15} />}</span>
                        <span><strong>{item.name}</strong><small>{item.description}</small></span>
                        {item.available ? mode === item.name && <span className="option-check">✓</span> : item.actionPage ? <span className="planned-tag">Open Tasks</span> : <span className="planned-tag">Planned</span>}
                      </button>
                    ))}
                    <div className="mode-safety-note"><ShieldCheck size={14} /> Modes do not grant extra system permissions.</div>
                  </div>
                )}
              </div>
            </div>

            <div className="composer-tools-right">
              <span className="composer-hint">Enter to send · Shift + Enter for new line</span>
              {isStreaming ? (
                <button type="button" className="send-button stop-send-button" onClick={onStop} aria-label="Stop response" title="Stop response">
                  <Square size={13} fill="currentColor" />
                </button>
              ) : (
                <button type="submit" className="send-button" disabled={!draft.trim() || !selectedModel} aria-label="Send message" title={selectedModel ? "Send message" : "Select a model first"}>
                  <ArrowUp size={18} strokeWidth={2.3} />
                </button>
              )}
            </div>
          </div>
        </form>
        <div className="composer-library-status" role="status" aria-live="polite" aria-atomic="true">
          <FileText size={13} />
          <span>Library · {libraryItemCount.toLocaleString()} local reference{libraryItemCount === 1 ? "" : "s"} · Not attached to this message</span>
        </div>
        <div className="composer-disclaimer">AI responses may be inaccurate. Review important actions before applying them.</div>
      </div>
    </div>
  );
}
