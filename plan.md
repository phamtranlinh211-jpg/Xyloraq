# Xyloraq — Product & Technical Roadmap

> This file replaces the previous oversized plan. It is the product-level source of truth for the Codex-inspired direction. `task.md` is the compact active execution queue; implementation details and acceptance evidence belong there or in focused design documents.

## 1. Product objective

Xyloraq is a Windows-first, local-first AI desktop workspace. A user should be able to describe a desired outcome in Chat and have the selected AI decide whether to answer, inspect, plan, or execute work. When execution is needed, the Agent should use approved tools, keep the user informed in the same conversation, verify its results, and continue until the task is complete or genuinely blocked.

The target experience is a unified Chat Agent, not a chatbot with separate Terminal and Computer Control destinations.

## 2. Non-negotiable product principles

1. **Chat is the single user-facing work surface.** Plans, tool activity, files, terminal output, screen previews, approvals, errors and results belong in the conversation timeline.
2. **Automatic intent routing.** Users should not need to understand or manually switch internal execution modes just to ask the app to do work. Normal questions remain normal conversations; requests to create, edit, run, inspect or otherwise act become Agent tasks.
3. **One continuous task lifecycle.** Tool results and approvals must feed back into the same Agent loop. A successful approval must not strand a task or require the user to press Continue for every step.
4. **Actions are evidence-based.** The model proposes actions; native runtime validates and executes them. The app reports success only after a concrete tool result and any required verification.
5. **Explicit scoped authority.** Project, folder, file, terminal, network, MCP and computer permissions are distinct capabilities. Selecting a path as context is not a permission grant.
6. **Fail closed.** Unknown, stale, interrupted or uncertain side effects are never silently retried. Do not widen permissions to make a demo work.
7. **Sandbox and VM are different boundaries.** Developer commands run in an OS-enforced sandbox. Computer Use runs in a separate guest desktop. Neither may silently fall back to the host desktop.
8. **Local-first and recoverable.** Conversations, task state and execution journals remain local by default; restarts preserve known outcomes and mark ambiguous outcomes as unknown.
9. **Provider independence.** Agent orchestration should consume normalized provider/tool contracts while retaining native provider features where available.
10. **Implement first, consolidate validation later.** Keep progressing through the source roadmap; do not interrupt every small slice with a full test cycle. Perform the agreed consolidated acceptance at the final stage.

## 3. Target architecture

```text
Chat composer
  └─ Unified Chat submission
       ├─ Intent router: conversation or execution
       ├─ Conversation path: normal provider response + streaming
       └─ Agent path: persistent task + plan + continuous run controller
            ├─ Context & memory manager
            ├─ Typed tool-call protocol / provider adapters
            ├─ Tool broker + scoped permissions + approvals
            ├─ Workspace/filesystem service
            ├─ Sandboxed developer runtime (shell, processes, Git)
            ├─ Browser and MCP/Skills integrations
            └─ Isolated computer-use provider (QEMU guest on Windows)
       └─ One persisted event/timeline stream, summary and verified result
```

The React frontend is a presentation and interaction layer. Rust owns provider credentials, permission decisions, tool validation, process/VM lifecycle, filesystem operations, durable task state and side-effect execution. The Agent loop must be able to continue from persisted state without relying on a mounted page component.

## 4. Roadmap and exit criteria

### P0 — Unified Chat Execution Engine

**Goal:** remove the behavioral split between ordinary Chat and task execution while preserving natural conversational answers.

Scope:
- Route every normal Chat submission through an intent decision: answer conversationally or start/continue an executable task.
- Keep explicit Agent mode only as an optional force-execute override during migration; it must use the same runtime as automatic routing.
- Persist one user message and attach the task/activity panel to that message.
- Unify status events for planning, thinking, tool proposal, approval, execution, verification, completion, cancellation and error.
- After an approved action succeeds, automatically resume the same task/run controller when further work remains.
- Make Stop cancel provider inference and active tools/processes where safe; resume from the durable journal.
- Ensure tool success is based on backend execution results, never model assertions.
- Keep unsupported actions and missing permissions visible as actionable blockers without losing the user's draft or task.

Exit criteria:
- A plain Chat request such as “create xinchao.html” is routed to execution without manually changing mode.
- A question such as “how do I create an HTML file?” remains a normal answer.
- The task, steps, tool output and final result appear in one conversation and survive conversation switching/reopen.
- Approval followed by successful execution continues the task automatically.
- Rejected, failed, stale or uncertain actions do not continue or replay unsafely.
- One shared Chat lifecycle serves both auto-routed and explicitly requested Agent work.

### P1 — File Workspace & Permission Scope

**Goal:** make file operations useful beyond a registered project root while retaining explicit boundaries.

Scope:
- Add a first-class workspace/folder grant flow that returns a canonical, durable scope identity.
- Support scoped Read/Write permissions, per-folder revocation and least-privilege defaults.
- Treat composer folder context as an actual user-authorized scope, not a prompt-only path hint.
- Support create, read, update, rename, move, delete-to-recovery, restore and directory operations within granted scopes.
- Add file tree, preview, change summary and before/after diff in Chat.
- Verify writes by reopening the destination and checking expected content/hash/metadata.
- Preserve collision safety, reparse-point/symlink defenses and safe recovery.

Exit criteria:
- A user can select a destination folder from Chat and authorize that exact folder.
- Agent can create and update files there without requiring that folder to be the registered project root.
- Files outside granted roots remain inaccessible; revoking a grant immediately blocks later tool claims.
- The timeline shows exact paths and verified changes.

### P2 — Agent Harness & Native Tool Calling

**Goal:** replace the constrained JSON-one-tool decision loop with a capable, provider-aware Agent harness.

Scope:
- Add normalized typed tool-call and tool-result events.
- Use native tool calling for providers/models that support it; retain a guarded structured-output fallback.
- Support multiple tool calls per decision where dependencies allow, sequential chaining where required, and safe parallel execution for independent read-only actions.
- Remove the hard-coded five-turn run cap in favor of configurable action, time, token and cost budgets.
- Implement context compaction, history selection, file/reference retrieval and model-visible task state.
- Persist run checkpoints and resume with the original provider/model unless the user explicitly changes it.
- Add retry rules by operation idempotency and classify side effects as succeeded, failed, cancelled or unknown.
- Prevent duplicate execution across crash/retry/concurrent requests.

Exit criteria:
- Agent can perform a multi-step task without an arbitrary five-turn cutoff.
- Tool calls and results are typed, correlated and auditable.
- Safe read-only work can be parallelized; writes remain ordered and conflict-aware.
- Resume cannot replay an uncertain side effect.

### P3 — Windows Developer Sandbox

**Goal:** allow practical development commands to run continuously inside a real OS-enforced boundary.

Scope:
- Introduce a Windows sandbox provider for shell and all descendant processes.
- Enforce workspace filesystem scope, process lifetime/resource limits, and explicit network policy.
- Keep credentials and host user profile paths outside the default sandbox.
- Provide policy tiers for automatic in-sandbox operations versus operations requiring approval.
- Capture exact command, working directory, environment policy, stdout/stderr, exit status and timing.
- Ensure Stop kills the process tree and invalidates queued commands.
- Never describe a working directory alone as a sandbox.

Exit criteria:
- A command and every child process are restricted by the same sandbox policy.
- Filesystem/network restrictions are enforced by the operating system, not only prompt rules.
- Ordinary low-risk in-sandbox commands can proceed without repetitive per-command approval.
- Escaping the sandbox requires a clear, action-specific approval.

### P3 — Windows Developer Sandbox

**Goal:** allow practical development commands to run inside a real OS-enforced Windows boundary.

Current source direction:
- Windows Agent commands and developer checks use a disposable Windows Sandbox guest when the optional Windows feature is installed; missing support fails closed.
- Only the task workspace and a per-run result bridge are mapped. Tool directories discovered from the host PATH are mapped read-only; the host user profile is not mapped.
- Networking, clipboard, printer, audio and video redirection are disabled. The guest is capped at 4 GiB RAM and 2 vCPU; commands have bounded wall-clock time and output.
- Before sharing, Xyloraq rejects reparse points and common credential-like workspace entries. Only exact low-risk read-only commands auto-run; other shell commands remain approval-gated.
- Task Stop tracks and terminates the guest process. Direct host PTY creation is blocked on Windows rather than falling back to an unsandboxed shell.

P3 source implementation is complete. Interactive PTY sessions remain deliberately unavailable on Windows rather than falling back to the host; persistent task-owned terminal sessions belong in the later integrated Developer Workspace phase. Network access is deny-by-default for every guest run, so commands cannot access the Internet or host LAN. Windows Sandbox must be installed/enabled on a supported Windows edition; unsupported hosts fail closed. Runtime, cancellation behavior, Windows Sandbox schema compatibility, and native resource enforcement remain unverified until Final.

### P4 — Isolated Computer Use

**Goal:** provide independent AI screen observation and pointer/keyboard input without affecting the user's physical Windows mouse or keyboard.

Scope:
- Keep the QEMU/QMP guest as the only raw-coordinate input path on Windows.
- Add QEMU/WHPX detection and guided installation/configuration.
- Add guest disk creation/installation guidance, firmware discovery and boot/readiness detection.
- Add a persistent guest disk mode with explicit snapshot/discard mode as an option.
- Add bounded Unicode keyboard input, key chords, guest-native clipboard shortcuts (without host clipboard redirection) and controlled file exchange.
- Add continuous observe/act/re-observe loops with fresh frame geometry and stale-observation protection.
- Add VM pause/resume/restart, crash recovery, resource limits and teardown.
- Preserve separate desktop, clipboard and filesystem boundaries; no implicit host fallback.

Exit criteria:
- The guest can boot to a usable desktop, maintain state when configured to persist, and recover from restart.
- AI can observe, click, scroll, type and verify inside the guest.
- The host pointer and keyboard are unaffected throughout.
- No guest content or file reaches the host except through an explicit transfer action.

P4 implementation status (source complete; Windows runtime acceptance deferred to Final):
- QEMU supports explicit persistent QCOW2 writes; snapshot/discard remains the safe default and Chat exposes the opt-in.
- Added bounded QCOW2 disk creation through the matching qemu-img binary without overwriting existing files; setup accepts an optional read-only installer ISO and boots from it.
- QMP pause/resume/reset are registered and surfaced in Agent Chat. QMP process run state remains explicitly separate from guest OS readiness; guest input is rejected while paused and observations are invalidated across pause/resume/reset/exit.
- Added a loopback-only QEMU Guest Agent virtio-serial channel. VM status probes `guest-ping` and reports guest OS readiness separately from QEMU process state; Agent Computer Use tools are guest-only and never enable Windows host control. The probe keeps its channel alive during guest boot and ignores the optional QGA connection greeting before matching command replies.
- Added explicit bidirectional file transfer through QGA: user-selected host files (1 byte–2 MiB) are written under the guest Public Documents directory with unique names; guest-to-host reads are restricted to that managed Xyloraq transfer namespace and capped at 2 MiB. No shared host folder or host clipboard is exposed.
- Agent guest click/scroll/type/key tools use task-scoped, single-use observations and refreshed guest previews; physical host input remains fail-closed. Guest `Ctrl+C`/`Ctrl+V` shortcuts operate only within the Windows guest; the host clipboard is intentionally never shared.
- BMP Unicode text (including Vietnamese) is sent through the guest-only Windows Alt+Numpad hexadecimal input path. The Windows guest must enable HKCU\Control Panel\Input Method\EnableHexNumpad=1; supplementary-plane characters are rejected before dispatch.
- VM setup paths, disk/ISO/firmware choices and persistence preference are stored locally across app restarts. This is configuration persistence, not automatic VM resume.
- Added an explicit stopped-VM QCOW2 integrity check (qemu-img check, no repair) and non-overwriting disk backup. VM start and disk maintenance are serialized so they cannot operate on the same image concurrently. Persistent disk startup is gated on a clean integrity check; after stop, unexpected exit, app restart or disk-path change, the check must be repeated. Inconsistent disks are never auto-repaired or auto-resumed.
- Chat polls QEMU process health and reports unexpected process exit; it does not automatically restart a possibly damaged guest. Installer reboot is allowed and boot order falls back from ISO to disk.
- Remaining for Final acceptance: boot a Windows guest with the supplied VirtIO driver ISO, verify QEMU Guest Agent readiness and guest-native clipboard shortcuts, exercise bidirectional file transfer, confirm persistent-disk recovery behavior, and prove host pointer/keyboard independence. Host clipboard redirection remains intentionally disabled; damaged disks are never auto-repaired.
- No end-to-end guest boot or host-input independence claim until Windows runtime acceptance.

### P5 — Developer Workspace

**Goal:** provide the integrated software-development environment expected from a Codex-like desktop app.

Scope:
- Integrated file explorer and editor/preview.
- Git status, diff, branch operations and conflict-aware change review.
- Isolated worktree per task/Agent.
- Task-owned Windows Sandbox terminal sessions with process history across isolated Agent worktrees.
- Controlled project build/run commands inside Sandbox and static HTML output preview; integrated browser for live local apps is owned by P7.
- Artifact and final-change summaries.
- Remote workspace/SSH support after local isolation is mature.

Exit criteria:
- User can inspect every file change, compare diffs, run the project and review the result from the same Chat workspace.
- Parallel tasks do not write into the same working tree by default.

P5 implementation (source complete; consolidated acceptance deferred):
- Native task-owned Git worktrees are created in a hashed sibling directory outside the project tree and Git metadata; IDs, canonical paths, branch identity and repository identity are validated.
- Agent task creation detects Git projects and automatically creates/binds a dedicated task worktree before plan generation when the user has not selected a narrower folder scope. If creation/binding fails, the task does not start execution; a clean unbound worktree is removed, while uncertain/dirty content is preserved.
- Binding creates a scoped read/write grant and updates task.workspace_scope_id atomically; it is refused after tool history exists or if task/project/repository/branch identity does not match. Explicit narrower folder grants are not silently widened.
- Chat restores bound worktree status/diff on task reopen. Completed/failed/cancelled tasks automatically remove only clean worktrees; dirty worktrees are preserved for review. After clean removal, the task-only workspace grant is revoked and the task's workspace_scope_id is cleared transactionally.
- Agent Chat exposes selected-project file browsing, bounded UTF-8 editor/preview, hash-guarded save proposals, new-file creation and recoverable deletion—all requiring explicit approval—plus task Git status/branch/diff/merge review. HTML files can be previewed in a sandboxed iframe with inline scripts enabled but external scripts, network, forms, frames and parent-origin access blocked. Chat summarizes durable task file artifacts, resolves move destinations and opens eligible changed files directly in the scoped explorer.
- Git diff preserves exact whitespace and includes staged changes; output is bounded. Worktree status includes branch inventory and upstream divergence.
- Added task-scoped Windows Sandbox command history tabs and restore them from the durable Agent execution journal when a task is reopened; higher-risk terminal commands require explicit approval. Host PTY is deliberately not used as an unsafe substitute. Added a persistent task-owned Windows Sandbox terminal session with streamed stdout/stderr, interactive stdin forwarding, a 600-second command ceiling, bounded output, process-tree Stop, and per-session working-directory persistence. It maps only the task's permission-checked workspace and a dedicated bridge; task scope is revalidated on commands, input, live polls and idle health checks, and a kill-on-close Job Object contains the Sandbox process. Networking and clipboard stay disabled; sessions close on task completion/cancellation or app shutdown.
- Persistent terminal now supports bounded stdin delivery (including blank Enter submissions), live stdout/stderr, per-session working-directory persistence, Stop and durable run history. The Chat artifact list now opens eligible changed files directly in the scoped explorer and resolves move destinations correctly.
- Task artifacts can now be exported together as a portable USTAR/TAR archive. Export reads each successful artifact again through the task's active permission-scoped workspace tool, records the current SHA-256 values in a manifest, rejects unsafe/duplicate archive paths, caps each file at 2 MiB and the total at 16 MiB, and refuses partial exports when a read or limit check fails. This is source implementation only; archive extraction and Windows UI behavior remain for Final acceptance.
- Added an explicit `npm run build` action inside the task-owned Windows Sandbox with a user confirmation; the resulting `dist/index.html` can be opened in the existing network-isolated static preview. Artifact export and per-task process history are available.
- The persistent Sandbox terminal now multiplexes up to four concurrent foreground PowerShell processes in one task-owned Sandbox session. Each process has its own run ID, stdout/stderr stream, stdin bridge, timeout, output cap and process-tree Stop. The guest worker starts requests independently and polls all process streams without blocking other commands; the Chat process tabs let the user select, inspect, send input to and stop each process separately. Host workspace validation and Sandbox isolation remain shared by the session.
- P5 local-workspace exit criteria are source-implemented: inspect file changes, compare Git diffs, run commands/builds and review output in Chat; concurrent tasks use separate worktrees. Remote workspace/SSH and the live local-app browser remain deferred to P7. More elaborate narrative final-change reports remain a follow-on enhancement; durable file/Git artifact summaries are already available.

### P6 — Multi-Agent & Parallel Work

**Goal:** enable delegation while preserving isolation and merge control.

Scope:
- Subagents, task fork, dependency graph and parent/child progress.
- Dedicated worktree per writing Agent.
- Parallel read-only analysis and independent tasks.
- Shared task budget and cancellation propagation.
- Conflict detection, review and controlled merge into the main workspace.

Exit criteria:
- Independent Agents run concurrently without uncontrolled filesystem collisions.
- Parent Agent can summarize outcomes and request review before integration.
- Stopping one child does not corrupt or cancel unrelated work.

P6 implementation (source complete; consolidated acceptance deferred):
- Migration 0015 adds durable parent-task links and a dependency edge table. A parent can create up to eight direct child tasks; dependencies are limited to sibling tasks in the same project and recursive reachability rejects cycles.
- Agent Chat can create child tasks, select a prerequisite, display child status and dependency edges, and refresh the parent/child graph. The Tasks page labels child tasks so they can be opened and run independently.
- Child tasks start without inheriting the parent's write grant. Chat provisions a separate managed Git worktree and binds a dedicated scope for each child when the selected project is a Git repository. Start and resume fail closed until the child has an active, non-revoked dedicated worktree scope and all prerequisites are completed.
- Cancelling a parent recursively cancels non-terminal descendants, pending approvals, unclaimed executions and active run records. Cancellation is refused atomically if a descendant has a non-cancellable action in flight; after commit, cancellation is signalled to each child Agent, terminal session and vision request. Unrelated tasks are not included.
- Added a reviewed task-to-project merge flow. Preview requires clean source and target worktrees and verifies managed task branch identity; apply requires explicit confirmation and rechecks the target branch, exact target HEAD, source branch identity and clean trees before creating a merge commit. Stale or conflicting previews are refused.
- Added a root-task shared token/cost budget with durable reservations. Each child/parent Agent decision, child plan-generation and parent synthesis request reserves estimated input plus a bounded output allowance before dispatch; SQLite conditional updates serialize reservations across concurrent children. Provider usage settles the reservation into aggregate usage; failed requests release it. If provider usage or model pricing is unavailable while a corresponding shared ceiling is active, the request fails closed before any tool action is executed.
- Added a parent Chat action to start all currently dependency-ready child tasks concurrently. Each child receives its own plan and run, and every run is checked against the same root budget and its own isolated worktree. The scheduler uses bounded task count (maximum eight) and reports started/blocked outcomes.
- Added model-assisted parent outcome synthesis. It waits until all children are terminal, treats child data as untrusted evidence, distinguishes completed/failed/cancelled work and blockers, and persists the generated report in SQLite for restoration when the parent task is reopened.
- Source-level P6 exit criteria are now implemented: isolated parallel children, dependency gating, aggregate token/cost reservation, scoped cancellation, reviewable merge and persisted parent synthesis. Added a model-assisted parent delegation action in Chat: it decomposes the parent goal into bounded child drafts, validates earlier-index-only dependencies (acyclic by construction), creates each child and its isolated Git worktree, and starts the dependency-wave scheduler. The action is user-triggered and budgeted; it does not silently create or execute children without an explicit user action. Native Windows/runtime acceptance remains deferred to Final.

### P7 — Browser, MCP, Skills & Plugins

**Goal:** make the Agent extensible across websites and external applications.

Scope:
- Integrated browser with page navigation, screenshots, DOM/accessibility context and explicit action broker.
- Streamable HTTP/remote MCP in addition to local stdio, with trust and per-tool policy.
- Skills with instructions, references, assets and sandboxed scripts.
- Plugin runtime and application integrations with independent scopes.
- Tool catalog freshness, source trust, revocation and audit history.

Exit criteria:
- Browser and extension tools participate in the same Agent loop and timeline.
- Untrusted pages, Skills, MCP servers and plugin metadata cannot grant permissions or override policy.
- Remote access is disabled until transport identity, origin and credential policy are explicit.

P7 implementation (source complete; consolidated acceptance deferred):
- Migration 0020 adds `mcp_remote_endpoints`, `browser_sessions`, `browser_navigations`, `skill_assets` and `plugin_manifests` (latest schema updated in `storage/mod.rs` backup validation).
- `src-tauri/src/browser.rs` provides the integrated browser backend mounted inside Chat (`ChatBrowserSection.tsx`): HTTPS-only remote URLs with explicit opt-in for loopback (`127.0.0.1`/`localhost`), SSRF blocking for private/link-local/metadata/IPv4-mapped IPv6 addresses, manual redirect validation refusing HTTPS-to-HTTP downgrades (max 5 hops), 2 MiB body cap, script/style stripping, link/control extraction, navigation audit history and untrusted-content banners.
- `src-tauri/src/remote_mcp.rs` adds Streamable HTTP remote MCP with pinned origins, no automatic redirects, OS Credential Manager bearer tokens (`credentials.rs`), explicit trust+enable checks, per-call approval gating and untrusted result flags.
- `src-tauri/src/plugins.rs` adds flat non-symlink Skill asset inventory scanning (64 KiB cap, SHA-256 provenance) and a plugin manifest registry restricted to explicit capabilities; newly registered plugins always start untrusted and disabled with `CHECK (enabled = 0 OR trusted = 1)`.
- Remote extensions UI (`RemoteExtensionsSection.tsx`) is integrated into `PluginsPanel.tsx` with masked bearer-token inputs. `scripts/check-p7-ecosystem.mjs` guards these invariants. Native Windows/runtime acceptance remains deferred to Final.

### P8 — Long-running Tasks & Automation

**Goal:** continue useful work beyond a single foreground interaction.

Scope:
- Background task manager and resumable workers.
- Scheduled and conditional automations.
- Reusable conversation/task context and compact task memory.
- Notifications, review queue, task history and pending-action inbox.
- User-visible time, token, cost and permission budgets.

Exit criteria:
- User can schedule, pause, resume and cancel automations.
- Every background action is traceable and can be stopped or revoked.
- Automation cannot silently expand the scopes granted to the originating task.

P8 implementation (source complete; consolidated acceptance deferred):
- Migration 0021 adds `agent_automations`, `agent_automation_runs`, `agent_task_memory` and `agent_notifications` (schema version 21).
- `src-tauri/src/automation.rs` implements bounded schedule validation (interval 60s–7d, one-time, or conditional), non-negative action/time/token/cost budgets, fail-closed checks refusing revoked or cross-project `workspace_scope_id` bindings, refusal to revive cancelled/completed automations, and durable queued task triggers that preserve the originating scope without widening permissions.
- Startup recovery (`recover_automation_runtime_pool`) marks interrupted `running` automation runs as `interrupted`, emits a recovery notification and never replays them automatically.
- `AutomationInboxPanel.tsx` embeds in `AgentTasksPage.tsx` with a unified pending-approval & notification inbox, background task overview (elapsed time, current step, step progress, token/cost/action budget consumption), automation scheduler controls (create/pause/resume/cancel/delete/run due now), and compact SHA-256-verified project task memory (8 KiB cap). `scripts/check-p8-automation.mjs` guards these invariants. Native Windows/runtime acceptance remains deferred to Final.

### Final — Consolidated acceptance and release

Run the full agreed acceptance only after implementation phases are complete:
- Windows 10/11 install, upgrade and uninstall for NSIS/MSI.
- Chat auto-routing, conversation restoration and long-running Agent flows.
- File permissions, path traversal, symlink/reparse-point, write verification and recovery.
- Windows sandbox escape attempts, child-process cleanup, network policy and cancellation.
- QEMU guest boot, persistent storage, capture/input, host mouse/keyboard independence and crash recovery.
- Git worktree isolation, diff/review, browser, MCP/Skills and automation.
- UI keyboard/accessibility, DPI/multi-monitor, performance, updater/signing and diagnostics.

No phase is considered accepted based only on source presence or a source-contract checker. Record separately: source implemented, automated checks passed, native Windows behavior accepted and release-ready.

## 5. Current implementation baseline (source-reviewed, not runtime-accepted)

Existing foundations to retain and integrate:
- Tauri 2 + Rust + React/TypeScript modular desktop architecture.
- SQLite conversations, projects, tasks, steps, approvals, tool executions and recovery journal.
- OpenAI, Gemini, Anthropic, Groq, OpenRouter and Custom provider adapters.
- Project-scoped file read/write tools with path validation, hash-aware updates and recovery bin.
- Approval-controlled Agent run manager and event timeline.
- Task-scoped PowerShell PTY, output replay and Windows process Job Objects.
- Windows UI Automation observation and pointer-free control actions.
- QEMU/QMP isolated guest capture and guest-only pointer/keyboard dispatch; host SendInput remains fail-closed.
- Local MCP stdio, Skills trust/activation and bounded reference loading.
- Database recovery, provider credential protection, diagnostics and installer workflows.

Important known limits at this baseline:
- Normal Ask/Chat now uses a provider-backed intent router and dispatches executable requests into the same persistent Agent task/runtime; explicit Agent mode remains a force-execute path.
- Agent native tool calling is wired for four provider families. A decision may now contain up to eight independent read-only calls; only an explicit allowlist of workspace reads and terminal-output reads can be batched, and those calls execute concurrently. Writes, terminal mutations, computer actions and MCP calls remain single-call and serialized. The original five-turn SQLite constraint has been migrated to a 10,000-action ceiling. New runs persist configurable action and wall-clock budgets (0 time limit means unlimited), enforced during provider waits and preserved when resuming or continuing after approval. Agent runs now persist provider-reported input/output token counts, estimated token usage for internal Skill-selection/reference calls, usage status, model input/output price metadata and cumulative estimated/reported cost. Token ceilings are enforced before a proposed tool can execute; cost ceilings require known input/output prices and are enforced against provider-reported charges when available or price-based estimates otherwise. Missing provider usage fails closed whenever a token or cost ceiling is active. Usage is surfaced in the Chat run timeline. These totals distinguish measured from estimated usage; they are not represented as exact billing statements.
- Successful approval now dispatches the approved tool and starts the next Agent run in the native runtime; durable run/task reconciliation and completion gates are implemented in source.
- Agent file tools can bind to a canonical per-task folder scope granted from Chat; revoked scopes fail closed and do not fall back to the project root. File create/update reopen and verify their destination content. Full move/delete/restore/directory verification and richer change review remain in P1.
- Agent terminal commands and Windows developer checks now run in a disposable Windows Sandbox guest when the optional feature is installed; networking is deny-by-default, and only the task workspace plus a per-run bridge are mapped. Host PATH tool directories are mapped read-only, common credential-like entries and reparse points are rejected, and task Stop terminates the guest. Interactive PTY sessions are currently blocked rather than falling back to the host; an approval-granted network tier and isolated interactive PTY remain open P3 work.
- QEMU is not bundled; a prepared guest disk is required; guest input has ASCII/key allowlist restrictions and current snapshot mode discards guest writes.
- No multi-Agent worktree manager, integrated browser runtime or background automation manager is present.

## 6. Current phase status

- **P0 — Unified Chat Execution Engine:** source implementation complete. Normal Ask intent routing, continuous native approval continuation, shared Stop, persisted run events, task completion gates and guarded terminal-state reconciliation are in place. No runtime acceptance is claimed before the final consolidated test phase.
- **P1 — File Workspace & Permission Scope:** source implementation complete. Schema 11 introduces durable per-project folder grants; Chat binds the selected canonical folder to each Agent task, defaults to read-only and exposes an explicit Write toggle; the Rust tool broker uses the granted path and current permissions, rejects revoked scopes without project-root fallback, and reopens/verifies file, directory, move, delete-to-recovery and restore destinations. Chat displays bounded directory listings, file previews, mutation summaries and before/after diffs. Runtime acceptance remains for Final.
- **P2 — Agent Harness & Native Tool Calling:** source implementation complete; consolidated runtime acceptance is deferred to Final. Task detail exposes a deterministic typed call/approval/result timeline reconstructed from the durable execution journal. History compaction bounds nested JSON depth, arrays, strings and object breadth. Native function calling and usage normalization are wired for OpenAI Responses, Anthropic Messages, Gemini GenerateContent and OpenAI-compatible endpoints. A decision can contain up to eight independent read-only calls; only allowlisted workspace reads and terminal-output reads may batch and execute concurrently. Writes, terminal mutations, computer actions and MCP calls remain single-call, approval-gated and serialized. The five-turn SQLite constraint is migrated to a 10,000-action ceiling. Per-run action, wall-clock, token and cost budgets are configurable and persisted; time 0, token 0 and cost 0 mean unlimited. Provider usage is recorded where available, internal Skill-selection/reference usage is conservatively estimated, and cost uses provider charges or persisted model input/output pricing. Missing usage fails closed when a token/cost ceiling is active. Approval continuation carries the original start time, action baseline, token/cost totals and configured limits; overdue approvals are expired before execution. Startup recovery resumes only interrupted runs whose journal is reconciled; unknown side effects remain blocked. Workers reject stale identities/checkpoints and missing or mismatched budgets. The former fixed 15-minute cutoff remains removed. Runtime/build/security acceptance remains for the final consolidated stage.
- **P3 — Windows Developer Sandbox:** source implementation complete; runtime/native Windows acceptance is deferred to Final. Agent shell commands, Git diagnostics and project checks use a disposable Windows Sandbox guest; only the task workspace and per-run bridge are writable mappings, while host PATH tool directories are read-only. Networking, clipboard, printers, audio and video redirection are disabled; guest resources, command time and output are bounded. Reparse points, common credential files and Git remotes with embedded credentials are rejected before sharing. Low-risk read-only commands use an exact auto-run allowlist; all other shell commands require approval. Task Stop tracks and terminates its guest; direct host PTY creation is blocked. Windows Sandbox is an optional feature on supported editions, and no fallback to host execution is permitted.

## 7. Change management

- Keep this file focused on product direction, architecture and phase acceptance criteria.
- Keep `task.md` to exactly ten concise active roadmap lines; expand each phase into focused task items only when that phase begins.
- Update this document when a product decision changes, not for every commit.
- Never mark an item accepted because it compiles or exists in source; distinguish implementation from validation.

## 8. P9 Runtime Completion & Remaining Roadmap (from `acd0b39`)

- **P9.1 Background Automation Scheduler & Conditional Evaluator (source implemented):** Real 30s Tokio scheduler in `src-tauri/src/automation.rs` spawned at startup (`lib.rs`), atomic schedule claim, real `generate_agent_plan` + `prepare_agent_run_for_command` + `run_agent_batch` dispatch using saved provider/account/model/budgets (including pricing resolution when `max_cost_microusd > 0`), one-time completion deferred until run finishes, `awaiting_approval` status via migration `0022_p9_runtime_completion.sql`, bounded retry backoff, run history UI, and 4 safe conditional predicates (`file_exists:<rel-path>`, `pending_approvals>=<N>`, `task_failed:<N>`, `memory_key_exists:<key>`) with 60s cooldown.
- **P9.2 Project-Scoped Task Memory (source implemented):** Bounded (3 KiB), relevance-ranked, SHA-256 verified, untrusted project memory injected into Agent planning and decision prompts with provenance; tampered rows and cross-project reads blocked; deletion takes effect immediately.
- **P9.3 Unified Remote MCP Gateway (source implemented):** Remote Streamable HTTP MCP endpoints participate in `mcp.rs` Agent tool catalog, validation, and paired atomic claim execution. Raw boolean `approved: bool` replaced with single-use server-side `approval_id` verified against exact `(server_id, tool_name, arguments_json)`. Covered by loopback HTTP JSON-RPC test.
- **P9.4 Interactive Browser Automation (CDP runtime + Agent tool-calling implemented):** Read-only SSRF-hardened HTTP snapshot (`browser.rs`) plus pure-Rust loopback WebSocket CDP runtime (`browser_runtime.rs`, migration `0023_browser_cdp_approvals.sql`) with RFC 6455 fragmented frame reassembly, isolated temp/persistent browser profiles on Edge/Chrome, denied downloads, DOM/element/console/network inspection, PNG screenshots, and single-use server-side `approval_id` gating for `click`, `fill`, `submit`, and `eval_js`. Verified with real headless Edge E2E smoke test. Approval-gated `browser.navigate`, `browser.inspect`, `browser.screenshot`, and `browser.action` are wired into the Agent tool-calling loop in `agent.rs` (`browser_agent_tool_catalog()`), marking failed `browser.action` outcomes `unknown` so they are never replayed.
- **P9.5 Plugins & Skills Hardening (registry + capability gate + declarative runtime implemented; native arbitrary code execution intentionally disabled):** SHA-256 hash mismatch verification revokes trust/disables plugin; capability escalation resets trust/enabled; `require_plugin_capability` enforces fail-closed checks. Migration `0024_plugin_runtime.sql` adds the `plugin_executions` audit journal backing `execute_plugin_declarative_action` and `list_plugin_executions` for capability-scoped declarative actions (`read_workspace_file`, `fetch_browser_snapshot`, `list_skill_assets`) with UI controls in `RemoteExtensionsSection.tsx`. Arbitrary native plugin code execution is not implemented.
- **P9.6 Unified Agent UX & Budgets (source implemented):** Single source of truth `src/lib/agentBudgets.ts` shared across Chat, Tasks, and Automation UIs; fixed `5 actions` vs `10,000` UI mismatch; explicit separation of read-only host screen analysis vs isolated QEMU guest Computer Use.
- **P9.7 Native Windows Acceptance (automated CI green on `c95b24b`; pending re-run for schema v24 batch; host hardware acceptance PENDING):** Clean-VM NSIS/MSI install/upgrade/uninstall, Windows Sandbox isolation, QEMU WHPX guest interaction with concurrent physical host mouse/keyboard independence, and long-running soak/recovery verification require an elevated Windows host with WHPX/QEMU/Sandbox/MSVC.
