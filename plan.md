# Xyloraq — Product and Technical Plan

> This is the single source of truth for architecture and release direction. `task.md` tracks implementation progress; this file records the decisions that should remain stable unless a deliberate design review changes them.

## 1. Product goal

Xyloraq is a Windows-first AI desktop workspace combining a Codex-like chat workspace with multi-provider model access and, over time, a permission-controlled agent capable of working with files, terminals, browsers and the Windows desktop.

Core product principles:
1. **Model independence:** changing an AI provider must not require rewriting the agent runtime.
2. **Local-first:** conversation and workspace state should remain local by default; provider API calls are the explicit network boundary.
3. **Safe execution:** model output is a proposal, not an operating-system instruction. Rust validates all tool requests and permissions.
4. **Recoverability:** long-running tasks need checkpoints and an execution journal so switching models or restarting the app does not repeat completed side effects.
5. **Honest capability reporting:** a model feature is available only when verified for that provider/model combination. Unknown values must remain unknown.
6. **Small, verified increments:** each milestone should build on the previous one and have testable acceptance criteria.

## 2. Product scope

### Main workspace
- Custom desktop title bar and collapsible sidebar.
- New Chat, Library, Plugins, Accounts, Projects and Recents.
- Chat messages, Markdown/code rendering, attachments and streaming.
- Model selector, provider/account selector and work-mode selector.
- Light/dark themes, search and notifications.

### Model and provider system
- Provider accounts and secure credential storage.
- Dynamic model catalogs.
- Native API adapters plus an OpenAI-compatible custom endpoint adapter.
- Normalized conversation, stream, usage and error types.
- Capability-aware model selection and routing.

### Agent and tools
- Ask, Plan, Agent and Goal work modes.
- Task plan, steps, checkpoints and execution journal.
- `agent_runs` (migration 0006), run-linked `tool_executions.agent_run_id` (migration 0007) and `agent_skill_activations` (migration 0008) preserve bounded Agent progress, exact action attribution and a hash-based audit trail of loaded Skill instructions.
- File and code tools, Git, terminal, browser and Windows computer tools.
- Permission prompts, scoped access and an immediate stop action.
- MCP servers, Agent Skills and future plugins with explicit, user-controlled permissions. The 0.7.0 foundation supports local stdio MCP and Skills catalog/preview only; it does not execute arbitrary plugin code.

## 3. Technical baseline

| Layer | Decision | Responsibility |
|---|---|---|
| Desktop shell | Tauri 2 | Window lifecycle, native packaging and frontend/backend bridge |
| Core | Rust | Provider requests, credentials, task runtime and Windows integration |
| UI | React + TypeScript | Presentation, local UI state and rendering of backend events |
| Build | Vite + TypeScript | Frontend development and production assets |
| Async networking | Reqwest + Tokio | HTTP, streaming and cancellation |
| Credential store | `keyring` | OS-native credential store; Windows Credential Manager on Windows |
| Serialization | Serde / serde_json | Typed payloads and provider JSON |
| MCP protocol | `rmcp` 3.17.0 | Local stdio MCP client, tool discovery and calls |
| Skill metadata | `serde_yaml_ng` 0.10.0 + `sha2` 0.10.9 | Parse `SKILL.md` frontmatter and pin content trust |
| Persistence | SQLite + SQLx 0.8.6 | Local conversations, projects, Library metadata and bounded task checkpoints |
| Windows integration | `portable-pty` + `windows-sys` / Win32 + `uiautomation` | ConPTY sessions and Job Object process cleanup in 0.5; manual UI Automation, capture and approval-gated input source in 0.8 |
| Testing | Rust tests, Vitest, Playwright and Windows integration tests | Unit, UI, provider and native behavior checks |

### Architecture shape

Start as a **modular monolith**: one desktop application and one Rust process with clear module boundaries. Do not introduce microservices or a remote backend unless a concrete product requirement demands them.

```text
React UI
  ├── Chat / Projects / Library / Accounts / Plugins / Settings
  └── Tauri invoke + event listeners
            │
            ▼
Tauri command boundary
            │
            ▼
Rust application core
  ├── credentials
  ├── providers
  │    ├── shared provider types, normalized errors and SSE transport
  │    ├── OpenAI Responses adapter
  │    ├── Gemini GenerateContent adapter
  │    ├── Anthropic Messages adapter
  │    ├── Groq OpenAI-compatible adapter
  │    ├── OpenRouter adapter
  │    └── Custom OpenAI-compatible adapter
  ├── model catalog and nullable capability registry
  ├── conservative fallback candidate ranker (no automatic dispatch yet)
  ├── workspace persistence (implemented in 0.3)
  │    ├── SQLite migrations
  │    ├── projects and conversations
  │    ├── messages and Library file references
  │    └── generic task checkpoint records
  ├── agent task/state runtime (0.4 foundation; model loop later)
  ├── project-scoped permission engine (0.4 foundation)
  ├── typed workspace tool registry and approval executor (0.4 foundation)
  ├── developer runtime (0.5): ConPTY terminal, Git diagnostics and approved project checks
  ├── extension manager (0.7)
  │    ├── local MCP stdio process/session manager
  │    ├── bounded MCP tool catalog and per-call approval records
  │    └── Agent Skills scanner, metadata, content hash and trust state
  └── Windows computer bridge (0.8 source foundation)
       ├── explicit enable/disable and generation-latched emergency stop
       ├── serialized input execution with stale-action rejection
       ├── manual multi-monitor desktop capture and bounded UI Automation inspection
       ├── short-lived one-use action proposals and permission checks
       └── bounded pointer, keyboard and wheel input; external-window targeting only; no model auto-routing
```

### Local database process ownership

The SQLite database is a single-process local resource. Before creating a pool, applying migrations or running startup recovery, `DatabaseState` must acquire an exclusive OS file lock on a stable sibling lock file. This prevents a second Xyloraq process from treating the first process's live `running` executions as crash remnants and marking them `unknown`/`interrupted`. The lock handle is retained for the lifetime of the shared database state and is released by the OS when the process exits. Keep the empty lock file in place; do not unlink it while another process may have it open. This is a consistency guard for the local app-data directory, not a security sandbox or a supported network-filesystem coordination protocol.

### Dependency direction
- Frontend depends on typed command/event contracts, not provider SDK details.
- Provider adapters depend on shared provider types, not React or agent UI.
- Agent runtime depends on provider traits and tool interfaces, not a specific provider.
- Tool executors depend on the permission/policy layer.
- Skills and MCP descriptions are untrusted input; they cannot grant themselves permissions.

## 4. Provider contract

All adapters are called through the Rust Provider Hub and normalize their result into shared Xyloraq types. An adapter owns its native authentication headers, URLs, request payloads, stream event parsing, model pagination and error mapping. OpenAI-compatible adapters may share transport code, but native provider APIs must not be forced into an inaccurate common payload.

Ollama is not a separate adapter in this milestone; a local server can be connected only when it exposes the supported OpenAI-compatible `/models` and `/chat/completions` endpoints through Custom.

Adapter matrix introduced in v0.6.0 and retained as the v0.7.0 provider baseline:

| Provider | Catalog | Chat transport | Credential header | Notes |
|---|---|---|---|---|
| OpenAI | `GET /v1/models` | Responses API `POST /v1/responses` | Bearer | Sets `store: false`; preserves existing default credential identifier |
| Gemini | `GET /v1beta/models` | `streamGenerateContent` | `x-goog-api-key` | Uses text `GenerateContent` history pending native Interactions state persistence |
| Anthropic | `GET /v1/models` | Messages API `POST /v1/messages` | `x-api-key` + `anthropic-version` | Streaming SSE, bounded model pagination |
| Groq | OpenAI-compatible `/models` | `/chat/completions` | Bearer | Catalog capabilities remain unknown unless returned metadata proves them |
| OpenRouter | `/models` filtered for Chat Completions | `/chat/completions` | Bearer | Uses published architecture, modalities, context, pricing and parameter metadata when present |
| Custom | User-supplied `/models` | User-supplied `/chat/completions` | Bearer | User must trust the endpoint; key and prompts are sent there |

### Shared normalized model contract

- Stable identity is `provider:account_id:model_id`; the same model exposed through two accounts remains two selectable entries.
- Metadata includes provider/account labels, context length, input/output modalities, pricing when published, deprecation flag and nullable capabilities.
- Capability fields are `text_input`, `text_output`, `streaming`, `tools`, `vision`, `audio_input` and `audio_output`.
- Unknown values must remain `null`. Do not infer tool, vision, audio or streaming support from a model's display name or provider brand.
- OpenRouter catalog metadata is mapped only when the corresponding field exists. Groq and OpenAI catalog endpoints do not provide the full same capability schema, so many values remain unknown.
- The current normalized chat request carries text-only `user`/`assistant` turns. It does not yet express images, audio, file content, system/developer messages, tool schemas or structured-output constraints.

### Normalized errors

- `authentication`: missing, invalid or revoked credential.
- `permission`: organization, project or model access is denied.
- `rate_limit`: rate/throughput limit; use provider retry guidance and `Retry-After` when later implemented.
- `quota`: exhausted credit, budget or billing limit. It must not be conflated with every HTTP 429.
- `model_unavailable`: model is absent, retired or unavailable to the account.
- `invalid_request` / `context_length`: unsupported request shape, parameter or input size.
- `overloaded` / `provider_unavailable`: transient provider-side issue.
- `network` / `timeout`: transport failure.
- `cancelled`: the user requested Stop.

The shared SSE reader bounds its buffer and each event payload. Provider-specific stream failures are normalized. Output-token-limit and content-filter stop reasons are surfaced as incomplete/error states, with partial text preserved. If text has already been emitted, errors are marked non-retryable-before-output; a partial answer must never be silently replayed into the same chat turn.

## 5. Credential and account design

### Account metadata

SQLite stores non-secret account metadata: provider ID, account ID, display label, base URL, default-account flag and timestamps. Each account has an independent keyring entry under the service `app.xyloraq.desktop` with an account-scoped identifier `provider.{provider}.{account_id}`. The legacy OpenAI default identifier `provider.openai.default` is preserved for backward compatibility.

### Secret boundary

- The frontend submits a key once to a Rust save command. Rust wraps it in `Zeroizing<String>` and stores it through `keyring` / the Windows credential store.
- The key is never returned to React, stored in SQLite/localStorage, written to project files, logged or bundled.
- Account metadata writes and credential replacement use a rollback attempt: if credential storage fails, the SQLite transaction is dropped; if SQLite commit fails after the credential change, the previous credential is restored when possible.
- Removing an account deletes its keyring entry and metadata. Default-account reassignment only considers remaining accounts with a credential that can be read.
- Provider account presence is not a usage entitlement. Xyloraq does not log into consumer ChatGPT/Claude/Gemini subscriptions or bypass provider billing; users must supply valid API credentials or a supported self-hosted endpoint.

### Network boundary

A provider receives the text history submitted for inference. OpenAI Responses requests set `store: false`; that is not a promise of local inference or zero provider-side processing. Other APIs use their provider-defined data handling. The Custom endpoint receives the configured key and prompt; the user must trust it. HTTPS is required except for loopback endpoints used for local services.

## 6. Provider adapter details (milestones 0.2 and 0.6)

### 6.1. OpenAI Responses adapter

- Credential: default or account-specific OpenAI key in the operating-system credential store.
- Model catalog: authenticated `GET /v1/models`, bounded cursor pagination (up to 50 pages of 100 records).
- Inference: authenticated `POST /v1/responses` with `stream: true` and `store: false`.
- Input: up to 50 recent `user`/`assistant` text turns and 200,000 aggregate characters. Frontend callers cannot inject system/developer messages through this command.
- Streaming: forward `response.output_text.delta`; only `response.completed` is success. `response.failed`, `response.incomplete`, errors and unexpected EOF are non-success.
- The model catalog does not prove Responses/tool/vision support for each model, so capability fields remain unknown unless an adapter-specific source proves them.

### 6.2. Gemini GenerateContent adapter

- Catalog: authenticated `GET /v1beta/models`, up to 20 pages, filtering models that list `generateContent` in supported generation methods.
- Inference: `POST /v1beta/models/{model}:streamGenerateContent?alt=sse`; assistant turns map to Gemini role `model` and user turns map to `user`.
- Model identifiers are validated before being placed in a URL path. Gemini `MAX_TOKENS` and non-`STOP` finish reasons are surfaced as incomplete/error states, with any partial text retained.
- This adapter uses GenerateContent because current Xyloraq history stores plain user/assistant text. Gemini Interactions is the recommended newer API path, but stateless Interactions use requires replay/persistence of native intermediate steps; do not switch until Xyloraq stores that state without loss.
- Text input/output and streaming are reported only from the adapter's supported-generation contract. Vision, audio and tools remain unknown until reliably established.

### 6.3. Anthropic Messages adapter

- Catalog: authenticated `GET /v1/models` with bounded pagination and the current `anthropic-version` header.
- Inference: `POST /v1/messages`, `max_tokens` bounded to 4096 for this first text-only integration, with `stream: true`.
- Streaming: parse message/content block events, forward text deltas, complete only on `message_stop`, and surface `error` events. `stop_reason: max_tokens` is treated as incomplete rather than success.
- System/developer messages, multimodal content, tool use and model-specific vision capability are not exposed through the current normalized request.

### 6.4. Groq, OpenRouter and Custom compatible adapters

- Catalog and chat use the OpenAI-compatible `/models` and `/chat/completions` shapes.
- Groq uses its documented OpenAI-compatible endpoint. OpenRouter uses its model catalog and Chat Completions endpoint; optional model metadata is mapped only when present.
- Custom endpoint base URLs must be HTTPS, except HTTP loopback. URL user-info, query strings and fragments are rejected. The account key is sent as a Bearer credential to the exact configured host.
- The compatible stream parser supports bounded SSE events and normalized mid-stream error events. `finish_reason: length` and `content_filter` are not marked as successful completions.
- The current adapter does not normalize vendor-specific tool calls, reasoning blocks, image/audio payloads, JSON-mode differences or provider-specific generation parameters. These require explicit capability contracts before use.

### 6.5. Model catalog and capability bounds

- OpenAI: at most 50 pages × 100 rows.
- Gemini: at most 20 pages × 100 rows.
- Anthropic: at most 20 pages × 100 rows.
- Groq/OpenRouter/Custom: at most 2,500 model rows from the compatible catalog response; a larger response fails explicitly rather than silently truncating the list.
- Gemini/Anthropic catalogs fail explicitly if another cursor remains after the 20-page bound.
- Successful catalog JSON bodies are byte-bounded before deserialization: OpenAI 2 MiB per page, Gemini/Anthropic 4 MiB per page and compatible endpoints 8 MiB per response. HTTP error bodies are capped at 64 KiB; SSE buffers/events are capped at 2 MiB.
- The provider HTTP client disables redirects so API keys and prompt bodies are not transparently replayed to a different host. A redirect response is surfaced as an error; canonical provider endpoints are used directly.
- Model catalogs are cached in application memory only in 0.6.0; refresh re-queries the provider. Catalog metadata is not persisted to SQLite.
- Context windows and prices are displayed/stored only when returned in the provider's model metadata. No local estimate of remaining token balance is invented.

## 7. Event contract

The backend streams events to the UI using Tauri events. Keep payloads small and scoped with a request ID.

Current events:
- `assistant-stream-delta`: `{ requestId, delta }`
- `assistant-stream-complete`: `{ requestId, responseId }`

Planned task events:
- `task.started`, `task.plan.updated`, `task.step.started`, `task.step.completed`
- `tool.proposed`, `approval.required`, `tool.started`, `tool.output`, `tool.completed`
- `provider.switched`, `task.checkpoint`, `task.completed`, `task.failed`, `task.cancelled`

Always unsubscribe frontend listeners when the component/request ends. If event volume becomes high or ordering-sensitive, use Tauri Channels rather than unbounded event emission.

## 8. Model routing and fallback policy

### v0.6.0 source foundation

- Model keys are stable across provider accounts: `provider:account_id:model_id`.
- The backend exposes a pure fallback-candidate ranker. It excludes the requested model, caller-excluded keys, deprecated models and any model whose `text_input`, `text_output` or `streaming` support is not explicitly `true`.
- Ranking prefers the same provider/account, then another account under the same provider, then a cross-provider candidate. It does not fabricate price, quality, token balances or model performance scores.
- The `Auto` composer item remains disabled/preview-only. The user must choose a specific model; candidate ranking is not currently presented as an interactive Provider Hub feature.
- There is no automatic retry, `Retry-After` scheduler, cross-provider dispatch, budget enforcement or checkpoint-aware provider switch in this milestone.

### Requirements before automatic fallback is enabled

1. Resolve request modality and required capabilities before ranking candidates.
2. Prefer explicit user-selected model/account over Auto policy.
3. Verify account credentials and enabled state; do not create accounts or bypass billing.
4. Distinguish rate limit from quota/billing, authentication, permission, model access, context length, overload and malformed request.
5. Read and honor provider `Retry-After` where available, with bounded attempts and backoff.
6. Retry/fallback only before any assistant text is committed. After partial output, mark the turn failed/incomplete and ask the user to continue explicitly rather than replaying the whole prompt.
7. Persist request state, provider attempt history, normalized model capability snapshot and checkpoint before switching.
8. Preserve the same logical task ID and execution journal. Never rerun a completed file write, terminal command or external side effect.
9. Enforce user-configured budget/account priorities only when cost and usage data are available and sufficiently fresh.
10. Show every provider/model switch, reason, account and cost estimate to the user.

Fallback is allowed only to a user-configured account with a valid credential and compatible capability set. A provider failure is not permission to silently send data to a new vendor; the app must respect the user's selected fallback policy and data-transfer consent.

## 9. Agent and permission policy

### Current implementation update — bounded AI planning and unified workspace/MCP tool calling

The Agent Tasks page has two model-assisted stages. First, the user selects a connected model and requests **Generate AI plan**. Rust claims the task as `planning`, sends only the task title, goal and project instructions to the selected provider, validates a bounded JSON response (1–20 steps), and stores all steps in one transaction. Provider-specific non-streaming completion adapters cover OpenAI Responses, Anthropic Messages, Gemini GenerateContent and OpenAI-compatible endpoints (Groq/OpenRouter/Custom). Provider parsers reject incomplete/truncated results and the plan parser rejects unknown fields, malformed/empty/oversized plans and overlong step text.

After a plan exists, the user can click **Run Agent (up to 5 actions)** to start a bounded Rust-owned run controller. A Tauri command persists the run record in `agent_runs`, claims the task and spawns a backend worker that is independent of the React page lifetime. The worker sends the task, current step, project instructions, permission-filtered tool schemas and compact recent tool history to the explicitly selected provider/account/model. The model returns one strict JSON decision; Rust accepts only `tool_call` or `no_tool`, rejects unknown fields and unavailable tool names, and validates typed arguments again before creating a proposal.

## Unified Tool Gateway — MCP integration (26/12/2026)

The Agent tool catalog now combines two independently filtered sources:

- Workspace tools are included only under the project's explicit Read/Write permission: `workspace.list_directory`, `workspace.read_file`, `workspace.search_text` and create-new-only `workspace.create_file`.
- MCP aliases (`mcp.<tool-id>`) are included only when the server remains trusted, enabled and connected with a live, non-retired stdio session. The stored JSON schema is validated when discovered and arguments are revalidated before the proposal is persisted. A direct frontend invocation of the generic workspace proposal command cannot inject an MCP alias; MCP proposals must come from the runtime's live filtered catalog.

**MCP tool calls always require an explicit Agent approval.** Even tools whose descriptions suggest a read-only operation are treated as external actions and are never auto-executed. The proposal is saved to both `tool_executions`/`tool_approvals` and `mcp_tool_approvals` in one SQLite transaction; the records share the same execution ID and exact MCP arguments are retained in the MCP journal while a bounded envelope is kept in the generic Agent journal. Approve/deny updates both approval rows transactionally. The Agent worker stops in `awaiting_approval`; after the user approves, Rust rechecks the MCP approval, connected session, trusted/enabled server and current schema. Immediately before RPC dispatch, it changes the generic execution and MCP approval from `approved` to `running` in the same SQLite transaction. If either conditional claim fails, both changes roll back. Disconnect/disable/revoke either wins before this paired claim (and cancels both journals) or is rejected after it; pre-dispatch failure and task-paused cancellation also reconcile both journals transactionally. The bounded MCP RPC then records its result in both journals. The worker does not automatically continue after approval/execution; the user starts another Agent run explicitly.

The same gateway maintains cancellation consistency. Disconnect, trust revocation, server disable, catalog refresh and startup recovery cancel unclaimed MCP approvals and their linked generic Agent approval/execution in one transaction, close the waiting Agent run, return its step to `pending` and pause the task for review. A claimed call that may already have caused an external side effect is not downgraded to a clean cancellation: timeout, transport/RPC failure, unsupported asynchronous response or journal-finalization conflict yields `unknown`, retires the exact session and blocks automatic replay. Calls already running prevent ordinary disconnect/disable/revoke until they finish or become uncertain.

The run controller remains bounded to five model/tool decisions per user-started run. Workspace read/list/search tools can execute under project Read access; create-file and every MCP call pause for explicit approval. File creation uses create-new semantics and cannot overwrite an existing file. The generic execution journal, related step state and final result are updated transactionally. Successful workspace read results are returned to the model for subsequent turns in the same batch. After an MCP approval or write approval, the run ends and the user starts another run explicitly; plan-step completion remains a separate user action. The model never receives a shell, arbitrary process, Terminal or Computer Control tool.

The current decision contract is JSON-over-text using the existing non-streaming provider completion adapter, not provider-native function calling. The worker persists its run ID, selected provider/account/model, progress counters and current status in `agent_runs`; it emits `xyloraq-agent-run` events for the UI and continues if the user navigates away from the Tasks page. This is bounded, user-started execution—not an autonomous service or integration with the chat streaming pipeline. The worker remains inside the Xyloraq process; closing the app interrupts it, and startup recovery never automatically replays an action. MCP servers do not auto-start after restart. A `workspace.read_file` result or MCP result can contain local/private or external data; tool history and prompts sent to the selected provider must be treated as data transfer. The UI discloses task/step/context transfer before asking the model. History is compacted and prompt size is capped, but these limits are not a general secret scanner.

Pause and Cancel first persist the task-state transition and then signal a Rust `CancellationToken`. When the model request is pending, cancellation drops the HTTP future and prevents a stale proposal from being committed. A workspace action or MCP RPC already claimed by its executor cannot be interrupted as if no effect occurred; uncertain side effects become `unknown` and are never automatically replayed. Worker failure or uncertain side effects mark the task/step interrupted. Finalization updates the execution journal and linked step in one SQLite transaction; unstarted cancelled approvals return their step to a reviewable state.

Progressive Skill activation, bounded reference loading and context budgeting are now implemented in source. The next architecture step is to complete deterministic transport/fault-injection coverage for providers and MCP, then run native Windows integration acceptance for Computer Control and the complete Agent lifecycle. Provider-native function calling, auto-started MCP servers, terminal access and Computer Control routing remain outside the Agent loop until separate policy, sandbox and acceptance work is completed. The Rust Tool Gateway now includes source tests for atomic paired claim, rollback, pre-dispatch fail/cancel and cross-journal invalidation, but these tests must still be compiled and executed with Cargo and validated with live MCP servers on Windows; source checks and SQLite SQL simulations alone are not runtime proof.


### Work mode vs permission mode
Work mode describes the workflow, not its authority. Ask is the normal chat mode. The Chat composer’s Plan and Agent entries are navigation shortcuts to Tasks: Plan opens persistent task planning, while Agent opens the bounded, approval-gated Agent task workflow. Goal orchestration is not available in this release. Permission mode independently describes access: Read-only, Project Access, Full Access or Computer Control. A work mode never grants permissions by itself.

### Required tool path
```text
Model tool proposal
  → validate schema
  → resolve workspace/account
  → policy check
  → approval if required
  → execute typed tool
  → persist intent and outcome
  → return result to model
  → verify postcondition
```

The permission engine lives in Rust and cannot be overridden by model text, tool output, README instructions, web content, skill files or plugin metadata.

### Previous implementation boundary (0.4.0)
- Task records, plan steps, task lifecycle commands and restart recovery are stored in SQLite.
- Project read and new-file permissions default to denied and are managed per project.
- The tool catalog currently contains `workspace.list_directory`, `workspace.read_file`, `workspace.search_text` and `workspace.create_file` only.
- Read tools require explicit project read permission. Credential-like files and sensitive folders are excluded by default.
- `workspace.create_file` requires explicit project write permission and a separate approval. It uses create-new semantics: an existing file is never overwritten. Parent folders must already exist.
- Paths are relative to the selected project root, validated in Rust and accessed through `cap-std` 4.0.3 directory capabilities. The OS ambient authority is used only to open the folder the user explicitly registered; subsequent tool paths are relative to that directory handle. Symlink directory entries are rejected/skipped; this is defense-in-depth, not a claim that every filesystem race is eliminated. Keep `cap-std` pinned at 4.0.3 or later because versions through 4.0.2 had a critical symlink-following sandbox escape advisory.
- Tool intent is persisted before execution. Status updates use conditional database writes; an action is not automatically replayed after interruption.
- Approval screens show the stored action arguments before the user approves.
- Historical 0.4.0 boundary: the Tasks page initially managed records and approvals manually. The v1.0.0 Agent Runtime later added a bounded five-action loop; the current source milestone moves its controller into Rust with persisted run records and cancellation tokens. It remains separate from the chat streaming loop and does not expose MCP, Terminal or Computer Control.

### High-risk operations
Destructive file operations, broad system modifications, software installation, sending local data externally, privilege elevation and computer-control actions require explicit policy/approval. Full Access must not bypass Windows UAC or security boundaries. Screen capture and virtual cursor activity must be visible and immediately stoppable.

## 10. Windows developer and computer runtime

### 10.1. Developer runtime (0.5.0 source implementation)

- `portable-pty` 0.9.0 provides the PTY abstraction; its native Windows implementation uses ConPTY. `xterm.js` renders the terminal in the React layer.
- Terminal output is sent through the Tauri event `terminal-event` as bounded base64 chunks. Base64 is used to preserve byte boundaries across event chunks; the frontend decodes bytes before writing to xterm.
- The frontend terminal component stays mounted while hidden so navigation does not recreate the PTY view or lose xterm scrollback. The backend process session remains owned by the Rust terminal state.
- PowerShell 7 is preferred when found under Program Files; Windows PowerShell is the fallback. Command Prompt is also supported. The frontend selects only these fixed shell identifiers; it cannot supply executable paths or startup arguments.
- The working directory must be a registered project root or a canonical relative subfolder within it. This controls the initial shell directory only. **It does not sandbox the shell**; interactive commands run with the current Windows user's privileges and can access other paths permitted to that account.
- The process environment is cleared and a small allowlist of Windows variables plus `TERM`/`COLORTERM` is re-added. This reduces accidental provider-key inheritance but is not a security boundary: the shell may still read credentials and files available to the user.
- Per-session limits: 32 MiB output, maximum lifetime 4 hours, bounded input and terminal dimensions. The app allows at most 3 active sessions and retains at most 12 session records.
- On Windows the shell process is attached to a Job Object with `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`. Stop and lifetime expiry terminate the Job Object; the termination operation is serialized and idempotent. Closing the application's final job handle also terminates remaining descendants. Setup failures attempt a `taskkill /T /F` cleanup and direct process termination where possible.
- Each approved project-check command is attached to a separate Job Object. The handle is closed before output-reader threads are joined, so a background child cannot keep inherited stdout/stderr pipes open indefinitely after the parent command exits. If Job Object creation/assignment fails, the command is stopped through the fallback cleanup path and the check fails closed. Git diagnostics use fixed read-only arguments, disable pager/fsmonitor/external diff/textconv behavior as relevant, and have a shorter direct-child timeout.
- Both terminal and project-check Job Object assignment currently happens immediately after process creation, not atomically in the process-creation call. A child could theoretically start before assignment; nested-job compatibility, this startup window and cleanup behavior are explicit Windows verification items. Job Objects are lifecycle cleanup, not a sandbox or CPU/memory quota.
- Live terminal sessions, PTY handles and xterm scrollback are process-local and are not persisted to SQLite or restored after Xyloraq restarts. Closing the app closes the Job Object handles as Windows terminates the app process.
- Interactive sessions are user-operated. No AI tool currently writes to terminal input or reads terminal output. This separation is intentional until a dedicated agent process-execution policy and per-command approval are designed.
- Git diagnostics use fixed, read-oriented `status`, `diff` and `log` operations. All disable the pager and Git fsmonitor hook; `git diff` also disables external diff and textconv. No Git write action or user-supplied argument list is exposed.
- Project checks are fixed actions (`cargo test`, `npm test`, `npm run build`, `python -m pytest`). A proposal is one-use and expires after 90 seconds. Each check is bounded by a 10-minute timeout and 1.5 MiB per output stream. A Windows Job Object with kill-on-close is used to clean up child processes and release inherited output pipes, but these commands still execute project-controlled code with the current user's privileges and are not sandboxed.
- The project-check environment is cleared and populated from a limited variable allowlist. This is hygiene, not isolation.

### 10.2. Computer Control runtime (0.8.x source foundation)

- The Windows-only `computer` module uses the `uiautomation` crate for desktop capture, accessibility-tree inspection and input dispatch, with `windows-sys` for virtual-desktop coordinates and wheel events. UIA COM objects are created inside blocking workers, not retained across async tasks.
- Capture is manual and on demand. It covers the virtual desktop, including negative monitor origins, and is capped at 10 million pixels / 40 MiB BMP before base64 encoding. The data URL is returned directly to the local frontend and is not written to disk, SQLite or provider requests by this feature.
- UI inspection uses the control view, depth at most 4 and at most 180 elements. It exposes bounded element names, control type, class, automation ID, rectangle, enabled/offscreen flags and password classification. It does not request ValuePattern or text-field contents. If password classification fails, the field is treated as sensitive; names are also hidden for common value-bearing edit, document and combo controls so a UIA Name property cannot accidentally expose editable content.
- Computer Control is disabled on startup. The user must explicitly enable it. A proposal is stored only in process memory, expires after 60 seconds, is capped at 8 pending items and is consumed before dispatch so it cannot be replayed. Disable and emergency stop clear pending proposals.
- Supported actions are left/right click, literal text input, an allowlisted single key, and bounded wheel scrolling. Coordinate actions are checked against the current virtual desktop both during preparation and immediately before dispatch. Text is capped at 4 KiB. The approval view presents the complete exact text payload and locks the action form until the proposal is approved or discarded; the backend rejects unrelated fields for each action type. Type/key operations wait 2.5 seconds after approval for a foreground handoff, reject keyboard input while Xyloraq owns the foreground window, and fail closed if focused-element password status cannot be read or is true.
- F12 requests emergency stop while the Xyloraq window is focused; the page also provides a visible Stop now action. This is not a system-wide hotkey, and a low-level input already being dispatched cannot be retroactively withdrawn. Stop prevents subsequent input dispatches and clears unclaimed proposals; an input already sent to Windows cannot be recalled.
- Each native computer operation is protected by a read side of a shared operation gate. Input injection, screenshot capture and UI Automation inspection all acquire this gate with the current generation. Stop first invalidates generation/state, then waits for the active operation guard before returning; text actions release the guard between 32-character batches so Stop can block subsequent batches. A capture/inspection already running when Stop begins is discarded after its post-operation generation check, and a new observation cannot start after the stop transition. A native input already executing cannot be recalled. Password focus is re-read immediately before each text batch and key send. Capture and UI-tree results are discarded if the control generation changes while the observation worker is running. The local UI clears its in-memory screenshot/tree previews when control is disabled or stopped. The post-dispatch record distinguishes confirmed input-API dispatch from target-application success and attempts to read back the current pointer position. A failed pointer readback does not turn an already-dispatched action into an automatic retry. It does not infer that the target application completed the intended operation. The UI overlays the last pointer position on the next manually captured preview. Prepare, screenshot and UI-inspection requests also carry the generation from the UI status snapshot. The backend rejects a stale request before it schedules work; pending-approval creation holds the control-transition lock through the active-state check and registry insertion, so a late prepare request cannot insert an approval after Stop has cleared the registry.
- No model-driven tool loop, continuous screen polling, screenshot persistence, remote screen transfer, arbitrary key chords, clipboard injection, drag operation, secure-desktop interaction or automatic elevation is implemented. UAC/elevated-window behavior, DPI and multi-monitor correctness, Windows build/runtime behavior and emergency-stop latency remain native verification gates.
- Graceful exit sets a process-lifetime shutdown latch without waiting on the native-operation or approval-registry locks. Enable re-checks the latch after its potentially blocking registry operation and restores disabled/stopped state if shutdown began during that wait. A transition that finishes before the latch is set is subsequently invalidated by exit cleanup; native operations still fail closed on the latch/generation check.

Prefer UI Automation where controls expose an accessibility tree; use explicit screen coordinates only when the user has inspected the screenshot. Coordinates are never assumed stable after layout, DPI, focus, resolution or monitor changes. Computer Control remains separate from the interactive terminal and requires a fresh explicit approval for each input action.

### 10.3. Developer runtime command boundary

The terminal has its own state and typed Tauri commands; it is not added to the generic Agent Tool Registry in 0.5.0. The terminal command surface is limited to session creation from a project ID and shell identifier, session listing, input, resize, stop and close. There is no command accepting an arbitrary executable or argument vector.

Project diagnostics run separately from an interactive terminal. Git operations accept only a fixed operation enum. Project checks use a fixed action enum and a short-lived server-side proposal ID; the user must approve before a one-use execution claim. A project-level concurrent-run guard prevents overlapping test/build operations within a registered project.

These boundaries do not make the shell or build runners sandboxed. They only reduce accidental execution surfaces and make user consent visible. A future AI-controlled execution tool must add a separate tool contract, command preview, working-directory policy, environment policy, cancellation semantics and per-execution permission/approval. It must not reuse the user-operated interactive terminal as an unrestricted agent channel.

## 11. Persistence and workspace model

### 11.1. Current implementation (0.5.0)

- Database file: `xyloraq.sqlite3` under Tauri's per-user application data directory.
- Database library: SQLx 0.8.6 with SQLite, compile-time migrations and a Tokio runtime. The current repository Rust toolchain is 1.94.0 to support the pinned Tauri updater release.
- Connection behavior: create-on-first-use, foreign keys enabled, WAL journaling, normal synchronous mode, a five-second busy timeout and a bounded connection pool.
- Migration version is reported to the UI from SQLx's migration table. Migrations are ordered files under `src-tauri/migrations/`.
- No API key or raw provider credential is stored in the database.

Current schema in `0001_initial.sql`:

| Table | Purpose | Important behavior |
|---|---|---|
| `projects` | Registered workspace folder and optional notes | Canonical local path; unique path; no project content copied |
| `conversations` | Chat history and optional project association | Project deletion detaches conversations instead of deleting chat history |
| `messages` | User/assistant content and response state | Foreign-key cascade with its conversation; status constrained to streaming/complete/error/cancelled |
| `attachments` | Library file references | Path and metadata only; deleting a record never deletes the original file |
| `task_checkpoints` | Bounded task snapshots | 1 MiB maximum and explicit task status |
| `project_permissions` | Per-project read/write flags | Defaults to denied; write implies read |
| `agent_tasks` | Persistent goal/task state | Project-scoped status and lifecycle timestamps |
| `agent_steps` | Ordered plan steps | Up to 100 steps per task with constrained statuses |
| `tool_executions` | Tool arguments and execution journal | Unique execution/idempotency identifiers and conditional state transitions |
| `tool_approvals` | Human approval decisions | One approval per execution; pending approvals survive restart |

The frontend saves user messages before requesting a response, creates an assistant placeholder, persists partial stream output at bounded intervals (450 ms) and writes the final/error/cancelled state. On restart, the latest conversation is restored. A response left in `streaming` state is converted to an interrupted/error state and its partial content is retained.

Terminal process sessions, PTY handles, event streams and xterm scrollback are intentionally in-memory only in 0.5.0. They are not restored after application restart; the Windows Job Object handle is released when the app terminates so remaining processes are cleaned up under the configured kill-on-close policy. The database does not currently contain a terminal transcript or resumable shell session.

### 11.2. Workspace boundaries

- Folder selection is native. Rust canonicalizes and validates the selected path before saving it.
- Selecting a project associates new conversations with that project. Project registration alone does not grant agent access.
- Project read/write permissions are stored separately and default to false. Enabling write also enables read.
- Project file tools open a capability-scoped directory rooted at the selected project. User-supplied paths must be normalized relative paths; absolute paths, parent traversal, Windows drive/ADS syntax and backslash paths are rejected. This is an application-level file access boundary for these tools, not an OS sandbox for arbitrary Rust code or future plugins.
- Directory traversal manually checks each path component without following symlinks. Directory search skips symlink entries and common generated folders. Credential-like paths such as `.env` (except `.env.example`), `.git`, `.ssh`, `.aws`, `.azure`, `.kube`, `.docker`, private-key extensions and common credential files are blocked from content reads/search by default.
- Library imports still store metadata and paths only. The agent workspace tools do not implicitly consume Library references.
- Project notes remain local and are not injected into model context.

### 11.3. Safe workspace tool contract

| Tool | Permission | Approval | Bounds |
|---|---|---|---|
| `workspace.list_directory` | Project read | No per-call approval | 200 entries per directory |
| `workspace.read_file` | Project read | No per-call approval | UTF-8 text, maximum 512 KiB; sensitive paths blocked |
| `workspace.search_text` | Project read | No per-call approval | Depth 8, 400 files, 1 MiB/file, 100 matches |
| `workspace.create_file` | Project write | Always required | 256 KiB; parent must exist; create-new only; common credential-like paths blocked |

No overwrite, edit, delete, shell, process, Git or browser tools are included in 0.4. A newly created file's parent must already exist. The tool creates the file with `create_new`; if writing/flushing fails, it reports that a partial file may remain rather than deleting by path and risking removal of a concurrent replacement. The UI displays the exact stored arguments before approval. Approval is bound to one tool execution; the backend re-checks the parent task state and project permission immediately before claiming execution.

### 11.4. Agent lifecycle and recovery

Task statuses: `queued`, `planning`, `ready`, `running`, `awaiting_approval`, `paused`, `completed`, `failed`, `cancelled`, `interrupted`. Step and tool statuses are separately constrained in migration `0002_agent_runtime.sql`.

- Tasks are created under an existing Project. Steps are ordered and limited to 100 per task.
- Adding the first plan step moves a queued task to ready. Pause/resume/cancel are explicit actions. A task can be marked completed only when it has at least one step, all steps are completed/skipped and no pending or uncertain tool action remains.
- A create-file proposal is persisted with arguments and an approval row before the user sees it. Approval does not itself execute the action; the UI follows with a separate execution command.
- Execution is claimed via a conditional status update that checks the latest parent-task state and project permission. A second attempt cannot claim an execution already running/succeeded/failed. Pause and Cancel use conditional SQL updates that also check for an already-running tool; this serializes task-state changes with tool claims so a task cannot be paused/cancelled in the gap between a separate preflight check and the claim.
- On application startup, running tool executions become `unknown`; unclaimed `proposed`, `awaiting_approval` and `approved` executions become `cancelled`; pending approval rows become `cancelled`; running/approval-waiting steps and planning/running/approval-waiting tasks become `interrupted`. The entire recovery pass is one SQLite transaction and is idempotent. Unknown side effects are never replayed automatically; no pending approval survives as actionable after restart.
- If an approved action loses its permission or task-running precondition before the atomic claim, the unstarted action is cancelled and its running task is paused for review. The SQL claim checks both task state and the latest project permission record.
- Tool arguments and results may be stored in the local SQLite journal. The database is not application-level encrypted; avoid passing secrets to tool arguments.

The generic `task_checkpoints` commands from 0.3 remain available, but the 0.4 task/step/tool tables are now the primary runtime journal. Future migrations should add only tables with an implemented consumer and migration tests.

## 12. MCP, Skills and extension model (0.7.0 source implementation)

> Historical milestone note: this section records the original 0.7.0 foundation. Its statements about manual-only MCP routing and the absence of a model-driven loop describe that milestone, not the current v1.0.0 RC implementation. Current Agent/MCP behavior and paired-claim guarantees are defined in Section 9 above.

The extension system is intentionally split into protocol connections, instruction packages and future executable plugins. The word “Plugins” in the UI is a navigation grouping; it does not mean every extension type receives the same execution rights.

### 12.1. MCP client lifecycle

- v0.7 supports local **stdio transport only**, using `rmcp` 3.17.0 with its child-process transport. Streamable HTTP, remote servers, OAuth and server-to-client sampling/elicitation are not implemented.
- Adding a server persists its command, argument vector, optional working directory and environment variable names. Saving a configuration does not launch a process. The user must explicitly choose `Connect & inspect`; no configured server is automatically started at application startup.
- Process launch uses `tokio::process::Command` directly with an argument vector; no shell command concatenation or `cmd /c` wrapper is used by the MCP manager. The process runs under the current Windows user and is **not sandboxed**.
- The environment is cleared and reconstructed from an allowlist of common Windows runtime variables plus user-configured variables. Reserved variables such as PATH, PATHEXT, SYSTEMROOT, COMSPEC, TEMP, TMP, USERPROFILE, APPDATA and related locations cannot be overridden in MCP config. Saved values are stored in the OS credential store, not SQLite.
- A running MCP session is process-local and is represented by an RMCP client in `McpState`. Server configuration, discovered tools, approvals and history are persisted. Session state is not persisted, and the app does not auto-reconnect servers on restart.
- Connect/initialize is bounded to 30 seconds. Tool calls are bounded to 90 seconds. Tool discovery is limited to 20 protocol pages and 300 stored tools. Each input schema is limited to 128 KiB; each call argument object is limited to 256 KiB; serialized result storage is limited to 512 KiB. The result-storage bound is not a transport-level cap on RMCP's already-parsed message allocation.
- Tool schema validation is a bounded preflight check for an object root, required keys, property count and declared primitive types. It is not a full JSON Schema validator; the server remains authoritative.

### 12.2. MCP trust, approval and recovery state

- `mcp_servers.enabled` and `mcp_servers.trusted` are separate states. A server must have an active connection before it can be enabled; a server must be trusted before tools can be enabled.
- Tool execution is manual-only in this milestone. A user selects a discovered tool, supplies a JSON argument object, asks for approval, reviews the exact persisted arguments and explicitly approves or denies the call. A successful connection or catalog discovery does not imply permission to execute tools.
- The approval state machine is `pending → approved/denied → running → succeeded/failed/unknown`, with `cancelled` for invalidated, unclaimed actions. Database conditional updates and transactions guard the claim, disable, disconnect and trust-revocation boundaries.
- Approval records are invalidated when the tool catalog is refreshed, tools are disabled, trust is revoked or the server is disconnected. This avoids reusing an approval against a changed tool definition or stale server state.
- Per-server lifecycle locks serialize connect, refresh, enable, disconnect and removal without blocking operations for unrelated MCP servers. The session mutex also serializes tool preparation, catalog refresh and execution.
- Server-list rendering clones session references under the global map lock, checks process status after releasing that lock, and removes a stale session only under its per-server lifecycle lock after verifying that the map still contains the exact same session reference. This prevents a slow server from blocking unrelated sessions and prevents stale cleanup from deleting a newly reconnected session.
- Immediately before execution the backend holds the session mutex, reloads the current schema, validates the stored arguments again, then atomically claims the approval only if its state is still `approved` and the server is still both trusted and enabled. The same session lock remains held through the RPC so a catalog refresh cannot replace the schema between validation and execution.
- A completed tool-level error is `failed`. A request requiring unsupported elicitation is `failed` without a retry. A returned asynchronous task, timeout, unsupported response or RPC/transport error is `unknown` when side effects may have occurred. Unknown calls are never replayed automatically.
- On the first MCP command after app startup, pending/approved records from the previous session are cancelled, calls that were `running` become `unknown`, and previously enabled server configurations are disabled. The user reconnects, re-inspects and enables a server manually.
- MCP result JSON, error text and tool history are stored in local SQLite. The database is not application-level encrypted; server results may contain secrets or personal/project data and must be handled accordingly.

### 12.3. Agent Skills scanner and trust pin

#### Skills Reference Loader and Agent context management

- Reference selection is a separate, bounded model decision after Skill activation. A Skill's reference file names are treated as untrusted metadata; a model cannot request a file not present in the verified active Skill's listed `references/` files.
- The loader validates the original Skill root, Skill directory and `references/` directory canonical containment, rejects symlinks, nested paths, hidden files and unsupported extensions, then rechecks trust and the `SKILL.md` content hash before reading each reference.
- The reference-selection prompt embeds a JSON example and must remain a Rust raw string literal (`r#"..."#`) so JSON quotes do not terminate the Rust string; a source regression test guards this.
- Context budgets are independent: recent execution history is capped at 8 KiB and oldest entries are dropped first; workspace/MCP tool schemas are capped at 16 KiB; project instructions are truncated safely at a UTF-8 boundary; combined Skill instructions and references are capped at 16 KiB; the complete Agent decision prompt is capped at 48 KiB.
- The reference audit stores only names, relative paths, hashes and sizes. Loaded file contents are sent to the selected provider as untrusted task context and are not persisted in the audit database. These caps are request-level safeguards, not a provider tokenizer or model context-window guarantee.



### 12.3.1. Skills Runtime — progressive discovery and activation
- Xyloraq scans only when the user requests a scan. Roots are user `~/.agents/skills/`, application `<app-data>/skills/` and selected-project `<project>/.agents/skills/`.
- Each skill directory must contain a `SKILL.md` with YAML frontmatter. The required `name` (1–64 lowercase ASCII letters/digits/hyphens, no leading/trailing or repeated hyphen) must match the directory name. `description` is required and limited to 1,024 characters; `compatibility` is optional and limited to 500 characters. Other optional Agent Skills fields are parsed as forward-compatible unknown metadata but are not currently mapped to permissions.
- `SKILL.md` is capped at 128 KiB. A scan checks at most 500 direct child folders per root and 1,500 discovered skills overall. Root boundaries and skill files are checked against canonical paths; symlink roots/files and path escape are rejected. These checks reduce accidental path escape but are not a guarantee against every local filesystem race.
- New skills are always inserted as untrusted and disabled. Preview is a read-only display and does not activate the instructions. Trust and enablement are two distinct user actions.
- The database stores a SHA-256 hash and canonical root for each scanned `SKILL.md`. If the source hash/root changes, a subsequent scan resets trust and enabled state. A complete scan also disables entries that are now missing or invalid; an incomplete scan (unreadable root or scan limit reached) leaves existing entries unchanged rather than treating an incomplete result as proof of deletion.
- Reading a trusted, enabled skill verifies the original path boundary and SHA-256 again. If content changed, the backend revokes trust/enablement and requires a new scan/review.
- The Agent Runtime uses progressive disclosure: a metadata-only catalog of trusted/enabled Skills is supplied to a first model selection call; the model may select up to three exact skill names. Rust rechecks current project scope, trust/enablement, canonical path and SHA-256 before loading selected `SKILL.md` bodies.
- After activation, the model receives only a bounded filename catalog from each selected Skill's direct `references/` folder and may select up to four exact files total. Rust permits only regular, non-symlink UTF-8 `.md`, `.txt` and `.json` direct-child files; absolute, nested, hidden, traversal and unsupported paths are rejected. Each file is capped at 8 KiB and read with a bounded 8 KiB + 1 byte limit; directory scans stop at 256 entries and expose at most 12 sorted valid filenames. Windows device names and trailing-dot names are rejected. All selected instructions plus references are capped at 16 KiB per turn. `assets/` remain unloaded and `scripts/` are never executed.
- Migration 0008 records Skill activation. Migration 0009 records each loaded reference by activation/task/run/skill, relative path, SHA-256, size and timestamp; no instruction or reference body is copied into the audit tables.
- Skill instructions and selected reference files are untrusted context, subordinate to the Agent security policy and Rust permission checks. They cannot grant tools, permissions or approval exemptions. This stage does not load `assets/`, execute `scripts/`, or interpret `allowed-tools` as an execution policy. Resource loading beyond the bounded direct-child references remains future work.
- Filesystem regression-test source covers deterministic sorted discovery, exclusion/rejection of oversized and invalid UTF-8 files, and symlink rejection. These tests must still be executed with the pinned Rust toolchain; they do not replace Windows race-condition testing.

### 12.3.2. Offline Agent policy evaluation and observability

- The source includes `tests/agent-evaluation-cases.json` with 16 deterministic policy-contract scenarios covering exact tool allowlisting, project permission filtering, strict response parsing, Skill/reference membership and limits, filesystem reference boundaries, context-budget failure and safe-resume blocking.
- `scripts/check-agent-evaluations.mjs` validates the manifest, its mapping to Rust test source and key source invariants. Its self-test mutates 17 unsafe patterns and expects all to be detected. The check is wired into npm scripts, quality CI, Windows CI and the aggregate v1 source verifier.
- This is an offline source-policy regression suite only. It does not execute Rust tests, call real providers/MCP servers, measure answer quality, or replace native Windows acceptance.
- Next evaluation work: deterministic fake provider/MCP transports, golden tasks, fault injection around provider/tool/approval/recovery boundaries, and local redacted run tracing with correlation IDs and latency. Trace events must not persist prompts, API keys, auth headers, raw arguments, UI trees or unbounded tool output by default.

### 12.4. Extension UI and deferred plugin runtime

- The Plugins screen contains MCP Servers and Agent Skills tabs. It supports configuration, explicit connect/inspect, trust, enable/disable, per-tool approval, activity history, scanning, preview and trust state management.
- Server commands, arguments, working directory and environment variable names are shown before launch; secret values are never echoed. The user is warned that a local MCP process runs with the current user's privileges.
- There is no third-party native module loader, in-process plugin execution, package installer, plugin marketplace, plugin sandbox or automatic plugin update mechanism in 0.7.0. Future executable plugin types must be isolated from the app process and use a permissioned, versioned host protocol.

### 12.5. Release boundary for 0.7.0

- In the 0.7.0 milestone, the source included MCP and Skills commands, SQLite migration, OS credential integration and the Plugins UI, while MCP calls were manual-only. This is a historical milestone snapshot; the current 1.0.0 RC Agent/MCP route is described in Section 9.
- Rust tests are present but have not been run in the current environment. MCP interoperability, process termination, Credential Manager limits and UI workflows require actual Windows verification.

## 13. Release roadmap

| Version | Target | Exit condition |
|---|---|---|
| 0.1.0 | Desktop foundation | Desktop shell, navigation and reference-inspired UI run |
| 0.2.0 | First provider foundation | Secure OpenAI credential, model catalog, live streaming, cancellation and normalized errors work end-to-end |
| 0.3.0 | Persistence and workspace | Local conversations, project metadata, Library references and migration foundation are implemented; Windows runtime verification remains required |
| 0.4.0 | Agent runtime and safe tools foundation | Task/state records, project-scoped read tools, approval-required new-file creation and non-replaying recovery exist in source; native build and Windows security tests still required |
| 0.5.0 | Developer runtime | Interactive ConPTY sessions, bounded process lifetime/output, read-oriented Git diagnostics and approved project checks are implemented in source; Windows verification remains required |
| 0.6.0 | Multi-provider foundation | OpenAI, Gemini, Anthropic, Groq, OpenRouter and Custom text adapters; account-scoped credentials; normalized catalog/errors; conservative fallback candidate ranking in source. Automatic dispatch and retry remain disabled; native/live verification required |
| 0.7.0 | MCP/Skills foundation | Local MCP stdio, manual per-tool approval, hash-pinned Skills discovery/preview and plugin trust UI are implemented in source; no automatic model tool routing or arbitrary plugin code execution; native verification pending |
| 0.8.0 | Computer control foundation | Source implementation for manual capture, bounded UI tree, one-use approval-gated input, disabled-by-default state, focused-window emergency stop, generation/dispatch gates, graceful-exit handling and process-lifetime database ownership. **Carry-forward acceptance gate remains open:** Windows UI Automation, input dispatch, DPI/multi-monitor, forced termination, database lock behavior and full end-to-end testing must pass on Windows before describing 0.8.x as verified. |
| 0.9.0 | Security & reliability hardening | Development started before the 0.8.x native gate closed; includes atomic approvals, CSP hardening, dependency bootstrap, SQLite backup/integrity/staged restore, performance and signed installer/updater source. Dependency locks are now committed and validated; restore/migration tests, Windows installer/update tests and closure or explicit disposition of all 0.8.x native acceptance remain open |
| 1.0.0 | Stable Release Candidate source snapshot | Source-level checks, committed dependency lockfiles and CI validation are consolidated; stable authorization remains blocked until Computer Control Windows acceptance, signed installers and clean-VM updater tests pass |

### Hardening-phase sequencing decision

The 0.9.0 development source milestone may begin while 0.8.x Windows-only acceptance tests remain open. This avoids blocking source-level security and reliability work on the temporary absence of a Windows runner. It does **not** mark 0.8.x complete: those tests remain release blockers and must be passed by Windows CI/manual verification before a production release or any claim of verified Computer Control behavior.

### SQLite backup, integrity and staged restore — v0.9.3

- Use SQLite `VACUUM INTO` for a consistent standalone snapshot so committed WAL content is included; never raw-copy the active database file as the backup mechanism.
- Create snapshots in a unique temporary subdirectory and publish with no-clobber semantics (hard-link when supported, otherwise an exclusive create-new copy); a destination created concurrently must remain untouched. Never overwrite an existing backup destination. Verify snapshots with `PRAGMA integrity_check`, `PRAGMA foreign_key_check`, SQLx migration-history checks (including the exact embedded description and SHA-384 checksum for every applied migration) and schema-specific required-table checks. The accepted backup size is capped at 8 GiB and recognized Xyloraq schemas v1-v4 are eligible for forward migration.
- Restore must not replace a database file while the application pool is open. The UI stages a validated candidate beside the database and requires restart. Startup obtains the exclusive process lock before inspecting any pending restore, creates a pre-restore snapshot, checkpoints the old WAL, then swaps the file before creating the SQLx pool. Keep rollback handling for interruption between moving the current database and installing the staged one.
- Revalidate the installed database before applying forward migrations and Agent recovery. If it fails, quarantine the failed candidate and restore the previous database where available. Preserve a pre-restore snapshot for manual rollback and expose a Cancel staged restore action.
- Backups are not encrypted and should be treated as sensitive. They contain SQLite user/workspace/history records but not provider/MCP secrets stored in the OS credential store. Restore never replays Agent/MCP side effects; startup recovery continues to cancel unclaimed actions and mark uncertain in-flight actions `unknown`.
- Keep the current schema version constant in sync with the latest migration and update required-table validation whenever a migration is added.
- Windows-specific atomic rename, sidecar handling, forced termination and large database behavior must be covered by native tests before stable release.

### Restore migration compatibility hardening — v0.9.4

- Backup inspection now compares every recorded SQLx migration version, description and SHA-384 checksum against the embedded `MIGRATOR` source in this exact Xyloraq build. A database with structurally valid tables but changed or incompatible migration metadata is rejected before it can be staged or replace the active database.
- Keep SQLx migration files immutable after release. Any schema change must be a new forward migration; do not edit a migration that has already shipped.
- Regression tests cover modified checksum/description metadata and backup publication when a destination already exists or appears concurrently. The tests are implemented in source but require the pinned Rust toolchain to execute.


### Backup source and rollback path hardening — v0.9.5

- Check the active database path with `symlink_metadata` after acquiring the process lock and again after restore reconciliation; refuse to let SQLite open a symbolic link, directory or other non-regular path.
- Check the originally selected backup with `symlink_metadata` before canonicalization. Canonicalizing first would erase evidence that the user selected a symbolic link and bypass the regular-file policy.
- Use the same guarded resolver for both backup verification and restore staging. The resolver requires a regular non-symlink file, canonicalizes it only after the check, then checks for non-empty SQLite WAL/rollback-journal sidecars.
- Before an interrupted restore uses the `.restore-previous.sqlite3` rollback slot, verify that it is a regular non-symlink Xyloraq database and passes SQLite integrity, foreign-key and embedded migration checks. If verification fails, preserve the rollback file and leave the active path unchanged rather than installing an untrusted path.
- Validate the rollback slot before cancellation removes a staged candidate or moves the active database. This keeps a failed rollback check from destroying the only pending recovery candidate; regression coverage includes a corrupt rollback file alongside a pending restore.
- Rust regression tests cover an active database symlink, selected-backup symlink rejection and refusal to install a symlink rollback entry. The Unix-only symlink tests are conditionally compiled; Windows native path behavior remains part of Windows CI.

### Build reproducibility and security configuration

- Node.js `22.16.0` is pinned through `.nvmrc` and npm `10.9.2` is declared in `package.json` `packageManager`; Rust is pinned to `1.94.0` through `rust-toolchain.toml` with `clippy`, `rustfmt` and `x86_64-pc-windows-msvc`. The pin supports the current Tauri updater plugin/toolchain requirements. CI consumes those pins rather than floating on the latest major/stable toolchain.
- Frontend direct dependency versions are exact in `package.json`; Rust dependencies use Cargo version requirements. The reviewed `package-lock.json` and `Cargo.lock` are now committed and checked. Frontend CI uses `npm ci`; Windows build CI uses `cargo test --locked`, `cargo clippy --locked` and `npm ci`; the signed release helper also requires both tracked files and uses frozen install/test commands.
- `.github/dependabot.yml` schedules updates for npm, Cargo and GitHub Actions. It does not replace lockfiles or a full advisory scan.
- Production Tauri CSP restricts `connect-src` to IPC origins. Vite's loopback HTTP/WebSocket origins exist only in `devCsp`. `scripts/check-security-config.mjs` enforces the split and runs in both CI workflows.
- A selected direct-dependency advisory review found the pinned Tauri `2.13.1` beyond the patched thresholds for GHSA-w28w-mhc8-qvjv and GHSA-7gmj-67g7-phm9, and Vite `8.4.6` beyond the patched threshold listed for CVE-2026-140097. This is not a complete graph audit; transitive packages are unverified until lockfiles and registry-based audit tooling are available.

### Dependency lockfile bootstrap — v0.9.2

- `scripts/check-lockfiles.mjs` validates npm lockfile v3 metadata against `package.json`, checks that resolved npm packages carry HTTPS artifact URLs and integrity hashes, and asks Cargo to resolve the native manifest with `--locked`.
- `scripts/prepare-lockfiles.ps1` generates both lockfiles using the pinned local toolchains, validates them, and fetches the exact Cargo dependency graph. It does not run package lifecycle scripts during npm lock generation.
- `.github/workflows/dependency-bootstrap.yml` can be run manually and also responds to relevant manifest/lockfile changes on `main`. It generates and validates both lockfiles, performs a clean `npm ci`, fetches Cargo dependencies, runs `npm audit` and pinned `cargo-audit` 0.23.0, and uploads lockfiles, checksums and JSON reports. On `main`, validated lockfile changes are committed with `[skip-bootstrap]` to avoid recursive runs.
- The reviewed lockfiles were committed on 2026-12-27; dependency bootstrap run #14 and its npm/active-Windows-graph advisory audit completed successfully. Regular frontend CI now uses `npm ci`; Windows and signed-release native commands use Cargo `--locked`. Audit scope and ignored advisories must continue to be reviewed whenever the dependency graph changes.



### SQLite query and MCP lifecycle hardening — v0.9.6

- Add migration `0005_runtime_query_indexes.sql` for measured hot paths: global Agent task ordering; task-scoped pending approval counts and approval history; MCP server-scoped approval history, status cleanup and running-call checks. A partial `(server_id)` index filtered to `status = 'running'` keeps the disconnect/revoke guard independent of the full MCP history size.
- Add a SQLx regression test that applies the real embedded migrations and checks `EXPLAIN QUERY PLAN` for the MCP history, pending Agent approval and MCP running-call queries.
- When an MCP tool result is uncertain (`unknown`) because of a timeout, transport/RPC error, unsupported asynchronous response or unsupported elicitation, atomically mark the session retired before attempting protocol close while holding its session mutex. Pre-cloned/queued callers check this flag after acquiring the mutex, so they cannot reuse the session even if the close handshake fails. Then remove that exact session instance under the per-server lifecycle lock, disable the persisted server and cancel other unclaimed approvals in a transaction; dropping the session relies on the child process's `kill_on_drop` behavior.
- Treat the MCP approval journal finalization as conditional: exactly one row must transition from `running`; otherwise report an uncertain result and require manual side-effect verification.
- Keep known complete tool-level errors as `failed` and completed responses as `succeeded`; only uncertain/incomplete outcomes trigger session retirement. This is not exactly-once execution for external systems.
- Benchmark against a local SQLite fixture built from the project migrations with 1,500 Agent tasks, 45,000 Agent approvals and 100,000 MCP history rows. Query plans selected the intended indexes; median MCP history lookup moved from ~31.9 ms to ~0.039 ms, pending-approval count from ~1.70 ms to ~0.0039 ms, task approval history from ~2.95 ms to ~0.019 ms, and global task listing from ~0.33 ms to ~0.093 ms. These are local Python/SQLite figures, not Rust/SQLx or Windows production guarantees.

### MCP discovery and process-consent hardening — v1.0.0 RC (2026-12-27)

- Bound post-connect MCP `tools/list` pagination to 30 seconds in addition to the 30-second protocol initialization limit. A discovery timeout marks the session retired before a best-effort bounded close, preventing an unresponsive server from holding the session mutex indefinitely.
- Render the local process executable and `argv` as a complete JSON array in a dedicated, scrollable Connect & inspect consent dialog. Do not rely on a native `window.confirm` message for potentially long command text.
- Clarify Windows direct-process launch: use an executable `.exe` (or `node.exe` with a server script argument); `.cmd` and `.bat` aliases are not invoked through a shell.
- Extend the Tool Gateway regression checker with unsafe fixtures for unbounded discovery, stale retired sessions, joined/ambiguous command previews and a truncated/native launch confirmation.
- The source checker and JavaScript fixtures pass in the current environment; Rust compilation and live MCP behavior still require the pinned Windows toolchain and an actual test server.
- Tauri's default application-command surface is documented for future work: before adding a second window/webview, generate per-command permissions with `AppManifest::commands` and apply least-privilege capability grants. The current build contains only the `main` window.

### Rust-owned Agent Run Controller — source milestone (2026-12-26)

- The UI starts a Rust worker via `start_agent_run`; progress and terminal status are emitted through `xyloraq-agent-run` and persisted in `agent_runs`.
- One active worker per task is enforced in process memory and by a partial unique SQLite index for running records. Run history stores selected provider/account/model, maximum actions, current turn, successful action count and the last status message.
- Pause/Cancel update task state first, then signal the worker's `CancellationToken`. A pending provider request is dropped; stale proposals are not persisted. An already-claimed workspace action is not forcibly interrupted.
- The approval wait ends the current run record. After the user approves and executes the exact proposal, they deliberately start another run to continue.
- Startup recovery marks `running`/`awaiting_approval` run rows as `interrupted` and does not auto-resume or replay them. The user may explicitly resume the same run only when the backend confirms that no pending, running or unknown tool execution and no pending approval remains; successful actions are reconciled from the execution journal and the worker continues at the next persisted model turn.
- Native Rust compilation/tests, provider cancellation integration and Windows app-lifecycle tests remain unverified until the pinned toolchain/Windows runner is available.

> Current source version: **1.0.0 — Stable Release Candidate source snapshot**. The final source integrates the 0.9.x security/reliability work, immutable GitHub Actions pinning, strict artifact verification and an exact `v1.0.0` signed-release gate. The version number is synchronized, but the Stable Release is not authorized: reviewed npm/Cargo lockfiles, Windows acceptance, signed NSIS/MSI execution and clean-VM updater evidence remain mandatory blockers.

## 14. Definition of done

A feature is not done merely because the UI exists. Every feature must have:
- A defined interface and ownership boundary.
- Input validation and safe error behavior.
- Unit tests for core logic.
- Integration tests for backend/frontend boundaries where relevant.
- A real Windows test for Windows-only features.
- Clear UI state for loading, success, partial failure and unavailable states.
- Documentation updated in `README.md`, `plan.md` or `task.md` only where needed.
- No secret values in logs, test snapshots, screenshots or repository history.


### Signed Windows installer and updater foundation — v0.9.7

- Build NSIS and MSI in separate Tauri invocations with distinct compile-time updater targets: `windows-x86_64-nsis` and `windows-x86_64-msi`. The static `latest.json` maps each target to its own signed updater archive and matching `.sig` contents; an MSI installation must never receive an NSIS updater package (or vice versa).
- The base `tauri.conf.json` remains updater-disabled (`pubkey` empty, `endpoints` empty, updater artifacts disabled). Release configuration is injected as a temporary overlay only during the signed Windows release build. No private key or Authenticode PFX is stored in source.
- `install_signed_update` rechecks the signed feed and the exact version selected in the UI before download/install. The updater target is compiled into both the plugin builder (for JavaScript `check()`) and the Rust install command. Windows `on_before_exit` marks Computer Control stopped, retires MCP calls and terminates terminal process trees before the installer starts.
- `scripts/build-release.ps1` requires reviewed npm/Cargo lockfiles and pinned toolchains; runs npm/Rust checks and dependency audits; imports a valid Code Signing EKU certificate only for the build; verifies Authenticode signer thumbprints; validates the generated updater signatures/manifest and builds artifacts in a staging folder before publishing the output directory.
- `.github/workflows/release-windows.yml` runs only for matching version tags, deploys through the protected `signed-release` environment, checks that the tag points into `main`, and creates a draft release for manual review. Configure required environment reviewers and protected tag rules before storing release secrets.
- The key-generation helper writes the Tauri private key outside the repository. Only the public key is configured as a repository/environment variable; updater private key, passphrase, certificate PFX and certificate password remain GitHub secrets.
- **Not verified in source-preparation environment:** signed NSIS/MSI binaries, Authenticode chain validity, updater download/install, on-before-exit behavior and rollback were not executed because no Windows runner, release secrets, certificate or reviewed lockfiles are available. The release pipeline must pass on Windows before claiming a signed release is available.

### Signed release pipeline isolation — v0.9.8

- Scope updater private key, its passphrase, Authenticode PFX and password to the single Windows build/sign step; do not expose them to checkout, setup or artifact-publishing actions.
- Split the release workflow into a Windows `contents: read` build/sign job protected by the `signed-release` environment and a dependent publishing job with `contents: write`. Transfer only the validated release-artifact directory between jobs.
- Remove every newly imported certificate returned by the PFX import from the ephemeral runner certificate store after the build, not only the leaf certificate selected for Authenticode verification. Do not remove certificates that were present before the release job.
- Add `scripts/check-updater-wiring.mjs` and run it in quality CI, Windows CI and the signed release script. Check the safe-disabled base config, identical custom target in the JS plugin and Rust updater builder, version recheck, native shutdown callback, distinct NSIS/MSI manifest keys, secret scoping, protected environment and read-only/write-only job boundary. Run the release-artifact verifier fixtures in both regular CI workflows as well as before signed packaging.
- Keep release publication as a draft; the HTTPS `latest.json` feed becomes discoverable only after a human reviews and publishes the draft.
- **Not verified:** the PowerShell script, Authenticode import/cleanup, signed NSIS/MSI packaging, updater installation and job-level secret isolation have static/configuration checks only in this source-preparation environment. A Windows CI run with owner-provisioned signing material is still required.


### Final release readiness and artifact validation — v0.9.9

- Require the release-artifact verifier to receive the expected HTTPS asset base URL for the exact `v{package.version}` tag. Both updater URLs must remain on that exact origin and release path, contain one filename only, and match the expected Xyloraq NSIS/MSI archive names.
- Require an RFC 3339 timestamp with explicit timezone, bounded non-empty release notes, exactly the two supported Windows targets, regular non-symlink manifest/artifact files and exact `.sig` sidecar equality. Require `SHA256SUMS.txt` and verify exact file coverage and stream-checked SHA-256 values for every release artifact.
- Build the complete release set in a private staging directory, copy it to a same-volume publication staging folder, and verify the copied files again before moving the existing output. Preserve an interrupted `.previous` directory; restore it only when the final directory is absent and refuse to delete conflicting recovery data.
- Make certificate cleanup compare the certificate store before and after PFX import in `finally`, so a partial import failure does not leave newly imported signing certificates behind. Existing thumbprints are preserved.
- Add `scripts/check-release-readiness.mjs` to report version/toolchain consistency and known release blockers. Regular CI reports the result; the signed release helper uses strict mode only for `v1.0.0`, while every signed build still requires both reviewed lockfiles and full build/audit checks.
- Keep update rollback claims conservative: the source can recover the local artifact-output directory swap, but automatic rollback of an already launched NSIS/MSI installer is not implemented or verified. Test installer interruption and recovery on clean Windows VMs before marking the updater release-ready.


### Stable release tag gate — v0.9.10

- Restrict `.github/workflows/release-windows.yml` to the exact `v1.0.0` tag. Do not expose signing credentials to `v0.9.x`, wildcard tags or an alternate manual-dispatch path.
- Require both signing and publishing jobs to independently check `refs/tags/v1.0.0`; retain the protected `signed-release` environment and main-history ancestry check.
- Default workflow token permissions to none, grant `contents: read` only to the signing job and `contents: write` only to the dependent draft-publishing job.
- Serialize stable release attempts with a shared concurrency group and `cancel-in-progress: false`, so a retry cannot cancel a running signing/publication operation.
- Add `scripts/check-release-workflow.mjs` and negative fixtures for wildcard tags, manual dispatch, broadened job conditions, widened workflow permissions, cancellable runs and job-scoped signing secrets. Run the checker in quality CI, Windows CI and the signed release helper.
- This is workflow-source hardening only. The exact tag gate does not prove the GitHub Environment reviewers, signing secrets, Authenticode certificate or Windows execution are configured.


### Immutable GitHub Actions pinning — v0.9.11

- Pin every third-party action in all workflows to an approved full commit SHA with the upstream version in a comment. Update to Node 24 action releases where supported by GitHub-hosted runners, and select Rust 1.94.0 through an explicit input to the SHA-pinned `dtolnay/rust-toolchain` action.
- Add `scripts/check-github-actions-pinning.mjs` with positive validation and negative fixtures for floating tags, abbreviated hashes, unknown repositories, wrong SHAs and mismatched/missing version comments. Run it in quality CI, Windows CI, dependency bootstrap and signed-release CI; also run it from the local signed release helper.
- Keep Dependabot's GitHub Actions ecosystem enabled so pin changes arrive as reviewable pull requests. A changed pin is not automatically trusted: the allowlist, action release notes and SHA must be reviewed.
- This improves action-source integrity but does not make hosted runners or all action/toolchain downloads hermetic. Node 24 support on self-hosted runners must be checked against the runner's version.
- **Not verified here:** actual workflow execution, hosted-runner Node 24 compatibility for each job, Rust installation, Windows builds and signed release execution still require GitHub Actions.


### v1.0.0 — Stable Release Candidate source snapshot

- Synchronize `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json` to `1.0.0`; retain the exact `v1.0.0` tag gate and draft-only publication.
- Add `scripts/verify-v1-source.mjs` as a single source verification entry point. It runs the existing CSP, updater, artifact, release-workflow and GitHub Actions pinning checks, then reports release-readiness blockers. `--strict` exits non-zero until every repository blocker is closed and the pinned Node/npm/Rust/Cargo/PowerShell/Windows/frontend dependency environment is present.
- Add a self-test for version drift, unsafe production CSP, wildcard stable tags and incomplete release gate conditions. Run the source verifier and self-test in regular CI and Windows CI.
- Keep the updater disabled in the checked-in base Tauri configuration. Only the protected signed Windows release workflow may inject the public key, feed endpoint and updater artifact settings.
- This is a versioned source snapshot, not a claim that a Stable Release has been produced. Do not create or push tag `v1.0.0`, publish an installer or describe Xyloraq as Windows-verified until the strict readiness report is clear and the Windows acceptance matrix below has passed.

Release acceptance remains blocked by: 0.8.x Computer Control native Windows acceptance; successful protected signed NSIS/MSI pipeline; verified GitHub `signed-release` environment and owner-held signing material; clean-VM installation and installer-specific updater channels; updater interruption/recovery tests. The dependency-lock and active Windows-target audit gates have passed.


## GitHub Actions setup-node cache and lockfile sequencing

- All `actions/setup-node` steps explicitly set `package-manager-cache: false` as a repository policy. The lockfiles are now committed; disabling implicit caching is an optional CI policy, not a dependency workaround. `check-github-actions-pinning.mjs` requires this setting and rejects omission.
- The dependency-bootstrap workflow remains responsible for regenerating, validating and reviewing lockfile changes; automatic setup-node caching does not substitute for dependency verification.
- `check-github-actions-pinning.mjs` enforces immutable external action references and the explicit setup-node cache policy. Re-enable automatic caching only in a separate reviewed change that updates its test fixtures.
- The Windows build workflow runs `verify:v1-source` before native build steps and then consumes the committed lockfiles with `cargo test --locked`, `cargo clippy --locked` and `npm ci`.
- Windows build #101 completed successfully on 2026-12-27: Rust formatting/tests/Clippy, `npm ci`, frontend production build, Tauri NSIS/MSI build, packaging and artifact upload all passed. The downloaded unsigned preview artifact and all three SHA-256 entries were verified locally. This does not close Computer Control acceptance, code signing, clean-VM install or updater recovery.

## End-user Windows installer packaging

- User machines receive a prebuilt NSIS `-setup.exe` (recommended) or MSI and do not require Rust, Cargo, Node.js, npm or Visual Studio.
- The NSIS installer remains current-user scoped. WebView2 uses the silent download bootstrapper fallback; offline installation is not promised.
- The manual Windows CI workflow stages both installers in one artifact folder, includes `START-HERE.txt` and `SHA256SUMS.txt`, and uploads a 14-day GitHub Actions artifact that GitHub offers as one ZIP download.
- Preview installers are unsigned unless Authenticode signing is separately configured. This pipeline does not publish a stable release or enable the updater.


## 15. Product experience, visual system and operations roadmap — 2026-12-27

### Product direction

**Goal:** make Xyloraq feel like a focused Windows developer workspace: calm, legible, keyboard-first, fast under real workloads, and trustworthy when an operation can affect files or the desktop.

Use a blended reference direction, not a clone:
- **Fluent 2 / Windows:** semantic color, typography, spacing, light/dark/high-contrast behavior, and restrained native desktop surfaces.
- **Linear:** strong hierarchy, low-noise work views, concise status and predictable interaction patterns.
- **Raycast:** command/search as a first-class navigation and action surface; make shortcuts discoverable in context.
- **Xyloraq identity:** retain Segoe UI Variable, the blue accent family and the custom title bar; refine consistency rather than replacing the app's visual identity.

Do not migrate wholesale to Fluent UI, shadcn/ui or Tailwind just to obtain a new look. The existing app is React 19 + CSS + Lucide; introduce a small, reusable design system on top of it. Do not add an animation framework until a real interaction requires one.

### Source baseline — findings from the current repository

- **Screen inventory:** the app contains Chat, Projects, Library, Plugins, Accounts, Settings, Tasks, Computer Control and Terminal. Chat, Tasks, Terminal and Computer Control have dedicated workspace components; Projects/Library/Plugins/Accounts/Settings share SecondaryPage and feature panels.
- **Native shell:** Tauri window default is 1440×920, minimum 980×660. The title bar is 44 px high; the sidebar is 258 px expanded and 70 px collapsed. The minimum native width leaves about 722 px for the content area before any page-specific inner gutters.
- **Frontend orchestration:** src/App.tsx is 887 lines / 38,087 characters. It owns cross-page state and statically imports the main workspace components. TerminalWorkspace is mounted in a hidden page layer when another page is active; this preserves state but should be included in startup/idle measurements.
- **Styles and type:** src/styles/index.css is 1,117 lines / 95,016 characters. A source scan found 245 px-form font-size declarations: 216 below 12 px, 139 below 10 px, and a minimum of 7.5 px. These are declaration counts, not a computed count of visible text nodes; audit actual rendered roles before changing them.
- **Color contrast triage:** preliminary contrast calculations against the default surface tokens give light muted text #7b8494 on white ≈3.77:1, light faint text #a4acb9 on white ≈2.29:1, light accent #4778dc on white ≈4.21:1, and dark faint text #728096 on #19222e ≈4.00:1. If used for ordinary text, these pairings need review against the 4.5:1 WCAG AA target. This is a token-level triage, not a full rendered accessibility audit.
- **Responsive rules:** the stylesheet has 16 media-query blocks across 10 distinct max-width breakpoints. Because the native window cannot shrink below 980 px, rules below 980 px do not activate in the desktop app; focus layout testing on 980–1120, 1120–1280 and 1280+.
- **Motion:** five keyframe definitions, seven animation declarations and ten transition declarations exist in the stylesheet. No prefers-reduced-motion rule was found. Keep Emergency Stop immediate and add reduced-motion behavior before expanding animation.
- **Quality coverage:** package.json defines 14 test scripts, primarily custom Node checks/self-tests. It does not declare a React component-testing framework or a Tauri E2E framework. Existing source checks remain useful but do not replace live UI/native acceptance.
- **CI baseline:** on source head 600b2e92, Windows build #105, Quality checks #102 and Format Rust sources #65 all completed successfully. This verifies the current source/build pipeline, not visual correctness or runtime performance.

### Static interaction audit — source-confirmed risks

The following items are code-level findings and should be verified in a live keyboard/visual walkthrough before being treated as user-impacting defects:

1. **Search dialog focus management:** Ctrl+K already opens a local page-navigation search (not yet a full command palette). The search surface has `role="dialog"`, `aria-modal="true"` and `autoFocus`, but no focus loop or explicit focus restoration was found. Verify whether keyboard users can tab behind the open overlay.
2. **Terminal project-check approval dialog:** it declares `role="dialog"` and `aria-modal="true"`, but unlike the MCP launch-consent dialog it has no visible Tab-loop, initial-focus or Escape handler in this component. Check focus entry, containment, Escape/cancel and return to the initiating control.
3. **Chat scroll-follow behavior:** Chat calls `scrollIntoView({ behavior: "smooth" })` whenever the `messages` array changes. Streaming updates can change that array repeatedly; there is no source-level “user is reading older messages” guard. Reproduce while scrolling upward during a long response.
4. **Model/mode selectors:** the two Chat selector buttons toggle custom popovers but do not expose `aria-expanded` / `aria-controls`; no Escape handling was found in ChatWorkspace. Test keyboard opening, selection, dismissal and focus return.
5. **Typography hotspots:** task cards/status labels and approval details use 8–10 px declarations; Computer Control metadata, form labels, tree rows and result summaries also use 8–10 px. Inspect real text density and contrast at 980×660 and 125%/150% scaling.
6. **Terminal startup footprint:** TerminalWorkspace remains mounted in a hidden page layer. Its xterm instance and event listener are initialized while hidden; resize fitting is deferred until it becomes visible. Measure the idle process-group and first-open impact before deciding whether lazy mounting is worthwhile.

The MCP launch-consent dialog already contains a local Tab-cycle and initial focus, making it a useful in-repository comparison pattern. Do not copy that implementation blindly; include focus restoration and appropriate handling of non-button focusable elements where required.

These observations establish a static baseline only. Screenshots, Windows scaling behavior, runtime contrast/focus, startup latency, page latency, CPU and complete WebView2 process-group memory still require a live Windows run.

### Ordered workstreams

#### P0 — Establish the source and measurement baseline

1. Inventory all nine implemented pages and identify the primary workspace components and shared page surfaces.
2. Record the native window geometry, sidebar/title-bar dimensions, stylesheet/type declaration counts, responsive breakpoints, motion declarations, theme-token contrast triage and current test-tooling coverage.
3. Audit the relevant source paths for keyboard shortcuts, dialog focus handling, popovers, Chat scroll-follow behavior, typography hotspots and hidden Terminal initialization. Keep source-confirmed risks separate from runtime-confirmed defects.
4. Provide a repeatable Windows collector at `scripts/measure-ui-baseline.ps1` for labelled screenshots, monitor/DPI and hardware metadata, user-confirmed startup-ready timing, and process-tree CPU/memory samples. Validate PowerShell syntax and the Win32 interop declarations in Windows CI.
5. Record the exact runtime checks that cannot be performed from repository access alone, together with collector limitations, in `ketluan.md`. Do not invent screenshots, measurements, accessibility results or performance targets.

**Exit — repository scope:** the nine-page/source inventory, static metrics, contrast triage, source-level interaction risk list and available CI baseline are documented; the collector is committed; Windows CI validates its PowerShell syntax and native interop declarations; the remaining machine-specific checks and their limitations are explicitly recorded in `ketluan.md`.

**Deferred validation — not a repository P0 blocker:** screenshots across light/dark themes, window sizes and Windows scaling; real keyboard/screen-reader walkthroughs; startup/navigation/streaming responsiveness; CPU/RAM for the full WebView2 process group; and large-history/log behavior require an interactive Windows desktop and a representative workload. Revisit these when that environment is available and before claiming measured performance or final UI accessibility acceptance. P1 may proceed from the documented source baseline, with changes kept incremental and later checked against the real UI.

#### P1 — Build the Xyloraq design system

1. Expand CSS custom properties into semantic token groups: color/surface, text, border, focus, status, spacing, typography, radius, elevation and motion. Provide light, dark, system and Windows high-contrast-compatible mappings. System mode follows the OS color scheme; saving that preference across restarts is part of P2.
2. Keep Segoe UI Variable. Establish a readable type ramp: body text around 14–15 px, controls and labels around 12–14 px, metadata generally 11–12 px, and clear 20–28 px page titles. Reserve smaller type for genuinely secondary metadata.
3. Standardize a 4/8-based spacing scale, control heights, card padding, sidebar width, content gutters, border radii and shadows. Remove repeated one-off pixel/color values from feature styles as those styles are touched.
4. Create shared primitives and variants for primary/secondary/danger buttons, icon buttons, fields, selects, tabs, status badges, menus, dialogs, toast/notification, empty states and inline warnings. Add a reusable tooltip or skeleton only when a concrete screen has a real call site; do not introduce unused UI primitives.
5. Keep Lucide icon semantics consistent: one visual weight/size per control class, meaningful accessible names for icon-only controls, and no icon-only action whose purpose is discoverable only by hover.

**Exit:** the same control looks and behaves the same on every page; switching theme does not expose unreadable hard-coded colors; text and controls pass the agreed contrast/focus/target-size checks.

#### P2 — Refine the desktop shell and core workflows

1. Keep the custom title bar and left navigation, but define a consistent shell grid: title bar, navigation, page header/context, primary work area and optional inspector/detail panel.
2. Make the sidebar width/collapsed state predictable, resizable and persistent. Keep expanded navigation within 224–360 CSS px on desktop, clamp it at compact breakpoints, and support pointer plus keyboard resizing. Add optional inspector/panel width preferences only when a real panel exists. Preserve the current 980 px minimum until every page passes the minimum-width test.
3. Design breakpoints for actual desktop widths (980–1120, 1120–1280, 1280+) and verify the chat composer, task detail, terminal toolbar and Computer Control cards do not collide.
4. Standardize page headers, breadcrumbs/project context, section toolbars, button placement, modal widths, confirmation patterns and page-level loading/error/empty states.
5. Make the existing search surface evolve into a command palette: open with Ctrl+K, search pages/projects/conversations/actions, show page-specific actions for Projects, Tasks, Accounts, Plugins, Library, Terminal and Computer Control, and activate existing workflows rather than duplicate their business logic. Keep Arrow/Home/End, Enter/Escape, IME handling and screen-reader result announcements. Source actions are implemented; Windows keyboard/focus/Narrator acceptance remains in the final acceptance gate.
6. Improve Chat around the composer, model/account identity, streaming state, stop/retry/copy, attachment state and scroll behavior. Streaming now follows output only while the reader remains within 64 px of the bottom; scrolling away pauses auto-follow and reveals a keyboard-focusable Jump to latest action. Message Copy and same-record Retry for the latest failed/stopped response are implemented. The composer can add local file references directly into the active project's Library and shows the visible reference count; Library metadata is explicitly not attached to the prompt or sent to a model. Full composer/keyboard/clipboard runtime acceptance remains in scope.
7. Improve Tasks around a readable run timeline, step status, pending approvals, exact action arguments, cancellation, and a visually distinct unknown outcome with manual recovery guidance. Task detail now nests each tool execution beneath its linked plan step and keeps unlinked executions in a separate group; approval and recovery state transitions remain unchanged.
8. Improve Terminal around session/project identity, visible running/stopped/error state, and clear separation between terminal output and Git/project diagnostics. The session panel now has a persisted 320–640 px height, pointer and keyboard resizing, double-click reset, and xterm refit through ResizeObserver; keep the native session and diagnostic surfaces distinct.
9. Keep Computer Control deliberately utilitarian: disabled-by-default state, clear Stop control, screen-capture status, exact prepared action, approval and result. Never delay or decorate Emergency Stop with animation.
10. Keep MCP server state visibly separate: configured, connected, trusted, enabled and tool-approved are different facts and must not collapse into one green “connected” badge.

**Source exit:** every implemented page uses the shared shell/header, active project context where relevant, page states and responsive toolbar/modal rules; existing primary actions are reachable through the mouse and the Ctrl+K palette.

**Final acceptance gate:** verify every page at 980 px and relevant DPI/theme combinations, then confirm mouse/keyboard reachability, no clipping/overlap, focus return and Narrator/screen-reader announcements on the Windows runtime. This remains intentionally unverified until the consolidated test pass.

#### P3 — Add a motion system, not decorative motion everywhere

1. Define motion tokens for duration, easing and distance. Use short feedback transitions for hover/pressed/focus, slightly longer transitions for menus/dialogs, and consistent panel/page transitions.
2. Prefer CSS for simple states. Use transform and opacity for composited transitions; avoid animating layout/paint-heavy properties unless profiling supports it.
3. Add subtle entrance/exit transitions for menus, dialogs, toasts, sidebars, tabs, status changes and task progress. Use shared-layout animation only where it helps users understand that an item moved to another context.
4. Add a global reduced-motion policy: respect Windows/browser prefers-reduced-motion, expose an in-app “Follow system / Reduced / Full” setting, and replace large movement with short opacity changes or no motion.
5. Avoid perpetual particles, cursor trails, parallax, pulsing cards, animated gradients and broad blur effects. The app is a workbench; motion should explain state, not compete with code or text.
6. Coalesce streamed-message visual updates; do not animate every token or force a render for every transport event.

**Exit:** motion has a written token set, is consistent, does not regress frame time, and every workflow remains fully usable with reduced motion enabled.

#### P4 — Improve frontend architecture and measured performance

1. Split App.tsx into a shell/page registry plus focused domain hooks or feature controllers for chat, providers, projects, preferences and notifications. Keep state close to the feature that owns it; avoid a new global state library unless the measured problem requires it.
2. Split the large CSS file into a few consolidated layers (tokens/base, shell/layout, shared components, feature styles). Avoid creating a separate stylesheet for every tiny component.
3. Introduce route-level lazy loading for Terminal, Computer Control and other less-used feature areas if bundle analysis and cold-start measurement show a benefit. Retain fast initial rendering for Chat.
4. Standardize Tauri IPC wrappers, typed command arguments/results and normalized error types. Evaluate generated bindings (for example tauri-specta) as a small proof of concept before adopting it across the backend.
5. Keep heavy commands asynchronous; use bounded background work for CPU/blocking operations, progress events for long jobs, cancellation tokens/request IDs to reject stale responses, and explicit event-listener cleanup.
6. Never hold a shared mutex/database lock across a long await unless the synchronization contract explicitly requires it. Preserve the existing Agent/MCP atomic approval and uncertain-outcome invariants.
7. Profile React renders before adding memo/memoization. Virtualize only long conversation, task, MCP history or log lists after a threshold is demonstrated by measurements; keep keyboard and accessibility semantics intact.
8. Profile WebView2 memory/CPU and animation paint costs on a clean Windows machine. Do not add will-change globally or disable GPU features as a blanket optimization.

**Exit:** each optimization has before/after measurements, no lost state or duplicated side effects, and no security boundary has been weakened to gain speed.

#### P5 — Establish UI, accessibility and native integration tests

1. Add a frontend test runner and component tests for navigation, theme, forms, empty/loading/error states, modal focus/keyboard behavior, search/command palette and approvals.
2. Add Tauri end-to-end tests with WebdriverIO and @wdio/tauri-service for first launch, window sizing, navigation, chat, provider errors, project permissions, Agent approval/recovery, MCP consent, Terminal lifecycle, Computer Control Stop and backup/restore.
3. Add visual-regression screenshots for the supported size/theme/display-scaling matrix. Keep screenshots as review artifacts, not a replacement for functional tests.
4. Add automated accessibility checks and manual keyboard/screen-reader review. Verify visible focus, labelled controls, dialog focus trap/restore, Escape behavior, live status announcements, 4.5:1 normal-text contrast, and 24×24 CSS-pixel minimum pointer targets where WCAG exceptions do not apply.
5. Run tests on Windows 10/11 with the supported WebView2 runtime, including high contrast, system dark/light, reduced motion, 100/125/150% scaling and clean-user-profile install/uninstall.
6. Keep source safety tests, Rust unit/integration tests, Clippy and the current Windows package workflow in the required CI gate.

**Exit:** the core journeys have automated coverage and every release candidate has passed a repeatable Windows acceptance matrix.

#### P6 — Improve operations, diagnostics and release trust

1. Use structured local logs with operation/request IDs across React events, Tauri commands, Agent runs, MCP calls and provider requests. Redact API keys, tokens, environment values, user prompts, file contents and terminal output by default.
2. Provide an explicit Export diagnostics flow that previews the files/fields being exported and requires user confirmation. Keep automatic telemetry/crash upload off by default; offer opt-in only after documenting exactly what is sent.
3. Add support-oriented diagnostics for database integrity/migrations, provider connectivity, MCP server state, app/runtime version, WebView2 version and updater channel, without exposing credentials.
4. Keep Preview and Stable release channels separate. Preview installers remain clearly unsigned; Stable requires Authenticode signing, updater signatures, protected GitHub Environment and clean-VM install/update/recovery tests.
5. Add an SBOM and GitHub artifact provenance attestation to actual release binaries when repository visibility/plan and workflow permissions support it. Verify attestations; do not treat an attestation as a security audit.
6. Add a release checklist for version/tag, lockfiles, npm/Cargo audit, Rust/frontend tests, installer hashes, signatures, SBOM/provenance, backup compatibility, updater manifest and rollback/recovery.
7. Preserve local-first defaults and the current no-auto-replay policy for uncertain Agent/MCP side effects. Any future telemetry, updater or remote capability must have explicit disclosure and consent.

**Exit:** a user can identify what build they installed, verify its origin/checksums/signature, export a safe diagnostic bundle, and recover from interrupted updates without replaying uncertain actions.

### Recommended implementation order and guardrails

Order: P0 baseline → P1 design tokens/shared controls → P2 shell/core workflows → P3 motion → P4 measured architecture/performance → P5 automated/native QA → P6 release/operations. Do not start by swapping the whole UI framework or adding many animations. Ship each page incrementally and compare screenshots at the same sizes.

Do not weaken any existing boundary while polishing the UI: provider secrets remain in the OS credential store; project permissions remain backend-enforced; MCP starts only after user consent; every MCP call keeps its own approval; Agent runs remain bounded; Computer Control remains disabled by default and user-operated; unknown side effects are never replayed automatically.

### P2 source completion — page consistency and contextual actions
- PageHeading and PageStateNotice provide shared heading and announced loading, unavailable, empty and retryable-error surfaces across Secondary pages, Tasks, Terminal and Computer Control.
- Projects and Library wait for native workspace restoration. Provider Hub distinguishes account-list loading/failure from per-account model-catalog status, retains the last successful account list on refresh failure, and offers a safe retry.
- Tasks show an initial loading state before the first data response. Computer Control distinguishes an unknown initial status from a confirmed disabled/stopped state and offers retry for status errors.
- MCP and Skills track refresh failures independently, so a failure in one tab does not mark the other tab broken. Existing busy guards suppress false empty states during refresh or Skills scanning.
- PageHeading surfaces active project/workspace context only on Library, Plugins, Tasks and Terminal. Search and MCP confirmation dialogs use shared width tokens; headings/notices and existing section toolbars wrap on narrower viewports.
- Ctrl+K includes contextual Accounts, Plugins, Terminal and Computer Control actions alongside Projects/Tasks/Library commands. Actions route through existing handlers and preserve session, consent and approval checks.
- P2 source implementation is complete for currently implemented UI. Library stores local paths/metadata only; actual prompt file-content access/extraction/provider input is not implemented. A right-side inspector has no existing panel surface and its layout preference remains deferred. Windows runtime, keyboard, Narrator and visual acceptance remain the consolidated P2 exit gate.

### P3 source implementation — shared motion increment (2026-12-28)

- Shared duration/easing/distance tokens remain the foundation; status spinners now share one `xyloraq-spin` keyframe and the `--motion-status-spin` duration token.
- Agent Tasks progress now animates `transform: scaleX(...)` instead of changing the fill width. Sidebar navigation, project entries and New chat have restrained pressed feedback using the fast motion tokens.
- The source consistency guard rejects hard-coded transition/animation durations, duplicate status spinner keyframes, layout-width task progress and missing sidebar press feedback. The only intentional literal timing is `0.01ms` in reduced-motion overrides.
- No animation library was added: current hover, pressed, toast and dialog cases remain CSS-first. Motion should explain state and must not become decoration.

**P3 source implementation is closed.** The stylesheet and implemented page/tab/dialog/approval/status motion paths have been audited; durations/distances use shared tokens, entrances use opacity/transform, and the unprofiled sidebar width/min-width transition was removed. Exit transitions remain intentionally absent because the current conditional renderer has no presence lifecycle. Runtime acceptance is still pending: Windows WebView2 CPU/GPU/frame-time profile, Follow system/Reduced/Full keyboard walkthrough, and immediate approval usability. No performance gain or runtime acceptance is claimed until measured.


### P3 page-entry motion increment (2026-12-28)

- Added a single short page-entry effect to direct children of the main page layer, covering Chat, Computer Control, Tasks and secondary pages when navigation replaces the active page component.
- The effect uses only opacity and a small transform with shared motion tokens; the global Follow system / Reduced overrides disable it, while Full remains the explicit OS reduced-motion opt-out.
- Added source-level positive and negative checks for the page-entry contract and explicit Reduced preference.

**Still open:** outgoing-page exit animation is deferred because the current route layer conditionally replaces components without an exit-presence lifecycle. Do not add timers or a dependency just to delay unmount. Windows visual/keyboard acceptance and profiling remain for the consolidated test pass.


### P3 route-key correction (2026-12-28)

Source audit found that the shared `SecondaryPage` component type is reused across secondary routes, so a CSS animation on its root is not guaranteed to replay when only the `page` prop changes. Added `key={activePage}` to force a route-specific remount and added a checker assertion/negative fixture for that contract. This does not change route data or loading behavior; runtime acceptance remains deferred.


### P3 Extensions tab motion (2026-12-28)

- MCP and Skills panel content now enters with one brief opacity/translate transition when its tab content mounts.
- The transition uses shared fast duration, standard easing and small-distance tokens; global Reduced/OS overrides continue to suppress it.
- The source checker now requires the tab panel motion contract and has negative fixtures for missing animation and hard-coded distance.


### P3 sidebar drag transition correction (2026-12-28)

The sidebar's width/min-width transition was also active during pointer resizing, even though the width is updated on pointer movement. Added a short-lived `sidebar-resizing` state for pointer capture; while that state is active, the sidebar transition is disabled. Pointer-up, pointer-cancel and lost pointer capture all clear the state. Collapse/expand and keyboard resizing retain the normal tokenized transition. Runtime responsiveness still needs Windows acceptance; no measured performance claim is made.


### P3 approval surface motion (2026-12-28)

- Added a brief opacity-only entrance to the full-screen Developer approval backdrop and a tokenized pop-in to its inner dialog content.
- Agent Tasks, MCP and Computer Control approval cards use the same short pop-in when mounted.
- No approval callback, confirmation requirement, native invocation or action timing changed. The global OS/explicit Reduced overrides suppress these animations.
- Added source checks and negative fixtures for each approval surface. Runtime operability and reduced-motion acceptance remain deferred to the consolidated Windows pass.


### P3 source closure and handoff (2026-12-28)

The P3 source implementation is complete. All implemented motion uses the shared token system; global explicit/OS Reduced overrides suppress every keyframe; status spinners share one keyframe; page, tab, toast, popover, dialog and approval entrances are covered. Emergency Stop remains immediate. The unprofiled sidebar width/min-width transition was removed to avoid layout animation without measurement. Outgoing-page exit motion is intentionally not introduced: conditional React page replacement has no presence lifecycle, and delaying unmount or adding a dependency solely for exit motion would add complexity without proven value.

**P3 runtime acceptance remains pending** and must be performed in the consolidated Windows pass: CPU/GPU/frame-time baseline, reduced-motion/keyboard/Narrator behavior and approval operability. P4 source work may proceed without treating this acceptance gate as passed.


### P4 source start — preferences ownership extraction (2026-12-28)

- Started P4 on a branch based on the P3 source-closure branch.
- Extracted theme, motion and sidebar preference state/persistence, system color-scheme subscription and viewport resize tracking into `src/hooks/useAppPreferences.ts`. App now consumes the hook and remains the app shell/composition root.
- Preserved storage keys, fallback values, sidebar width breakpoints, collapse state and setter behavior. Extended source consistency checks with the hook boundary and persistence contract.

**No performance claim:** moving state into a focused hook improves ownership and maintainability, but does not automatically reduce App renders or startup cost. Measure before applying memoization or lazy loading. Remaining P4 slices: provider/project/chat/notification controllers, consolidated CSS layers, typed IPC boundary, async/lock-scope audit and Windows/WebView2 profiling.


### P4 CSS layers (2026-12-28)

- Split the 1,900-line stylesheet into four consolidated files: tokens/base, shell/layout, feature styles and shared components/overrides. The split uses contiguous source sections, so concatenating all four files in import order is byte-for-byte identical to the pre-split stylesheet.
- Kept `src/styles/index.css` as the only import used by `main.tsx`; it now imports the four layers in original cascade order.
- Updated the UI consistency checker to read all layers and enforce import order. No stylesheet rule was rewritten or reordered in this refactor.

**Pending:** run Vite/Tauri production build and inspect browser/WebView2 styling in the consolidated test pass. This is structural organization, not a measured CSS performance optimization.


### P4 notification ownership extraction (2026-12-28)

- Extracted toast creation, notification state, manual dismissal and the 4.2-second auto-expiry lifecycle into `src/hooks/useToast.ts`.
- `App.tsx` now consumes `toast`, `showToast` and `dismissToast`; all existing call sites retain the same `showToast(message)` contract and message copy.
- Added source checks and negative fixtures for the hook boundary and auto-dismiss lifecycle.

This is a state-ownership refactor. It does not add a notification queue, change timeout semantics or claim fewer React renders.


### P4 — Provider Hub domain hook (2026-12-28)

Extract provider account/model state and its domain operations from App.tsx into src/hooks/useProviderHub.ts. Keep chat's selected model in the app composition layer because it is shared with Chat Composer and retry, and inject only its value/setter into the provider hook. Preserve the per-account catalog-generation invalidation guard, credential-configured filter, retained last-successful account list on list failure, and selected-model reset after account removal. Add source-level guard coverage and negative fixtures. No behavior, command, payload or visual changes are intended.

**Not claimed:** lower render count, lower memory, faster startup or improved runtime performance. The consolidated Windows test/build/CI pass remains deferred.


### P4 — Workspace records hook (2026-12-28)

Move workspace record collections (projects, conversations, attachments), the three record-refresh callbacks, combined retry and restore-complete/error state into a dedicated hook. Keep active project/conversation identity and startup message recovery in App.tsx: those operations coordinate navigation and chat hydration rather than merely managing lists. Preserve the native command payloads and the rule that last-workspace local-storage IDs are written only after restore completes. Add source-contract/negative fixture coverage; defer its execution to the consolidated test pass.

**No performance claim:** this is a clearer state-ownership boundary, not evidence of lower rendering cost.


### P4 — Typed Tauri IPC boundary (2026-12-28)

Introduce a small typed command map in src/lib/nativeBridge.ts for the Tauri commands currently called by App.tsx, useProviderHub.ts and useWorkspaceRecords.ts. The bridge lazily imports Tauri core and returns a typed invoke function plus isTauri, preserving the existing native-runtime checks. Replace duplicated invoke<T> call-site assertions with command-indexed result inference and narrow the database-maintenance dispatcher to its five allowed commands.

This increment is intentionally bounded: feature components and native commands outside these callers remain a later migration. Verify command names and argument shapes against the current Rust command registrations before broadening the map. No IPC payload or Rust behavior change is intended.

**Validation deferred:** run UI/source consistency checks and the TypeScript/Vite build in the single consolidated test pass. Then continue the feature-component IPC sweep, Rust async/lock-scope source audit and Windows/WebView2 runtime profiling.


### P4 — Feature-component IPC sweep (2026-12-28)

The typed bridge now also covers ProjectPermissionPanel and SecondaryPage's signed-update install command. Keep the plugin-updater package's own download/progress event API separate; only the Tauri install command is routed through the native bridge.

The known component users AgentTasksPage, ComputerControlPanel, PluginsPanel and TerminalWorkspace have now been migrated through the typed bridge. Their feature DTOs are shared in agentTypes.ts/computerTypes.ts/pluginTypes.ts/terminalTypes.ts, and the command arguments/results were reconciled against their current Rust contracts. ProjectPermissionPanel and SecondaryPage's Tauri updater install command are migrated as well. The remaining work is a final recursive src-tree audit for any additional direct Tauri-core call sites, followed by compilation and runtime validation.


### P4 — Terminal and Developer Tools bridge migration (2026-12-28)

TerminalWorkspace's terminal-session and developer-check commands are now on invokeNative. Request, response and event DTOs are shared from src/lib/terminalTypes.ts and were aligned with terminal.rs/devtools.rs. The @tauri-apps/api/event listener, terminal queue, resize notifications, proposal approval and result lifecycle remain unchanged. The remaining P4 step is to complete a recursive source audit for other Tauri core usages, not to migrate the already completed Agent Tasks, Computer Control or Plugins panels.


### P4 — Computer Control typed bridge (2026-12-28)

Move the Computer Control command family onto the typed bridge with dedicated camelCase DTOs aligned to src-tauri/src/computer.rs. Keep ComputerControlPanel's Windows runtime guard, generation-based stale-response protection, observation invalidation, action preflight and explicit one-time approval flow. Emergency Stop remains immediate in the UI, clears local pending approval/observation state before awaiting the native result, and the map now reflects the Rust ComputerStatus result. Add source-contract and negative-fixture coverage. The native action safety lifecycle itself is not refactored in this increment.


### P4 — MCP and Skills bridge migration (2026-12-28)

Migrate the combined Plugins panel onto the typed native bridge while keeping MCP and Skills domains distinct. MCP command contracts model server records, discovered tools, approval-history records and the save/prepare input payloads. Skills contracts model scan warnings, scoped SkillRecord values, SkillContent preview/read and trusted/enabled state. Preserve all current call arguments, null project IDs, approval prepare → decide → execute sequencing, server trust/enabled checks, and Skills trust-before-enable behavior. The render gate remains controlled by App's runtimeReady; asynchronous native operations retain an explicit isTauri check through the centralized bridge.

**Remaining architecture work:** inspect the full src tree for any direct Tauri-core use outside nativeBridge, complete async/lock-scope review, then gather Windows/WebView2 performance/accessibility evidence in the consolidated validation pass. Do not describe the bridge migration as tested until compiler/build/CI has run.


### P4 — Native async/lock-scope audit (2026-12-28)

Source-reviewed AgentRunManager, Computer Control, Terminal and MCP lock ownership and I/O boundaries. The Agent active-run mutex only protects short synchronous map access. Computer transition/dispatch gates are intentional safety serialization; capture and UI-tree observation use spawn_blocking. MCP global session-map locks are short, while per-server lifecycle/per-session client locks intentionally serialize server replacement, discovery, schema revalidation and tool RPC. Stale-session cleanup now drops the client lock before its follow-up database update.

Terminal session creation previously held the global sessions registry across PTY creation, shell spawn and reader/writer setup. Add a shared creation gate to preserve the one-at-a-time capacity check, drop the registry before native startup I/O, then reacquire only to insert the finished session.

**Still required:** Windows/WebView2 measurements for session creation and concurrent terminal actions, MCP discovery/approval/RPC latency, Computer Control dispatch/stop latency, and actual lock contention. Do not infer performance gains from source structure alone.
