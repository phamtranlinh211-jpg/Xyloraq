import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  ArrowUp,
  ArrowDown,
  Bot,
  ClipboardCopy,
  LoaderCircle,
  Square,
  ChevronDown,
  Code2,
  Layers,
  FolderOpen,
  Puzzle,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  Workflow,
  Zap,
  X,
  type LucideIcon,
} from "lucide-react";
import { starterPrompts } from "../lib/data";
import MarkdownContent from "./MarkdownContent";
import AgentChatPanel from "./AgentChatPanel";
import { invoke } from "@tauri-apps/api/core";
import { invokeTyped } from "../lib/tauriCommands";
import { isAwayFromLatest } from "../lib/chatScroll";
import { getComposerTextareaLayout } from "../lib/composerSizing";
import { getNextMenuFocusIndex, workModeMenuOptions } from "../lib/workModeMenu";
import type { AiModel, AttachmentPreview, AttachmentRecord, ChatMessage, MotionPreference, Page, WorkMode } from "../lib/types";
import type { AgentRunEvent, AgentTaskSummary } from "../lib/agentTypes";
import type { McpServerRecord, SkillRecord } from "../lib/ipcTypes";
import { stripPromptAttachmentMarkup } from "../lib/promptAttachments";

interface ChatWorkspaceProps {
  messages: ChatMessage[];
  conversationTitle: string;
  conversationReadOnly: boolean;
  readOnlyReason: string | null;
  projectName: string | null;
  projectRootPath: string | null;
  mode: WorkMode;
  motionPreference: MotionPreference;
  onModeChange: (mode: WorkMode) => void;
  onSend: (message: string, model: string, workspaceScopeId?: string | null) => Promise<boolean>;
  onRetry: (message: string, assistantMessageId: string) => Promise<boolean>;
  onAttach: () => Promise<void>;
  isImportingAttachments: boolean;
  libraryAttachments: AttachmentRecord[];
  onAddLibraryFileToPrompt: (attachmentId: string) => Promise<void>;
  onNavigate: (page: Page) => void;
  onToast: (message: string) => void;
  runtimeReady: boolean;
  models: AiModel[];
  selectedModel: string;
  onModelChange: (model: string) => void;
  isStreaming: boolean;
  promptAttachments: AttachmentPreview[];
  onRemovePromptAttachment: (attachmentId: string) => void;
  onStop: () => void | Promise<void>;
  agent: { projectId: string | null; conversationId: string | null; runtimeReady: boolean; disabled: boolean };
  onAgentSend: (goal: string, workspaceScopeId?: string | null) => Promise<string | null>;
}

const promptIcons: Record<string, LucideIcon> = {
  code: Code2,
  terminal: Terminal,
  layers: Layers,
  workflow: Workflow,
};

const modes = workModeMenuOptions;

export default function ChatWorkspace({
  messages,
  conversationTitle,
  conversationReadOnly,
  readOnlyReason,
  projectName,
  projectRootPath,
  mode,
  motionPreference,
  onModeChange,
  onSend,
  onRetry,
  onAttach,
  isImportingAttachments,
  libraryAttachments,
  onAddLibraryFileToPrompt,
  onNavigate,
  onToast,
  runtimeReady,
  models,
  selectedModel,
  onModelChange,
  isStreaming,
  promptAttachments,
  onRemovePromptAttachment,
  onStop,
  agent,
  onAgentSend,
}: ChatWorkspaceProps) {
  const [draft, setDraft] = useState("");
  const [agentTasks, setAgentTasks] = useState<AgentTaskSummary[]>([]);
  const conversationIdRef = useRef(agent.conversationId);
  conversationIdRef.current = agent.conversationId;
  const hasActiveAgentTask = agentTasks.some((task) =>
    task.conversationId === agent.conversationId
    && ["queued", "planning", "ready", "running", "paused", "awaiting_approval"].includes(task.status)
  );
  useEffect(() => {
    setAgentTasks([]);
    if (!agent.conversationId || !agent.runtimeReady) return;
    let cancelled = false;
    void invokeTyped(invoke, "list_agent_tasks", {}).then((tasks) => {
      if (cancelled) return;
      setAgentTasks(tasks
        .filter((task) => task.conversationId === agent.conversationId)
        .sort((left, right) => left.createdAt - right.createdAt));
    }).catch((error) => {
      if (!cancelled) onToast("Could not restore Agent activity for this conversation: " + String(error));
    });
    return () => { cancelled = true; };
  }, [agent.conversationId, agent.runtimeReady, onToast]);
  useEffect(() => {
    const conversationId = agent.conversationId;
    if (!conversationId || !agent.runtimeReady) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void import("@tauri-apps/api/event").then(({ listen }) =>
      listen<AgentRunEvent>("xyloraq-agent-run", async () => {
        if (disposed || conversationIdRef.current !== conversationId) return;
        try {
          const tasks = await invokeTyped(invoke, "list_agent_tasks", {});
          if (disposed || conversationIdRef.current !== conversationId) return;
          setAgentTasks(tasks
            .filter((task) => task.conversationId === conversationId)
            .sort((left, right) => left.createdAt - right.createdAt));
        } catch (error) {
          if (!disposed) onToast("Could not sync Agent status in Chat: " + String(error));
        }
      }),
    ).then((handler) => {
      if (disposed) handler();
      else unlisten = handler;
    }).catch((error) => {
      if (!disposed) onToast("Could not subscribe to Agent status in Chat: " + String(error));
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [agent.conversationId, agent.runtimeReady, onToast]);

  const agentTaskIdsByMessage = useMemo(() => {
    const unmatched = messages
      .filter((message) => message.role === "user")
      .map((message) => ({ message, matched: false }));
    const byMessage = new Map<string, string[]>();
    for (const task of [...agentTasks].sort((left, right) => left.createdAt - right.createdAt)) {
      const goal = task.goal.trim();
      const directMatch = unmatched.find(({ message, matched }) =>
        !matched && message.id === `agent-task-${task.id}`
      );
      const candidates = unmatched
        .filter(({ message, matched }) => !matched && message.content.trim() === goal)
        .sort((left, right) => {
          const leftDelta = Math.abs(left.message.createdAt - task.createdAt);
          const rightDelta = Math.abs(right.message.createdAt - task.createdAt);
          return leftDelta - rightDelta;
        });
      const match = directMatch ?? candidates[0];
      if (!match) continue;
      match.matched = true;
      byMessage.set(match.message.id, [...(byMessage.get(match.message.id) ?? []), task.id]);
    }
    return byMessage;
  }, [agentTasks, messages]);
  const attachedAgentTaskIds = useMemo(
    () => new Set([...agentTaskIdsByMessage.values()].flat()),
    [agentTaskIdsByMessage],
  );
  const [showScrollToLatest, setShowScrollToLatest] = useState(false);
  const [retryingMessageId, setRetryingMessageId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionMenuOpen, setActionMenuOpen] = useState(false);
  const [libraryPickerOpen, setLibraryPickerOpen] = useState(false);
  const [librarySearch, setLibrarySearch] = useState("");
  const [addingLibraryAttachmentId, setAddingLibraryAttachmentId] = useState<string | null>(null);
  const [contextPickerTab, setContextPickerTab] = useState<"apps" | "skills">("apps");
  const [contextPickerOpen, setContextPickerOpen] = useState(false);
  const [contextApps, setContextApps] = useState<McpServerRecord[]>([]);
  const [contextSkills, setContextSkills] = useState<SkillRecord[]>([]);
  const [contextLoading, setContextLoading] = useState(false);
  const [selectedFolderContext, setSelectedFolderContext] = useState<{ scopeId: string; path: string; folderName: string; writeAccess: boolean } | null>(null);
  useEffect(() => {
    setSelectedFolderContext(null);
  }, [agent.projectId]);
  const [contextMutationId, setContextMutationId] = useState<string | null>(null);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [modelSearch, setModelSearch] = useState("");
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const shouldAutoScrollRef = useRef(true);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const actionMenuButtonRef = useRef<HTMLButtonElement>(null);
  const actionMenuRef = useRef<HTMLDivElement>(null);
  const modelSelectorRef = useRef<HTMLButtonElement>(null);
  const modeSelectorRef = useRef<HTMLButtonElement>(null);
  const modelMenuRef = useRef<HTMLDivElement>(null);
  const modeMenuRef = useRef<HTMLDivElement>(null);
  const modelSearchRef = useRef<HTMLInputElement>(null);
  const hasMessages = messages.length > 0;
  const filteredLibraryAttachments = libraryAttachments
    .filter((attachment) => !librarySearch.trim()
      || attachment.displayName.toLowerCase().includes(librarySearch.trim().toLowerCase())
      || (attachment.extension ?? "").toLowerCase().includes(librarySearch.trim().toLowerCase()))
    .sort((left, right) => right.addedAt - left.addedAt)
    .slice(0, 40);

  async function openContextPicker(tab: "apps" | "skills" = "apps") {
    setContextPickerTab(tab);
    const nextOpen = !contextPickerOpen;
    setContextPickerOpen(nextOpen);
    setLibraryPickerOpen(false);
    if (!nextOpen) return;
    setContextLoading(true);
    try {
      const [apps, skills] = await Promise.all([
        invokeTyped(invoke, "list_mcp_servers", {}),
        invokeTyped(invoke, "list_skills", { projectId: agent.projectId }),
      ]);
      setContextApps(apps);
      setContextSkills(skills);
    } catch (error) {
      onToast("Could not load apps and skills: " + String(error));
    } finally {
      setContextLoading(false);
    }
  }

  async function chooseFolderContext() {
    try {
      if (!agent.projectId) {
        onToast("Select a project before granting an Agent folder scope.");
        return;
      }
      const scope = await invokeTyped(invoke, "choose_and_grant_workspace_scope", {
        projectId: agent.projectId,
        readAccess: true,
        writeAccess: false,
      });
      if (scope) {
        setSelectedFolderContext({
          scopeId: scope.id,
          path: scope.canonicalPath,
          folderName: scope.displayName,
          writeAccess: scope.writeAccess,
        });
        onToast(`Folder scope granted with read-only access: ${scope.displayName}. Enable file changes separately when needed.`);
      }
      setActionMenuOpen(false);
    } catch (error) {
      onToast("Could not choose a folder: " + String(error));
    }
  }

  async function updateSelectedFolderScopeWriteAccess(writeAccess: boolean) {
    const selected = selectedFolderContext;
    if (!selected) return;
    try {
      const scope = await invokeTyped(invoke, "set_workspace_scope_permissions", {
        scopeId: selected.scopeId,
        readAccess: true,
        writeAccess,
      });
      setSelectedFolderContext((current) => current?.scopeId === scope.id
        ? { ...current, writeAccess: scope.writeAccess }
        : current);
      onToast(scope.writeAccess ? "Folder write access enabled. Mutating actions still require approval." : "Folder scope changed to read-only.");
    } catch (error) {
      onToast("Could not update folder permissions: " + String(error));
    }
  }

  async function toggleContextApp(server: McpServerRecord) {
    if (!server.trusted && !server.enabled) {
      onToast("This app is not trusted yet. Review and trust it in Apps & Skills before enabling it.");
      onNavigate("plugins");
      setActionMenuOpen(false);
      return;
    }
    setContextMutationId(server.id);
    try {
      await invokeTyped(invoke, "set_mcp_server_enabled", { serverId: server.id, enabled: !server.enabled });
      setContextApps((current) => current.map((item) => item.id === server.id ? { ...item, enabled: !server.enabled } : item));
    } catch (error) {
      onToast("Could not update app availability: " + String(error));
    } finally {
      setContextMutationId(null);
    }
  }

  async function toggleContextSkill(skill: SkillRecord) {
    if (!skill.trusted) {
      onToast("This skill is not trusted yet. Review and trust it in Apps & Skills before enabling it.");
      onNavigate("plugins");
      setActionMenuOpen(false);
      return;
    }
    setContextMutationId(skill.id);
    try {
      const updated = await invokeTyped(invoke, "set_skill_state", { skillId: skill.id, trusted: skill.trusted, enabled: !skill.enabled });
      setContextSkills((current) => current.map((item) => item.id === updated.id ? updated : item));
    } catch (error) {
      onToast("Could not update skill availability: " + String(error));
    } finally {
      setContextMutationId(null);
    }
  }

  async function addLibraryAttachment(attachmentId: string) {
    setAddingLibraryAttachmentId(attachmentId);
    try {
      await onAddLibraryFileToPrompt(attachmentId);
      setActionMenuOpen(false);
      setLibraryPickerOpen(false);
      setLibrarySearch("");
    } catch (error) {
      onToast(error instanceof Error ? error.message : String(error));
    } finally {
      setAddingLibraryAttachmentId(null);
    }
  }
  const filteredModels = models.filter((model) =>
    [model.id, model.name, model.providerName, model.accountLabel].some((value) => value.toLowerCase().includes(modelSearch.toLowerCase())),
  );
  const selectedModelInfo = models.find((model) => model.key === selectedModel) ?? null;
  const lastAssistantMessageId = [...messages].reverse().find((message) => message.role === "assistant")?.id ?? null;

  async function copyMessage(content: string) {
    try {
      await window.navigator.clipboard.writeText(stripPromptAttachmentMarkup(content));
      onToast("Message copied to clipboard.");
    } catch {
      onToast("Could not access the clipboard. Check Xyloraq's clipboard permission and try again.");
    }
  }

  async function retryMessage(content: string, assistantMessageId: string) {
    if (conversationReadOnly) {
      onToast(readOnlyReason ?? "This conversation is read-only. Unlock or restore it before retrying.");
      return;
    }
    if (!selectedModel || isStreaming || retryingMessageId) {
      if (!selectedModel) onToast("Choose a connected model before retrying this response.");
      return;
    }
    setRetryingMessageId(assistantMessageId);
    try {
      await onRetry(content, assistantMessageId);
    } catch {
      onToast("Could not retry this response. Review the conversation and try again.");
    } finally {
      setRetryingMessageId(null);
    }
  }

  useEffect(() => {
    if (!actionMenuOpen) return;
    actionMenuRef.current?.querySelector<HTMLButtonElement>('button[role="menuitem"]')?.focus();
  }, [actionMenuOpen]);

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
    if (!actionMenuOpen && !modelMenuOpen && !modeMenuOpen) return;

    function dismissPopoverOnOutsidePointer(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;

      if (actionMenuOpen && !actionMenuRef.current?.contains(target) && !actionMenuButtonRef.current?.contains(target)) {
        setActionMenuOpen(false);
      }
      if (modelMenuOpen && !modelMenuRef.current?.contains(target) && !modelSelectorRef.current?.contains(target)) {
        setModelMenuOpen(false);
      }
      if (modeMenuOpen && !modeMenuRef.current?.contains(target) && !modeSelectorRef.current?.contains(target)) {
        setModeMenuOpen(false);
      }
    }

    document.addEventListener("pointerdown", dismissPopoverOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", dismissPopoverOnOutsidePointer);
  }, [actionMenuOpen, modelMenuOpen, modeMenuOpen]);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    textarea.style.height = "auto";
    const layout = getComposerTextareaLayout(textarea.scrollHeight);
    textarea.style.height = `${layout.height}px`;
    textarea.style.overflowY = layout.overflowY;
  }, [draft]);

  useEffect(() => {
    const container = chatScrollRef.current;
    if (!container) return;

    if (!hasMessages) {
      container.scrollTo({ top: 0, behavior: "auto" });
      shouldAutoScrollRef.current = true;
      setShowScrollToLatest(false);
      return;
    }

    if (!shouldAutoScrollRef.current) return;
    const reduceMotion = motionPreference === "reduced" || (motionPreference !== "full" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    container.scrollTo({
      top: container.scrollHeight,
      behavior: reduceMotion ? "auto" : "smooth",
    });
  }, [messages, hasMessages]);

  function scrollToLatest() {
    const container = chatScrollRef.current;
    if (!container) return;
    shouldAutoScrollRef.current = true;
    setShowScrollToLatest(false);
    const reduceMotion = motionPreference === "reduced" || (motionPreference !== "full" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    container.scrollTo({
      top: container.scrollHeight,
      behavior: reduceMotion ? "auto" : "smooth",
    });
  }

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    const value = draft.trim();
    if (conversationReadOnly) {
      onToast(readOnlyReason ?? "This conversation is read-only. Unlock or restore it before sending a message.");
      return;
    }
    if (!value || isStreaming || isSubmitting) return;
    if (!selectedModel) {
      onToast("Choose an available model first. Connect a provider account or refresh its catalog in Accounts.");
      return;
    }
    const message = selectedFolderContext
      ? `${value}\n\n[Authorized workspace folder scope: ${selectedFolderContext.path}. Use this granted folder as the workspace root for file operations in this task.]`
      : value;
    setIsSubmitting(true);
    setDraft("");
    try {
      if (mode === "Agent") {
        const taskId = await onAgentSend(message, selectedFolderContext?.scopeId ?? null);
        if (taskId && agent.conversationId) {
          const tasks = await invokeTyped(invoke, "list_agent_tasks", {});
          setAgentTasks(tasks
            .filter((task) => task.conversationId === agent.conversationId)
            .sort((left, right) => left.createdAt - right.createdAt));
        } else if (!taskId) {
          setDraft((current) => current || value);
        }
      } else {
        const accepted = await onSend(message, selectedModel, selectedFolderContext?.scopeId ?? null);
        if (!accepted) {
          setDraft((current) => current || value);
        } else if (agent.conversationId && agent.runtimeReady) {
          // Ask mode can be routed into Agent execution by the native intent
          // router, so refresh the timeline after every accepted Chat request.
          const tasks = await invokeTyped(invoke, "list_agent_tasks", {});
          setAgentTasks(tasks
            .filter((task) => task.conversationId === agent.conversationId)
            .sort((left, right) => left.createdAt - right.createdAt));
        }
      }
    } catch {
      setDraft((current) => current || value);
      onToast("The message could not be sent. Your draft has been kept.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function stopAndRefreshAgentWork() {
    const conversationId = agent.conversationId;
    try {
      await onStop();
    } catch (error) {
      onToast("Could not finish stopping Chat or Agent work: " + String(error));
    }
    if (!conversationId || !agent.runtimeReady) return;
    try {
      const tasks = await invokeTyped(invoke, "list_agent_tasks", {});
      // Do not let a delayed refresh from the previous conversation overwrite
      // the timeline after the user has switched conversations.
      if (conversationIdRef.current !== conversationId) return;
      setAgentTasks(tasks
        .filter((task) => task.conversationId === conversationId)
        .sort((left, right) => left.createdAt - right.createdAt));
    } catch (error) {
      onToast("Could not refresh Agent activity after Stop: " + String(error));
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void submit();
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

      <div className="chat-scroll-region">
        <div
          ref={chatScrollRef}
          className={`chat-scroll ${hasMessages ? "chat-scroll-with-messages" : ""}`}
          onScroll={(event) => {
            const container = event.currentTarget;
            const distanceFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight;
            shouldAutoScrollRef.current = distanceFromBottom <= 120;
            setShowScrollToLatest(hasMessages && isAwayFromLatest(
              container.scrollHeight,
              container.scrollTop,
              container.clientHeight,
            ));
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
            {messages.map((message, messageIndex) => {
              const previousUserMessage = message.role === "assistant"
                ? messages.slice(0, messageIndex).reverse().find((candidate) => candidate.role === "user")
                : undefined;
              const canRetry = message.role === "assistant"
                && message.id === lastAssistantMessageId
                && messageIndex === messages.length - 1
                && (message.status === "error" || message.status === "cancelled")
                && Boolean(previousUserMessage?.content.trim())
                && Boolean(selectedModel)
                && !isStreaming;

              return (
              <Fragment key={message.id}>
              <article key={message.id} className={`message-row ${message.role}`}>
                <div className={`message-avatar ${message.role}`}>
                  {message.role === "user" ? "B" : <Sparkles size={15} />}
                </div>
                <div className="message-body">
                  <div className="message-author">{message.role === "user" ? "You" : "Xyloraq"}{message.status === "streaming" && <span className="message-streaming-label"><LoaderCircle size={11} /> Generating</span>}</div>
                  <div className={`message-text ${message.status === "error" ? "message-error" : ""}`}>
                    <MarkdownContent content={message.content || (message.role === "assistant" && message.status === "streaming" ? "Thinking..." : "")} onToast={onToast} />
                  </div>
                  {message.status === "cancelled" && <div className="message-status-note">Response stopped by you. Partial output is preserved.</div>}
                  {message.status === "error" && <div className="message-status-note error">{message.errorMessage || "The response did not complete successfully."}</div>}
                  {message.content.trim() && message.status !== "streaming" && (
                    <div className="message-actions" role="group" aria-label={message.role === "user" ? "Your message actions" : "Response actions"}>
                      <button type="button" className="message-action-button" onClick={() => void copyMessage(message.content)} aria-label={`Copy ${message.role === "user" ? "your" : "Xyloraq's"} message`} title="Copy message">
                        <ClipboardCopy size={13} /> Copy
                      </button>
                      {canRetry && previousUserMessage && (
                        <button type="button" className="message-action-button" onClick={() => void retryMessage(previousUserMessage.content, message.id)} disabled={retryingMessageId !== null || isStreaming} aria-label="Retry response" title="Retry the last failed response">
                          {retryingMessageId === message.id ? <LoaderCircle size={13} className="spin" /> : <RefreshCw size={13} />} Retry
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </article>
              {agentTaskIdsByMessage.get(message.id)?.map((taskId) => (
                <div className="agent-chat-message-activity" key={taskId} role="region" aria-label="Agent activity for this message">
                  <AgentChatPanel
                    taskId={taskId}
                    projectRootPath={projectRootPath}
                    runtimeReady={agent.runtimeReady}
                    models={models}
                    selectedModel={selectedModel}
                    disabled={agent.disabled || isStreaming || isSubmitting}
                    onToast={onToast}
                    onFollowUp={() => {
                        setDraft((current) => current.trim() || "Continue the work from the previous Agent task. Review its recorded steps and results, then proceed with the next unfinished work without repeating completed actions.");
                        onModeChange("Agent");
                        requestAnimationFrame(() => textareaRef.current?.focus());
                      }}
                  />
                </div>
              ))}
              </Fragment>
              );
            })}
          </div>
        )}
        </div>
        {agentTasks.some((task) => !attachedAgentTaskIds.has(task.id)) && <div className="agent-chat-timeline" role="region" aria-label="Earlier Agent activity">
          {agentTasks.filter((task) => !attachedAgentTaskIds.has(task.id)).map((task) => (
            <AgentChatPanel
              key={task.id}
              taskId={task.id}
              projectRootPath={projectRootPath}
              runtimeReady={agent.runtimeReady}
              models={models}
              selectedModel={selectedModel}
              disabled={agent.disabled || isStreaming || isSubmitting}
              onToast={onToast}
              onFollowUp={() => {
                setDraft((current) => current.trim() || "Continue the work from the previous Agent task. Review its recorded steps and results, then proceed with the next unfinished work without repeating completed actions.");
                onModeChange("Agent");
                requestAnimationFrame(() => textareaRef.current?.focus());
              }}
            />
          ))}
        </div>}
        {showScrollToLatest && (
          <button
            type="button"
            className="scroll-to-latest-button"
            onClick={scrollToLatest}
            aria-label="Scroll to latest message"
            title="Scroll to latest"
          >
            <ArrowDown size={15} />
            <span>Latest</span>
          </button>
        )}
      </div>
      <div className="composer-zone">
        <form className="composer" onSubmit={(event) => void submit(event)}>
          {(selectedFolderContext || contextApps.some((app) => app.enabled) || contextSkills.some((skill) => skill.enabled && skill.trusted)) && (
            <div className="composer-attachments composer-context-chips" role="group" aria-label="Active context">
              <div className="composer-attachment-chip-list">
                {selectedFolderContext && (
                  <div className="composer-attachment-chip" key="folder-context">
                    <span className="composer-attachment-chip-icon" aria-hidden="true"><FolderOpen size={13} /></span>
                    <span className="composer-attachment-chip-copy"><strong title={selectedFolderContext.path}>{selectedFolderContext.folderName}</strong><small>Authorized folder scope · {selectedFolderContext.writeAccess ? "Read / Write" : "Read only"}</small><label className="composer-folder-write-toggle"><input type="checkbox" checked={selectedFolderContext.writeAccess} onChange={(event) => void updateSelectedFolderScopeWriteAccess(event.target.checked)} /> Allow file changes</label></span>
                    <button type="button" aria-label="Remove folder context" onClick={() => setSelectedFolderContext(null)}><X size={14} aria-hidden="true" /></button>
                  </div>
                )}
                {contextApps.filter((app) => app.enabled).map((app) => (
                  <div className="composer-attachment-chip" key={`app-${app.id}`}>
                    <span className="composer-attachment-chip-icon" aria-hidden="true"><ShieldCheck size={13} /></span>
                    <span className="composer-attachment-chip-copy"><strong>{app.name}</strong><small>App available to Agent</small></span>
                    <button type="button" aria-label={`Disable ${app.name}`} onClick={() => void toggleContextApp(app)} disabled={contextMutationId !== null}><X size={14} aria-hidden="true" /></button>
                  </div>
                ))}
                {contextSkills.filter((skill) => skill.enabled && skill.trusted).map((skill) => (
                  <div className="composer-attachment-chip" key={`skill-${skill.id}`}>
                    <span className="composer-attachment-chip-icon" aria-hidden="true"><Puzzle size={13} /></span>
                    <span className="composer-attachment-chip-copy"><strong>{skill.name}</strong><small>Skill available to Agent</small></span>
                    <button type="button" aria-label={`Disable ${skill.name}`} onClick={() => void toggleContextSkill(skill)} disabled={contextMutationId !== null}><X size={14} aria-hidden="true" /></button>
                  </div>
                ))}
              </div>
            </div>
          )}
          {promptAttachments.length > 0 && (
            <div className="composer-attachments" role="group" aria-label="Files added to prompt">
              <div className="composer-attachment-chip-list">
                {promptAttachments.map((attachment) => (
                  <div className="composer-attachment-chip" key={attachment.attachmentId}>
                    <span className="composer-attachment-chip-icon" aria-hidden="true">FILE</span>
                    <span className="composer-attachment-chip-copy">
                      <strong title={attachment.displayName}>{attachment.displayName}</strong>
                      <small>{(attachment.sizeBytes / 1024).toFixed(1)} KB · local file</small>
                    </span>
                    <button type="button" aria-label={"Remove " + attachment.displayName + " from prompt"} onClick={() => onRemovePromptAttachment(attachment.attachmentId)} disabled={isStreaming || isSubmitting}>
                      <X size={14} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
              <p>Selected contents will be sent to {models.find((item) => item.key === selectedModel)?.providerName ?? "the selected AI provider"} only when you send this message.</p>
            </div>
          )}
          <textarea
            ref={textareaRef}
            value={draft}
            rows={1}
            placeholder={conversationReadOnly ? "This conversation is read-only" : "Message Xyloraq..."}
            aria-label="Message Xyloraq"
            disabled={conversationReadOnly || isStreaming || isSubmitting}
            onChange={(event) => {
              setDraft(event.target.value);
            }}
            onKeyDown={handleKeyDown}
          />
          <div className="composer-toolbar">
            <div className="composer-tools-left">
              <div className="popover-anchor">
                <button
                  ref={actionMenuButtonRef}
                  type="button"
                  className={`composer-icon-button ${actionMenuOpen ? "selector-open" : ""}`}
                  aria-label="Add to chat"
                  aria-haspopup="menu"
                  aria-expanded={actionMenuOpen}
                  aria-controls="xyloraq-add-to-chat-menu"
                  title={isImportingAttachments ? "Adding files to prompt…" : "Add files, Library context or connected apps"}
                  disabled={isImportingAttachments || conversationReadOnly}
                  onClick={() => {
                    setActionMenuOpen((open) => !open);
                    setModelMenuOpen(false);
                    setModeMenuOpen(false);
                  }}
                >
                  {isImportingAttachments ? <LoaderCircle size={18} className="spin" /> : <Plus size={18} />}
                </button>
                {actionMenuOpen && (
                  <div
                    ref={actionMenuRef}
                    id="xyloraq-add-to-chat-menu"
                    className="popover-menu composer-action-menu"
                    role="menu"
                    aria-label="Add to chat"
                    onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
                      if (event.key === "Escape") {
                        event.preventDefault();
                        setActionMenuOpen(false);
                        actionMenuButtonRef.current?.focus();
                        return;
                      }
                      if (event.key === "Tab") {
                        setActionMenuOpen(false);
                        return;
                      }
                      const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:not([disabled])'));
                      const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
                      const nextIndex = getNextMenuFocusIndex(items.length, currentIndex, event.key);
                      if (nextIndex === null) return;
                      event.preventDefault();
                      items[nextIndex]?.focus();
                    }}
                  >
                    <div className="popover-heading" role="presentation">Add to chat</div>
                    <div className="composer-action-group" role="group" aria-label="Files and context">
                      <div className="model-list-heading" role="presentation">FILES &amp; CONTEXT</div>
                      <button type="button" role="menuitem" tabIndex={-1} className="popover-option composer-action-option" disabled={isImportingAttachments} onClick={() => { setActionMenuOpen(false); actionMenuButtonRef.current?.focus(); void onAttach(); }}>
                        <span className="option-icon">{isImportingAttachments ? <LoaderCircle size={15} className="spin" /> : <Plus size={15} />}</span>
                        <span><strong>{isImportingAttachments ? "Adding selected files…" : "Add files to prompt"}</strong><small>Choose text or source files; supported files are saved to Library and added as removable chips</small></span>
                      </button>
                      <button type="button" role="menuitem" tabIndex={-1} className="popover-option composer-action-option" onClick={() => void chooseFolderContext()}>
                        <span className="option-icon"><FolderOpen size={15} /></span>
                        <span><strong>Add folder context</strong><small>Choose a folder path to include with your next message</small></span>
                      </button>
                      <button type="button" role="menuitem" tabIndex={-1} className={`popover-option composer-action-option ${libraryPickerOpen ? "selected" : ""}`} aria-expanded={libraryPickerOpen} onClick={() => { setLibraryPickerOpen((open) => !open); setLibrarySearch(""); }}>
                        <span className="option-icon"><Layers size={15} /></span>
                        <span><strong>Browse Library</strong><small>Add an existing local file to this message</small></span>
                        <ChevronDown size={13} />
                      </button>
                      {libraryPickerOpen && (
                        <div className="composer-library-picker" role="group" aria-label="Choose a Library file">
                          <input className="model-search-input" value={librarySearch} onChange={(event) => setLibrarySearch(event.target.value)} placeholder="Search saved files..." aria-label="Search Library files" />
                          <div className="composer-library-picker-list">
                            {filteredLibraryAttachments.length > 0 ? filteredLibraryAttachments.map((attachment) => (
                              <button type="button" className="composer-library-file" key={attachment.id} disabled={addingLibraryAttachmentId !== null} onClick={() => void addLibraryAttachment(attachment.id)}>
                                <span className="option-icon"><Layers size={14} /></span>
                                <span><strong>{attachment.displayName}</strong><small>{(attachment.sizeBytes / 1024).toFixed(1)} KB · {attachment.extension || "file"}</small></span>
                                {addingLibraryAttachmentId === attachment.id ? <LoaderCircle size={14} className="spin" /> : <Plus size={14} />}
                              </button>
                            )) : (
                              <div className="composer-library-empty">
                                <span>{libraryAttachments.length ? "No matching files." : "Your Library is empty."}</span>
                                {!libraryAttachments.length && <button type="button" onClick={() => { setActionMenuOpen(false); void onAttach(); }}>Import files</button>}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="composer-action-group" role="group" aria-label="Apps and skills">
                      <div className="model-list-heading" role="presentation">APPS &amp; SKILLS</div>
                      <button type="button" role="menuitem" tabIndex={-1} className={`popover-option composer-action-option ${contextPickerOpen ? "selected" : ""}`} aria-expanded={contextPickerOpen} onClick={() => void openContextPicker("apps")}>
                        <span className="option-icon"><Puzzle size={15} /></span>
                        <span><strong>Choose apps &amp; Skills</strong><small>Enable trusted integrations and Agent Skills in this workspace</small></span>
                        <ChevronDown size={13} />
                      </button>
                      {contextPickerOpen && (
                        <div className="composer-library-picker" role="group" aria-label="Choose apps or skills">
                          <div className="composer-action-tabs">
                            <button type="button" className={contextPickerTab === "apps" ? "selected" : ""} onClick={() => setContextPickerTab("apps")}>Apps</button>
                            <button type="button" className={contextPickerTab === "skills" ? "selected" : ""} onClick={() => setContextPickerTab("skills")}>Skills</button>
                          </div>
                          {contextLoading ? <div className="composer-library-empty"><LoaderCircle size={14} className="spin" /> Loading…</div> : contextPickerTab === "apps" ? (
                            <div className="composer-library-picker-list">
                              {contextApps.length ? contextApps.map((app) => (
                                <button type="button" className="composer-library-file" key={app.id} disabled={contextMutationId !== null} onClick={() => void toggleContextApp(app)}>
                                  <span className="option-icon"><ShieldCheck size={14} /></span>
                                  <span><strong>{app.name}</strong><small>{app.connected ? `${app.toolCount} tools · connected` : "Not connected"} · {app.trusted ? "trusted" : "not trusted"}</small></span>
                                  <span className={app.enabled ? "context-state-on" : "context-state-off"}>{app.enabled ? "On" : "Off"}</span>
                                </button>
                              )) : <div className="composer-library-empty">No apps configured. <button type="button" onClick={() => { setActionMenuOpen(false); onNavigate("plugins"); }}>Open Apps &amp; Skills</button></div>}
                            </div>
                          ) : (
                            <div className="composer-library-picker-list">
                              {contextSkills.length ? contextSkills.map((skill) => (
                                <button type="button" className="composer-library-file" key={skill.id} disabled={contextMutationId !== null} onClick={() => void toggleContextSkill(skill)}>
                                  <span className="option-icon"><Puzzle size={14} /></span>
                                  <span><strong>{skill.name}</strong><small>{skill.scope} · {skill.trusted ? "trusted" : "needs review"}</small></span>
                                  <span className={skill.enabled ? "context-state-on" : "context-state-off"}>{skill.enabled ? "On" : "Off"}</span>
                                </button>
                              )) : <div className="composer-library-empty">No skills found. <button type="button" onClick={() => { setActionMenuOpen(false); onNavigate("plugins"); }}>Manage skills</button></div>}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
              <span className="toolbar-divider" />

              <button
                type="button"
                className="selector-button project-context-button"
                aria-label={`Project context: ${projectName ?? "No project selected"}`}
                title={projectName ? `Project context · ${projectName}` : "Choose a project to enable Agent workspace tools"}
                onClick={() => onNavigate("projects")}
              >
                <Layers size={13} />
                <span>{projectName ?? "Select project"}</span>
                <ChevronDown size={12} />
              </button>

              <div className="popover-anchor">
                <button
                  ref={modelSelectorRef}
                  type="button"
                  className={`selector-button ${modelMenuOpen ? "selector-open" : ""}`}
                  aria-label={`AI model: ${selectedModelInfo?.name ?? "Select model"}`}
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
                  aria-label={`Work mode: ${mode}`}
                  aria-haspopup="menu"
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
                    role="menu"
                    aria-label="Work mode"
                    onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
                      if (event.key === "Escape") {
                        event.preventDefault();
                        setModeMenuOpen(false);
                        modeSelectorRef.current?.focus();
                        return;
                      }
                      if (event.key === "Tab") {
                        setModeMenuOpen(false);
                        return;
                      }
                      const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:not([disabled])'));
                      const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
                      const nextIndex = getNextMenuFocusIndex(items.length, currentIndex, event.key);
                      if (nextIndex === null) return;
                      event.preventDefault();
                      items[nextIndex]?.focus();
                    }}
                  >
                    <div className="popover-heading" role="presentation">Work mode</div>
                    {modes.map((item) => (
                      <button
                        key={item.name}
                        type="button"
                        role="menuitem"
                        tabIndex={-1}
                        disabled={!item.available}
                        className={`popover-option ${mode === item.name ? "selected" : ""} ${!item.available ? "disabled-option" : ""}`}
                        onClick={() => {
                          if (item.available) onModeChange(item.name);
                          setModeMenuOpen(false);
                          modeSelectorRef.current?.focus();
                        }}
                      >
                        <span className="mode-option-icon">{item.name === "Ask" ? <Bot size={15} /> : item.name === "Plan" ? <Layers size={15} /> : item.name === "Agent" ? <Zap size={15} /> : <Workflow size={15} />}</span>
                        <span><strong>{item.name}</strong><small>{item.description}</small></span>
                        {item.available ? mode === item.name && <span className="option-check">✓</span> : <span className="planned-tag">Planned</span>}
                      </button>
                    ))}
                    <div className="mode-safety-note"><ShieldCheck size={14} /> Agent mode submits the composer message to the native task runtime; Plan and Goal remain unavailable until their own flows are implemented.</div>
                  </div>
                )}
              </div>
            </div>

            <div className="composer-tools-right">
              <span className="composer-hint">{conversationReadOnly ? (readOnlyReason ?? "Read-only conversation") : "Enter to send · Shift + Enter for new line"}</span>
              {isStreaming || hasActiveAgentTask ? (
                <button type="button" className="send-button stop-send-button" onClick={() => void stopAndRefreshAgentWork()} aria-label="Stop response and Agent work" title="Stop response and Agent work">
                  <Square size={13} fill="currentColor" />
                </button>
              ) : (
                <button type="submit" className="send-button" disabled={conversationReadOnly || !draft.trim() || !selectedModel || isSubmitting} aria-label="Send message" title={selectedModel ? "Send message" : "Select a model first"}>
                  <ArrowUp size={18} strokeWidth={2.3} />
                </button>
              )}
            </div>
          </div>
        </form>
        <div className="composer-disclaimer">AI responses may be inaccurate. Review important actions before applying them.</div>
      </div>
    </div>
  );
}
