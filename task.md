# Xyloraq — Task Tracker

## Product direction update — Unified Chat Agent (31/12/2026)

**User decision:** Terminal and Computer Control must no longer exist as separate user-facing pages or standalone destinations. Both capabilities are to be integrated into the Chat/Agent experience, following the interaction model of Codex.

### Required end state
- [!] Chat is the single user-facing workspace for Agent execution, terminal PTY, screen observation/vision and supported UI Automation actions. Raw pointer/keyboard control for applications without UI Automation remains blocked until a genuinely isolated desktop/VM backend exists.
- [x] Remove Terminal and Computer Control from sidebar navigation, page routing, Search Palette and the Chat composer plus menu. Keep native terminal/computer modules only as internal runtime services until their capabilities are migrated into the unified Agent tool layer.
- [!] Codex-style `+` menu now supports Add files, searchable Library context, folder path context, inline app/skill picker and removable context chips. Folder selection currently contributes a bounded path hint only; it does not expand project filesystem permissions. Remaining: final keyboard/focus/accessibility polish and native end-to-end acceptance.
- [x] Agent execution appears inside the scrollable Chat message timeline: plans/steps, PTY output, screen previews/analysis, tool activity, approval/rejection, errors, completion and Stop/Resume. Each task panel is now attached to its originating user message through a persisted deterministic message ID; legacy tasks fall back to goal/timestamp matching.
- [x] Chat supports local screen preview and explicit-consent manual vision scan; Agent also has native approval-gated `computer.observe` and `computer.analyze_screen` tools. Screenshot pixels are transferred to the selected provider only after the tool approval.
- [x] Make screen observation and vision analysis native Agent tools: `computer.observe` returns fresh task-scoped UI metadata and a local-only preview, without returning mouse coordinates or screenshot pixels to the model; `computer.analyze_screen` sends pixels only after explicit approval and renders analysis in the same Chat task timeline.
- [x] Supported UIA Invoke/Toggle/SelectionItem/Value patterns are available as approval-gated Agent actions; `computer.invoke_control` accepts supported control-type labels rather than incorrectly restricting Invoke to Edit controls. They do not move the user's physical pointer or inject mouse/keyboard input. Unsupported controls fail closed.
- [x] UIA authorization uses invariant control-type IDs rather than localized Windows labels; the original localized label is retained for display, so Vietnamese/other language editions do not silently lose supported controls.
- [!] **Independent pointer/input remains a hard requirement:** supported UIA actions and the visual-only AI focus marker leave the physical pointer free. The actual independent AI pointer/input backend for unsupported applications still requires a genuinely isolated desktop/VM; never fall back to `SendInput` on the user's desktop.
- [x] Keep approval gates, project permissions, fresh-observation validation, task-scoped PTY ownership, bounded process lifetimes, cancellation and audit diagnostics in the unified Agent tool layer.
- [!] Sidebar/routes/Search Palette/plus menu no longer expose standalone Terminal or Computer Control. Terminal E2E uses internal native services; remaining old page-specific Computer Control tests and final Windows runtime journeys still need consolidation.

### Implementation status
- [x] Agent mode is now selectable in the Chat composer. Submitting the normal Chat message while Agent mode is selected creates an Agent task bound to the active project and conversation, generates its plan, and starts the native Agent run.
- [x] Added an inline Agent activity surface to Chat. It restores the task detail/run snapshot, subscribes to `xyloraq-agent-run`, displays plan steps and recent tool execution results, exposes pending approval/rejection controls, and provides Stop Agent.
- [x] Agent task summaries include conversation binding; Chat restores all tasks for the active conversation and exposes inline Continue/Resume controls. Follow-up plans receive bounded outcomes from earlier Agent tasks.
- [x] Starting an Agent task enables the approval-gated Windows desktop tool capability when supported; it does not bypass an Emergency Stop. Agent Chat exposes a dedicated Emergency stop desktop action when a task uses Computer Control.
- [x] Terminal approval cards display the exact shell input before approval; PTY output streams live into Chat and can be replayed by byte sequence.
- [x] Agent activity panels are attached to originating user messages and multiple tasks are retained. Existing task cards expose Resume/Continue for the saved run and a separate `Start follow-up in Agent` action that prefills the Chat composer and switches to Agent mode. Follow-up starts a new task in the same conversation, where bounded outcomes from earlier tasks are included; it does not rewrite the previous task's goal.
- [!] Agent, interactive PTY, native screen observation/vision and pointer-free UIA actions are integrated into Chat. Inline folder/app/skill context selection is now implemented in the composer. Remaining: isolated pointer/input backend for unsupported controls, PTY restart recovery UX and consolidated Windows acceptance.
- [x] First UI consolidation slice: removed `computer` and `terminal` from the Page route type, sidebar navigation, App page labels and AppPageContent routing.
- [x] Removed standalone Terminal and Computer Control destinations from the Chat composer `+` menu; the menu is now headed **Add to chat** and focuses on file attachment, Library context and connected apps/Skills. Project selection and model selection remain in their dedicated Chat/workspace controls.
- [x] Removed Terminal and Computer Control commands from the Search Palette and removed the project-to-Terminal navigation action.
- [x] Changed the Work mode menu so Plan no longer navigates to Tasks and remains unavailable; Agent is enabled and submits directly through the Chat composer.
- [x] Migrated the Terminal PTY and developer-check E2E journeys to call internal native services directly, without opening a Terminal page.
- [x] Changed the Computer observation E2E to capture/scan the disposable target and cancel a pending action without dispatching mouse/keyboard input.
- [x] Removed `computer.click` from the Agent capability catalog. Supported controls use approval-gated UIA Invoke/Toggle/SelectionItem/Value patterns without synthetic input. Raw click/keyboard input remains unavailable; legacy coordinate dispatch is gated behind an isolated backend and is never used as a fallback.
- [x] Added native E2E coverage that confirms computer input approval is rejected while the isolated backend is unavailable, and that Emergency Stop clears the pending action.
- [x] Added a Windows E2E contract for the Codex-style Add to chat menu and absence of standalone Terminal/Computer Control navigation.
- [x] Agent-in-Chat lifecycle: Chat submission persists the user message, binds a task to the active/new conversation and project, generates a plan and starts the run. Activity renders inside the scrollable message timeline; all tasks restore per conversation and new plans receive bounded outcomes from previous tasks. Remaining: attach each activity panel to its originating message and add explicit continue-current-task vs start-new-task controls.
- [x] Interactive task-owned PTY is now the primary Agent terminal toolset (`create_session`, approval-gated `write_input`, `read_output`, `resize_session`, `stop_session`); the one-shot runner is no longer exposed in the Agent catalog.
- [x] First interactive Agent PTY integration: create/reuse a task-owned PowerShell session, approval-gated input, read/resize/stop tools, bounded sequence-based replay, live output events in Chat, and task-session stop on pause/cancel. Existing standalone Terminal page/route is already removed.
- [!] Stale PTY IDs now return an explicit restart/exit message and instruct the Agent to create a fresh session without replaying commands. A dedicated visible recovery affordance in Chat remains.
- [x] First Chat screen-scan slice: Agent activity can capture the screen, show a preview and run structured vision analysis through a selected vision-capable model after explicit one-time consent.
- [x] Native Agent screen observation and vision-analysis tools are implemented with fresh task-scoped observations, ephemeral screen previews, structured analysis and cancellation.
- [x] Add `computer.analyze_screen` as an approval-gated native Agent tool. The approval card explicitly discloses that screen pixels and redacted UI metadata will be sent to the selected provider; after approval, the image preview is emitted ephemerally into the task timeline and the structured vision analysis is journaled without storing screenshot pixels. Stop/cancel cancels an in-flight vision request and refuses to interrupt unrelated running workspace actions.
- [!] Non-interfering Computer Control runs inside Agent: fresh unique UIA Invoke/Toggle/SelectionItem/Value targets and approved vision analysis; Chat shows a separate visual-only AI focus marker. Unsupported applications still require the isolated pointer/input backend.
- [!] The isolated AI pointer/input path is now implemented through QEMU/QMP and integrated with Agent approvals in Chat: guest-only click, scroll, ASCII text and keypress actions use task-bound, VM-instance-bound, single-use observations. Resolution changes invalidate stale coordinates. Still requires real Windows guest acceptance; never dispatch to the user's interactive desktop or fall back to host `SendInput`.
- [!] QEMU isolated-desktop provider is implemented in source: QMP stdio lifecycle, WHPX acceleration, guest framebuffer capture (PPM to PNG), bounded guest-coordinate input, no virtual NIC, and ephemeral `-snapshot` disk writes. Tauri lifecycle/capture/status commands and Chat configuration/preview are wired. Approved Agent vision captures the active guest framebuffer; task-scoped tokens and approval-gated Agent guest input are also wired. Windows VM boot/input/crash-recovery acceptance remains pending.
- [!] Chat contains QEMU executable/firmware and QCOW2 configuration, lifecycle controls, guest preview and Agent guest actions. QEMU binary WHPX support is preflight-checked before launch. Remaining: detect whether the Windows Hypervisor Platform runtime is enabled, verify guest OS boot/readiness, package/detect QEMU and complete Windows VM acceptance.
- [!] Approved Agent guest click, scroll, ASCII text input and keypress actions route exclusively through the active guest QMP session. Every action consumes a task-bound, VM-instance-bound, single-use 60-second observation token, validates coordinate bounds and rejects a changed guest resolution. Source guards cover the no-host-fallback boundary. Text entry currently supports ASCII only. Remaining: full Windows VM acceptance, crash recovery, packaging/detection and final input/vision verification. Never re-enable the host SendInput path.
- [ ] Package or detect the QEMU runtime and document the user-supplied guest image/firmware requirements; test clean VM startup, capture, input, stop and crash recovery on Windows.
- [x] Composer structure refinement: the `+` menu is focused on Add files, Browse Library and Connect apps & Skills; project/workspace context is now a separate compact selector beside the `+` button, matching the Codex-style separation of context from attachments.
- [!] Codex-style add menu now has folder path chips, searchable Library file selection, inline app/skill availability controls and removable context chips. Folder context is explicitly a path hint and does not grant broader filesystem access. Remaining: keyboard/focus/accessibility refinement and Windows acceptance.
- [x] Agent task creation now persists the submitted prompt as a normal user message in the conversation before planning/execution, including when Chat creates the first conversation for the active project.
- [x] Agent activity, PTY output, screen previews/analysis, approval cards and Stop/Resume controls render inside the scrollable Chat message timeline. Each activity block is attached to its originating user turn using a persisted deterministic message ID, with goal/timestamp matching retained only as a legacy fallback. New plans receive bounded outcomes from earlier Agent tasks.
- [!] Source guards and component tests have been updated. Quality workflow #52962689597 passed on commit `4b7fc00314f9199e7b353523e297f8c3cc9d4cbd`; Windows workflow #52962689539 is still running. No new installer artifact is claimed until that workflow completes.
- [ ] Complete real Windows acceptance for simultaneous user mouse/keyboard use while Agent operates, including multi-monitor, DPI and isolated-session lifecycle.

---

## Current authoritative status — full-project audit started (31/12/2026)

This section supersedes older status statements below when they conflict. Historical entries are retained as history, not as the current state.

### Verified on the current implementation snapshot
- [x] Quality workflow #52924213757 passed: source guards, mutation fixtures, component tests, aggregate verifier and TypeScript/Vite production build.
- [x] Windows workflow #52924213803 passed: Rust format/tests/Clippy, frontend checks/build, installer packaging, SPDX SBOM, checksum manifest, provenance/SBOM attestations and artifact upload.
- [x] Downloaded Windows artifact and independently verified all four SHA-256 entries; SPDX-2.3 JSON parsed and contained 643 packages.
- [x] Source-level review confirmed the major implementation areas exist: conversation management, Agent/file tools, Computer Control, Mouse Runtime/Viewer, terminal/Git workspace, security boundaries and animation/accessibility foundations.

### Remaining acceptance gaps — do not mark as passed
- [ ] Manual Tauri/WebView2 E2E suite has not been dispatched on the latest implementation snapshot. Earlier E2E #52746614771 failed at WDIO bridge initialization; subsequent source fixes have CI coverage but not a fresh desktop E2E pass.
- [ ] Real Windows interactive acceptance: keyboard/focus/Narrator, forced-colors, 100/125/150% DPI, multi-monitor, coordinate mapping, capture/zoom, process lifecycle and performance.
- [ ] Clean Windows 10/11 VM install and upgrade/uninstall checks for both NSIS and MSI.
- [ ] Updater signing key, endpoint, signed update artifacts, interrupted-update and rollback tests are not configured/verified.
- [ ] Authenticode signing is not configured; current installers are unsigned preview/testing artifacts.
- [ ] Notifications are not implemented; the current UI action only displays an unavailable message.
- [ ] Conversation deep-link/copy-link is not implemented; conversation share currently exports a local Markdown file, not a public share.
- [ ] Workspace update-file Windows replacement semantics and preservation of custom Windows DACL/ACL, owner, timestamps and extended attributes require native filesystem acceptance; current permission preservation is limited to permissions represented by cap-std.
- [ ] Runtime security/robustness scenarios still require execution: external file writer races, symlink/reparse-point traversal, app crash/restart recovery, cancellation while a process/tool is active, and provider/network failures.

### Source audit notes — inspected paths
- [x] Agent execution checks approved state, task-running state and project permission again at claim; uncertain running outcomes are not automatically replayed on startup.
- [x] Workspace operations use project-root directory capabilities, no-follow parent/file opens and no-replace rename for move/recovery; Windows rename is implemented with native handle-relative NT calls and has Windows-targeted collision/descendant tests in the Rust suite.
- [x] Computer Control fails closed for unknown password-state/visibility, restricts Agent clicks to a fresh approved observation, rechecks UI control/foreground window and integrity level before dispatch, and invalidates queued work on stop/shutdown.
- [x] Mouse Runtime has a bounded single-consumer queue and cancellation gate; Terminal uses a Windows Job Object with kill-on-close and bounded output/session lifetimes.
- [x] MCP child processes use `env_clear`, an allowlisted system environment plus explicitly stored variables, and `kill_on_drop`; provider secrets use the OS credential store with rollback paths.
- [x] Startup recovery is performed after database migrations and before the native database pool is exposed; backup/restore validates SQLite integrity, foreign keys and migration checksums, and retains rollback validation/quarantine paths. MCP separately reconciles interrupted approvals/tool calls and does not replay uncertain calls.
- [!] These are source findings, not proof against Windows races, reparse-point edge cases, runtime deadlocks or process-tree behavior. No new source defect is claimed from this pass.

### Source audit continuation — 31/12/2026

- [x] Reviewed `src/components/TerminalWorkspace.tsx`: event subscription precedes session listing/snapshot replay; output is merged by byte sequence, stale/duplicate chunks are skipped, and events arriving during restore/switch are buffered before live routing. Session switching and project-check requests use request/session identity guards.
- [x] Reviewed `src/lib/useChatStreaming.ts` and `src/lib/useConversationActions.ts`: user/assistant messages are persisted before provider dispatch; assistant writes are serialized per message; stream listeners are request-ID scoped and cleaned up; final/error/cancel states are persisted; conversation switching cancels the active request before loading.
- [x] Reviewed `src-tauri/src/devtools.rs`: Git diagnostics use a fixed operation allowlist; project scripts require expiring explicit approval; output and runtime are bounded; Windows project checks use Job Objects with kill-on-close; provider-key environment variables are excluded.
- [!] No reproducible source defect confirmed in these paths. Remaining risks are Windows runtime races and native process/filesystem behavior, not proven defects; do not apply speculative changes.
- [ ] Add targeted Windows regression coverage for terminal working-directory reparse-point replacement between validation and spawn, plus process-tree cleanup when parent shells exit while descendants retain PTY handles. Existing Linux symlink coverage does not prove Windows reparse-point behavior.

- [x] Additional review of `src-tauri/src/devtools.rs`: Windows project-check Job Object setup is fail-closed; process cleanup warnings are surfaced in the result; Git diagnostics use fixed arguments and do not accept caller-supplied shell text. No confirmed defect found.
- [x] Repository-wide GitHub code searches for TODO/FIXME/not-implemented placeholders and broad arbitrary shell invocation returned no matches; this is only a search signal, not proof that every feature is complete.
### Mouse Viewer and Library attachment audit — 31/12/2026

- [x] Reviewed `src/components/ComputerControlPanel.tsx`: virtual-desktop and per-monitor regions are intersected against the captured image bounds; UI Automation bounds are clipped before overlay; pointer coordinates map from the displayed viewer rectangle into virtual-screen coordinates; selected UI elements are clipped to the visible region before populating the manual action form.
- [x] Reviewed `src-tauri/src/computer.rs`: native click/scroll coordinates are checked against current virtual-screen bounds; dispatch rechecks interactive input desktop, generation, foreground target and pointer target; scroll requires the pointer target to match the active foreground target; SendInput return is checked and the result does not claim application-level success.
- [x] Reviewed `src-tauri/src/mouse_runtime.rs`: queue capacity is bounded; queued cancellation is separated from active native dispatch; shutdown drains queued jobs as cancelled; per-job panic isolation preserves worker availability.
- [x] Reviewed Library attachment import/preview/open flow in `src-tauri/src/workspace.rs`: import stores canonical regular-file paths; preview validates extension, file type, UTF-8/control bytes and a 128 KiB bound; opened handle metadata is checked before reading; open/reveal resolve stored references again.
- [!] Residual TOCTOU risk: Library path validation and the later `File::open` are separate pathname operations. A concurrent same-user actor could replace a file/reparse point between resolution and open. No exploit was demonstrated and the library intentionally references user-selected external files; keep this as a Windows handle-level acceptance item rather than claiming a confirmed vulnerability.
- [!] No confirmed defect in the reviewed Mouse Viewer coordinate mapping or native dispatch path. Multi-monitor/DPI/negative-origin behavior still needs real Windows interaction testing.

### Confirmed conversation navigation race — fixed 31/12/2026

- [x] Confirmed a stale-response race in `src/lib/useConversationActions.ts`: overlapping `openConversation` calls had no navigation identity check, so a slower earlier `load_conversation` could commit after a newer selection. `startNewChat` could also finish its asynchronous setup after a newer navigation.
- [x] Added a monotonically increasing navigation request ID. Opening a conversation checks it after module load, request cancellation, native load and interrupted-message recovery; only the current request commits the active conversation/messages.
- [x] New Chat uses the same identity gate, checks after native creation before committing, and refreshes the sidebar asynchronously so a slow refresh cannot delay or overwrite navigation state.
- [x] Extended `scripts/check-conversation-management.mjs` with a source contract and an unsafe fixture that removes the stale-navigation guard.
- [x] Strengthened the source contract to verify guard ordering after `load_conversation` and `create_conversation`, before either result can commit active conversation state.
- [ ] Run the updated source contract, component suite, TypeScript/Vite build and Windows workflow together after implementation work is complete. No test pass is claimed for these latest commits yet.

### Agent proposal, approval, cancellation and recovery audit — 31/12/2026

- [x] Reviewed `src-tauri/src/agent.rs` proposal generation: task transitions to planning with a compare-and-set; only one unresolved tool proposal is permitted; generated tool names must match the current permission-filtered catalog; argument schemas are checked before tool-specific deserialization; Computer Control catalog generation is captured before model inference and rechecked afterward.
- [x] Reviewed approval decision transaction: approval, generic execution, MCP approval journal, parent task and step transition are committed atomically; duplicate approval decisions are rejected.
- [x] Reviewed tool claim/finalization: execution claims are compare-and-set from approved to running with parent-task and permission checks; final result and step state are committed together; uncertain side effects are marked unknown and are not replayed.
- [x] Reviewed cancellation/pause: task state transition commits before cancellation token signaling; cancel refuses while a tool is running; pending/unclaimed actions and approvals are cancelled transactionally; execution claim is guarded by current task state.
- [x] Reviewed Agent run loop: cancellation is checked before each turn and after each completed tool action; provider requests are cancellable; run manager permits one active run per task.
- [!] No reproducible Agent source defect confirmed in these paths. Remaining validation is concurrency/runtime stress on Windows (cancel vs proposal commit, cancel vs tool claim, app exit during native action), plus actual provider/MCP/Computer Control journeys.
- [ ] Include the Agent runtime race scenarios in the final consolidated Windows acceptance run; do not infer them from static review alone.

### Agent pause/cancel state reconciliation — 31/12/2026

- [x] Hardened pause transition in `src-tauri/src/agent.rs`: it now rejects tasks with proposed, awaiting-approval, approved, running or unknown tool executions, and also checks pending approval rows inside the same SQLite transaction. This prevents changing the parent task out of the state required by approval resolution.
- [x] Pause now transitions any active Agent run to `paused` in the same transaction as the task state change.
- [x] Cancel now transitions active/awaiting-approval Agent run rows to `cancelled` in the same transaction that cancels unclaimed executions and pending approvals. This prevents a worker returning from proposal generation from leaving an orphaned `awaiting_approval` run after the task was cancelled.
- [x] Agent run completion now reads back the persisted run state before emitting its terminal event, so a concurrent pause/cancel cannot be displayed as a stale local `awaiting_approval` result.
- [x] Added a Rust regression test that verifies a pending approval blocks pause without mutating task/run/approval state, then verifies pause succeeds after the action is resolved and updates the run state.
- [ ] Run the targeted Rust test and consolidated Windows validation after implementation work is complete. These latest changes have not yet been executed or tested.

### Audit execution order
1. [x] Reconcile the current status with actual CI evidence and identify stale/contradictory historical checklist entries.
2. [ ] Continue source audit of security-sensitive native commands, Agent execution/approval state transitions, filesystem boundaries and recovery behavior.
3. [ ] Fix confirmed source defects on this feature branch and add targeted regression tests/source guards.
4. [ ] Re-run consolidated CI after source changes.
5. [ ] Complete Windows runtime/E2E acceptance when a Windows runner/dispatch path is available.

**Branch policy:** work remains on `feature/agent-file-operations`; do not merge or modify `main`. Keep source implementation, automated CI evidence and manual runtime acceptance as separate statuses.

---

## Parallel work and Phase 1 follow-up — 30/12/2026

**Rule:** Do not wait idle for verification. Keep parallel development isolated, return to the exact CI runs while other work progresses, and keep test results distinct from source implementation. PR #11 remains Draft; do not merge or modify `main`.

- [x] Revisited Windows build #52746364739: installer packaging, SBOM, checksum and artifact upload succeeded; three Sigstore attestation steps were skipped and remain a release-evidence gap.
- [x] Revisited Desktop E2E #52746614771: suite failed after WDIO bridge detection errors; logs inspected. No screenshots were uploaded.
- [x] Created isolated work branch `feature/agent-file-operations` from `feature/conversation-management`; Phase 1 validation snapshots remain unchanged.
- [x] Began Đợt 2 — Agent + File Operations: completed source audit and implemented the initial Slice 2.1 backend, approval UI, journal, tests and source-guard changes.
- [x] Returned to both Phase 1 workflow runs and recorded their actual outcomes in `task.md` and `ketluan.md`.
- [ ] Run fresh Windows/manual E2E verification for the WDIO initialization and Mocha timeout fixes; the available GitHub connection does not expose a workflow-dispatch action.
- [!] No GitHub Actions run or commit status is attached to the latest Phase 2 source head. Quality/Windows workflows are scoped to main and pull requests targeting main; Manual Tauri E2E is `workflow_dispatch` only. This GitHub connection has no workflow-dispatch action, so no test pass is claimed.

## Phase 1 — WDIO desktop E2E harness repair (30/12/2026)

- [x] Diagnosed the first latest-source E2E failure: WebDriverIO had no registered Tauri bridge, so the native command helper's direct `window.__TAURI_INTERNALS__` call failed with an invalid Origin header; this was a test-harness integration issue, not evidence of a conversation-management regression.
- [x] Added `tauri-plugin-wdio = 2.0.0` as an optional Rust dependency behind Cargo feature `wdio`; native plugin registration is compiled only for the E2E build.
- [x] Added the matching `@wdio/tauri-plugin@2.0.0` to the no-save E2E dependency install and conditionally load its frontend bridge only when `VITE_XYLORAQ_WDIO=true`. Release builds resolve a no-op stub instead.
- [x] Added an isolated `wdio` capability containing `wdio:default`; regular builds explicitly select only the `default` capability. The E2E workflow enables `withGlobalTauri` and both capabilities through the temporary `TAURI_CONFIG` override.
- [x] Replaced raw internal IPC in the E2E helper with the documented `browser.tauri.execute(({ core }) => core.invoke(...))` API.
- [x] Updated the source-contract and UI-consistency guards for the new isolated workflow.
- [x] Quality checks #52746364741 passed on source commit `56ca79e472019d95e3c303e0d09844cef79bd670`.
- [x] Windows build #52746364739 on `56ca79e` completed successfully: Rust format/tests/Clippy, frontend build, NSIS/MSI, SBOM/checksum and artifact upload passed; three attestations were skipped.
- [x] Desktop E2E #52746614771 reached the test suite but failed: the Tauri service repeatedly reported `Tauri plugin not available`. The frontend bootstrap was changed to await `waitForInit()`; the Mocha test using `this.timeout(45_000)` was changed from an arrow function to `async function ()`.
- [ ] Re-dispatch the manual workflow and confirm the WDIO bridge, complete desktop suite and screenshots. Keep Phase 1 in progress until the run passes and manual UI/accessibility review is complete.
- [ ] Keep PR #11 draft and do not merge until acceptance gates are satisfied.

**Security boundary:** The WDIO native plugin and its `wdio:default` capability are limited to feature-enabled E2E builds. They must not be included in normal release builds.

## Phase 1 — Conversation Management: update 30/12/2026

- [x] Source: Pin/Unpin, Rename, Archive/Restore, Lock/Unlock, Move-to-project and local Markdown export.
- [x] Sidebar Pinned/Recent/Archived groups and per-conversation `...` menu.
- [x] Backend read-only guards for locked/archived conversations; lock/archive reject active streaming responses.
- [x] Backup/restore schema v10 validation keeps support for v6–v9 and validates the three new v10 columns.
- [x] Menu/dialog motion and keyboard focus handling; Move submenu options now use `role="menuitem"` to make Arrow-key navigation include each destination.
- [x] Windows E2E journey added for Pin, Rename, Lock + native write rejection, Move, Unpin, Markdown export, Archive/Restore and Delete. It also checks menu Escape/focus return, axe, and ArrowDown navigation into the Move submenu.
- [x] E2E syntax check (`node --check`) is part of Quality and Windows workflows.
- [x] Quality checks #52739740593 passed on `5d7a619eb2be84053ff1ccd2d32e3d1438ca47e9`: component tests, conversation-management source contracts, E2E syntax, aggregate source verifier and TypeScript/Vite production build.
- [x] Windows build #52734663133 passed on earlier complete Phase 1 source commit `f5424bcd3703a303af164e93432b37c6e4a4f5a6`: Rust unit/integration tests, Clippy, Rust formatting, frontend build, NSIS/MSI packaging and installer artifact upload.
- [x] Windows build #52738254512 on `320b362a2b7bf6a2201f9e4ba48692e222d22ae6` has passed Rust tests, Clippy, component tests and frontend build; Windows installer packaging is still in progress.
- [~] Windows build #52739740479 on latest `5d7a619` passed source gates and Rustfmt and is running Rust unit/integration tests. No final Windows result yet.
- [~] Manual Tauri E2E #52738434018 on the first isolated `windows-2022` validation branch built the binary, verified matching WebView2 EdgeDriver and started the suite, but has not returned a test result. It uses an earlier E2E snapshot and is not acceptance.
- [~] Final E2E #52739845556 uses the latest source snapshot `5d7a619`; frontend build has passed and Tauri binary compilation is in progress. The suite itself has not started yet.
- [ ] Manual UI acceptance and E2E pass on the latest source are still required before Phase 1 can be marked complete.
- [ ] Do not merge draft PR #11 until the latest Windows build and final E2E results are confirmed.

**Known boundaries:** Copy link remains disabled until a working deep-link/URI scheme and Windows handoff exist. Share is local Markdown export, not a public link. Lock is read-only editing protection, not encryption/password protection.


## Phase 1 validation update — 30/12/2026

- [x] Quality checks pass on commit `f5424bcd3703a303af164e93432b37c6e4a4f5a6`: UI/source consistency, conversation-management source contract + 9 unsafe fixtures, Agent/Skills/tool-gateway/provider/installer/release guards, aggregate verifier and `npm run build` (TypeScript + Vite). Run: https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/52734663083
- [x] Windows source gates pass on the same commit, including conversation-management checks, Agent/Skills/installer/release guards and `Check Rust formatting`.
- [~] Windows `Run Rust unit and integration tests` is still in progress after 5 minutes (run: https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/52734663133). No failure step/log was reported, but no pass result was received; stop waiting and leave this gate pending.
- [ ] Remaining Windows steps (Clippy, frontend build inside Windows job, Tauri binary/installer packaging and artifact upload) are not yet verified for this commit.
- [ ] Manual WebView2 interaction acceptance for menu placement, hover actions, keyboard focus, dialog transitions, pin/archive/move and persistent data is not yet performed.
- [ ] Do not mark Phase 1 complete or merge draft PR #11 until the Windows job is complete and the interaction acceptance is done.


## Phase 1 follow-up — CI/source integration

- [x] Update the component test to render the hook-based Sidebar through React SSR instead of invoking the component function directly.
- [x] Extract Sidebar keyboard resize calculation into `src/lib/sidebarResize.ts`; test arrow keys, Shift step, Home/End, min/max clamps and unsupported keys.
- [x] Update the UI consistency source contracts to validate the new render/helper boundary without removing keyboard/pointer accessibility checks.
- [x] Remove backdrop blur from the new conversation dialog so it does not introduce expensive paint work.
- [x] Extend SQLite backup validation to recognize schema 10, preserve v6–v9, and verify all three v10 conversation columns before accepting a backup.
- [x] Update Agent/Skills source guards to expect latest schema version 10 while retaining migrations and backup compatibility.
- [~] Latest Quality checks #52733872867 and Windows build #52733872891 are running on source commit `0796760c138f9564a9e794deda3b62ea4b51f87a`; do not mark Phase 1 accepted until completed statuses, TypeScript build and Rust checks are confirmed.


## Roadmap hiện hành — các đợt Codex-style Workspace

- [x] Đợt 1 — Conversation Management source implementation and automated CI complete; manual WebView2/E2E acceptance remains in Đợt 6.
- [x] Đợt 2 — Agent + File Operations source implementation and automated CI complete; Windows filesystem/ACL acceptance and manual E2E remain in Đợt 6.
- [x] Đợt 3.1 — Real Desktop AI implementation complete; Windows manual acceptance and final verification remain in Đợt 6.
- [x] Đợt 3.2 — AI Mouse Runtime độc lập (source implementation hoàn tất; Windows acceptance để ở Đợt 6).
- [x] Đợt 3.3 — AI Mouse Viewer (source implementation hoàn tất; Windows acceptance để ở Đợt 6).
- [x] Đợt 3.4 — Security & Isolation (source implementation hoàn tất; Windows acceptance để ở Đợt 6).
- [x] Đợt 3.5 — Agent Integration (source implementation hoàn tất; Windows acceptance và final tests để ở Đợt 6).
- [x] Đợt 4 — Integrated Terminal + Git Workspace (source implementation hoàn tất; Windows acceptance và final tests để ở Đợt 6).
- [x] Đợt 5 — Animation System (source implementation hoàn tất; Windows visual/frame-time acceptance để ở Đợt 6).
- [ ] Đợt 6 — Kiểm thử và nghiệm thu tổng thể sau khi hoàn tất các đợt 1–5.

### Đợt 1 — Conversation Management (đang triển khai, branch `feature/conversation-management`)

- [x] Migration SQLite v10 lưu `pinned_at`, `archived_at`, `locked_at`; có index cho danh sách pinned/archived.
- [x] Backend list Pinned/Recent/Archived, pin/unpin, archive/restore, read-only lock/unlock, move-to-project.
- [x] Ràng buộc read-only ở backend: chặn gửi/lưu/cập nhật message, rename và delete khi conversation bị khóa; từ chối lock/archive khi còn response streaming.
- [x] Sidebar có Pinned/Recents/Archived, menu hành động theo từng conversation, submenu Move to project, rename/delete dialog.
- [x] Export conversation ra Markdown với Save dialog và no-overwrite (`create_new`).
- [x] Chat composer chuyển sang read-only khi conversation đang locked/archived.
- [x] Menu/dialog có animation, focus return, Escape, Tab containment và phím điều hướng cho menu.
- [x] Thêm source-contract checker + unsafe fixtures và nối vào Quality/Windows/aggregate source verifier.
- [x] Thêm Rust migration assertion cho ba cột và hai index.

**Chưa nghiệm thu:** Quality CI, Windows Cargo tests/Clippy, TypeScript/Vite build và giao diện WebView2 chưa chạy trên nhánh này. Không đánh dấu Đợt 1 hoàn thành cho đến khi CI và review tương tác thật đạt.

**Giới hạn đã ghi nhận:** Copy link chưa khả dụng vì ứng dụng chưa có URI scheme/deep-link đã đăng ký, xử lý khi app chưa chạy và single-instance handoff. Mục này đang được hiển thị disabled; không tạo URL giả. Export/Share hiện là xuất snapshot Markdown cục bộ, chưa phải chia sẻ qua Internet.

## Product experience improvement roadmap — research-backed (2026-12-27)

### P0 — Source baseline and measurement preparation

**Status: COMPLETE — repository scope (2026-12-28).** The source audit, interaction-risk inventory, baseline collector and Windows CI syntax/native-interop validation are complete. Machine-specific runtime checks are explicitly deferred in `ketluan.md`; they are not represented as completed tests and do not block starting P1.

**Static interaction risk inventory (source-confirmed; not yet runtime-confirmed defects):**
- Search dialog: now has explicit Tab/Shift+Tab containment, Escape dismissal and focus return to the opener; shortcut keys are ignored while focus is in editable controls. Runtime keyboard/screen-reader verification is still pending.
- Terminal project-check approval: now focuses Cancel on open, contains Tab/Shift+Tab, treats Escape as cancel (never run), and restores focus to the Review & run trigger; real Windows keyboard/screen-reader walkthrough remains pending.
- Chat streaming: auto-follow now only runs while the reader is within 120 px of the bottom; scrolling up preserves the reading position. Empty conversations reset to top, and reduced-motion uses immediate scrolling. Runtime streaming/long-history validation remains pending.
- Model/mode popovers: triggers expose `aria-expanded` / `aria-controls`; menus focus the model search/first available option, Escape and outside click dismiss, and model/Ask selections return focus to their trigger. Runtime keyboard announcement/dismissal checks remain pending.
- MCP launch consent: focus is returned to the Connect trigger on Cancel/Escape; when Start disables that trigger, focus falls back to the selected server detail. Existing initial focus and Tab cycle remain in place; Windows screen-reader verification is pending.
- Typography hotspots: task/Computer Control labels and metadata contain many 8–10 px declarations.
- Terminal is mounted and initializes xterm while hidden; benchmark its startup/idle footprint before changing mount strategy.

- [x] Inventory the nine implemented pages and map their primary workspace components.
- [x] Record source baseline: native window size, title bar/sidebar geometry, App/CSS size, px-form font-size declarations, responsive breakpoints, keyframes/transitions and test-tooling coverage.
- [x] Calculate preliminary contrast ratios for the light/dark semantic text and accent tokens; flag pairings that need rendered-use verification.
- [x] Verify the earlier CI baseline: Windows build #105, Quality checks #102 and Format Rust sources #65 passed on `600b2e9`.
- [x] Inspect keyboard shortcuts, dialog focus handling, custom popovers, Chat scroll-follow logic, page-specific text-size hotspots and hidden Terminal initialization; record source-confirmed risks.
- [x] Add `scripts/measure-ui-baseline.ps1` for labelled Windows screenshots, DPI/monitor and hardware metadata, startup-ready timing and process-tree CPU/memory samples.
- [x] Add Windows CI parsing and C# P/Invoke compilation checks for the collector; Windows build #118 and #123 validated the collector parser/interop path.
- [x] Record the collector's measurement caveats, privacy behavior and machine-specific execution instructions in `ketluan.md`.
- [x] Record the machine-specific checks that cannot be executed from repository-only access, without claiming they passed.

**Deferred — machine-specific validation, not a P0 blocker:**
- [~] Capture all nine pages in light/dark at 1440×920 and focused layouts at 980×660, 1280×800 and 1920×1080; inspect 100%, 125% and 150% Windows scaling.
- [~] Measure cold start, page switching, chat streaming, idle/active CPU, full WebView2 process-group memory and large-history/log rendering on a representative Windows 10/11 machine.
- [~] Walk through keyboard navigation, dialogs, popovers, focus order/visibility, screen-reader naming, contrast, clipping, overflow and empty/error/loading states on the actual app.

**P0 exit:** repository-level baseline preparation is complete. Runtime evidence remains uncollected and must not be described as passed; revisit it during later UI/accessibility/performance validation and before making measured claims.

### P1 — Design tokens and shared controls
- [x] Add the first semantic CSS token foundation in `src/styles/index.css`: light/dark/system color aliases, typography, spacing, control sizes, radii, elevation, focus, status and motion tokens. Forced-colors overrides both explicit and system-dark palettes and maps action colors to Windows system colors. Existing theme variables remain as compatibility aliases.
- [x] Add Follow system / Light / Dark theme selection in Settings. System mode subscribes to `prefers-color-scheme` changes and removes the explicit `data-theme` override; the CSS system palette follows OS light/dark. The former dark-only connection/info/New chat/shortcut/extension-security styles now use semantic tokens; project artwork has both explicit-dark and system-dark variants. Preference persistence across app restarts remains P2.
- [~] Migrate typography incrementally: common actions, form labels, headings and feature metadata now use the shared 11–12 px tokens or page-title token. The remaining visible Provider empty-state copy, Extensions empty-state descriptions and MCP process-consent metadata have also been migrated to the shared type scale. Compact 9 px remains only for the monospace JSON/argv textarea; 10 px avatar/toast marks are decorative glyphs rather than user-facing copy. Actual wrapping and density still need screenshot validation.
- [~] Shared-control normalization: button/input/textarea/select inherit the common font; select controls use shared focus-visible tokens; titlebar/sidebar/composer/window icon controls share motion duration/easing. Primary/secondary/danger-quiet/send/stop/icon-danger actions use shared tokens; common labels use the 11–12 px type scale. Primary/secondary/danger action buttons and common icon controls now have consistent disabled-state styling; special busy states with more specific rules remain. Editable disabled text inputs, textareas and selects now share a themed disabled state; checkbox/radio remain native. Search and Terminal approval dialogs have focus containment/Escape/return; MCP consent returns focus to its trigger (or server detail while trigger is disabled); model/mode popovers expose expanded/controls state, initial focus and Escape return; model and extension search fields now show focus indication. Sidebar page navigation announces `aria-current`; selected project/conversation buttons expose `aria-pressed`; the collapse control exposes expanded/controls semantics. The MCP/Skills tablist now supports ArrowLeft/ArrowRight/Home/End, roving tabindex and stable tabpanel relationships; Refresh is outside the tablist. Remaining page-specific button variants and runtime keyboard/screen-reader checks are still open. Custom tooltip and skeleton primitives are deferred until a concrete screen needs them; do not create unused components.
- [~] Replace repeated hard-coded colors, spacing and radii with tokens as each feature is migrated; action buttons, extension tabs, status chips, default-provider badge, popovers, search/MCP dialogs, toast, key empty-state descriptions and primary/nested card radii have been migrated. Sidebar nav/project rows, profile button, extension refresh action and project-create card now use shared radius/type/motion/color tokens. Plugin/MCP status, trust, tool-call, skill-card and provider-connect actions also use the shared 11 px metadata token. Feature-specific cards and legacy styles remain.
- [~] Improve base semantic contrast tokens and primary/danger action colors; default badge/status pairings use semantic Success/Warning/Danger/Info tokens across light/dark/system/forced-colors. Warning/success/error feedback in Task, Terminal, MCP, Extension, Computer Control, Provider Hub and Chat history use semantic status foreground/background tokens; Task journal markers/completed steps and Computer Control one-time approval/result cards also use semantic Warning/Success palettes. Search input wrapper has a visible focus ring and its dialog now implements Tab containment, Escape and focus return. Remaining per-component foreground/background combinations, actual rendered hit-target checks, other dialog/popover focus behavior, and Windows high-contrast/Narrator checks still need runtime audit; sidebar subtle actions and toast dismiss now have a 24 px minimum hit area in CSS.

- [x] Extend `check-ui-consistency.mjs` regression guards for the semantic focus ring, forced-colors, reduced-motion and disabled editable-field styles; add a negative fixture to ensure missing disabled-field styling is rejected.

- [x] Make the Extensions MCP/Skills tablist keyboard-operable with ArrowLeft/ArrowRight/Home/End, a single tab stop, `aria-controls`/tabpanel relationships and Refresh outside the tablist; add a source regression guard.

- [x] Add semantic current/selected state to sidebar navigation, project and conversation buttons, and expose the sidebar collapse button's controlled region/expanded state; cover these contracts in the UI consistency self-test.

- [x] Migrate sidebar navigation, profile and project rows plus Extension Refresh and Create project actions to shared radius, typography, color and motion tokens; align disabled Refresh with shared icon-button state.

### P1 — Theme-aware form focus states — 28/12/2026
- [x] Add shared `--focus-border` and `--focus-shadow` tokens, using the active theme accent; map focus border to Windows `Highlight` and remove decorative shadow in forced-colors mode.
- [x] Migrate Project creation/instructions, Task creation, Terminal fields, Provider Hub/account fields, Extensions/MCP forms and Computer Control fields to the shared focus pair. Keep the global keyboard focus outline and specialized Chat/Search focus treatments intact.
- [x] Extend `check-ui-consistency.mjs` with valid/negative fixtures for token use and the forced-colors fallback.

**Boundary:** this is source-level consistency only. Windows light/dark/forced-colors appearance and keyboard traversal remain part of the deferred manual acceptance matrix.

### P1 — Semantic status colors across runtime surfaces — 28/12/2026
- [x] Move runtime-ready, provider active, Extension enabled/trusted and Computer Control state dots to semantic Success/Warning/neutral tokens.
- [x] Use semantic Warning foreground/background for Terminal approval and truncation warnings; use theme accent tokens for MCP selection and Extension empty-state icons.
- [x] Extend the UI consistency self-test with semantic-status assertions and a negative hard-coded-color fixture.

**Boundary:** source-level theme consistency only; review actual contrast and forced-colors rendering on Windows before acceptance.

### CI repair — strict-nullable dialog focus captures — 28/12/2026
- [x] Trace Quality checks #259–#264 to `npm run build`; all prior source checks and self-tests pass.
- [x] Capture the search dialog as a non-null `HTMLElement` and the Terminal approval dialog as a non-null `HTMLDivElement` before defining keyboard callbacks. Callbacks now use the typed captures for focus containment and listener cleanup.
- [x] Extend `check-ui-consistency.mjs` with positive and negative regression fixtures for both non-null captures.

**CI evidence:** Quality checks #265 on commit `546d81e`, #266 on `ea88d39`, #267 on `c6f21bf` and #272 on `e0438e8` completed successfully. The runs include `npm ci`, source checks/self-tests, `verify:v1-source` and TypeScript + Vite build. Format Rust sources #226, #227, #228 and #233 also passed. Windows build #275 on `e0438e8` is running; do not claim installer/build acceptance until a Windows build completes.

### P1 — Remaining visible metadata typography — 28/12/2026
- [x] Move the title-bar version pill and welcome eyebrow from fixed 9 px to the shared 11 px metadata token.
- [x] Increase the Computer Control prepared-action preview from fixed 10 px to the same readable metadata token; keep its bounded, scrollable surface and wrapping behavior.
- [x] Extend the UI consistency checker with positive assertions and three negative fixtures to prevent these user-facing labels/previews reverting to undersized fixed values.

Technical code/JSON/argv/terminal payloads and compact avatar/status glyphs remain intentionally separate from ordinary UI copy.

### P1 — Computer Control approval dismiss hit target — 28/12/2026
- [x] Increase the icon-only “Discard prepared action” target from its compact icon-plus-padding size to a minimum 24×24 CSS px, with centered alignment and a tokenized subtle hover transition.
- [x] Keep the existing accessible name and discard action behavior; add UI checker assertions and negative fixtures for both missing accessible name and undersized target.

**Boundary:** CSS minimum and source accessible name are checked. Actual pointer hit area, spacing from the neighboring action and forced-colors appearance remain Windows runtime acceptance items.

### P1 — Theme-aware contrast for small visible labels — 28/12/2026
- [x] Replace the fixed muted blue on the welcome eyebrow with the theme's primary text token.
- [x] Replace the fixed blue on the LOCAL project tag with the theme accent-strong token over the semantic accent-soft surface.
- [x] Extend UI consistency checks with valid and negative fixtures that reject fixed low-contrast colors for both labels.

**Token calculation:** eyebrow text/canvas pairing is approximately 13.71:1 in Light and 13.53:1 in Dark; LOCAL badge foreground/background is approximately 4.67:1 in Light and 5.60:1 in Dark. These are calculations from source token values, not screenshots or runtime contrast measurements.

### P1 — Light/Dark semantic text contrast tokens — 28/12/2026
- [x] Fix the contrast-checker helper boundary and ensure the eyebrow negative fixture mutates the actual full selector rule.
- [x] Tighten the typography assertion to require the metadata token in the same complete eyebrow selector, so the negative 9 px fixture is genuinely rejected.
- [x] Parse the Light and Dark root token blocks explicitly so the contrast checker evaluates both palettes.
- [x] Darken Light muted/faint text tokens and brighten Dark muted/faint tokens so normal text remains readable across canvas, surface, soft, hover, selected and sidebar surfaces.
- [x] Add a WCAG contrast calculator to `check-ui-consistency.mjs`; validate text, emphasis, muted, faint and accent-strong foreground tokens against all six theme surfaces for Light and Dark.
- [x] Add negative fixtures proving that low-contrast Light and Dark tokens are rejected.

**Calculated source-token minimums:** Light muted 5.10:1, Light faint 4.61:1, Light accent-strong 4.54:1; Dark muted 5.22:1, Dark faint 4.85:1, Dark accent-strong 5.30:1. The values are computed from CSS hex tokens; runtime screenshots, gradients, status colors and forced-colors still require separate verification.

### P1 — Tasks/Terminal icon action accessibility and targets — 28/12/2026
- [x] Repair the target-check regex escaping and synthetic style fixture selector so the 24×24 CSS contract is checked against the actual class name.
- [x] Add explicit accessible names to Agent Tasks “Mark step complete” and “Skip step” icon actions.
- [x] Add an accessible name/title to the Terminal “Refresh project checks” icon action.
- [x] Define a shared Agent Tasks icon-action style with a 24×24 px minimum hit target, centered icon, semantic border/surface colors and tokenized hover/disabled behavior.
- [x] Extend UI consistency checks with positive assertions and negative fixtures for missing labels and undersized hit targets.

**Boundary:** DOM names and CSS minimum targets are source-checked; actual pointer target spacing and screen-reader announcements still need Windows keyboard/Narrator walkthrough.

### P1 — Semantic destructive button variants — 28/12/2026
- [x] Fix the regression checker to read the declared `terminalWorkspace`/`agentTasksPage` inputs and include the danger button call sites in its valid fixture.
- [x] Define `danger-button` as a shared filled destructive action for Terminal Stop and “Approve and run”; reuse the shared action geometry, typography and motion.
- [x] Define `secondary-button.danger-outline` for task cancellation with theme-aware Danger foreground/border/hover tokens.
- [x] Make danger text/border/hover tokens follow Light/Dark status colors; give the filled action a readable dark-theme background and forced-colors `ButtonText` mapping.
- [x] Extend UI consistency checks with positive source assertions and negative fixtures for missing filled/outline danger treatments.

**Boundary:** source variants and theme mappings are checked; color contrast and forced-colors rendering still need Windows screenshot review.

### P2 — Ctrl+K page-search keyboard navigation — 28/12/2026
- [x] Align the positive regression fixture with the source `results` variable so it tests the actual `results[nextIndex].focus()` keyboard action.
- [x] Keep the existing local page filter and navigation targets.
- [x] Add ArrowDown/ArrowUp navigation from the search input through result buttons; wrap at either end.
- [x] Add Home/End jump to the first/last result when a result has focus; Enter uses native button activation to open the focused page.
- [x] Preserve Escape dismissal, Tab focus containment, close button and focus restoration; add a visible keyboard-help hint.
- [x] Extend UI consistency source checks and negative fixtures for arrow navigation, result markers and keyboard-help copy.

- [x] Search projects by name/root path and conversations by title/preview/linked project; route selection through the existing open handlers.
- [x] Use the existing `--weight-regular` token for search-result subtitles; avoid introducing an undefined font-weight alias.

**Scope boundary:** Ctrl+K now searches pages, projects and conversations and exposes three contextual workspace actions. Richer action groups, fuzzy ranking and page-specific commands remain open in P2.

### P2 — 980–1050 px desktop layout refinements — 28/12/2026
- [x] Keep the sidebar at 224 px and secondary-page side padding at 28 px within the existing 1050 px breakpoint.
- [x] Constrain long Chat context/project names with ellipsis while keeping the runtime status visible.
- [x] Allow section toolbars and Project card metadata to wrap instead of forcing horizontal overflow.
- [x] Use a two-column Library feature strip at this width; the existing <=620 px rule still collapses it to one column.
- [x] Keep the full Project name available in the heading title attribute when visual truncation is applied.
- [x] Extend UI source checks with positive assertions and negative fixtures for context truncation, metadata wrapping, feature-strip columns and preservation of the full Project name in the heading title.

**Boundary:** this is a CSS/source-level responsive refinement; screenshots at 980×660, 1000×800, 1050×800 and 1250×800 with 100/125/150% Windows scaling are still required before the 980–1280 acceptance item is complete.

### P2 — 1051–1280 px desktop layout refinements — 28/12/2026
- [x] Add an explicit 1051–1280 px breakpoint; keep the expanded sidebar at 242 px while collapsed sidebar remains 70 px.
- [x] Reduce Secondary page side padding to 36 px, Chat context padding to 22 px, Chat scroll padding to 24 px and Composer horizontal padding to 20 px.
- [x] Constrain long Chat context/project labels and let section toolbars and Project card metadata wrap without forcing horizontal overflow.
- [x] Reduce Terminal horizontal workspace padding to 20 px and let its header wrap when title/status compete for space.
- [x] Extend UI consistency checks with a positive medium-breakpoint contract and negative fixtures for sidebar width and excess gutters.

**Boundary:** this is the 1051–1280 CSS/source slice. Actual screenshots at 1120×800, 1250×800 and 1280×900 with 100/125/150% Windows scaling remain necessary; do not claim full responsive acceptance until visually checked on Windows.

### P2 — Shared page-header typography — 28/12/2026
- [x] Apply the same readable eyebrow style to the existing `.eyebrow`, Terminal `.page-eyebrow` and Computer Control `.eyebrow-label` markup without changing the individual components.
- [x] Normalize the Terminal page title to the Secondary/Tasks/Computer Control 29 px page-heading scale, Segoe UI Variable weight 800, and shared letter/line spacing.
- [x] Normalize Terminal description to the same 12 px/1.7-line-height treatment as Secondary page descriptions; retain its 650 px text measure.
- [x] Add source assertions and negative fixtures for separate eyebrow aliases, undersized Terminal title and undersized description.
- [x] Escape the Segoe UI font family names embedded in the JavaScript stylesheet fixture so the consistency script itself parses.

**Boundary:** this is a source-level header baseline; per-page action placement, title/subtitle wrapping and screenshot review at 980/1120/1280 px still need visual acceptance.

### P2 — Shared toolbar wrapping and action groups — 28/12/2026
- [x] Make Secondary page section toolbars wrap at all desktop widths, not only inside the 1050/1280 px breakpoints.
- [x] Let Agent Tasks toolbar actions wrap and align to the trailing edge without forcing their parent row wider than its content.
- [x] Let Extensions panel and subsection headings wrap their action/search controls while retaining their existing mobile column layout.
- [x] Keep Terminal toolbar's existing wrap behavior; add source assertions and negative fixtures for each shared group.

**Boundary:** this is the layout/wrapping contract; visual screenshots and focus-order walkthroughs of wrapped action groups remain Windows acceptance items.

### P2 — Tasks/Terminal loading-state accessibility — 28/12/2026
- [x] Add a polite live status for initial/refresh Task loads; keep existing task cards visible while refreshing.
- [x] Suppress “No tasks yet” while the first task/approval load is still in progress, avoiding a false empty-state announcement.
- [x] Mark the Agent task list busy while its records refresh.
- [x] Mark Terminal Project checks busy while scanning and expose both “Inspecting project…” and the no-supported-script state as polite status messages.
- [x] Reuse one inline loading/empty status style and add UI consistency guards plus negative fixtures for missing announcements/busy state/initial-empty suppression.

**Boundary:** this covers Tasks list refresh and Terminal Project checks only; it does not change backend loading/error behavior, retry policy or other page states.

### Tasks recovery alert de-duplication — 28/12/2026
- [x] Keep the generic interrupted-run context concise and remove the separate inline warning that repeated the unknown-outcome alert.
- [x] When any tool execution has `unknown` outcome, show the “Uncertain action outcome” assertive alert and suppress the generic “Manual recovery required” alert.
- [x] Show “Manual recovery required” only for interrupted tasks with no unknown tool outcomes; keep Run/Resume blocking and no-replay behavior unchanged.
- [x] Add checker assertions and negative fixtures for mutually exclusive alerts and duplicate warning copy.

**Boundary:** no backend state, approval, retry or resume rules changed.

### P2 — Agent execution journal status clarity — 28/12/2026
- [x] Map `proposed/awaiting_approval` to semantic Warning, `approved/running` to Info, `succeeded` to Success, `failed` to Danger, `denied/cancelled` to Neutral and `unknown` to Warning.
- [x] Color the visible status text as well as the dot so status is not communicated by color alone.
- [x] Mark the dot `aria-hidden` because an adjacent text label already announces the state.
- [x] Add UI checker assertions and negative fixtures for running state color, failed status text and decorative-only dot semantics.

**Boundary:** no persisted execution states, journal order, timestamps, approval behavior or retry/recovery logic changed.

### Tasks execution-journal error text semantics — 28/12/2026
- [x] Stop rendering tool `errorMessage` with the generic success-colored `.task-step-result` class.
- [x] Style error text with the same outcome-specific semantic label class as the journal status (failed/Danger, unknown/Warning, denied/cancelled/Neutral).
- [x] Add a compact, wrapping `.task-journal-message` rule and UI checker assertion/negative fixture.

**Boundary:** execution result data and status transitions are unchanged.

### P2 — Desktop shell and workflows
- [~] Refine the titlebar/sidebar/content grid for 980–1280 px desktop widths. The 980–1050 px and 1051–1280 px CSS slices now use compact sidebars/gutters and wrap long context/toolbars/metadata; actual Windows DPI/screenshot acceptance remains open.
- [~] Persist theme preference, expanded/collapsed state and a bounded 224–360 px sidebar width in exception-safe WebView local preferences. The sidebar can be resized by pointer or keyboard, exposes a vertical separator with accessible bounds and restores the width after restart. Last project/conversation IDs are validated against the live SQLite lists. A separate inspector panel is not currently part of the product UI; its future layout is intentionally not fabricated.
- [x] Correct the shared Enter hint to “Open / Run” because the same result list contains both navigation targets and commands.
- [~] Evolve the existing search into a Ctrl+K command palette. Matcher moved to `src/lib/paletteSearch.mjs` with TypeScript declarations; behavior contracts cover Vietnamese normalization, score tiers, fuzzy cutoff, stable ties, multi-field and all-token matching. The bounded result set now allows 12 actions, including Reduce Motion / Full Motion / Follow system motion commands, alongside page/project/conversation search, Arrow/Home/End, Enter activation, IME guard and polite result announcements. Runtime keyboard/Narrator acceptance remains open.
- [x] Fix a stray closing brace in the new Terminal/shared-heading negative fixture; Quality #324 had stopped at Node parsing before executing the checker.
- [x] Update the Terminal title negative fixture to remove the new shared selector, rather than mutating the old fixed 29px declaration that no longer exists.
- [x] Update the Terminal description negative fixture to mutate the shared type-label rule to 10px, rather than the removed standalone 12px rule.
- [~] Unify page headers, project context, section toolbars, dialog widths and page-level loading/error/empty states. A shared semantic `PageHeading` now owns the eyebrow/title/description structure across Secondary Pages, Tasks, Computer Control and Terminal; Terminal keeps its runtime status slot. Skills, MCP, Projects and Library now distinguish loading, unavailable, error and true-empty states where applicable, with explicit filter or retry recovery. Provider Hub distinguishes native-unavailable, account-list loading, error/retry and a truly empty account list. Other feature-specific state patterns and runtime behavior remain open.
- [~] Polish Chat composer/streaming/scroll behavior, Tasks run timeline/approval/unknown recovery, Terminal session/diagnostics layout and Computer Control safety presentation. Chat messages have Copy controls and Retry only on the final failed/cancelled message, only when its matching user prompt remains the last turn; provider history replaces that turn and avoids a duplicate prompt. Agent execution journal is grouped by plan step, chronological within each group, and preserves deleted/unlinked step references in an Unlinked actions group. Terminal panel supports 260–620 px pointer/keyboard resizing and persists its height; the existing ResizeObserver refits xterm and resizes the PTY. Native keyboard/pointer/provider acceptance remains open.
- [~] MCP server cards show Configured + Connected/Disconnected separately from Trusted/Not trusted + Tools enabled/disabled; per-call Pending/approved/completed states remain in the approval/history view. Tool details expose a loading state, distinguish unavailable/empty results from filter misses, recover with Clear tool filter and discard stale responses when the selected server changes. Source guards cover these states; Windows keyboard/runtime review remains open.

### P3 — Shared motion tokens and transitions — 28/12/2026
- [x] Keep the response Stop action immediate: no inherited send-button transition or hover transform; its semantic Danger color remains unchanged.
- [x] Scope the filled-danger regression assertion to any .danger-button rule block that contains the required background/foreground tokens; ignore geometry-only shared declarations and other Stop button rules.
- [x] Add 5 px/8 px motion-distance tokens alongside the existing 120/160/220 ms duration and standard-easing tokens.
- [x] Move TitleBar controls, starter cards, composer, Agent task cards/progress, Search/MCP dialogs, toast and MCP server cards to the shared duration/easing/distance tokens.
- [x] Keep status spinners as continuous status indicators; this slice does not change their timing.
- [x] Complete the valid stylesheet fixture with the shared motion tokens and separate the toast keyframe sample from the next disabled-control selector.
- [x] Extend UI consistency checks with positive assertions and negative fixtures for fixed-duration/fixed-distance regressions.

**Boundary:** this is source-token consistency, not a frame-time or CPU/GPU profile. Reduced-motion selector and OS behavior are covered separately; runtime Windows motion perception and emergency-stop immediacy still require manual review.

### P3 — Motion system
**Status: SOURCE COMPLETE — 28/12/2026. Windows runtime profiling remains deferred and is not represented as passed.**
- [x] Define shared duration/easing/distance tokens and use CSS for short hover/focus feedback and purposeful menu, dialog, toast, task and status transitions.
- [x] Remove the sidebar width/min-width transition to avoid animating layout; sidebar collapse/expand is immediate.
- [x] Remove box-shadow transitions from the composer and Agent task cards; keep their visual state changes but do not animate paint-heavy shadows.
- [x] Animate Agent task progress with transform: scaleX(), clamp progress to 0–100%, and avoid per-frame width/layout changes.
- [x] Remove backdrop-filter blur from the search modal, Terminal/developer approval and MCP consent overlays; retain readable tinted backdrops.
- [x] Preserve immediate Stop response behavior and keep continuous spinners only for genuine ongoing work.
- [x] Pass the validated Follow system / Reduced / Full preference into Chat auto-scroll; explicit Full overrides OS reduced-motion, while Reduced and Follow system behave as configured.
- [x] Keep the implementation CSS-first; no React Motion dependency is justified by the current interaction model.
- [!] Measure Windows WebView2 frame time, CPU/GPU, memory and real keyboard/reduced-motion perception on a representative Windows 10/11 machine. Source review is not a runtime performance benchmark.

### P4 — Architecture and performance

#### P4 slice 1 — Preference domain hook — 28/12/2026
- [x] Extract theme, motion, system-theme detection and collapsed-sidebar preference state into `useAppPreferences`.
- [x] Move validation, localStorage persistence and document theme/motion attributes with their owning state.
- [x] Keep last-project/last-conversation restoration separate for a later workspace-domain extraction.
- [!] Runtime persistence and theme-follow-system checks remain part of the deferred single verification pass.

#### P4 slice 2 — Workspace persistence boundary — 28/12/2026
- [x] Move saved project/conversation ID resolution and fallback selection into `resolveInitialWorkspaceSelection`.
- [x] Move localStorage write/remove behavior into `useWorkspacePersistence`, gated by `restoreComplete`.
- [x] Initially kept native initialization in `App.tsx`; subsequently superseded by P4 slice 10, which moved bootstrap, recovery and initial conversation loading into `useNativeRuntime`.
- [!] Verify restore order, corrupt/missing saved IDs and storage-denied behavior in the single deferred test pass.

- [x] Split App orchestration from chat/provider/project/preference/notification domain state. Preferences, workspace persistence, toast notifications, provider accounts/model catalog, workspace collections, project/Library actions, chat streaming, native startup and conversation actions are isolated. App retains shared message-list state, page rendering, workspace state composition and Search Palette input/result wiring; `searchPaletteModel.ts` computes normalized/ranked results and announcements, `useSearchPalette` owns state/focus/keyboard lifecycle, `useSearchPaletteActions` owns context-aware commands, and `SearchPalette.tsx` owns modal/result presentation.
- [x] Split the 1,650-line stylesheet into four consolidated layers (tokens/base, shell/shared components, feature styles, motion/accessibility); `index.css` remains the entrypoint and preserves import/cascade order. Runtime visual verification remains pending.

#### P4 slice 3 — Consolidated CSS layers — 28/12/2026
- [x] Move the source in contiguous ranges into four files without reordering selectors or media queries.
- [x] Keep `src/styles/index.css` as the single app entrypoint; import tokens/base, shell/shared components, feature styles, then motion/accessibility.
- [x] Update source validation to concatenate layer files in the same order and verify the entrypoint list.
- [!] Visual regression across light/dark themes, window widths and display scaling remains part of the deferred verification pass.

#### P4 slice 4 — Toast notification lifecycle — 28/12/2026
- [x] Move toast state, stable show/dismiss callbacks and 4.2-second auto-dismiss timer into `useToast`.
- [x] Preserve native startup, provider, Agent and workspace error/success messages by retaining the same `showToast(text)` API.
- [x] Clean up the timeout whenever the toast changes or the component unmounts.
- [!] Validate rapid consecutive notifications and manual dismissal in the single deferred verification pass.


#### P4 slice 5 — Provider account/catalog domain — 28/12/2026
- [x] Move provider account, model catalog, loading/error and selected-model state into `useProviderAccounts`.
- [x] Move list/save/remove/default-account and per-account refresh actions into the hook, preserving native command names and payloads.
- [x] Retain per-account generation guards so stale refreshes cannot repopulate a removed account or replace a newer catalog.
- [x] Keep the existing `showToast` contract for post-save catalog errors; App continues to expose the same props to Accounts and Chat.
- [!] Validate overlapping refresh, save/remove races and selected-model clearing in the single deferred test pass.

#### P4 slice 6 — Workspace collections — 28/12/2026
- [x] Move project, conversation and Library attachment list state into `useWorkspaceCollections`.
- [x] Move list refresh callbacks into the hook while preserving the existing Tauri command names, arguments and return values.
- [x] Keep `openProject` and `createProject` outside the collection hook; `openProject` was subsequently moved into `useProjectActions` (P4 slice 7), while `openConversation` moved into `useConversationActions` (P4 slice 11). Startup bootstrap moved to `useNativeRuntime` (P4 slice 10).
- [!] Verify initial hydration and refresh-after-mutation behavior in the single deferred test pass.

#### P4 slice 7 — Project actions — 28/12/2026
- [x] Move folder selection, project creation and project opening into `useProjectActions`.
- [x] Preserve the exact order: cancel active provider request, mark project opened, set active project, refresh project list, then open the first conversation or create one.
- [x] Keep App as owner of shared UI state/setters; `openConversation` was later moved into `useConversationActions` (P4 slice 11), and `createProject`/`openProject` remain in `useProjectActions` (P4 slice 7).
- [!] Verify open-project with active generation and empty/non-empty conversation lists in the single deferred test pass.

#### P4 slice 8 — Library actions — 28/12/2026
- [x] Move Library file import and attachment removal into `useLibraryActions`.
- [x] Preserve explicit native-runtime guard for import, `projectId: null`, attachment removal command and post-action refresh.
- [x] Preserve the existing toast message and disclose that importing references does not copy/upload file contents.
- [!] Verify cancelled file-picker and removal failure behavior in the single deferred test pass.

#### P4 slice 9 — Chat streaming controller — 28/12/2026
- [x] Move active request ID, stream buffers, throttled persistence timers and serialized write queues into `useChatStreaming`.
- [x] Move send/stop callbacks while keeping `messages` state in App for conversation switching/restoration.
- [x] Preserve request-ID filtering, 450 ms persistence throttle, ordered message updates, cancellation status mapping and event listener cleanup.
- [x] Consolidate shared `errorText` handling in `src/lib/errorText.ts` for App, provider and chat domains.
- [!] Verify stream completion/error/cancel races, rapid conversation switching and cleanup in the single deferred test pass.
#### P4 source audit notes — 28/12/2026
- Agent registry uses short synchronous mutex scopes; LLM waits observe `CancellationToken`, while an already-dispatched workspace side effect is allowed to settle before the run records cancellation/interruption.
- MCP clones the global session map before per-session inspection and uses a per-server lifecycle lock for connect/disconnect. Its per-session async client mutex intentionally spans schema revalidation and the RPC so a refresh cannot publish a new schema between validation and execution. Tool RPCs are bounded; uncertain outcomes are journaled and the session is retired rather than replayed.
- Computer Control moves screen capture, UI inspection and approved native actions into `spawn_blocking`. A read/write dispatch gate lets Stop wait for an active native operation and blocks new operations; exit cleanup remains non-blocking.
- Terminal PTY work is isolated in reader/monitor threads or `spawn_blocking`; inspected synchronous mutex sections do not cross async suspension points. Storage startup recovery and report mutexes are short-scoped.
- Provider SSE loops select between the stream and cancellation token. Agent progress is persisted and emitted at turn/action boundaries.
- No `std::sync::MutexGuard` was found held across `.await` in the reviewed scopes. This is a source review, not proof of runtime deadlock-freedom or a benchmark. Keep the deferred concurrency and Windows verification items open.


#### P4 slice 10 — Native runtime bootstrap — 28/12/2026
- [x] Move native runtime detection, recovery report, storage hydration, saved conversation restore and provider status initialization into `useNativeRuntime`.
- [x] Move persisted message conversion to shared `mapPersistedMessages`; both startup restore and manual conversation open use the same recovery mapping.
- [x] Preserve the active/unmount guard and existing order of runtime info → storage status/recovery → project/conversation/attachment hydration → initial conversation → provider status/accounts.
- [!] Verify startup in browser preview, native Tauri, storage failure and unmount-during-restore in the deferred verification pass.

#### P4 slice 11 — Conversation actions — 28/12/2026
- [x] Move open-conversation and new-chat actions into `useConversationActions`.
- [x] Keep message-list state in App; the hook only receives shared setters, request ID, workspace context and refresh callbacks.
- [x] Preserve active-request cancellation, interrupted partial-message recovery, saved-message mapping, conversation create/refresh and Chat navigation.
- [!] Verify switching conversations during a live stream and interrupted conversation recovery in the single deferred verification pass.

#### P4 slice 12 — Full frontend typed IPC coverage — 28/12/2026
- [x] Add `TauriCommandMap` covering all 96 registered Rust commands, with shared feature DTOs in `ipcTypes.ts`.
- [x] Align `AgentRecoveryReport.interruptedRuns` with the Rust recovery struct and cross-check command signatures for Agent, workspace, providers, Computer Control, MCP, Skills, Terminal, DevTools, permissions, updater, database maintenance and the 13 remaining legacy/less-used commands.
- [x] Migrate the active frontend command calls in App, Agent Tasks, Computer Control, Project Permissions, MCP/Skills, Terminal/DevTools, updater and the extracted domain hooks to `invokeTyped`.
- [x] Move duplicate Computer, MCP/Skills, Terminal and DevTools view models into `ipcTypes.ts`.
- [x] Extend source consistency checks and add a negative fixture that rejects an Agent call-site regression to untyped `invoke`.
- [!] Source audit only: do not treat the handwritten contract as compiler-verified until TypeScript build/typecheck and the consistency checker pass in the deferred final run.

#### P4 slice 13 — Shared frontend error formatting — 28/12/2026
- [x] Replace the repeated error formatter in Agent Tasks, MCP/Skills and Terminal with the shared `errorText` helper.
- [x] Add checker coverage to ensure those feature pages do not reintroduce local duplicate formatters.
#### P4 slice 14 — Search Palette presentation boundary — 28/12/2026
- [x] Extract the modal/result-list markup into `src/components/SearchPalette.tsx` with explicit data and action callbacks.
- [x] Initially keep query filtering, ranking and key handling in App to minimize the presentation split; subsequently superseded by slices 15, 16, 19 and 23, which moved focus/keyboard, global shortcuts, actions and pure result computation into their owning hooks/model.
- [x] Update source checker to validate SearchPalette rendering and callback wiring separately from App keyboard/focus behavior.
- [!] Verify focus restoration, outside-click close, screen-reader live announcements and keyboard navigation in the single final UI verification pass.
#### P4 slice 15 — Search Palette controller — 28/12/2026
- [x] Move palette open/query state, refs and open/close actions to `useSearchPalette`.
- [x] Move dialog focus capture/return, Escape handling, ArrowUp/Down, Home/End, Enter activation and Tab focus trap into the hook.
- [x] Initially keep ranking/action dispatch outside the presentation component; subsequently superseded by slices 19 and 23, which moved action ownership to `useSearchPaletteActions` and result computation to `searchPaletteModel.ts`.
- [x] Update source checker to verify the controller owns key handlers, listener cleanup and return-focus behavior.
- [!] Verify focus restoration after result selection/close and IME navigation behavior in the single final UI verification pass.
#### P4 slice 16 — Global keyboard shortcuts — 28/12/2026
- [x] Move Ctrl/Cmd+K, Ctrl/Cmd+Shift+N and F12 Emergency Stop listener into `useGlobalShortcuts`.
- [x] Preserve editable-target guards, native-runtime guard for F12, typed emergency-stop command, custom stop event and existing toast messages.
- [x] Keep listener registration and cleanup in one hook; App composes callbacks from search/conversation domains.
- [!] Verify macOS/Windows modifier behavior, repeat handling and F12 stop event in the final runtime pass.
#### P4 slice 17 — Database maintenance actions — 28/12/2026
- [x] Move backup, integrity check, backup verification, restore staging and staged-restore cancellation callbacks into `useDatabaseMaintenance`.
- [x] Preserve native-runtime guard, command names/results and shared `DatabaseMaintenanceCommand`/`invokeTyped` boundary.
- [x] Keep App responsible only for composing the five callbacks into Settings props.
- [!] Verify backup/restore result strings and native-runtime error paths in the deferred final pass.
#### P4 slice 18 — Window actions and app navigation — 28/12/2026
- [x] Move minimize/maximize/close into `useWindowActions`, preserving the native Tauri import and browser-preview fallback toast.
- [x] Move page navigation and clearing current project/conversation context into `useAppNavigation` with the existing state setters.
- [x] Keep the shared message list and page render tree owned by App; the hooks only own action boundaries.
- [!] Verify close/maximize behavior and project-to-personal-workspace transitions in the final native/UI pass.
#### P4 slice 19 — Search Palette actions — 28/12/2026
- [x] Move context-sensitive action availability and dispatch for new chat, sidebar, stop, Terminal, personal workspace, Library and theme into `useSearchPaletteActions`.
- [x] Promote `SearchPaletteAction` to the shared frontend type used by the action hook and presentation component.
- [x] Initially keep query/ranking in App; subsequently superseded by slice 23, which moved normalization, ranking, result limits and live announcements to `searchPaletteModel.ts`.
- [!] Verify action availability as request/project/sidebar state changes and preserve toast/route side effects in the final UI pass.

#### P4 slice 21 — Strict DTO audit — 28/12/2026
- [x] Replace Computer Control's open-ended `Record<string, unknown>` action payload with `ComputerActionInput` at the creation site.
- [x] Replace the workspace tool catalog's `unknown[]` result with `WorkspaceToolCatalogEntry[]`, matching the exact JSON fields emitted by the Rust catalog builder.
- [x] Extend source checks and negative fixtures for both DTO regressions.
- [!] TypeScript compile-time proof is still pending the single final build/typecheck pass.
- [x] Make the checker compare Rust registration and map names bidirectionally, including a negative fixture for stray/unregistered map entries.

#### P4 slice 22 — Bidirectional IPC parity — 28/12/2026
- [x] Compare the set of commands in Rust `generate_handler!` and `TauriCommandMap` in both directions; reject duplicates, missing contracts and extra contracts.
- [x] Build the synthetic checker fixture from its own typed-map command names and add a negative fixture for an unregistered contract.
- [!] Do not treat source parity as argument/result type verification; keep the TypeScript build/typecheck in the deferred final pass.
#### P4 slice 23 — Search Palette result model — 28/12/2026
- [x] Move query normalization, page/project/conversation/action ranking, result limits and live announcement text into `searchPaletteModel.ts`.
- [x] Preserve the existing Vietnamese-aware matcher, stable ranking and limits (projects 6, conversations 8, actions 9); no memoization or algorithm change was added.
- [x] Keep App as the data composer and Search Palette as the view; the model is a pure function of query, entries, projects, conversations and actions.
- [x] Move source checker assertions and negative fixtures to the pure model.
- [!] Verify matching order, empty-query page suggestions and result announcements in the final UI/source checker pass.


#### P4 slice 24 — Measurement gates — 28/12/2026
- [x] Record lazy loading, React memoization/virtualization and WebView2 profiling as evidence-gated tasks rather than speculative code changes.
- [x] Define the data required before each decision; keep implementation deferred until a repeatable baseline exists.
- [!] No production bundle baseline, React Profiler trace or native Windows WebView2 measurement has been collected in this source-only phase.
- [!] Evaluate lazy loading Terminal, Computer Control and rarely used pages only after capturing a production-build baseline (initial JS bytes, total JS bytes, chunk count, cold launch and first-open latency). No baseline has been measured; do not introduce code splitting speculatively.
- [x] Add `src/lib/tauriCommands.ts` + `src/lib/ipcTypes.ts`: all 96 handlers registered in Rust `generate_handler!` now have argument/result contracts, including legacy OpenAI, workspace deletion/rename, task checkpoint and workspace-tool-catalog commands. A source sweep across all 30 TypeScript/TSX files in `src/` found no active Tauri call site that bypasses `invokeTyped`; generated bindings remain deferred. TypeScript typecheck/build and the source-consistency self-test are still pending the single final verification pass.
- [x] Source-audit critical Agent, MCP, Computer Control, Terminal, Storage and provider paths. Reviewed lock scopes, spawn_blocking use, progress updates/events, cancellation and stream listener cleanup; MCP per-session async locks intentionally span protocol/schema operations. Full runtime/concurrency verification remains pending.
- [!] Profile React renders before adding memoization; only consider virtualization after measuring real conversation/task/MCP/Terminal list sizes, render commits and scroll latency. No React Profiler recording exists yet.
- [!] Benchmark WebView2 CPU/memory, GPU activity, startup and interaction latency on clean Windows 10/11 machines at representative display scaling. This requires a native Windows runtime and repeatable hardware baseline.

#### P4 slice 25 — Shared project-to-Terminal action — 28/12/2026
- [x] Add `openProjectInTerminal` to `useProjectActions` so Terminal page and Search Palette share one project-open/route sequence.
- [x] Preserve `openProject` cancellation, project selection, conversation restore/create and refresh behavior; only the final page transition is centralized.
- [x] Remove duplicated `openProject(...).then(setActivePage("terminal"))` orchestration from Search Palette and App JSX.
- [!] Verify Terminal entry from Search Palette and project picker during active generation in the final UI pass.

#### P4 slice 26 — App page-rendering boundary — 28/12/2026
- [x] Extract the central page switch into `src/components/AppPageContent.tsx`; keep App responsible for shell state, domain-hook composition and page-prop construction.
- [x] Derive feature prop contracts from each page component with React `ComponentProps`, avoiding a second manually maintained DTO layer.
- [x] Preserve the Chat, Computer Control, Tasks and SecondaryPage branches and their existing callbacks/data.
- [x] Keep Terminal mounted in its existing page layer and switch visibility with the same inline display behavior; do not unmount sessions when navigating away.
- [x] Keep static imports and make no speculative lazy-loading, memoization or virtualization changes.
- [x] Extend `check-ui-consistency.mjs` with source contracts and negative fixtures for the extracted renderer and persistent hidden Terminal.
- [!] TypeScript/Vite build, rendered page parity, Terminal session persistence and native Windows navigation remain for the one deferred verification pass; no tests were run in this source-editing round.

**Boundary:** this moves only page rendering. App retains shared state and routing; feature components retain their own local state. No page props, IPC commands, project-open ordering, page transitions or Terminal lifecycle semantics are intentionally changed.

#### P4 slice 27 — Projects feature boundary — 28/12/2026
- [x] Extract project registration, folder selection, form state, project cards and per-project permission panels into `src/components/ProjectsPage.tsx`.
- [x] Pass the Projects domain callbacks and records through one `projectsPage` prop object; keep the generic `SecondaryPage` interface free of the individual project command callbacks.
- [x] Preserve create semantics: create the record, clear the successful form draft, then open the created project through the existing `onSelectProject` callback.
- [x] Keep `ProjectsPage` mounted while `SecondaryPage` switches among secondary routes; return no DOM while inactive so the form draft is retained without mounting permission panels in the background.
- [x] Preserve existing project card copy, metadata, empty state and local-only permission disclosure; do not change backend commands or project access policy.
- [x] Extend the UI consistency checker with project-state ownership, persistent mounting, successful-create ordering and active-only permission-panel fixtures.
- [!] TypeScript/Vite build, project form interaction, permission panel loading and route-switch behavior remain for the single deferred verification pass; no tests were run in this source-editing round.

**Boundary:** this is a feature-component extraction. Project creation/opening authority remains in `useProjectActions`; the component retains only its page-local form state and view. No project files are copied or granted to an Agent by this change.

#### P4 slice 28 — Library feature boundary — 28/12/2026
- [x] Extract the Library file-reference list, empty state, metadata disclosure, import control and removal affordance into `src/components/LibraryPage.tsx`.
- [x] Move Library-local import busy state, error toast handling and byte-size formatting with the component; keep `useLibraryActions` as the command/action owner.
- [x] Pass attachments and import/remove callbacks through one `libraryPage` prop object instead of exposing individual Library callbacks on the generic SecondaryPage interface.
- [x] Keep LibraryPage mounted across Projects/Library/Plugins/Accounts/Settings navigation and return null while inactive, preserving the same local busy-state lifecycle without rendering inactive Library DOM.
- [x] Preserve the existing file-reference-only copy, metadata values, byte units, import error message and removal callback behavior.
- [x] Extend the source checker with Library component ownership, nested props, persistent mounting and negative fixtures for unmount/state/callback regressions.
- [!] TypeScript/Vite build, import picker cancellation/error, attachment removal and secondary-route state behavior remain for the single deferred verification pass; no tests were run in this source-editing round.

**Boundary:** this extracts the Library view and its local interaction state only. `useLibraryActions` still owns native IPC and attachment refresh; no file contents are copied, indexed, uploaded or exposed to an AI provider by this change.

#### P4 slice 29 — Extensions Skills boundary — 28/12/2026
- [x] Move Skills catalogue state, list/scan/preview/trust/enable/remove IPC and normalized error handling into `src/lib/useSkillsCatalog.ts`.
- [x] Extract the Skills search/list/preview presentation into `src/components/SkillsPanel.tsx`; retain the existing scope, trust and enabled status copy and actions.
- [x] Keep SkillsPanel mounted inside the Skills tabpanel and return null while the MCP tab is active, preserving the local search draft between tab switches.
- [x] Keep `PluginsPanel` responsible for MCP servers, transport/process lifecycle, discovered tools, per-call approval and history; preserve the existing combined refresh of MCP and Skills lists.
- [x] Preserve the shared tablist keyboard navigation and combine MCP/Skills busy state for the Extensions refresh affordance.
- [x] Extend typed-IPC checks and source fixtures to cover Skills action ownership, tab child mounting, filter state and trust/enable/remove callbacks.
- [!] TypeScript/Vite build, skill scan and project-scope behavior, preview, permission changes, removal, and tab-switch state retention remain for the single deferred verification pass; no tests were run in this source-editing round.

**Boundary:** this separates the Skills catalog/UI from MCP orchestration without changing backend trust policy, skill file discovery locations, MCP consent, approval expiry, tool execution or no-auto-replay behavior. `ProviderHubPanel` was reviewed and remains an already independent Accounts component, so it was not split further.

#### P4 slice 30 — Settings feature boundary — 28/12/2026
- [x] Extract Appearance, Privacy & Security, database backup/recovery, signed updates, About and help presentation into `src/components/SettingsPage.tsx`.
- [x] Move Settings-local database/update busy state, available-update record and progress state into SettingsPage; keep database command execution callbacks owned by `useDatabaseMaintenance`.
- [x] Keep SettingsPage mounted across secondary-route switches and return null while inactive so an update/install or maintenance operation does not lose its page-local state when navigating within SecondaryPage.
- [x] Pass Settings values/actions through one `settingsPage` prop object; remove updater, theme/motion, storage and maintenance details from the generic SecondaryPage interface.
- [x] Preserve signed updater checks, progress event listener cleanup, typed install command, confirmation prompt, maintenance messages and existing settings copy.
- [x] Extend source checks and negative fixtures for ownership, persistent mounting, local busy state, listener cleanup and motion controls.
- [!] TypeScript/Vite build, updater progress/install flow, backup/recovery result paths and route-switch state persistence remain for the one deferred verification pass; no tests were run in this source-editing round.

**Boundary:** SettingsPage owns its page-local presentation/update lifecycle only. `useDatabaseMaintenance` remains the database command owner; App remains the composition root for preferences, runtime status and callbacks. No updater trust configuration, restore semantics or storage policy is changed.

#### P4 implementation closure — source phase — 28/12/2026
- [x] Complete all planned source-level domain/rendering boundaries, typed IPC contracts and consolidated CSS layer changes.
- [x] Mark App/CSS/IPC/source-audit work complete at the source level; App intentionally remains the composition root and the CSS entrypoint/order remains unchanged.
- [!] Keep the single consolidated verification pass open: UI consistency self-test, TypeScript/Vite build, test suite and native Windows interaction checks have not been executed in this editing round.
- [!] Keep the measured-performance exit gate open: no clean Windows WebView2 baseline, production bundle/cold-start trace, React Profiler recording or CPU/RAM/GPU profile has been collected. Lazy loading, memoization and virtualization remain gated rather than implemented speculatively.

**P4 status:** P4 implementation is complete and the project has moved to P5. Runtime verification and evidence-based performance acceptance are deliberately deferred to the later consolidated verification pass; do not report them as passed before real results exist.

### P5 — Automated tests and accessibility
- [~] React component/logic/SSR suite authored: 20 contracts cover shell, Search Palette, shared PageHeading, Chat message actions/retry history, grouped Agent execution journal, Agent Tasks, Skills, Computer Control, Provider Hub, Settings, Projects/Library, project permissions, keyboard helpers and test-loader safety. The suite is authored but remains unexecuted.
- [~] Accessibility source work includes collapsed navigation names, stable disclosures, MCP/Search dialog Escape/Tab/focus behavior, focus restoration, safe-default permission UI and computed-motion source coverage. axe E2E audits now also cover the Skills tab panel, MCP process-consent dialog and Diagnostics preview, alongside Sidebar, Search, Projects, Provider, Chat, Terminal, Tasks and Computer Control. Manual Windows keyboard, high-contrast and Narrator review remain open.
- [~] Tauri E2E scaffold uses WebdriverIO 10.2.0 + `@wdio/tauri-service` 2.0.0 with the official external Windows driver. Twenty-five authored journeys cover shell semantics, Sidebar/Terminal resize persistence, Terminal PTY, Search focus, Theme/Motion, Provider UI and localhost catalog/stream/timeout, Agent deny/approve/replay, Terminal Git/prepared check, project hydration, accessibility, MCP process/tool approval, Computer Control capture/UIA redaction/approved input/Stop, SQLite backup/verify/stage/cancel, and Diagnostics Preview consent/updater gating. Manual Windows workflow only; not executed.
- [~] Visual review capture source covers Settings in Light/Dark at 980×660, 1000×680 and 1024×720, uploads six images as a 14-day workflow artifact and runs axe for each matching theme/viewport state. It is review evidence, not a golden-image/pixel-diff regression system; Windows 100/125/150% display scaling remains open.
- [~] Native E2E now has authored journeys for Agent approval/denial/replay, localhost provider catalog/stream/timeout, Terminal Git/prepared check, Computer Control capture/UIA redaction/one-shot input/Emergency Stop, and SQLite backup/verify/stage/cancel. These are source only; Agent process-crash/unknown-outcome recovery, real vendor provider accounts, updater install/interruption/recovery, and the broader Windows/DPI/Narrator acceptance still need real runtime evidence.
- [x] Preserve existing Rust tests, Clippy, source-security checks and Windows installer build in the current required Windows CI workflow.
- [!] Keep the single consolidated test/check/build/typecheck/Windows acceptance pass deferred until explicitly requested. No tests, builds, typechecks or workflows have been run in this source-authoring phase.

- [~] React component tests for navigation, shell themes, forms, empty/loading/error states, approvals, security-safe defaults and keyboard helper logic are authored (20 SSR/logic contracts); no execution result exists yet.
- [~] Tauri E2E source now includes Agent file-write deny/approve/replay prevention, a local custom-provider catalog/SSE/40-second timeout path, Terminal Git diagnostics/prepared check, Computer Control capture/UIA redaction/approved input/Stop and SQLite backup/restore cancellation. The full 25-journey suite still has not run; Agent crash/recovery runtime, real vendor accounts and Stable updater install/interruption recovery remain.
- [~] Visual screenshots are authored and uploaded by manual workflow; golden baseline comparison and display-scale matrix remain.
- [~] Automated accessibility scans and key keyboard/focus journeys are authored; manual Windows Narrator, forced-colors and broader page coverage remain.
- [~] First-launch shell and the 25 manual Windows E2E journeys are authored; Computer Control and database work use isolated temporary fixtures, while the provider uses localhost and dummy credentials. Actual Windows execution, Agent crash recovery, real external provider access, signed updater recovery, DPI and manual accessibility remain unverified.
- [x] Keep Rust tests, Clippy, source security checks and installer build in required CI.

### P6 — Operations and release confidence
- [~] Add bounded local JSONL operation logs with UUID correlation IDs, allow-listed subsystem/operation/outcome values, duration metadata, 1 MiB rotation, three retained rotated archives and a bounded recent-event view. Startup/shutdown, allow-listed React navigation/new-chat/chat-submit/stop/search events (90 per minute maximum), provider streaming/account management, Agent start/approval, direct and Agent-triggered MCP lifecycle/approval/tool execution, Terminal sessions, Computer Control and database maintenance/updater operations now record metadata only. Rust regression-test source now covers UUID/allow-list rejection, the 90-event UI cap, three-generation rotation and no-clobber Diagnostics export; none has been executed. No prompts, API keys, environment values, file contents, shell input/output, MCP arguments/results, desktop captures/UI trees or filesystem paths are accepted by the logger.
- [~] Add a Diagnostics & support page section with a local preview followed by a separate confirmation and native Save dialog. The backend refuses unconfirmed exports, bounds the report size, creates the destination with atomic create-new semantics, flushes/syncs the file and never overwrites an existing report or uploads it. The exported JSON contains only runtime/version state, aggregate counts, credential-store booleans and redacted operation events; UUID/allow-list and no-clobber Rust regression tests are authored but unexecuted.
- [~] Expose app/WebView2 version, Preview/Stable channel, updater target/configured status, SQLite migration/schema metadata, MCP connected counts and credential-store availability. Database integrity is explicitly not_run and provider connectivity is not_probed in this preview; the preview does not initialize the database, run migrations, make provider network requests or read credential values.
- [~] Separate Preview and Stable source configurations: regular Windows/manual E2E builds carry XYLORAQ_RELEASE_CHANNEL=preview; only the protected signed-tag workflow and release helper set stable. The native build script re-runs when this variable changes.
- [~] Add an SPDX JSON SBOM to Preview and signed Stable installer bundles, refresh SHA-256 manifests after SBOM generation, create GitHub provenance attestations for installer files and SBOM attestations for NSIS/MSI, then verify both installer attestations before creating the Stable draft release. External Actions use immutable SHA pins.
- [x] Preserve local-first behavior, explicit export consent, backend project permission enforcement, bounded Agent execution, disabled-by-default Computer Control and no automatic replay of uncertain side effects.
- [x] Quality checks #52924213757 passed on commit `546bb63388bf0afe947efd850bf6566f8bfb1f65`: all source guards and mutation/self-tests, component tests, release checks, aggregate verifier and TypeScript/Vite production build passed.
- [x] Windows build #52924213803 passed Rust formatting, Rust unit/integration tests, Clippy, frontend dependency install, component tests and TypeScript/Vite build on commit `546bb63388bf0afe947efd850bf6566f8bfb1f65`.
- [x] Windows build #52924213803 completed NSIS/MSI installer generation, end-user packaging, SPDX JSON SBOM generation, checksum-manifest refresh, bundle provenance attestation, NSIS/MSI SBOM attestations and artifact upload.
- [x] Downloaded artifact `Xyloraq-v1.0.0-Windows-Installers` (artifact 18314200990; 19,087,448 bytes) and inspected its five files: `START-HERE.txt`, NSIS setup EXE, MSI, SPDX SBOM and `SHA256SUMS.txt`. All four manifest entries match the SHA-256 of the extracted files; the SPDX-2.3 SBOM parses as valid JSON and contains 643 packages.
- [!] This is an unsigned Preview/testing installer bundle: NSIS and MSI are both `NotSigned`. Sigstore provenance/SBOM attestations do not replace Authenticode signing and do not make this a Stable/public release.
- [x] The earlier Windows build #52919616715 exposed three Rust compile errors (Win32 `BOOL` import, missing borrow for `Dir`, and moved mouse-runtime cancellation token). Follow-up source fixes are present on the current branch; the newer run confirms Rust tests and Clippy now pass.
- [!] Consolidated verification is not complete: the manual Tauri E2E/axe workflow has not been dispatched for this commit; real Windows WebView2 acceptance, DPI/Narrator/forced-colors review, Computer Control safety journeys, Authenticode signing, clean-VM install and updater interruption/rollback remain unverified.
- [!] Windows/release acceptance still requires actual Windows WebView2 operation, manual Narrator/forced-colors and DPI/visual review, clean-VM NSIS/MSI installation, Authenticode/updater signature verification, interrupted update/rollback tests, and owner configuration of the protected signed-release environment, reviewer rules, certificate/signing material and updater key/endpoint/timestamp values. Do not claim Stable readiness until these have real evidence.

**Roadmap rule:** P0 repository baseline is closed; machine-specific evidence remains deferred in `ketluan.md`. Implement one shared foundation, then migrate one page at a time. Keep visual changes incremental and validate them on Windows when available. Do not replace the UI stack or add decoration before measuring the current experience.

## GitHub Actions, lockfiles and Windows CI verification — 2026-12-27

- [x] Keep `actions/setup-node` automatic npm caching explicitly disabled by repository policy; update checker wording so it no longer incorrectly depends on lockfiles being absent.
- [x] Generate, validate and commit the real `package-lock.json` and `src-tauri/Cargo.lock` to `main` (lockfile commit `9c2005875c`); both are tracked files, not CI-only artifacts.
- [x] Complete lockfile validation, clean `npm ci`, Cargo dependency fetch and dependency-bootstrap audit. Bootstrap run #14 completed successfully, including npm audit and the active Windows x86_64 Cargo audit.
- [x] Replace the dynamic `format!` SQL passed to SQLx `query_as` in `src-tauri/src/workspace.rs` with two compile-time SQL query constants; this resolves the SQLx 0.9.1 `SqlSafeStr` compile error from the earlier Windows run.
- [x] Verify GitHub Actions `Format Rust sources #61` and `Quality checks #98` completed successfully.
- [x] On Windows build run #101, pass source gates, Rust formatting, `cargo test --locked --all-targets`, `cargo clippy --locked --all-targets`, `npm ci`, `npm run build`, `tauri build`, installer packaging and artifact upload.
- [x] Windows build #101 completed Tauri build, packaged NSIS/MSI installers and uploaded the `Xyloraq-v1.0.0-Windows-Installers` artifact.
- [x] Download and inspect the Windows build #101 artifact: confirmed NSIS `.exe`, MSI, `START-HERE.txt`, `SHA256SUMS.txt`, unsigned signature status, and verified all three SHA-256 entries.
- [!] Stable release remains blocked by 0.8.x Computer Control acceptance, protected signing setup, signed NSIS/MSI execution, clean-VM installation and updater interruption/recovery tests.
## Final source audit and user-test handoff — 2026-12-26

- [x] Rebase the handoff source on `Xyloraq-v1.0.0-skills-reference-context-hardening.zip` and preserve the Agent Policy Evaluation Harness and Skills filesystem regression additions.
- [x] Fix Chat Work mode navigation: Plan and Agent now open the implemented Tasks workflow; Goal remains explicitly unavailable. Add regression cases for stale copy and missing navigation.
- [x] Correct current backup-schema documentation from v1-v5/v1-v8 to v1-v9, matching `LATEST_SCHEMA_VERSION = 9` and migrations 0001-0009.
- [x] Run 27/28 npm check/test commands (the lockfile check correctly blocks on missing reviewed lockfiles); parse all 18 Node scripts, 18 TypeScript/TSX files, relative imports, 5 JSON, 2 TOML, 5 YAML, CSS and all 9 SQLite migrations (integrity `ok`, zero foreign-key violations).
- [!] Complete `npm run build` after dependency installation, Cargo tests/Clippy, PowerShell checks, Windows runtime/Computer Control tests, live provider/MCP tests, installer/signing and updater recovery after the user runs practical tests or provides the required Windows/toolchain environment.

**Handoff boundary:** this is the most complete source candidate that can be validated in the current environment, not a claim that all native/runtime behavior is defect-free or that Stable Release acceptance has passed.

### Practical acceptance checklist for the user

- [ ] First launch, database initialization, migration to schema v9, clean shutdown and relaunch.
- [ ] Create/open project; verify Read and Write permissions default to denied and are enforced independently.
- [ ] Configure each intended provider, save/replace/remove credentials, refresh models, send streaming chat, stop requests and inspect persisted history.
- [ ] Generate AI plan; test malformed JSON, oversized response, provider timeout and Pause/Cancel races.
- [ ] Run Agent read/list/search actions; verify five-turn bound, exact run attribution, write approval, denial, pause/cancel and no duplicate side effects after restart.
- [ ] Configure an MCP stdio server; inspect command and schemas, trust/enable, approve/deny each tool, disconnect/kill the server during calls, and confirm uncertain outcomes are not replayed.
- [ ] Scan Skills, preview, trust and enable; verify model selection, direct references, edited-hash invalidation, path traversal/symlink rejection and prompt-injection resistance.
- [ ] Test Terminal sessions, process cleanup and current-user privilege boundary.
- [ ] Test Computer Control on Windows: screen capture/UIA, foreground ownership, prepared action expiry, approval, Stop, DPI/multi-monitor and app shutdown.
- [ ] Create/verify/restore a backup; test corrupted/older/newer schema backups, interrupted restore and pre-restore rollback.
- [ ] Test Windows installer (NSIS/MSI), Authenticode signatures, both updater channels, interrupted install and recovery on clean VMs.


## Offline Agent Policy Evaluation Harness — source milestone (2026-12-26)

- [x] Add `tests/agent-evaluation-cases.json` with 16 policy-contract scenarios covering strict tool parsing, project permission filtering, Skill selection, reference membership/limits, filesystem path/read boundaries, context budget and unknown-outcome recovery.
- [x] Add Rust tests for Skill selection count/response size, exact active Skill reference membership, duplicate/excess/unknown reference fields, no-project-access tool rejection and oversized single history entry.
- [x] Carry forward filesystem regression tests for sorted reference discovery, oversized and invalid UTF-8 rejection, plus Unix symlink rejection.
- [x] Add `scripts/check-agent-evaluations.mjs` and 17 unsafe source mutation fixtures; wire source/self-tests into npm scripts, quality CI, Windows CI and `verify:v1-source`.
- [x] Update README, plan, task, SECURITY and ketluan with the exact scope and verification limitations.
- [!] Run the Rust tests with pinned Rust 1.94.0 and inspect Windows reparse-point/race behavior — not available in this environment.
- [ ] Add fake provider/MCP transports, fault injection, golden task evaluations and run-level tracing; this source-policy harness is not a model-quality benchmark.

**Boundary:** the 16 cases are offline source-policy contracts. The Node checker verifies source invariants and Rust test mapping; its 17 negative fixtures verify that unsafe source mutations are caught. It does not execute Rust, contact providers or verify Windows runtime behavior.

> `plan.md` owns architecture and product decisions. This file owns task status, acceptance criteria and validation evidence. Keep milestone documentation consolidated in `README.md`, `plan.md`, `task.md` and `SECURITY.md`; do not create separate update/notes files for each milestone.


## Skills Reference Loader and Agent Context Management — implemented in source

- [x] Add an on-demand, post-activation selection step for files in selected Skills' `references/` folders.
- [x] Limit reference selection to four exact filenames across activated Skills; reject duplicates, inactive Skills and unlisted files.
- [x] Accept only direct-child UTF-8 `.md`, `.txt` and `.json` files; reject traversal, absolute/nested/hidden paths, symlinks, canonical path escape, Windows device names and trailing-dot names.
- [x] Cap each reference at 8 KiB with a bounded read, scan at most 256 directory entries, expose at most 12 sorted filenames and cap combined selected Skill instructions/references at 16 KiB per turn.
- [x] Add migration 0009 to audit loaded reference path/hash/size without storing content.
- [x] Bound recent execution history to 8 KiB (drop oldest first), tool schemas to 16 KiB, project instructions to 4,000 bytes and the complete Agent decision prompt to 48 KiB.
- [x] Add standalone safety checker and 20 unsafe source fixtures; wire checks into quality CI, Windows CI and the aggregate source verifier.
- [x] Add Rust filesystem regression-test source for deterministic reference discovery, oversized/invalid UTF-8 rejection and symlink rejection.
- [!] Execute the Rust filesystem tests, full unit/integration suite and live provider tests — requires Rust/Cargo and an API-enabled environment.
- [!] Validate path race behavior and desktop UX on Windows — requires native Windows acceptance.

**Boundary:** the loader reads only explicitly selected reference files. It does not load `assets/`, execute `scripts/`, or treat Skill metadata as permission. The 48 KiB cap is a byte budget, not a tokenizer-aware guarantee of a provider's context window. Reference discovery scans at most 256 directory entries and exposes at most 12 sorted valid filenames; file reads stop at 8 KiB + 1 byte. Local filesystem race validation still requires native review.

## Status legend

- `[x]` Implemented in source and reviewed.
- `[~]` Implemented in source but still awaiting native build, Windows or live-service verification.
- `[ ]` Not implemented.
- `[!]` Blocked or requires a decision.

## Current milestone: v1.0.0 — Stable Release Candidate source snapshot

**Objective:** consolidate the 0.9.x security/reliability work into one versioned 1.0.0 source tree, provide one aggregate source-verification command, and retain a strict signed-release gate. Both reviewed lockfiles are now committed and validated, and the Windows CI source/Rust/frontend checks have passed. This is not a published Stable Release: 0.8.x Computer Control Windows acceptance, owner-provisioned signing configuration, signed NSIS/MSI execution and clean-VM updater tests remain open. Do not push `v1.0.0` or publish installers until `npm run verify:v1-source -- --strict` succeeds on the protected Windows release runner.

## Skills Runtime — progressive discovery and activation (2026-12-26)

**Scope:** connect the existing trusted Skills catalog to Agent model decisions without granting capabilities or executing bundled code, using progressive disclosure (metadata first, full instructions only after activation).

- [x] Add metadata-only catalog loading limited to trusted/enabled user, application and current-project skills; cap discovery at 40 entries with bounded descriptions.
- [x] Add a first model selection call that can choose zero to three exact skill names; reject unknown, duplicate, extra-field and over-limit responses.
- [x] Recheck trust, enablement, project scope, canonical discovery root and scanned SHA-256 before reading each selected `SKILL.md` body.
- [x] Bound combined activated instructions and selected references to 16 KiB per turn and include them in the subsequent tool-decision prompt as untrusted context.
- [x] Explicitly prevent Skill instructions from changing tool allowlists, backend permissions, credentials, MCP approval or other security policy.
- [x] Add migration `0008_agent_skill_activations.sql` to retain task/run/name/path/content-hash activation audit records without storing the full instruction body. The audit transaction rechecks that the task is still planning, the run is still active (when run-linked), and every Skill remains trusted/enabled with the same path/hash.
- [x] Make discovery and tool-decision provider calls respect the Rust Agent cancellation token; on failure, reset the task claim conditionally.
- [x] Add `scripts/check-skill-runtime.mjs` and 15 unsafe regression fixtures; include source and self-tests in npm scripts, CI and the aggregate verifier.
- [x] Update `README.md`, `plan.md`, `task.md`, `SECURITY.md` and `ketluan.md` with the actual Skill activation behavior and its limits.
- [ ] Run Rust tests/Clippy and a live provider test with a trusted user Skill and a project Skill on Windows.
- [x] Add controlled one-level `references/` loading with path/symlink/file-type/size checks and reference-load audit; scripts/assets remain out of scope until a separate execution policy exists.

**Boundary:** this stage loads the selected `SKILL.md` body and only explicitly selected direct-child files from `references/`. It does not execute `scripts/`, load `assets/`, or implement the experimental `allowed-tools` permission field. Skill content is untrusted guidance and cannot add tools or permissions. The model performs an extra metadata-selection completion when at least one eligible Skill is present; without eligible Skills, the existing one-call tool decision path is retained.

## Agent Runtime implementation — Rust-owned Agent run controller (2026-12-26)

**Scope:** move bounded Agent orchestration out of the React page into a Rust-owned worker; persist run progress, emit events, cancel pending model requests and support explicitly requested resume after safe startup recovery.

- [x] Add migration `0006_agent_run_controller.sql` with `agent_runs` records, bounded 1–5 action count, progress counters, status and timestamps.
- [x] Add migration `0007_agent_run_execution_links.sql` to store `agent_run_id` on each Agent-created tool execution and index run-linked outcomes.
- [x] Add a Rust `AgentRunManager` with one active run per task and a `CancellationToken` registry.
- [x] Add `start_agent_run` Tauri command to validate task/provider selection, persist run state and spawn a Rust async worker independent of the current React component.
- [x] Move the five-turn loop into `run_agent_batch`; it reuses existing provider adapters, typed workspace tool validation and one-use execution records.
- [x] Emit `xyloraq-agent-run` progress and terminal events; expose the latest persisted run snapshot when a task is opened again.
- [x] Wire Pause/Cancel to update persisted task state first and signal the active Rust worker after the transition succeeds.
- [x] Wrap the model decision request in `tokio::select!` with the run cancellation token. A cancelled request future is dropped and cannot commit a stale proposal.
- [x] Allow an already-claimed workspace action to finish; keep Pause/Cancel blocked while such an action is running rather than pretending it can be interrupted safely.
- [x] Close the run record when the model asks for write approval; after approval/denial, a later user-started run is required to continue.
- [x] Extend startup recovery to mark active `agent_runs` as `interrupted`, without retrying or replaying any workspace side effect.
- [x] Replace the React-owned execution loop with `start_agent_run` plus event observation; navigating away from Tasks no longer stops the Rust worker.
- [x] Add a source verifier and unsafe-fixture tests for run ownership, max-action bounds, cancellation, approval, persistence, event wiring and restart recovery.
- [ ] Add Rust integration tests for a live worker, cancellation before provider response, pause/cancel races and action-in-flight state transitions.
- [x] Add explicit same-run resume after startup recovery, only when the backend finds no unresolved/pending/unknown execution; continue from persisted turn count and reconcile successful action count from executions linked to the exact `agent_run_id`.
- [x] Recover the edge case where the last turn was persisted before shutdown: if the journal is safe and the five-turn cap was already reached, close the old run as `limit_reached` and return the task to `ready` without starting another worker.
- [x] Add Rust integration-test source for run-scoped reconciliation, unknown-outcome blocking and exhausted-run recovery; add regression fixtures against timestamp-based attribution.
- [ ] Run `cargo fmt`, `cargo test`, Clippy, full Tauri build and Windows lifecycle tests with the pinned toolchain.

**Boundary:** this is a background-within-process Rust worker with explicit safe resume, not a durable process-independent service. Application shutdown interrupts the run; startup recovery never auto-replays. The user must explicitly request Resume safely; Rust blocks it if any execution is unresolved or uncertain. Workspace tools and trusted/enabled/live MCP tools are now in the Agent catalog; every MCP call requires its own explicit approval. Skills may contribute bounded untrusted `SKILL.md` guidance but do not add tools or permissions; Terminal and Computer Control remain outside this loop.

## MCP tools in Agent Runtime — Unified Tool Gateway (2026-12-26)

**Scope:** add trusted MCP tools to the existing Rust-owned Agent catalog without adding a second execution policy or allowing model-provided permissions.

- [x] Add a live Agent MCP tool catalog that exposes only tools from trusted, enabled servers with non-retired, connected stdio sessions. Revalidate stored schemas and tool arguments before proposal persistence.
- [x] Add `mcp.<tool-id>` aliases to the model's exact allowlisted decision schema. The Agent prompt treats MCP descriptions, schemas and results as untrusted external data.
- [x] Prevent the public generic workspace proposal Tauri command from injecting arbitrary `mcp.*` aliases; MCP proposals must originate from the runtime's live filtered catalog.
- [x] Persist the generic Agent execution/approval and MCP approval/history row in one SQLite transaction with a shared execution ID and exact MCP arguments.
- [x] Synchronize allow/deny decisions across both journals in one SQLite transaction. Every MCP action, including tools that claim to be read-only, requires an explicit Agent approval.
- [x] Route Agent MCP execution through the existing MCP stdio session mutex, current-schema/argument revalidation, trust/enabled check, 90-second timeout, bounded result storage and uncertain-session quarantine.
- [x] Atomically claim the generic Agent execution and MCP approval from `approved` to `running` in one SQLite transaction before RPC dispatch; roll back both when either claim precondition fails.
- [x] Reconcile pre-dispatch MCP failure and task-paused cancellation across generic execution, MCP approval, linked approval, step and task in transactional helpers.
- [x] Return MCP results and terminal outcomes through the generic Agent execution journal and linked step; uncertain transport/RPC/timeout/task/elicitation outcomes remain `unknown` and are never replayed.
- [x] Synchronize cancellation when the MCP server is disconnected, disabled, has trust revoked, its catalog is refreshed or MCP startup recovery runs. Pending/approved MCP rows and linked Agent approvals/executions are cancelled transactionally; waiting runs close, steps return to pending and tasks pause for review. Running calls are not rewritten as clean cancellations.
- [x] Add a Rust integration-test source that creates two independent server/task journals, invalidates one server and verifies only its linked Agent/MCP rows are cancelled while the other server remains pending.
- [x] Add a Rust integration-test source for paired claim success, rollback when the MCP server is disabled, pre-dispatch failure reconciliation and cancellation when the task is paused.
- [x] Add `scripts/check-tool-gateway.mjs` with unsafe fixtures for trust/session/schema checks, approval linkage, paired atomic claim call-site, shared execution, unknown outcomes, cancellation synchronization and public-command injection; include it in npm scripts, CI and the aggregate source verifier.
- [x] Update `README.md`, `plan.md`, `task.md`, `SECURITY.md` and `ketluan.md` with current MCP Agent behavior, paired-claim race guarantees and verification limits.
- [x] Ran the new Rust integration test and full Rust unit/integration suite with the pinned Cargo toolchain in Windows build #1251 (success).
- [ ] Verify the flow against live MCP stdio servers on Windows, including disconnect/revoke/catalog-refresh races and an externally visible tool result.

**Current boundary:** MCP aliases are visible to Agent Tasks only while trusted, enabled and connected. A tool proposal pauses the run for an explicit approval, the backend then calls the common MCP executor, and the user must start a new Agent run to continue. MCP servers are child processes with the current user's privileges and are not sandboxed by Xyloraq. This does not add shell, process execution, Terminal or Computer Control to Agent Tasks, and does not make MCP external side effects exactly-once.

## MCP discovery timeout and launch-consent clarity — 2026-12-27

- [x] Bound MCP `tools/list` discovery to 30 seconds after process initialization; retire and best-effort close a session when discovery times out.
- [x] Show executable and argument vector as exact JSON in the Connect & inspect confirmation instead of joining them into an ambiguous shell-like string.
- [x] Add Tool Gateway regression fixtures for unbounded discovery and ambiguous command previews.
- [ ] Verify timeout behavior and child-process termination with deliberately stalled MCP stdio servers on Windows.

## Agent Runtime implementation — AI plan generation (2026-12-26)

**Scope:** implement the first model-driven capability without bypassing existing permissions: AI-assisted plan generation only. This does not claim that the autonomous tool loop, MCP auto-routing, Skills activation or terminal/computer execution has been implemented.

- [x] Add bounded non-streaming text completion adapters for OpenAI Responses, Anthropic Messages, Gemini GenerateContent and OpenAI-compatible providers (Groq, OpenRouter and Custom).
- [x] Route planning through the provider account and model explicitly selected by the user; no implicit fallback or provider switching.
- [x] Add Rust-owned task claim (`queued/ready` → `planning`) before the network request to prevent duplicate concurrent plan generation.
- [x] Send only task title, goal and project instructions to the selected provider; do not read/upload project files for planning.
- [x] Require a strict JSON plan payload, reject unknown fields, empty plans, more than 20 steps, oversized response text, overlong titles/descriptions and partial provider output.
- [x] Store all generated steps in one SQLite transaction and transition `planning` → `ready`; discard the response if the task was paused/cancelled while planning.
- [x] Harden concurrency and recovery: block manual step insertion while a plan is being generated, re-check empty task state in the final transaction, and roll back/reset a failed persistence attempt without overwriting a newer paused/cancelled state.
- [x] Extract and unit-test provider response text parsing; reject OpenAI incomplete responses and avoid concatenating alternate Gemini candidates.
- [x] Add **Generate AI plan** to the Agent Tasks detail UI and make the provider-data transfer visible to the user.
- [x] Update README, plan and ketluan documentation with exact feature boundaries.
- [x] Add Rust unit-test source for JSON parsing, response bounds and prompt requirements.
- [ ] Run `cargo fmt --check`, `cargo test`, Clippy and Windows provider integration tests with the pinned Rust toolchain.
- [ ] Test real provider requests across OpenAI, Anthropic, Gemini, Groq, OpenRouter and one Custom compatible endpoint.
- [ ] Add provider-request cancellation/progress events for long-running plan generation. Pause/Cancel are available while a plan request is in flight and prevent persistence if their state transition wins; the HTTP request itself is not actively aborted and may continue until its 120-second timeout.

**Validation evidence (2026-12-26):** `check-agent-planner.mjs` and its 8 unsafe-fixture self-tests pass; all existing UI consistency, provider credential-flow, CSP, updater wiring, release workflow, GitHub Action pinning and release-artifact verifiers pass. Aggregate `verify-v1-source.mjs` reports valid source configuration but `blocked` release state with 12 blockers. TypeScript/TSX/Vite transpile-only syntax check: 17 files, zero syntax diagnostics. JSON/TOML/YAML parse: 4/2/5 files valid. `npm run build` and `tsc --noEmit` are blocked by missing `@types/node` and `vite/client`; `check-lockfiles.mjs` is blocked because `package-lock.json` and `Cargo.lock` are absent. `rustc`, Cargo, rustfmt, PowerShell 7 and a Windows host are unavailable, so Rust tests, Clippy, native provider tests and Windows acceptance are not claimed.

**Current state:** implementation source is present; Rust tests and live provider requests have not been executed in this environment. This feature does not convert Xyloraq into an autonomous Agent yet.

## Agent Runtime implementation — bounded workspace and trusted MCP tool calling (2026-12-26)

**Scope:** extend the plan-only Agent with a user-started, five-turn-bounded continuation loop over the Rust workspace tool layer and trusted/enabled/live MCP tools. The loop is owned by a Rust worker, persists run status and continues while the Xyloraq process remains open; it is not a process-independent durable job and does not add Terminal or Computer Control routing.

- [x] Add a strict model decision contract with `tool_call` and `no_tool` outcomes, a 64 KiB response cap, unknown-field rejection, object-only arguments and exact allowlisting.
- [x] Send the task, current pending/running step, project instructions, permission-filtered tool schemas and compact recent tool history through the explicitly selected provider/account/model.
- [x] Filter the workspace catalog to `workspace.list_directory`, `workspace.read_file`, `workspace.search_text` under Read access and `workspace.create_file` only under Write access; add MCP aliases only from trusted, enabled servers with a live validated stdio session.
- [x] Reuse Rust-side typed argument validation, project-relative path checks, sensitive-path checks, cap-std directory access and create-new-only file writing. MCP schemas and arguments are revalidated at proposal and pre-dispatch; every MCP call requires explicit approval. No shell/process command, Terminal or Computer Control is exposed, and no permission can be self-granted.
- [x] Persist model proposals, linked steps, one-use execution records and approval rows transactionally. A create-file action and every MCP action require explicit user approval; read workspace actions execute only under the user's already-granted project Read access.
- [x] Add **Run Agent (up to 5 actions)** to Agent Tasks. Execute successful read actions into a bounded result loop; stop for exact-argument write approval, errors, uncertain outcomes and task state changes.
- [x] Return compact recent tool outcomes to a later model turn. The user must request the next action again; step completion remains a separate user action.
- [x] Bound recent history content and JSON shape so a large prior create-file payload or directory result cannot unboundedly expand the next model prompt.
- [x] Finalize the tool journal and linked step in one SQLite transaction. Unknown outcomes now mark the related step/task interrupted; cancelled unstarted approvals restore the step for review.
- [x] Prevent manual step completion/skip while its related tool execution is pending, approved, running or uncertain.
- [x] Add Rust unit-test source for strict decisions, permission-filtered tools, prompt injection boundaries, context compaction and the success/unknown/cancel state transitions.
- [x] Add JavaScript source verifier and unsafe-fixture tests; integrate into npm scripts, CI and aggregate v1 verifier.
- [x] Update README, plan, task, SECURITY and ketluan documentation with exact data-transfer, approval and feature boundaries.
- [ ] Run `cargo fmt --check`, `cargo test`, Clippy and full Rust compile with Rust 1.94.0; Rust/Cargo are not installed in the current environment.
- [ ] Run native Tauri UI and real provider tests on Windows for OpenAI, Gemini, Anthropic, Groq, OpenRouter and Custom endpoints.
- [x] Move the UI-managed five-action loop into a Rust-owned worker with persisted progress, progress events and cancellation of pending provider requests.
- [x] Add safe same-run resume after restart. Never replay a tool execution whose external effect is unresolved; require journal reconciliation before continuing.
- [x] Add model-driven Skills metadata discovery, verified `SKILL.md` activation and bounded untrusted context injection. Controlled reference loading is implemented with strict path, symlink and context limits; asset loading remains future work. MCP tool routing is implemented at source level, but live MCP and Windows integration acceptance remain outstanding.

**Implementation protocol:** tool decisions use strict JSON-over-text through the existing non-streaming provider completion contract, not provider-native function calling. A user-started Rust worker performs at most five model decisions/actions across the logical run, including after a safe resume. Rust validates and persists every proposal. Read/list/search workspace actions execute only under project Read permission. Create-file pauses for exact-argument approval. MCP proposals come only from the trusted/enabled/live catalog; generic Agent execution and MCP approval are claimed together in one transaction immediately before RPC; every MCP call pauses for explicit user approval. After any write or MCP action, the user starts another batch. Results are compacted and fed into the next model turn. The worker runs independently of the React page, but remains inside the Xyloraq process. It stops if the application closes; startup recovery marks the run interrupted and never auto-replays it.

**Privacy boundary:** each Agent tool turn sends task details, current step, project instructions, tool schemas and compact recent tool arguments/results to the selected provider. A prior `workspace.read_file` result can contain project file text. The UI warns before the request; the backend applies size limits and sensitive-path rules but is not a general secret scanner.

**Validation evidence:** `check:agent-planner` and its 9 unsafe fixtures pass; `check:agent-tool-calling` and its 30 unsafe fixtures pass; `check:tool-gateway` and its 17 unsafe fixtures pass. UI consistency (5 fixtures), provider credential flow (4 fixtures), release workflow (9 fixtures), GitHub Actions pinning (7 fixtures), release artifacts and aggregate source verifier pass in this environment. Rust tests are authored but not claimed as executed until Cargo is available. Paired MCP claim/rollback/fail/cancel SQL transitions were simulated through all eight migrations; SQLite integrity and foreign-key checks passed. `npm run build`, native Windows execution and real provider integration remain unverified because frontend type packages, Rust/Cargo and Windows runtime dependencies are not provisioned here.

## Full source review — 2026-12-26

- [x] Reviewed the extracted v1.0.0 source tree, current app labels/version fallbacks, release configuration, four GitHub Actions workflows, npm scripts, Tauri command registration, Rust module boundaries, five SQLite migrations, and consolidated project/security documentation.
- [x] Aligned the visible app-version fallback with `1.0.0`; renamed the current provider page to **Accounts** and removed the obsolete `Provider Hub · 0.7.0` sub-version.
- [x] Removed the misleading notification-unread dot and changed the notification action to state clearly that notifications are not available in this release.
- [x] Hardened provider-account removal: keep the previous OS credential for compensating rollback if SQLite metadata deletion/commit fails, fail closed when checking fallback credentials, and verify the expected account row was deleted before committing.
- [x] Updated the README, plan and credential error text to use the same **Accounts** name; corrected the roadmap row so v1.0.0 is not described as an authorized Stable Release. Clarified `.env.example` that provider secrets belong in the OS credential store, not Vite environment files.
- [x] Added automated UI/source consistency and provider credential rollback checks with regression fixtures to prevent stale labels, version drift and credential/metadata inconsistency from returning.
- [x] Parsed all project JSON/TOML/YAML configuration files; verified 24 local frontend imports, all configured Tauri icon paths, and 5/5 SQLite migrations (`integrity_check=ok`, no foreign-key violations). Transpiled all 17 TypeScript/TSX/Vite files with zero syntax diagnostics.
- [x] Packaged the reviewed 88-file source tree, verified ZIP CRC and sidecar SHA-256, extracted it, and reran the source verifiers on the extracted copy; all 13 runnable aggregate checks passed while release readiness remained blocked.
- [~] Source scripts and workflow/policy checks run in this environment. `npm run build` was attempted but stops because `@types/node` and `vite/client` are not installed. Rust compile/test/Clippy, PowerShell execution and Windows-native acceptance could not run because their toolchains/host are unavailable.
- [!] Reviewed `package-lock.json` and `src-tauri/Cargo.lock` are still absent; signed NSIS/MSI execution, protected signing configuration and clean-VM updater/rollback tests remain release blockers.

### 0.9-F. SQLite backup, integrity and staged restore
- [x] Add a consistent SQLite snapshot command using `VACUUM INTO`; stage it privately and publish with no-clobber semantics so a concurrently created destination is preserved.
- [x] Add active-database integrity checking with `PRAGMA integrity_check` and `PRAGMA foreign_key_check`.
- [x] Add backup verification for SQLite integrity, foreign-key consistency, migration history, embedded migration descriptions/checksums and required tables for schema versions 1-5; cap selected backup size at 8 GiB.
- [x] Add staged restore that validates the source, copies to a temporary file, syncs and validates the staged copy, then asks the user to restart before applying it.
- [x] Apply staged restore before opening the SQLx pool and only after acquiring the existing exclusive database process lock.
- [x] Create and verify a pre-restore snapshot, checkpoint the old WAL, use a rollback slot during file replacement, and validate the installed database before migrations/recovery.
- [x] Reconcile interrupted restore transitions on startup; quarantine invalid candidates and restore the prior database where available.
- [x] Add Settings actions for create backup, check integrity, verify backup, stage restore and cancel staged restore.
- [x] Add Rust regression test source for restore-on-restart, pre-restore snapshot retention, cancel-before-restart, non-SQLite rejection and no-overwrite backup publication.
- [~] Execute Rust unit tests and native Windows rename/WAL/sidecar tests — blocked by missing Rust/Cargo and Windows runtime in this environment.
- [ ] Test forced termination at every restore file-swap boundary on Windows 10/11 and profile backups near the 8 GiB limit.

Acceptance:
- Backup is a consistent standalone SQLite snapshot and is never overwritten silently.
- Integrity verification checks both SQLite structure and referential integrity before a backup is eligible for restore.
- Staging a restore never mutates the live database; apply occurs only before pool initialization after restart and exclusive process-lock acquisition.
- A pre-restore snapshot is retained; an invalid or interrupted restore cannot silently replace a previously valid database.
- Agent recovery runs after restore/migrations and never replays external side effects.


### 0.9-G. Restore migration compatibility hardening

- [x] Compare every stored SQLx migration version with the embedded migration source used by this Xyloraq build.
- [x] Reject backups whose migration descriptions differ from the embedded source.
- [x] Reject backups whose SHA-384 migration checksums differ from the embedded source, before staging or installing the backup.
- [x] Publish verified snapshots with no-clobber semantics; preserve any destination that appears after the file-picker preflight check.
- [x] Add Rust regression test source for checksum mismatch, description mismatch, successful publication and existing-destination preservation.
- [~] Execute migration metadata regression tests with the pinned Rust/SQLx toolchain; Cargo is unavailable in the source-preparation environment.

Acceptance:
- A structurally valid SQLite file is not accepted as a Xyloraq backup if its migration history would be rejected by the current SQLx Migrator.
- A mismatch is detected during backup verification/staging, before active database replacement.
- Shipped migration files remain immutable; schema changes are introduced through new forward migrations.


### 0.9-H. Restore source and rollback path hardening

- [x] Reject an active database path that is a symlink or non-regular file after acquiring the process lock and repeat the check after restore reconciliation.
- [x] Reject a user-selected symbolic link with `symlink_metadata` before canonicalizing the backup path.
- [x] Reuse the guarded regular-file resolver for both Verify backup and Restore backup.
- [x] Validate the previous-database rollback slot as a non-symlink regular Xyloraq database, reject non-empty/symlink WAL and rollback-journal sidecars, and verify it before any code path installs it.
- [x] During cancellation, validate a needed rollback file before deleting the pending candidate or moving the active database.
- [x] Add regression test source for active-database symlink rejection, selected-backup symlink rejection, symlink rollback refusal and preservation of a pending candidate when the rollback file is corrupt; gate Unix symlink tests with `cfg(unix)` so Windows builds do not compile Unix-only APIs.
- [~] Execute Rust tests and Windows reparse-point/restore tests with the pinned toolchain; not available in this environment.

Acceptance:
- Canonicalization must never erase the fact that a user selected a symlink.
- No rollback file is installed unless it is a verified regular Xyloraq database.
- If rollback verification fails, preserve recovery artifacts and do not modify the active database path.

### 0.9-A. Atomic Agent approval transitions

- [x] Move approval and denial state changes into a single backend transaction covering `tool_approvals`, `tool_executions` and the parent `agent_tasks` row.
- [x] Require the execution row to remain `awaiting_approval` and match both execution ID and parent task ID before committing a decision.
- [x] Require the parent task to transition from `awaiting_approval` in the same transaction; roll back all prior row updates if that transition affects no row.
- [x] Reject approval and denial when the parent task is already stale before the decision begins.
- [~] Add migration-backed Rust regression test source for approved, denied and stale-parent rollback paths; execution remains pending Rust/Cargo.
- [ ] Run approval concurrency and state-consistency tests under Windows CI.

Acceptance:
- A successful approval changes approval, execution and parent task together.
- A successful denial changes approval, execution and parent task together.
- A stale task or execution commits none of the decision changes.

### 0.9-B. Reproducible dependencies and builds

- [x] Pin Node.js to `22.16.0` through `.nvmrc`, declare npm `10.9.2` through `packageManager`, and pin Rust to `1.94.0` through `rust-toolchain.toml`; align CI to these toolchains for the Tauri updater plugin.
- [x] Generate, validate and commit `package-lock.json` with the pinned Node/npm toolchain on 2026-12-27.
- [x] Generate, validate and commit `Cargo.lock` with the pinned Rust toolchain on 2026-12-27.
- [x] Add lockfile validation for npm 10.9.2, npm lockfile v3, root manifest parity, HTTPS artifact URLs/integrity hashes and Cargo `--locked` metadata.
- [x] Add a PowerShell helper to generate, validate and fetch both lockfiles without running npm lifecycle scripts during lock generation.
- [x] Add a manual GitHub Actions workflow that generates both lockfiles and publishes a reviewable artifact with checksums and advisory reports.
- [x] Switch regular CI to `npm ci` and native Cargo CI/release commands to `--locked` after the reviewed lockfiles were committed.
- [x] Add Dependabot update configuration for npm, Cargo and GitHub Actions.
- [x] Run `npm audit --audit-level=high` and `cargo audit` against the active Windows x86_64 graph in dependency bootstrap run #14; keep target-specific advisory exclusions under review.

### 0.9-C. Tauri security configuration

- [x] Move Vite loopback HTTP/WebSocket origins out of production CSP into Tauri `devCsp`.
- [x] Add a Node built-in regression script that validates production CSP, dev CSP and local-main-window assumptions.
- [x] Run the CSP regression check in both frontend quality and Windows build workflows.
- [~] Verify packaged WebView CSP behavior on Windows and confirm all required Tauri IPC and dev-mode operations still work.

### 0.9-D. Carry-forward native acceptance gates

- [ ] Run the 0.8.x Computer Control test matrix on Windows 10/11: UI Automation, input dispatch, password focus, secure desktop/elevation boundaries, DPI and multi-monitor.
- [ ] Run forced termination/restart tests and verify startup recovery plus exclusive database ownership.
- [ ] Run full `cargo fmt --check`, `cargo test`, Clippy, frontend typecheck/build and Tauri installer build on the pinned toolchains.
- [ ] Record actual CI/test evidence; do not mark source-only test cases as executed.

### 0.9-E. Release preparation

- [ ] Security review and threat-model refresh.
- [~] Migration/backup/restore source tests and SQLite simulations are implemented; Rust and Windows-native execution remain pending.
- [ ] Performance and memory profiling.
- [~] Signed installer/updater source pipeline exists in v0.9.7 and has least-privilege release-job isolation in v0.9.8; Windows build, signature verification and clean-VM update tests remain pending.

### 0.9-K. Signed release pipeline isolation — v0.9.8

- [x] Split signed release into a Windows build/sign job with `contents: read` and a separate dependent draft-publishing job with `contents: write`.
- [x] Scope updater private key, updater passphrase, Authenticode PFX and its password to the single signing/build step rather than the whole job.
- [x] Transfer release artifacts through a short-lived workflow artifact; do not expose signing secrets to checkout, toolchain setup or GitHub Release upload actions.
- [x] Remove all newly imported certificates returned by the PFX import from the CurrentUser certificate store after signing; preserve certificates already present before the build.
- [x] Add `scripts/check-updater-wiring.mjs` to validate disabled-by-default base config, NSIS/MSI target parity across plugin/Rust/manifest, exact selected-version recheck, native shutdown callback, protected environment and release-job permission split.
- [x] Run updater-wiring checks in frontend quality CI, Windows CI and the signed release script.
- [~] Static release-artifact fixture tests and updater-wiring regression checker pass on Node 22.16.0.
- [~] PowerShell release-script execution, imported-certificate cleanup, signed NSIS/MSI builds, updater install and Windows lifecycle behavior remain unverified because this environment has no PowerShell, Rust/Cargo, Windows runner or owner-provisioned signing material.

Acceptance:
- Build/sign job receives only `contents: read`; only the dependent publish job receives `contents: write`.
- Signing secrets are available only to the script step that needs them.
- NSIS and MSI clients can only receive their matching updater payload.
- No newly imported signing certificate remains in the ephemeral runner store after the script exits.
- Release remains a draft until a human reviews the assets and publishes it.

## Validation record — v0.9.0 initial source milestone — 2026-12-25

- [x] Recovered v0.8.12 from the active workspace and verified its SHA-256 checksum and ZIP CRC before editing.
- [x] Found a partial-state hazard in approval decisions: the approval and execution updates were transactional, but the parent task update's affected-row count was not checked before commit.
- [x] Extracted the approval transition into a helper that updates all three records atomically and explicitly rolls back when the approval, execution or parent-task precondition fails.
- [x] Added Rust test source covering successful approval, successful denial and rollback when the parent task is no longer awaiting approval.
- [x] Simulated the exact transaction sequence against SQLite after applying all four project migrations; approved, denied and stale-parent rollback outcomes matched expected rows.
- [x] Aligned npm, Cargo and Tauri versions to `0.9.0` and updated `README.md`, `plan.md`, `task.md` and `SECURITY.md` only.
- [!] Rust/Cargo are unavailable here; Rust formatting, compilation, unit tests and Clippy were not executed.
- [!] Frontend dependencies are unavailable; no production build or full TypeScript typecheck is claimed.
- [!] 0.8.x Windows-native acceptance remains open and is a release blocker, not a reason to suppress ongoing 0.9.0 source hardening.


## Validation record — v0.9.1 CSP and toolchain hardening — 2026-12-25

- [x] Recovered v0.9.0 from the active workspace and verified the recorded SHA-256 and ZIP CRC before editing.
- [x] Moved `http://127.0.0.1:1420` and `ws://127.0.0.1:1420` from production `csp` to `devCsp`; production `connect-src` now permits only Tauri IPC origins.
- [x] Added `scripts/check-security-config.mjs` and npm script `check:security-config`; ran it successfully with Node 22.16.0.
- [x] Added the CSP regression command to frontend and Windows CI workflows.
- [x] Pinned Node 22.16.0 via `.nvmrc` and Rust 1.92.0 via `rust-toolchain.toml`; aligned CI setup actions to those pins.
- [x] Added Dependabot weekly update configuration for npm, Cargo and GitHub Actions.
- [x] Reviewed selected direct dependency advisories: Tauri 2.13.1 is beyond the patched minimums for GHSA-w28w-mhc8-qvjv and GHSA-7gmj-67g7-phm9; Vite 8.4.6 is beyond the fixed threshold listed for CVE-2026-140097. This is not a full dependency-graph audit.
- [x] Aligned package, Cargo and Tauri versions to `0.9.1`; updated only `README.md`, `plan.md`, `task.md` and `SECURITY.md`.
- [!] `npm install --package-lock-only` timed out and registry DNS was unavailable; no incomplete `package-lock.json` was fabricated.
- [!] Cargo/Rust are not installed; `Cargo.lock`, Rust tests, formatting and Clippy remain pending.
- [!] Frontend dependency packages are absent; production TypeScript/Vite build remains unverified.
- [!] Windows native CSP, Computer Control, process lock, recovery and installer checks remain open.



## Validation record — v0.9.4 restore migration validation — 2026-12-25

- [x] Found that database backup inspection checked migration version and required tables but did not compare stored descriptions/checksums against the migration source embedded in this build.
- [x] Compare each stored migration version, description and SHA-384 checksum with `MIGRATOR.iter()` before accepting a database file.
- [x] Added Rust regression test source for modified migration checksum and description.
- [x] Reworked backup publication to create/verify the snapshot in a unique temporary subdirectory, then publish without overwriting a file created after the preflight check. Unsupported hard-link filesystems use an exclusive create-new copy fallback.
- [x] Added Rust regression tests for preserving an existing destination and publishing a new backup.
- [x] Updated `README.md`, `plan.md`, `task.md` and `SECURITY.md`; no additional milestone documents created.
- [~] Execute Rust migration metadata tests, formatter, Clippy and Windows restore tests — requires Rust/Cargo and Windows CI; not run in this environment.

## Validation record — v0.9.3 recovery and database integrity — 2026-12-25

- [x] Recovered v0.9.2 from the active workspace and checked the archive before editing.
- [x] Added `VACUUM INTO` backup creation, no-overwrite destination handling and post-creation integrity verification.
- [x] Added active DB integrity checks and a backup verifier covering SQLite integrity, foreign keys, SQLx migration history, required tables and supported schema versions v1-v4.
- [x] Added restart-staged restore. The selected backup is validated, copied to an internal pending file, flushed and validated again; the live database is not modified by staging.
- [x] Startup applies a pending restore only after the process-level database lock is held and before the SQLx pool opens. A consistent pre-restore snapshot is retained, the old WAL is checkpointed, and rollback/quarantine logic handles interrupted or invalid swaps.
- [x] Added a Cancel staged restore command and Settings controls for backup, integrity, verify, restore and cancellation.
- [x] Added Rust test source for restore on next startup, pre-restore snapshot retention, cancellation and non-SQLite rejection.
- [x] Updated `README.md`, `plan.md`, `task.md`, `SECURITY.md`; no additional milestone documents were created.
- [!] Rust/Cargo are unavailable; Rust compilation, formatting, unit tests and Clippy were not executed.
- [!] Frontend dependencies are unavailable; full TypeScript typecheck/Vite production build were not produced.
- [!] Windows file replacement, WAL sidecar handling, forced termination and file-picker behavior require Windows CI/manual verification.
- [!] Backup files are not encrypted; documentation warns that they contain sensitive local SQLite data but not secrets in the OS credential store.

## Validation record — v0.9.2 dependency lockfile bootstrap — 2026-12-25

- [x] Recovered v0.9.1 from the active workspace and verified its recorded SHA-256 and ZIP CRC before editing.
- [x] Added `scripts/check-lockfiles.mjs` to enforce npm lockfile v3, package root name/version/dependency parity, HTTPS resolved URLs and integrity hashes, and Cargo metadata in `--locked` mode.
- [x] Added `scripts/prepare-lockfiles.ps1` for pinned-toolchain lockfile generation, validation and Cargo fetch; npm lock generation runs with lifecycle scripts disabled and checks Node 22.16.0, npm 10.9.2 and Rust 1.92.0.
- [x] Added manual-only `.github/workflows/dependency-bootstrap.yml`; it generates both lockfiles, performs clean npm install, fetches Cargo dependencies, runs `npm audit` and pinned `cargo-audit` 0.23.0, and uploads lockfiles/checksums/JSON reports without committing them.
- [x] Aligned package, Cargo and Tauri versions to `0.9.2`; updated only `README.md`, `plan.md`, `task.md` and `SECURITY.md`.
- [!] Rust/Cargo are not installed; no `Cargo.lock` or Cargo audit result was fabricated.
- [x] Parsed all workflow YAML, JSON and TOML configuration files after adding the bootstrap workflow.
- [x] Tested the lockfile validator against a synthetic valid npm v3/Cargo metadata fixture and confirmed it rejects a dependency-specifier mismatch. The fixture was temporary and no synthetic lockfile was added to the source.
- [x] Transpiled all 16 TypeScript/TSX files with zero syntax diagnostics and reran the production/development CSP check successfully.
- [!] `npm install --package-lock-only` failed with registry DNS `EAI_AGAIN`; no partial `package-lock.json` was fabricated.
- [!] `npm run build` was attempted and stopped at TypeScript configuration because `@types/node` and `vite/client` are not installed; no Vite production bundle was produced.
- [!] Cargo, rustc and PowerShell are not installed here; `Cargo.lock`, PowerShell execution, Cargo metadata/fetch, Rust tests/format/Clippy and cargo-audit were not executed.
- [!] Regular CI remains non-frozen until both lockfiles are generated, reviewed and committed.
- [!] Full transitive npm/RustSec audit and 0.8.x Windows-native acceptance remain unverified.

## Previous milestone: 0.8.0 — Computer Control Foundation (source revision: 0.8.12; Windows acceptance still open)

**Objective:** introduce a visible, user-operated Windows desktop control surface. Computer Control starts disabled, exposes manual observation, and requires a separate one-use approval for every input action. It does not create an autonomous model-driven computer-use loop.

### 0.8-A. Windows computer backend and policy

- [~] Add the Windows-only `computer` module with an explicit enabled/stopped state, disabled by default.
- [~] Add manual virtual-desktop screenshot capture through the Windows capture API, including negative multi-monitor origins and a 10-million-pixel/40-MiB BMP limit.
- [~] Keep captures in memory and return a BMP data URL to the frontend; do not save screenshots or UI snapshots to disk/SQLite or send them to a provider.
- [~] Add bounded read-only UI Automation inspection (depth 4, maximum 180 elements) with names, control types, class names, automation IDs, rectangles, enabled/offscreen flags and password classification; do not request ValuePattern/current text contents; additionally mask names for common edit/document/combo value-bearing controls.
- [~] Hide names when password classification cannot be read; block text/key input if the focused element is password-protected or classification fails, provide a 2.5-second focus handoff, and reject typing while Xyloraq owns the foreground window.
- [~] Add click, literal text, allowlisted single-key and wheel-scroll proposals with strict size, key, coordinate and delta validation; reject irrelevant payload fields for each action type.
- [~] Bind each proposal to a one-use in-memory ID, 60-second expiry and an eight-item cap; consume before dispatch to prevent replay.
- [~] Clear pending proposals on disable/emergency stop or explicit discard; re-check coordinate bounds at execution time.
- [~] Add F12 emergency stop while the Xyloraq window is focused and a visible Stop now button; no global hotkey service or auto-elevation.
- [ ] Validate Windows UI Automation COM apartment behavior, mouse/key dispatch, multi-monitor coordinates, DPI scaling, secure desktop and elevated-window behavior on Windows 10/11.

Acceptance:
- Computer Control is off after every application start and cannot dispatch input until explicitly enabled.
- Every input action has a fresh, visible and one-time approval; no prepared action is automatically replayed.
- Screen capture and UI inspection are user-requested only and are not persisted or sent to an AI provider by this feature.
- Password typing/key input fails closed, and emergency stop clears all unclaimed actions.
- The app never claims application-level success from an input API return alone.

### 0.8-B. Computer Control UI

- [~] Add a dedicated Computer Control navigation page and panel.
- [~] Add explicit enable/disable state, manual capture, preview metadata and multi-monitor virtual-origin display.
- [~] Add a visual pointer marker for the last dispatched pointer position on the captured preview.
- [~] Add read-only UI tree display with password field redaction.
- [~] Add action builder and exact-action approval card for click, literal text, allowlisted key and scroll; the full text payload is visible and form edits are locked while a proposal is pending.
- [~] Add post-dispatch status that reports input-API dispatch, treats pointer readback as best-effort and never claims the target application completed the requested outcome.
- [~] Add focused-window F12 stop notification and synchronize the visible Computer Control state after the hotkey fires.
- [ ] Run full React/TypeScript production build and keyboard/accessibility/theme review when dependencies can be installed.

### 0.8-C. Validation and release boundary

- [x] Update only the consolidated root docs (`README.md`, `plan.md`, `task.md`, `SECURITY.md`); no separate milestone update file.
- [x] Align npm, Cargo and Tauri source versions to the `0.8.0` foundation version.
- [x] Parse all 16 TypeScript/TSX source files with the available TypeScript transpiler; no syntax diagnostics were reported. This is syntax validation, not a full typecheck or production build.
- [x] Parse `package.json`, `tauri.conf.json` and `Cargo.toml` as valid JSON/TOML.
- [~] Add Rust source tests for the key allowlist, text/scroll bounds, one-use approval consumption/expiry, emergency-stop state, complete text preview, action-specific field validation and UI value redaction; execution requires Rust/Cargo.
- [!] `npm install` did not complete in the current environment; React/Tauri dependencies are not installed, so the production frontend build is not yet verified.
- [!] Cargo/rustc are not installed in the current environment; Rust compilation, formatting and test execution remain blocked.
- [ ] Run `npm ci`, `npm run build`, `cargo fmt --check`, `cargo test`, `cargo clippy` and `npm run tauri:build` on Windows after lockfiles are generated and reviewed.
- [ ] Exercise manual screenshot capture, UI inspection, every input type, password blocking, approval expiry, emergency stop, monitor layout/DPI and restart-disabled behavior on Windows.


### 0.8-D. Privacy and approval hardening — patch 0.8.1

- [x] Return the complete, exact text payload with a prepared action so the approval card can show every character, not only a shortened summary.
- [x] Lock the action form while a prepared action is awaiting approval or discard, preventing the visible form from diverging from the server-side proposal.
- [x] Mask UI Automation names for common edit, document and combo controls in addition to password controls; continue to avoid requesting ValuePattern/current text contents.
- [x] Reject payload fields that do not belong to the selected action type.
- [~] Add focused Rust tests for full-preview preservation, action-specific field validation and UI value redaction; test execution remains blocked until Rust/Cargo are available.

### 0.8-E. Stop, targeting and concurrency hardening — patch 0.8.2

- [x] Add a generation token to each prepared proposal; disable/emergency-stop increments it so queued or in-flight work cannot resume after a quick re-enable.
- [x] Serialize native computer actions through one executor lock to prevent concurrent mouse/keyboard operations from interleaving.
- [x] Reject pointer actions when the target window under the approved coordinates belongs to Xyloraq; resolve the target again after moving the pointer.
- [x] Bind multi-batch text entry to the same foreground window and re-check stop/generation state between short batches.
- [x] Apply the 2.5-second focus handoff to wheel scrolling and require the point under the cursor to belong to the active external application, because Windows routes `WM_MOUSEWHEEL` to the focus window.
- [x] Preflight virtual-desktop pixel dimensions before allocating a desktop screenshot; retain post-capture dimension/byte checks.
- [x] Preserve fail-closed UI Automation name masking when password classification cannot be read while reporting the password flag accurately. Restrict visible Name properties to a small allowlist of action-like roles; hide text, list, document and unknown roles.
- [~] Add regression tests for generation-latched stop and re-enable behavior; test execution remains blocked until Rust/Cargo are available.

### 0.8-F. Dispatch barrier and observation lifecycle — patch 0.8.3

- [x] Add a read/write dispatch gate around native input injection; Stop/disable invalidates the generation and waits for the active injection guard before returning.
- [x] Release the dispatch guard between 32-character text batches so Stop can block subsequent batches while allowing an already-running native call to finish.
- [x] Re-read the focused UI Automation element and password classification immediately before every text batch and key dispatch; a failed UIA read blocks input.
- [x] Reject screenshot and UI-tree results when the Computer Control generation changes while their worker is running.
- [x] Clear in-memory screenshot, UI-tree and last-action previews on disable/emergency stop, and ignore stale UI responses after the observation epoch changes.
- [x] Add unit coverage for password-focus policy and a dispatch-gate stop synchronization scenario.
- [~] Execute Rust tests and verify the dispatch gate against real Windows SendInput/UIA behavior; native toolchain remains unavailable in this environment.

## Patch validation record — v0.8.3 — 2026-12-25

- [x] Reopened the v0.8.2 source ZIP from Library and verified the archive before patching.
- [x] Added the native input dispatch barrier, per-batch focused-password rechecks, and generation-checked observation results.
- [x] Added UI clearing and stale-result suppression for screenshot/UI-tree previews on stop/disable.
- [x] Added regression tests for fail-closed password focus and Stop waiting for an active dispatch guard.
- [x] Parsed all TypeScript/TSX files with the installed global TypeScript transpiler; syntax diagnostics are recorded separately from full typecheck/build.
- [x] Parsed package/Tauri JSON and Cargo TOML; all three source versions match at 0.8.3.
- [!] Rust/Cargo are unavailable here; Rust formatting, compilation, unit tests and Windows-native input tests were not run.
- [!] React/Tauri dependencies are not installed; full frontend typecheck and production build remain unverified.

### 0.8-G. Async UI state and validation pipeline — patch 0.8.4

- [x] Add a control-session epoch so late prepare/approve responses from an earlier enable/disable/Stop state cannot restore a stale approval or action result in the UI.
- [x] Add request ordering for status reads and mutations so an older `computer_get_status` response cannot overwrite a newer state transition.
- [x] Ignore stale screenshot/UI inspection errors as well as stale successful responses after the observation epoch is invalidated.
- [x] Guard discard/replace approval status updates with both the control epoch and latest status request.
- [x] Add Windows CI steps for `cargo test --all-targets` and `cargo clippy --all-targets` before installer packaging.
- [x] Align npm, Cargo and Tauri source versions to `0.8.4`.
- [~] Validate frontend source syntax and parse package/Tauri/Cargo configuration locally; full typecheck/build requires installed npm dependencies.
- [!] Rust tests/Clippy and Windows installer build are not run in this environment; they are now scheduled in the Windows CI workflow and require a successful CI run for verification.

### 0.8-H. Backend control-transition ordering — patch 0.8.5

- [x] Add a backend transition mutex to serialize Enable, Disable and Emergency Stop state changes.
- [x] Include the current backend generation in every Computer Control status snapshot.
- [x] Require Enable/Disable commands to provide the generation from the status snapshot; reject a stale command after a later transition has advanced the generation.
- [x] Read enabled/stopped/generation under the same transition lock so a status response cannot combine values from different transitions.
- [x] Add Rust regression tests proving a stale Enable and stale Disable cannot change state after Emergency Stop, and that generation advances on each control transition.
- [x] Re-check foreground-window identity after the UI Automation password query and immediately before text/key dispatch.
- [x] Add `cargo fmt --check` to the Windows build workflow before Rust tests and Clippy.
- [x] Align npm, Cargo and Tauri versions to `0.8.5`.
- [~] Validate frontend syntax/configuration locally; full typecheck/build requires installed pinned packages.
- [!] Rust tests, Clippy, Windows CI and native UI/input tests remain unexecuted in this environment; a successful Windows CI run is required before these are verified.


### 0.8-I. Native observation lifecycle and CI toolchain — patch 0.8.6

- [x] Extend the shared native-operation read/write gate to manual screenshot capture and UI Automation inspection, not only input dispatch.
- [x] Make Stop/Disable wait for an already-running capture or inspection to leave the gate; generation checks discard its result if a transition started during the operation.
- [x] Reject capture/inspection workers that acquire the gate after a Stop/Disable generation change.
- [x] Reuse the production one-time approval-consumption helper in the approval command and validate the stored generation in the same helper.
- [x] Add regression tests for stale-generation approval consumption and rejection of new native operations after Stop.
- [x] Explicitly install both `rustfmt` and `clippy` in the Windows Rust toolchain action so `cargo fmt --check` is available.
- [x] Align npm, Cargo and Tauri versions to `0.8.6`.
- [~] Validate frontend syntax/configuration and archive integrity locally; full build and Rust execution remain unavailable without dependencies/toolchain.
- [!] Rust tests, Clippy and Windows native behavior still require a successful Windows CI run.

### 0.8-J. Request-generation and approval-insertion hardening — patch 0.8.7

- [x] Require the current UI generation on manual screenshot capture and UI-tree inspection requests; reject stale requests before scheduling native workers.
- [x] Require the current UI generation on action preparation; reject requests that originated before a later Stop/Disable/re-enable transition.
- [x] Serialize the active-state/generation check and insertion of a pending approval under the backend control-transition lock, preventing a late preparation request from inserting a new pending approval after Stop cleared the registry.
- [x] Add regression tests for stale preparation after Stop/re-enable, preparation racing an in-progress Stop, and stale observation generation after re-enable.
- [x] Pass the status snapshot generation from the Computer Control page for prepare, capture and UI inspection commands.
- [x] Align npm, Cargo and Tauri source versions to `0.8.7`.
- [~] Validate TypeScript/TSX syntax, JSON/TOML and ZIP structure locally; full frontend typecheck/build still requires installed dependencies.
- [!] Rust tests/Clippy and Windows native behavior are not run in this environment; require a successful Windows CI run and Windows desktop verification.

### 0.8-K. Graceful-exit and restart safety — patch 0.8.8

- [x] Add a monotonic process-lifetime shutdown latch to Computer Control; once set, new enable, prepare, observation and dispatch paths fail closed.
- [x] Hook Tauri `RunEvent::ExitRequested` and `RunEvent::Exit` to invalidate Computer Control before the application exits.
- [x] Invalidate the generation, report disabled/stopped state and attempt a non-blocking clear of pending approvals; if the proposal mutex is contended, the shutdown latch rejects use and process teardown discards the remaining volatile state.
- [x] Ensure status remains visibly disabled/stopped if an already-started state transition races with the exit callback.
- [x] Add regression tests for disabled startup state, graceful-exit invalidation while a native gate is held, and rejection of re-enable after shutdown.
- [x] Align npm, Cargo and Tauri source versions to `0.8.8`.
- [~] Parse frontend/configuration/workflow source and verify archive integrity; full compilation and Windows lifecycle behavior remain unverified.
- [!] Rust tests, Clippy, Tauri event-loop behavior and native exit behavior require a successful Windows CI run.
- [ ] Test graceful window close, programmatic exit, restart, forced termination and application relaunch on Windows 10/11; confirm no pending approval or enabled state is restored.

### 0.8-L. Graceful-exit transition race closure — patch 0.8.9

- [x] Re-check the process-lifetime shutdown latch after Enable's potentially blocking pending-registry operation.
- [x] If shutdown begins during that wait, restore the terminal disabled/stopped state and reject the Enable command instead of leaving contradictory internal flags.
- [x] Add a deterministic concurrency regression test that holds the pending registry while Enable reaches its registry wait, triggers exit cleanup, then verifies Enable cannot restore an active state.
- [x] Add a non-blocking shutdown regression test with the pending registry deliberately contended; shutdown must set the latch/state and return without waiting for that lock.
- [x] Align npm, Cargo and Tauri source versions to `0.8.9`.
- [~] Parse all 16 TypeScript/TSX files and validate package/Tauri/Cargo/workflow manifests; Rust source compilation, test execution and Windows event-loop behavior remain unverified.
- [!] Rust/Cargo are not installed in this environment. Run `cargo fmt --check`, `cargo test --all-targets`, `cargo clippy --all-targets` and the Windows lifecycle test matrix in CI/native Windows before treating this patch as verified.

### 0.8-M. Agent restart-recovery approval cleanup — patch 0.8.10

- [x] Cancel pending approval rows during startup recovery and persist a decision timestamp so stale approvals are no longer returned by the pending-approval query.
- [x] Cancel unclaimed `proposed`, `awaiting_approval` and `approved` tool executions; preserve `running` executions as `unknown` because their real-world outcome is uncertain.
- [x] Mark `awaiting_approval` steps and tasks as `interrupted`, alongside already-running/planning records; set `finished_at` for interrupted tasks.
- [x] Keep paused, ready and terminal task records unchanged during recovery.
- [x] Refactor recovery SQL into a pool-level function so it can be covered by a real SQLite migration-backed test.
- [x] Add test source covering all recovery states, pending approval cleanup, preserved terminal/paused tasks and idempotent second invocation.
- [x] Extend the startup recovery report and notification to include cancelled unclaimed actions and pending approvals.
- [x] Align npm, Cargo and Tauri versions to `0.8.10`.
- [~] Validate SQL statements against the repository migrations using the available SQLite runtime; Rust test execution still requires Cargo.
- [!] `npm run build` was attempted but TypeScript setup stops because `@types/node` and `vite/client` are not installed; the separate TypeScript syntax transpile passed.
- [!] Rust compilation, `cargo fmt`, unit tests and Windows CI remain unverified because Rust/Cargo are not installed; run the native CI/test matrix before closing 0.8.x.

### 0.8-N. Startup recovery gate and execution claim hardening — patch 0.8.11

- [x] Run Agent recovery from `DatabaseState::pool()` after migrations and before the first SQLite pool is returned to any Tauri command; remove dependence on the frontend startup hook for safety ordering.
- [x] Retain the startup recovery report in `DatabaseState` and let the frontend consume it once for its startup notification.
- [x] Extract the execution claim into one conditional SQL update that verifies `approved` status, running parent task and current project permission; same-ID concurrent callers have one winner.
- [x] Mark a tool execution `unknown` immediately if its blocking worker terminates unexpectedly after claim, rather than leaving it shown as `running` until the next restart.
- [x] Classify partial create-new file writes as `unknown` because a partial file can remain; condition success/failure finalization on the journal still being `running` so a stale caller cannot report success after another process changed the record.
- [x] Treat `interrupted` tasks as terminal in the task toolbar; do not offer a misleading Cancel action for records that require manual recovery.
- [x] Show an uncertainty-specific notification when a tool result is `unknown`; instruct the user to verify side effects before proposing another action.
- [x] Add Rust test source for reopen-time startup recovery/report consumption, concurrent claim arbitration and idempotent `running` → `unknown` transition.
- [x] Align npm, Cargo and Tauri versions to `0.8.11`.
- [~] Validate TypeScript/TSX syntax and manifests locally; Rust formatting, compilation and execution of the new SQLite-backed Rust tests still require Rust/Cargo.
- [!] No exact-once external side-effect guarantee is claimed. Crash-after-effect-before-commit remains `unknown` and requires manual inspection.

### 0.8-O. Single-process database ownership guard — patch 0.8.12

- [x] Acquire an exclusive OS file lock before opening the SQLite pool, applying migrations or running startup recovery.
- [x] Retain the lock handle in shared process state so cloned `DatabaseState` values do not acquire/release independent locks.
- [x] Reject a second process attempting to own the same local database with a clear initialization error.
- [x] Keep the empty lock file in place after exit; document why unlinking it could create split-lock races.
- [x] Add regression test source for second-owner rejection, lock retention across state clones and lock release after the final owner is dropped.
- [x] Use Rust standard-library file locking (stable since Rust 1.89) without adding another crate; repository MSRV baseline is Rust 1.92.
- [x] Align npm, Cargo and Tauri source versions to `0.8.12`.
- [!] Rust test execution and Windows lock behavior remain pending native CI verification.

## Patch validation record — v0.8.12 — 2026-12-25

- [x] Recovered v0.8.11 from the active workspace and verified archive SHA-256 and ZIP integrity before editing.
- [x] Identified that automatic startup recovery could misclassify a different live Xyloraq process's `running` executions as crash remnants because multiple processes could open the same SQLite path.
- [x] Added process-lifetime exclusive file locking before SQLite pool creation, migration and recovery.
- [x] Added regression test source for exclusive ownership and lock retention across `DatabaseState` clones.
- [x] Updated `README.md`, `plan.md`, `task.md` and `SECURITY.md`; no per-patch update document was added.
- [x] Aligned npm, Cargo and Tauri versions to `0.8.12`.
- [!] `cargo fmt --check`, `cargo test`, Clippy and Windows native tests — not run because Rust/Cargo are unavailable in the source-preparation environment.
- [!] Frontend production build — remains blocked by missing local frontend type dependencies in this environment.

## Patch validation record — v0.8.11 — 2026-12-25

- [x] Recovered the v0.8.10 ZIP from the active workspace and verified its SHA-256 and ZIP CRC before editing.
- [x] Found that recovery was triggered by a frontend startup invoke, leaving a window for other database-backed UI commands to access stale approvals first.
- [x] Moved recovery into the lazy SQLite pool initialization path after migrations and before the pool is exposed to commands; retained the first recovery report for one-time frontend notification.
- [x] Extracted the conditional execution claim into a shared helper and added concurrent same-ID claim test source.
- [x] Added immediate `unknown` journaling when a blocking execution worker terminates unexpectedly.
- [x] Treat partial create-new file writes as uncertain outcomes and verify that completion/failure state updates are accepted only while the execution remains `running`.
- [x] Added test source for opening an existing database in a new `DatabaseState`, verifying automatic recovery, report counts and one-time report consumption.
- [x] Updated task UI handling for `interrupted` and `unknown` statuses.
- [x] Updated `README.md`, `plan.md`, `task.md` and `SECURITY.md`; no extra milestone documents were created.
- [x] Aligned npm, Cargo and Tauri versions to `0.8.11`.
- [!] Rust/Cargo are not installed; new Rust test source, formatting, compilation and Clippy have not been executed. Frontend dependencies are absent, so production build/typecheck is not claimed.
- [ ] Require successful Windows CI and manual crash/restart testing before closing 0.8.x.

## Patch validation record — v0.8.10 — 2026-12-25

- [x] Recovered and verified the v0.8.9 ZIP before continuing; archive CRC and SHA-256 matched.
- [x] Found that startup recovery previously left `awaiting_approval` tasks, `awaiting_approval` tool executions and `pending` approval rows actionable after restart.
- [x] Updated recovery as one transaction: running executions become `unknown`; all unclaimed proposal/approval executions become `cancelled`; pending approval rows become `cancelled`; approval-waiting tasks/steps become `interrupted`.
- [x] Added a migration-backed Rust test source with assertions for state transitions and idempotency.
- [x] Updated `README.md`, `plan.md`, `task.md` and `SECURITY.md`; no extra milestone documents were created.
- [x] Updated the frontend recovery notification with the newly reported cancellation counts.
- [x] Aligned npm, Cargo and Tauri versions to `0.8.10`.
- [!] Cargo/Rust are unavailable here; Rust test source is added but not executed. Frontend package dependencies are not installed, so no full typecheck or production build is claimed.
- [ ] Require successful Windows CI and manual restart/forced-termination testing before the 0.8.x milestone can close.

## Patch validation record — v0.8.9 — 2026-12-25

- [x] Recovered the v0.8.8 archive directly from Library; its SHA-256 matched the saved checksum and ZIP CRC validation passed.
- [x] Found a state-consistency race: an Enable request could pass the shutdown check, wait on the pending registry, then write `enabled=true` after graceful exit had set the shutdown latch.
- [x] Added the post-registry shutdown-latch re-check and fail-closed rollback to disabled/stopped.
- [x] Added regression test source for the Enable/exit race and shutdown while the pending registry is contended.
- [x] Updated `README.md`, `plan.md`, `task.md` and `SECURITY.md`; no separate milestone notes were created.
- [x] Aligned npm, Cargo and Tauri versions to `0.8.9`.
- [!] Rust/Cargo are unavailable in this environment; Rust formatting, compilation, unit tests and Clippy were not run.
- [!] Frontend dependencies are not installed; no full TypeScript typecheck or production build is claimed.
- [ ] Require successful Windows CI and native tests for graceful window close, programmatic exit, restart and forced termination before closing the 0.8.x milestone.

## Patch validation record — v0.8.8 — 2026-12-25

- [x] Reopened and verified the v0.8.7 archive SHA-256 and ZIP integrity before patching.
- [x] Added a monotonic shutdown latch and a non-blocking exit cleanup function.
- [x] Connected the idempotent cleanup function to Tauri `RunEvent::ExitRequested` and `RunEvent::Exit`; the handler deliberately avoids waiting on native-operation locks.
- [x] Added tests for default-disabled startup, exit invalidation while a native read guard is held, and rejection of re-enable after exit begins.
- [x] Added explicit documentation that abrupt process termination cannot run a cleanup callback, but enabled state and prepared approvals are never persisted or replayed.
- [x] Aligned npm, Cargo and Tauri source versions to `0.8.8`.
- [x] Parsed all 16 TypeScript/TSX source files with the installed TypeScript transpiler; zero syntax diagnostics. This is syntax-only validation.
- [x] Parsed package/Tauri JSON, Cargo TOML and both workflow YAML files.
- [x] Verified the shutdown latch is passed to all native dispatch/observation guard paths and verified ZIP CRC integrity.
- [!] `npm run build` was attempted but could not pass TypeScript setup because `@types/node` and `vite/client` are not installed.
- [!] `cargo test --all-targets` could not run because Cargo/Rust are not installed in this environment; formatting, compilation and tests remain unverified.
- [ ] Run `cargo fmt --check`, `cargo test --all-targets`, `cargo clippy --all-targets`, full frontend typecheck/build and Windows integration tests on a Windows runner.

## Patch validation record — v0.8.7 — 2026-12-25

- [x] Reopened the saved v0.8.6 source ZIP and checked archive integrity before patching.
- [x] Found and closed the stale-request window in action preparation: pending approvals are now inserted under the same transition lock used by Stop/Disable and must match the caller's generation.
- [x] Bound screenshot and UI-tree requests to the generation held by the UI when the user initiated the observation.
- [x] Added regression tests covering stale preparation after Stop/re-enable, preparation racing Stop, and stale observation generation.
- [x] Aligned npm, Cargo and Tauri source versions to `0.8.7`.
- [~] Static TypeScript/TSX syntax validation, JSON/TOML validation and ZIP integrity checks are performed locally; this is not a full frontend typecheck or native build.
- [!] Rust/Cargo are unavailable in this environment; `cargo fmt`, `cargo test`, `cargo clippy` and Windows-native integration tests were not run.
- [!] `npm install`/production build cannot be confirmed here without the pinned dependency tree; no production build is claimed.
- [ ] Run Windows CI successfully and verify stale requests, Stop race, password focus, DPI and multi-monitor behavior on Windows 10/11.

## Patch validation record — v0.8.6 — 2026-12-25

- [x] Reopened the v0.8.5 source ZIP from Library and verified archive integrity before editing.
- [x] Extended Stop synchronization to screenshot and UI Automation operations using the shared native-operation gate.
- [x] Refactored one-time approval consumption so production and tests use the same expiry/generation checks.
- [x] Added tests for stale approval generation and prevention of new native operations after Stop.
- [x] Updated Windows CI to explicitly install `rustfmt` as well as Clippy.
- [x] Transpiled all 17 TypeScript/TSX source files with TypeScript 5.8.3; zero syntax diagnostics were reported. This is syntax validation only, not a full typecheck/build.
- [x] Parsed package/Tauri/capability JSON, Cargo TOML and both workflow YAML files; npm, Cargo and Tauri source versions match at `0.8.6`.
- [x] Attempted `npm run build`; it stopped at TypeScript setup because `@types/node` and `vite/client` are not installed. No production build is claimed.
- [!] `rustc`/`cargo` are unavailable in this environment; Rust formatting, compilation, tests and Clippy were not run.
- [x] Ran Rust formatting, Cargo tests, Clippy, component tests, frontend build and Windows Tauri installer on Windows CI; runs #1103/#1236/#1251 all succeeded.
- [ ] Verify Stop latency while a screenshot/UI inspection is in progress, and repeat multi-monitor/DPI/focus tests on Windows 10/11.

## Patch validation record — v0.8.5 — 2026-12-25

- [x] Reopened the v0.8.4 source ZIP from Library and verified ZIP integrity before editing.
- [x] Added serialized backend control transitions and generation compare-and-set protection for Enable/Disable.
- [x] Added generation to Computer Control status snapshots and synchronized snapshot reads.
- [x] Added regression tests for stale Enable/Disable requests after Emergency Stop and control-generation changes.
- [x] Rechecked foreground-window identity after UI Automation password classification before sending text/key input.
- [x] Added Rust formatting check to the Windows CI workflow.
- [!] `npm install` timed out in this environment; dependencies remain unavailable, so the full frontend typecheck and production build are unverified.
- [ ] Run `cargo fmt --check`, `cargo test`, `cargo clippy` and `npm run tauri:build` on Windows.
- [ ] Test concurrent Enable/Disable/Stop transitions, focus changes, password controls, DPI and multi-monitor behavior on Windows 10/11.

## Patch validation record — v0.8.4 — 2026-12-25

- [x] Reopened the v0.8.3 source ZIP from Library and verified archive integrity before editing.
- [x] Added control/status epochs in the Computer Control panel to ignore stale async responses after a later control transition.
- [x] Added CI coverage for Rust unit tests and Clippy on the Windows runner.
- [x] Parsed all 16 TypeScript/TSX files with TypeScript 5.8.3; zero syntax diagnostics were reported. This is not a full typecheck/build.
- [x] Parsed package/Tauri JSON and Cargo TOML; all three source versions match at 0.8.4.
- [!] React/Tauri packages are not installed locally; no complete frontend typecheck or Vite build is claimed.
- [!] Rust/Cargo are not installed locally; Rust tests/Clippy and Windows-native behavior are not claimed as run. The CI workflow must complete successfully before this is verified.

## Patch validation record — v0.8.2 — 2026-12-25

- [x] Reopened the latest v0.8.1 ZIP from Library and verified archive integrity before applying changes.
- [x] Added an in-flight action generation check so a stopped action remains invalid even if the user re-enables control before that worker resumes.
- [x] Added serialized execution and external-window target checks for coordinate-based pointer actions.
- [x] Split long text input into short batches with stop/generation and foreground-window identity checks between batches.
- [x] Added pre-allocation virtual-desktop screenshot size validation.
- [x] Updated README, plan, task and SECURITY only; no new auxiliary documentation files were created.
- [x] Parsed all TypeScript/TSX files with the globally available TypeScript transpiler; no syntax diagnostics were reported.
- [x] Parsed package/Tauri JSON and Cargo TOML; npm, Cargo and Tauri versions match at 0.8.2.
- [!] Cargo/rustc are unavailable here; Rust formatting, compilation, unit tests and Windows-native UI/input tests were not run.
- [!] React/Tauri dependencies are not installed; no full frontend typecheck or production build is claimed.

## Patch validation record — v0.8.1 — 2026-12-25

- [x] Reopened the saved v0.8.0 ZIP from Library and verified archive integrity (`ZipFile.testzip()` returned no corrupt member).
- [x] Recomputed SHA-256 for the v0.8.0 input archive and confirmed it matched the saved checksum: `0e717f3422c26fcf1a1e25e39c4acfa0b830cfa8262f4ce7ebc078236287a3fd`.
- [x] Transpiled all 16 TypeScript/TSX source files with TypeScript 5.8.3; no syntax diagnostics were reported. This is not a full typecheck or Vite production build.
- [x] Parsed package/Tauri JSON and Cargo TOML after synchronizing the `0.8.1` patch version.
- [!] `npm install --package-lock-only` timed out while accessing the package registry; no package lockfile was fabricated.
- [!] Rust/Cargo are unavailable in this environment; `cargo fmt`, `cargo test`, `cargo clippy` and Windows-native runtime tests were not run.

## Previous milestone: 0.7.0 — MCP, Skills & Plugin Foundation

**Objective:** add a safe, user-operated extensibility layer on top of the existing Tool Registry. This milestone supports local MCP stdio servers and an Agent Skills catalog/preview workflow. It deliberately does not add remote MCP, automatic model tool routing, automatic approval or arbitrary in-process plugin code execution.

### 0.7-A. Persistence and shared extension contracts

- [x] Add ordered SQLite migration `0004_extensions.sql` for MCP server configurations, discovered tools, tool approval history and Skills metadata.
- [x] Store MCP command/argument JSON, working directory, environment variable names, enabled/trusted flags and timestamps; keep environment values out of SQLite.
- [x] Store tool name/title/description/input schema/annotations and discovered timestamp with a unique `(server_id, tool_name)` constraint.
- [x] Add explicit approval statuses: `pending`, `approved`, `denied`, `running`, `succeeded`, `failed`, `unknown`, `cancelled`.
- [x] Add Skills fields for scope/project, source path/root, compatibility, SHA-256 content hash, trust and enable states.
- [x] Enforce `enabled = 0 OR trusted = 1` at the database level for Skills.
- [x] Preserve tool result/approval history in SQLite and cascade it only when the MCP server configuration is deliberately removed.
- [ ] Add Rust SQLx migration tests for fresh install, upgrade from v0.6.0 DB and rollback/failure cases; source schema was checked with SQLite in this work session, but Cargo tests were not run.

Acceptance:
- A v0.6.0 database migrates to v0.7.0 without losing provider, project, conversation or agent data.
- MCP tool approvals are auditable and distinguish failed from uncertain/unknown outcomes.
- Skill trust state is bound to the source file hash and root path.

### 0.7-B. MCP stdio process and session manager

- [x] Add RMCP 3.17.0 client support with the `transport-child-process` feature.
- [x] Support local stdio servers only; explicitly reject non-stdio transport values.
- [x] Save command, arguments, optional working directory and environment variable names without starting a process during configuration.
- [x] Start the process only after a separate Connect & inspect user action; use `tokio::process::Command` with an argument vector and no shell concatenation.
- [x] Clear inherited environment and reconstruct a bounded allowlist of Windows runtime variables plus user-configured environment values.
- [x] Store configured environment values in the OS credential store using a server/variable namespace; never put the values in SQLite or return them to the frontend.
- [x] Reject attempts to override PATH, PATHEXT, SYSTEMROOT, WINDIR, COMSPEC, TEMP, TMP, USERPROFILE, APPDATA, LOCALAPPDATA and PROGRAMDATA.
- [x] Limit configuration to 64 arguments, 4 KiB per argument, 32 environment entries, 512-character command paths, 30-second connection initialization and 90-second tool calls.
- [x] Track process-local MCP sessions and close the RMCP client when disconnecting.
- [x] Serialize connect/enable/refresh/disconnect/remove with a per-server lifecycle lock; unrelated server sessions do not share a long-lived lifecycle lock.
- [x] Acquire the same session lock for tool preparation, catalog refresh and execution so a changed tool schema cannot race between approval validation and the RPC.
- [x] Load the saved server configuration only after acquiring its lifecycle lock, preventing a concurrent remove from starting a stale configuration.
- [x] Do not auto-start persisted MCP servers after application restart.
- [ ] Verify RMCP child-process shutdown, stdout/stderr handling, Unicode command arguments, process exit, timeout and Windows process-tree cleanup on Windows.
- [ ] Test a reference stdio server and at least one official/reference MCP server against the exact pinned RMCP version.

Acceptance:
- Saving a server cannot run it.
- Starting a server requires an explicit user action and a visible warning that it runs with current-user privileges.
- MCP server secrets are absent from SQLite, UI payloads, logs and command arguments.
- An absent/dead session is never presented as connected or enabled.

### 0.7-C. MCP tool discovery and schema validation

- [x] Discover tools through RMCP pagination with a 20-page maximum.
- [x] Limit the local catalog to 300 tools and reject invalid tool names.
- [x] Validate the tool input schema has an object root, bounded properties and a valid required list; limit schemas to 128 KiB.
- [x] Normalize and persist tool title, description, schema and optional annotations.
- [x] Bound user-supplied argument JSON to 256 KiB and preflight-check required keys, allowed extra keys where `additionalProperties: false`, and declared primitive JSON types.
- [x] Refresh the tool catalog transactionally; invalidate pending/approved tool calls created against the previous catalog before replacing tool definitions.
- [x] Re-load the latest schema and revalidate the persisted arguments immediately before claiming an approved call.
- [ ] Add conformance tests for MCP tool pagination, malformed schemas, duplicate names, oversized server responses and server-initiated protocol requests.

Acceptance:
- Tool discovery does not invoke tools.
- A changed tool catalog invalidates old unclaimed approvals.
- The local schema check is documented as preflight, not a complete JSON Schema validator.

### 0.7-D. MCP trust, per-call approval and recovery

- [x] Separate server trust from tool enablement; require a connected session before enabling a trusted server.
- [x] Prepare a pending tool-call record with exact JSON arguments before approval.
- [x] Require an explicit approve/deny decision for every tool call; approval is one-use and tied to one server/tool/arguments record.
- [x] Claim execution using a conditional SQLite update that requires `approved`, `enabled` and `trusted` at the moment of execution.
- [x] Persist `running` before sending the MCP request and store result/error/finished state after receiving the response.
- [x] Mark timeout, RPC/transport error, asynchronous task and unsupported response outcomes as `unknown` when external side effects may have occurred; never auto-replay them.
- [x] Treat explicit tool-level `isError` as failed and retain the bounded result for inspection.
- [x] Cancel unclaimed pending/approved calls transactionally on catalog refresh, disable, trust revocation and disconnect.
- [x] Block disable, trust revocation and disconnect while a tool call is actively running, with the condition enforced in SQL rather than a UI-only check.
- [x] On application recovery, cancel old pending/approved calls, mark prior `running` calls as `unknown`, set finish timestamps and disable all saved servers.
- [x] Correct the returned approval timestamp to preserve the original created time.
- [x] Store a maximum of 512 KiB of serialized MCP result display/history data; note that this is a storage bound, not a transport-level response memory cap.
- [~] Exercise the conditional SQL guards for claim vs disable/revoke/disconnect with the system SQLite engine; Tokio/SQLx concurrency tests remain pending.
- [ ] Test concurrent tool claim vs disable/revoke/disconnect and catalog-refresh vs execute in Rust with a temporary SQLite database and Tokio multi-thread runtime.
- [ ] Verify that the MCP process is terminated or closed cleanly after a forced app exit on Windows.

Acceptance:
- No tool can execute without a current, one-use approval and an active trusted/enabled server.
- A stale approval cannot run after catalog refresh, server disable, trust revocation or disconnect.
- An uncertain call is never replayed automatically.

### 0.7-E. Agent Skills scanner, content pin and permissions

- [x] Scan user `~/.agents/skills/`, app-data `skills/` and selected-project `.agents/skills/` locations only when requested by the user.
- [x] Parse `SKILL.md` YAML frontmatter with required `name` and `description`, optional `compatibility`, and forward-compatible unknown fields.
- [x] Require 1–64 lowercase ASCII letters/digits/single hyphens for the skill name and require a folder-name match.
- [x] Enforce 1,024-character description, 500-character compatibility and 128 KiB `SKILL.md` limits.
- [x] Enforce 500 folders per root and 1,500 skill records overall.
- [x] Store the canonical discovery root and SHA-256 hash of exact SKILL.md bytes.
- [x] Reject symlink skill files and enforce canonical root boundaries for user/app/project roots; reject roots resolving outside the owning home/app/project boundary.
- [x] Start all newly discovered skills untrusted and disabled.
- [x] Provide an untrusted Preview command that only returns content for display and does not activate it.
- [x] Require separate trust and enable actions; verify the stored file hash/root again before trusting/enabling or loading content.
- [x] Revoke trust/enablement when a file changes, becomes missing/invalid or a complete scan no longer finds it.
- [x] Do not revoke entries when a scan is incomplete (unreadable root, enumeration errors or scan limit reached).
- [x] Reconcile stale records and upsert new metadata in one SQLite transaction.
- [ ] Implement dynamic loading of references/assets or resource files only after adding bounded file access, path policy and a review UI.
- [ ] Implement script execution only through a future isolated, permissioned runtime; never by trusting skill frontmatter alone.
- [ ] Connect enabled skill text to the Agent context only after prompt-injection boundaries, context budgeting and audit logging are designed.

Acceptance:
- A skill cannot trust/enable itself through its own text or metadata.
- Editing SKILL.md invalidates its previous trust pin.
- An incomplete scan does not silently disable skills due to partial discovery.
- Skills do not execute code or automatically change the model prompt in v0.7.0.

### 0.7-F. Plugins UI and Tauri integration

- [x] Add MCP Servers and Agent Skills tabs to the existing Plugins page.
- [x] Add configuration form for command/args/working directory/environment entries; clear secret inputs after save.
- [x] Display command, arguments, working directory and environment variable names before launch; do not reveal values.
- [x] Display discovered tool catalog and allow filtering.
- [x] Display exact arguments in the human approval card and provide one-time Allow & run / Deny actions.
- [x] Display approval history and bounded result previews.
- [x] Add explicit skill scan, warnings, search, untrusted preview, trust/revoke, enable/disable and remove-from-catalog actions.
- [x] Register MCP and Skills Tauri commands in the application invoke handler.
- [x] Fix selected-server details loading so stale async responses from a previously selected server cannot overwrite the current panel.
- [x] Clear stale pending approval UI after server disconnect, disable, trust revoke or catalog refresh.
- [ ] Verify all UI states at native Windows display scaling and both Light/Dark themes.
- [ ] Add accessibility checks for approval dialogs, tool list, scan warnings and keyboard navigation.

Acceptance:
- A user can configure, connect, inspect, trust and enable a local stdio MCP server without executing any tool.
- Each tool call presents the exact JSON arguments before execution.
- Skills can be previewed before trust/enablement.
- The UI never claims that an MCP server, plugin code or skill script is sandboxed.

### 0.7-G. Security, docs and release integration

- [x] Apply the Windows Credential Manager generic credential value bound of 2,400 UTF-16 bytes to provider keys and MCP environment values.
- [x] Correct legacy OpenAI key retrieval to return a `Zeroizing<String>` rather than an ordinary String.
- [x] Bound MCP environment variable names, values, argument count/size, tool catalog, schema size, arguments and stored results.
- [x] Treat RMCP `CallToolResponse::Complete`, `InputRequired` and `Task` as distinct states; mark `Task`/transport errors uncertain where side effects may have occurred.
- [x] Revalidate a tool's latest schema immediately before execution.
- [x] Invalidate unclaimed approvals after server trust/enable state changes and tool catalog refresh.
- [x] Avoid revoking Skills entries when a scan is incomplete; reconcile missing/invalid entries only on a complete scan.
- [x] Add an explicit project/home/app boundary for Skills roots so a linked directory outside that boundary is rejected.
- [x] Update only the consolidated root docs (`README.md`, `plan.md`, `task.md`, `SECURITY.md`); no update/changelog file added.
- [ ] Generate/review/commit `package-lock.json` and `Cargo.lock` after toolchains and package registry are available.
- [ ] Run `npm run build`, `cargo fmt --check`, `cargo test`, `cargo clippy` and `npm run tauri:build` on Windows.
- [ ] Run actual Windows Credential Manager save/read/delete tests at the maximum supported UTF-16 byte length.
- [ ] Perform live MCP stdio interop and Windows process lifecycle tests before a public release.

Acceptance:
- The source and docs accurately describe what is implemented and what is still manual-only/deferred.
- No real API key or MCP secret is committed or displayed.
- A native Windows build and integration test report exist before claiming a tested release.

## Validation record for v0.7.0 work session — 2026-12-25

- [x] Continued the existing v0.6.0 source tree; no parallel project was created.
- [x] Added the MCP/Skills migration and registered their Rust commands with Tauri.
- [x] Added local RMCP stdio process management, tool discovery, catalog persistence and a manual-only approval workflow.
- [x] Added restart recovery, no-auto-start behavior, stale approval cancellation and unknown side-effect handling.
- [x] Added Agent Skills discovery, YAML frontmatter parsing, content SHA-256 pinning, preview and separate trust/enable states.
- [x] Added scope-bound scanning and complete-scan-only stale record reconciliation.
- [x] Added Plugins UI tabs for MCP servers and Skills, including exact-arguments approval and result history previews.
- [x] Added Windows Credential Manager value-size enforcement at 2,400 UTF-16 bytes and zeroizing retrieval for the legacy OpenAI key.
- [x] Added source tests for frontmatter parsing (LF and CRLF), skill naming/hash, MCP environment validation and MCP arguments; Rust test source is present but was not executed because Cargo/Rust is unavailable.
- [~] All four SQLite migrations applied in the system SQLite engine and produced 15 application tables; behavioral SQL checks passed for pending/approved cancellation, running-call guards, trust revocation and Skills scope reconciliation. Native SQLx migration tests remain pending.
- [x] TypeScript/TSX syntax parsed for 15 source files with zero syntax diagnostics; duplicate function declarations checked; CSS parsed; package/Tauri JSON and Cargo TOML parsed.
- [x] Frontend invoke scan found 61 unique command names and no missing Tauri handlers; backend handler list contains 77 registered command names (including provider, workspace, agent, terminal, developer, MCP and Skills handlers).
- [x] Re-reviewed MCP session lifecycle and closed races between connect/remove, enable/disconnect, catalog refresh and approved tool execution using per-server lifecycle locks and a shared per-session lock.
- [x] Updated MCP server-list status checks to snapshot session references without holding the global map lock across awaits; stale cleanup now rechecks exact session identity under the per-server lifecycle lock before removal, so one slow server does not block unrelated servers and cleanup cannot remove a replacement session.
- [ ] Rust compilation, Cargo tests, Clippy and native Windows installer/build.
- [ ] Live MCP stdio interoperability, credential storage, process shutdown, crash recovery and native UI tests on Windows.

## Previous milestone: 0.6.0 — Multi-provider & Smart Routing Foundation

**Objective:** extend the existing Provider Hub from OpenAI-only to multiple provider APIs without coupling provider-specific payloads to the chat UI or Agent Runtime. Add normalized catalog/error contracts and a conservative fallback-candidate ranker. Automatic retry and automatic provider switching remain disabled until checkpoint-safe orchestration exists.

### 0.6-A. Shared provider contracts and transport

- [x] Add a normalized provider ID enum for OpenAI, Gemini, Anthropic, Groq, OpenRouter and Custom.
- [x] Add account-scoped model identity (`provider:account_id:model_id`) so identical model IDs in separate accounts do not collide.
- [x] Add normalized model metadata: ownership, context length, input/output modalities, price metadata, deprecation state and nullable capability flags.
- [x] Keep unsupported/unpublished model capabilities `unknown`; do not infer vision, audio, tool calling or streaming from a display name.
- [x] Add normalized error kinds for authentication, permission, rate limit, quota/billing, model unavailable, invalid request, context length, overload, provider/network unavailable, timeout, cancellation and unknown errors.
- [x] Classify quota/billing before generic HTTP 429 and recognize provider error-code strings such as rate-limit, auth, permission and overload categories.
- [x] Add a shared bounded SSE consumer with cancellation, 2 MiB event/buffer limits and explicit completion semantics.
- [x] Bound HTTP error-body reading to 64 KiB in the shared provider path.
- [x] Bound successful catalog JSON bodies (OpenAI 2 MiB/page, Gemini/Anthropic 4 MiB/page, compatible endpoints 8 MiB/response) and disable automatic provider HTTP redirects.
- [x] Fail visibly when Gemini/Anthropic page limits or the 2,500-record compatible catalog limit are exceeded instead of returning a silently incomplete catalog.
- [x] Disable retry eligibility after text has already been emitted for Gemini, Anthropic and compatible-provider streams; the legacy OpenAI string-error path fails closed and marks errors non-retryable.
- [ ] Add shared mock HTTP conformance tests covering pagination, SSE chunk boundaries, CRLF, cancellation, mid-stream errors and oversized payloads.
- [ ] Run `cargo fmt --check`, `cargo test` and `cargo clippy` after a Rust toolchain is available.

Acceptance:
- Provider-specific JSON and authentication details remain inside the relevant adapter.
- Model identity is unique across provider accounts.
- Unknown capability values remain nullable and are not treated as true.
- A partial response cannot be automatically replayed as if no output had been emitted.

### 0.6-B. Account-scoped credential management

- [x] Keep provider account metadata in SQLite and secrets in the OS credential store through `keyring`.
- [x] Add account-scoped secret names for each supported provider while retaining the existing OpenAI default credential identifier.
- [x] Wrap submitted keys in `Zeroizing<String>` before validation/database work and zeroize retrieved values when dropped.
- [x] Validate provider IDs, account IDs, labels and Custom base URLs in Rust.
- [x] Preserve or explicitly clear a default flag consistently when editing an existing account.
- [x] Perform metadata changes inside a SQLite transaction and attempt to restore the previous credential if metadata commit fails after a key replacement.
- [x] Show a trust warning for Custom endpoints because keys and prompts are sent to the configured host.
- [ ] Test Windows Credential Manager store availability, create/replace/remove, restart persistence, invalid secrets and failure rollback on Windows.
- [ ] Review credential rollback behavior for process termination between keyring write and SQLite commit.

Acceptance:
- Raw API keys are never returned to the frontend or stored in SQLite/localStorage.
- Each provider account uses an independent credential entry.
- If saving a key fails, account metadata changes are rolled back by the SQLite transaction.
- If SQLite commit fails after a credential replacement, the previous credential is restored when the OS store remains available; any rollback failure must be surfaced.

### 0.6-C. Native provider adapters

- [x] Keep OpenAI Responses API and cursor-paginated Models API under the shared Provider Hub.
- [x] Add Gemini model listing with bounded page tokens and `generateContent` model filtering.
- [x] Add Gemini text `streamGenerateContent` using the existing text-only conversation history contract; treat `MAX_TOKENS` and non-`STOP` finishes as incomplete.
- [x] Validate Gemini model IDs before inserting them into request URL paths.
- [x] Add Anthropic Models API listing with bounded cursor pagination and version header.
- [x] Add Anthropic Messages API text streaming and explicit message-stop/error parsing; treat `max_tokens` as incomplete.
- [x] Add Groq OpenAI-compatible model catalog and Chat Completions streaming; surface `length` and `content_filter` finish reasons as incomplete.
- [x] Add OpenRouter model catalog filtering and Chat Completions streaming.
- [x] Add Custom OpenAI-compatible catalog and Chat Completions streaming.
- [x] Restrict Custom endpoints to HTTPS, except loopback HTTP; reject embedded user-info, query and fragment components.
- [x] Bound model catalog work: OpenAI ≤ 50×100 records, Gemini/Anthropic ≤ 20×100 and compatible catalogs ≤ 2,500 records; exceeded limits fail closed.
- [ ] Verify real API key authentication, live model catalog results, streaming, cancellation and error payloads with one test account per provider.
- [ ] Verify provider model retirement/permissions, context-limit errors, SSE errors after partial output and `Retry-After` behavior.
- [ ] Decide and implement native Gemini Interactions support only after Xyloraq can persist/replay the required native intermediate interaction steps.

Acceptance:
- Each provider returns the same normalized model type and normalized stream events.
- Catalog pagination is bounded and repeated cursors/tokens are rejected.
- No API key is embedded in URLs or returned in model metadata.
- Gemini uses text GenerateContent until native Interactions state can be preserved without loss.
- Provider compatibility does not imply that multimodal input or tool calling is already normalized.

### 0.6-D. Provider Hub UI and chat integration

- [x] Replace the OpenAI-only account screen with a generic provider/account management panel.
- [x] Support add, replace key, refresh/test catalog, choose default and remove account workflows.
- [x] Show per-account loading, catalog errors, credential status and loaded model counts.
- [x] Fetch model catalogs for configured accounts during native startup and ignore stale responses after account removal/refresh.
- [x] Use provider/account/model stable keys in the model selector.
- [x] Route chat requests through `send_provider_message` using the selected account and adapter.
- [x] Keep Auto disabled and require explicit model selection.
- [x] Correct UI copy so it does not claim candidate ranking is already shown in the Provider Hub.
- [ ] Add capability detail popovers and provider-specific rate/usage metadata only when the source data is verified.
- [ ] Add accessibility and Windows UI tests for multiple accounts, long catalogs, error states and key replacement.

Acceptance:
- The user can select a specific model from any connected account.
- Refresh/removal races cannot repopulate a removed account's catalog.
- Saving a credential does not pretend the provider granted access to all catalog models.
- Auto mode is visibly unavailable rather than silently routing without consent.

### 0.6-E. Conservative fallback ranking foundation

- [x] Add a backend command that ranks only explicit compatible text input/output/streaming candidates.
- [x] Exclude the requested model, caller-excluded keys and deprecated models.
- [x] Prefer the same provider/account, then another account for the same provider, then cross-provider candidates.
- [x] Correct account-priority comparison so matching account IDs across different providers do not count as the same account.
- [x] Avoid invented cost, quality, token balance or latency scores.
- [x] Add source-level tests for same-provider and same-account priority, duplicate account IDs across providers, deprecated candidates, caller exclusions and unknown/non-streaming capability exclusion.
- [ ] Add user-configurable fallback policy, budget and account priority in a future milestone.
- [ ] Add checkpoint-safe switching and bounded retry only after Agent orchestration can prove no side effect is repeated.

Acceptance:
- Candidate ranking is deterministic and capability-gated.
- No automatic fallback or retry occurs in v0.6.0.
- A partial stream or uncertain tool outcome is never automatically replayed.

### 0.6-F. Release integration, documentation and verification

- [x] Align `package.json`, Cargo and Tauri app versions to `0.6.0`.
- [x] Register and retain shared provider commands in the Tauri command handler.
- [x] Update `README.md`, `plan.md`, `task.md` and `SECURITY.md`; no per-milestone update document was added.
- [x] Document native API differences, Gemini GenerateContent decision, Custom endpoint trust and the disabled automatic routing boundary.
- [x] Update provider error handling to mark mid-stream failures non-retryable once output has started.
- [x] Improve OpenAI model catalog request bounds and bound its streaming event buffer.
- [x] Make provider account save transactional across SQLite metadata and OS credential replacement, with a credential restoration attempt on commit failure.
- [ ] Run `npm install`, `npm run build`, `cargo fmt --check`, `cargo test`, `cargo clippy` and `npm run tauri:build` using the pinned versions.
- [!] Generate and commit `package-lock.json` and `Cargo.lock` once package registry and Rust tooling are available; direct dependency versions are pinned, but transitive resolution is not locked yet.
- [ ] Complete live provider tests and Windows Credential Manager tests.
- [ ] Verify that a user can add one account for each provider, refresh catalogs, send a text prompt, cancel and remove each account on Windows.

## Validation record for v0.6.0 work session — 2026-12-25

- [x] Continued the existing v0.5.0 source tree; no parallel project was created.
- [x] Added shared provider types, normalized error categories, model metadata and bounded SSE/error-body transport.
- [x] Added Gemini, Anthropic, Groq, OpenRouter and Custom adapters while preserving the OpenAI Responses API adapter.
- [x] Connected generic provider account/model commands and the Provider Hub UI; chat calls the selected provider/account/model.
- [x] Added conservative fallback candidate ranking in Rust, but did not enable Auto dispatch or automatic retry.
- [x] Added account-specific credential identifiers using the OS credential store and improved metadata/key rollback behavior.
- [x] Added 29 provider unit tests in source for model metadata mapping, unknown capabilities, quota/rate-limit classification, provider key identity, fallback candidate filtering and response-size policy; tests have not been executed because Cargo is unavailable.
- [x] Updated the composer label to state accurately that automatic routing is not enabled.
- [x] Added a warning that Custom endpoint credentials and prompts are sent to the user-configured server.
- [x] Bound successful provider catalog JSON bodies before deserialization and disabled provider HTTP redirects.
- [x] Fail closed when provider catalog page/record bounds are exceeded; do not silently return an incomplete catalog.
- [x] Treat Gemini/Anthropic/compatible output-limit and content-filter finish reasons as incomplete while preserving partial text.
- [x] Updated provider catalog limits and OpenAI streaming buffer bounds.
- [x] Updated README, architecture plan, this tracker and security policy; maintained the five-file documentation set.
- [x] Removed stale OpenAI-only UI wording and removed the unimplemented Ollama provider from the provider catalog list.
- [x] Static checks: 15 TypeScript/TSX files transpile without syntax diagnostics; 4 JSON and 2 TOML files parse; 3 SQLite migrations apply and create 11 tables; all 58 Tauri commands are registered; all 43 frontend invoke names map to handlers; 29 provider unit tests are present in source; CSS parses without errors; no obvious live OpenAI key pattern is present.
- [!] Rust compilation/tests/clippy, frontend semantic/production build and native Windows tests remain blocked in this environment (Cargo/Rust is not installed and npm dependencies are unavailable).
- [ ] Live API integration for OpenAI, Gemini, Anthropic, Groq, OpenRouter and Custom endpoint.
- [ ] Windows Credential Manager create/replace/remove and native Tauri/React UI verification.


## Previous milestone: 0.5.0 — Developer Runtime

**Objective:** add a user-operated Windows developer terminal and bounded project diagnostics without connecting an AI model to arbitrary shell execution. The shell runs with the current Windows user's privileges and is explicitly not a sandbox.

### 0.5-A. Native terminal session foundation

- [x] Pin `portable-pty` 0.9.0 for the cross-platform PTY interface; Windows selects its native ConPTY backend.
- [x] Add bounded terminal session state and typed create/list/write/resize/stop/close commands.
- [x] Support PowerShell 7 when installed, Windows PowerShell fallback and Command Prompt.
- [x] Restrict shell selection to the two supported executables; accept only a registered project ID and a relative working subfolder.
- [x] Validate terminal dimensions, input size and requested lifetime in Rust.
- [x] Clear inherited environment then re-add a small Windows variable allowlist and terminal color variables; document that this is not a security boundary.
- [x] Bound active sessions to 3, retained session records to 12, output to 32 MiB per session and lifetime to 4 hours.
- [x] On Windows, attach the shell process to a Job Object configured with `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`; attempt emergency cleanup if Job Object setup fails.
- [x] Make Stop request flow through the process monitor to avoid issuing concurrent duplicate Job Object termination calls.
- [x] Serialize Job Object termination and make it idempotent so monitor cleanup and explicit tab close cannot issue duplicate native termination calls.
- [x] Keep natural-exit cleanup Windows-specific; the non-Windows development fallback does not try to signal an already-exited PTY child.
- [ ] Compile the native Windows code and verify Job Object assignment under normal and nested-job launch environments, including the short post-spawn assignment window.
- [ ] Test ConPTY startup/exit behavior with PowerShell, Windows PowerShell, CMD, Unicode input/output, resize, Ctrl+C, long-running commands and child processes.

Acceptance:
- A session can only start for an existing registered project and a valid relative working directory.
- No frontend command can supply arbitrary executable paths or launch arguments.
- Stop and application shutdown terminate the PTY process tree through the Job Object cleanup path.
- Session/input/output/lifetime limits are enforced in Rust, not only in the UI.

### 0.5-B. Terminal UI and event transport

- [x] Add xterm.js 6.0.0 and FitAddon 0.11.0 with pinned package versions.
- [x] Stream PTY output as base64 byte chunks through Tauri `terminal-event` events to preserve chunk boundaries and arbitrary UTF-8 sequences.
- [x] Forward user-entered data through the Rust terminal input command; serialize writes in the frontend.
- [x] Resize the PTY when the xterm viewport changes.
- [x] Keep the terminal component mounted while switching other application pages so its process session, scrollback and event listener are not recreated.
- [x] Buffer early output events during session startup until the backend returns its session ID.
- [x] Display a clear warning that the interactive shell is not sandboxed and that the AI agent cannot access it in this milestone.
- [ ] Verify terminal copy/paste, keyboard navigation, focus, scrollback, theme changes and resizing on Windows at different DPI scales.
- [ ] Verify event ordering and terminal shutdown while the user navigates or closes the application.

Acceptance:
- Terminal output remains visible when navigating away and back within the same app process.
- Input, output and resize are session-scoped and cannot be sent to another session.
- The UI never describes project working-directory selection as a filesystem sandbox.

### 0.5-C. Git diagnostics and project checks

- [x] Add fixed-argument Git `status`, `diff` and `log` diagnostics with output/time bounds.
- [x] Disable external diff and textconv for `git diff`.
- [x] Detect supported test/build actions from project configuration files.
- [x] Expose only fixed project-check actions: `cargo test`, `npm test`, `npm run build` and `python -m pytest`.
- [x] Require a one-use, 90-second approval proposal before executing project test/build code.
- [x] Prevent concurrent project checks for the same registered project.
- [x] Apply a 10-minute timeout and a 1.5 MB output cap per captured stream.
- [x] Clear inherited environment for project checks and add a limited Windows variable allowlist; document that project scripts remain untrusted code running as the current user.
- [x] Attach approved project-check processes to a Windows Job Object with kill-on-close and close the job before joining captured output readers, preventing descendants from indefinitely holding inherited stdout/stderr pipes.
- [x] Keep a taskkill/direct-child fallback when project-check Job Object setup or timeout termination fails; surface cleanup warnings in the result.
- [x] Add a Windows-only unit test for Job Object close terminating a long-running project-check child; execution of the test still requires Windows CI.
- [ ] Test Git diagnostics and fixed project checks on Windows repositories with spaces/Unicode paths and missing executables.
- [ ] Test timeout cleanup when a build/test script spawns child processes, including descendants that inherit stdout/stderr, and verify no orphan process or blocked output reader remains.

Acceptance:
- Git operations are read-oriented and user-supplied Git arguments are not accepted.
- Project test/build code cannot execute until the user reviews and approves the exact action.
- A proposal expires and cannot be reused after one execution attempt.
- Timeouts and output limits are enforced by backend code.

### 0.5-D. Integration, security and release boundary

- [x] Register all terminal and developer command handlers in the Tauri invoke handler.
- [x] Add Terminal to navigation and keep its workspace mounted while hidden.
- [x] Align `package.json`, Cargo and Tauri versions to `0.5.0`.
- [x] Update the consolidated README, architecture plan, task tracker and existing security policy; add no per-release update document.
- [x] Review source-level process cleanup paths for Job Object setup failure and avoid duplicate termination races.
- [x] Add explicit notes that terminal sessions/scrollback are in-memory only and not restored after application restart.
- [x] Document Job Object assignment timing and residual Windows verification requirements; do not describe Job Objects as sandboxing.
- [ ] Run `npm install`, `npm run build`, `cargo fmt --check`, `cargo test` and `cargo clippy` with the pinned toolchains.
- [ ] Perform native Windows end-to-end testing, including process tree cleanup, app shutdown, Job Object nesting, terminal output/input and project check timeout.

**Not included in 0.5.0:** AI-driven terminal input/output, arbitrary model-proposed shell execution, shell sandboxing, Git write operations, browser automation, MCP, skills, plugins, computer control, provider fallback or automatic task execution.

## Validation record for v0.5.0 work session — 2026-12-25

- [x] Continued the existing v0.4.0 repository; no parallel project was created.
- [x] Aligned package, Cargo and Tauri versions to `0.5.0`.
- [x] Added the pinned PTY and xterm dependencies and reviewed their documented interfaces.
- [x] Added the PTY session module with six registered terminal commands, output streaming, input, resize, stop, close and bounded history.
- [x] Added Windows Job Object process-tree cleanup with `KILL_ON_JOB_CLOSE` for PTY sessions and project diagnostics, including emergency cleanup paths if setup fails.
- [x] Closed project-check Job Objects before joining output readers to prevent orphan descendants from holding stdout/stderr pipes open indefinitely after the primary command exits.
- [x] Made terminal Job Object termination serialized/idempotent and documented in-memory-only terminal/scrollback lifecycle.
- [x] Connected Terminal to navigation and kept its xterm instance mounted across page navigation.
- [x] Added fixed Git diagnostics and four fixed project test/build actions with approval proposals, expiry, timeouts and bounded output.
- [x] Added a Windows Job Object for approved project checks, closes it before output-reader joins, and fails closed when process containment setup fails.
- [x] Add a Windows-only source test that verifies closing a project-check Job Object terminates a long-running child process; the test itself remains unexecuted here.
- [x] Verified all Rust Tauri commands are registered and every frontend `invoke` name resolves to a registered Rust handler.
- [x] Reviewed and documented that interactive shells and project test/build scripts run with current-user privileges and are not sandboxed.
- [x] Ran TypeScript/TSX syntax transpilation for 13 frontend files with zero diagnostics.
- [x] Ran a strict local TypeScript component-contract check for `TerminalWorkspace.tsx` using temporary type stubs; this is not a substitute for the real React/Tauri dependency types.
- [x] Parsed the stylesheet (547 CSS rules), three JSON configuration files and `Cargo.toml`; aligned package/Cargo/Tauri versions to `0.5.0` and confirmed pinned PTY/Windows API versions.
- [x] Confirmed 50 Rust command functions are registered and all 41 frontend invoke command names map to a registered handler.
- [x] Checked that no committed `.env` file or obvious live OpenAI API-key pattern is present; `.env.example` remains a placeholder template.
- [!] Native Rust compilation, `cargo test`, `cargo clippy`, frontend dependency installation/build and Windows runtime checks remain blocked by the current environment (no Cargo/Rust toolchain; npm registry connectivity unavailable during prior attempts).
- [ ] Windows-specific verification: ConPTY process creation, Job Object assignment/cleanup, `taskkill` emergency path, PowerShell/CMD behavior, resize, Unicode and child-process termination.
- [ ] Generate and commit `package-lock.json` and `src-tauri/Cargo.lock` after dependency resolution succeeds; then run clean reproducible installs and the production Tauri build.

## Previous milestone: 0.4.0 — Agent Runtime & Safe Tools

**Objective:** provide persistent task/step lifecycle, a Rust-owned tool registry, project-scoped file permissions, approval-required creation of new files and non-replaying recovery. This is an agent foundation, not yet an autonomous model-driven agent.

### 0.4-A. Database and task lifecycle

- [x] Add `0002_agent_runtime.sql` with project permission, task, step, tool execution and approval tables.
- [x] Constrain task, step, tool and approval statuses with SQLite CHECK constraints.
- [x] Add task creation scoped to an existing project; optional conversation IDs must belong to that project.
- [x] Add task list/detail queries with project name, step counts, pending approvals and execution history.
- [x] Add ordered plan steps with a maximum of 100 per task.
- [x] Implement pause, resume-to-ready, cancel and manual completion transitions.
- [x] Make Pause and Cancel conditional SQL transitions that refuse to change task state while a tool is running; this is serialized against the conditional tool claim.
- [x] Require at least one fully resolved plan and no pending/uncertain tools before manual completion.
- [x] Reject step edits for cancelled/completed/interrupted tasks.
- [ ] Run SQLx migration and Rust transition tests with `cargo test` on Windows.

Acceptance:
- No task can exist without a project.
- Step order is unique per task and positions are bounded.
- Task completion is refused while steps are unresolved or a tool action is pending/unknown.
- Pause/cancel state prevents a later approved action from starting.

### 0.4-B. Project-scoped safe workspace tools

- [x] Add per-project read/write permission records; both default to denied and write implies read.
- [x] Make permission revocation conditional on there being no active tool that currently depends on that permission.
- [x] Add a typed workspace tool catalog for directory listing, text read, text search and create-new-file.
- [x] Validate identifiers, JSON argument size, strict argument fields, text length and relative paths in Rust.
- [x] Use `cap-std` directory handles rooted at the registered project folder.
- [x] Reject absolute paths, parent traversal, backslash paths, drive prefixes and alternate data stream syntax.
- [x] Walk parent directories without following symlink components; skip symlink entries during search.
- [x] Block common credential paths/files from directory listing, content reads, search and new-file creation by default; allow `.env.example` as a documented exception.
- [x] Bound directory entries, file size, search depth, number of files, per-file bytes and result count.
- [x] Make create-file use create-new semantics; existing files are never overwritten.
- [x] Require pre-existing parent directories; report a possible partial file on write/flush failure instead of path-based cleanup that could race with a concurrent replacement.
- [ ] Add Windows-specific tests for junctions/reparse points, Unicode paths, ACL failures, long paths and removable drives.
- [ ] Verify that project-root identity remains stable when directories are renamed, replaced or remounted.
- [ ] Run `cargo clippy` and review the filesystem race model on Windows.

Acceptance:
- A project must have explicit read permission before a read tool can run.
- A project must have explicit write permission and a separate approval before a new file can be created.
- No tool can traverse outside the project root through a user-supplied path.
- The current tool catalog exposes no overwrite, edit, delete, shell or process tool.
- Sensitive-path filtering is treated as defense-in-depth, not as a complete secret scanner.

### 0.4-C. Approval and execution journal

- [x] Persist each tool proposal and its arguments before execution.
- [x] Persist an idempotency identifier and constrained execution status.
- [x] Create a separate approval record for create-file and bind it to one execution.
- [x] Show the exact stored arguments in the approval UI.
- [x] Require explicit approval before execution; approval decision and execution are separate backend commands.
- [x] Re-check project permission and parent task status immediately before claiming execution, including both conditions in the conditional SQL claim to close the preflight race.
- [x] Claim an execution with a conditional status update so it cannot be run twice.
- [x] Persist success/failure results and surface an already-claimed execution as non-repeatable.
- [x] Cancel pending/approved operations when their parent task is cancelled.
- [ ] Add race/concurrency tests for double approval, concurrent execute, pause/cancel during approval and permission revocation.
- [ ] Exercise the close-after-approval/before-claim recovery case with a real SQLite + Rust runtime.
- [ ] Review the SQLite journal contents and add optional redaction for potentially sensitive tool arguments before public release.

Acceptance:
- No tool runs merely because it was proposed.
- Approval is explicit, scoped to one execution and displays what is about to happen.
- A tool action cannot start after its parent task is paused/cancelled.
- Repeated execution requests cannot claim the same execution a second time.

### 0.4-D. Recovery and frontend integration

- [x] Add Tasks navigation and a task list/detail screen.
- [x] Add manual task creation, plan-step creation and step completion/skip controls.
- [x] Add pending approval review and execution journal display.
- [x] Add per-project read/create-file permission controls to Project cards.
- [x] Register all Agent Tauri commands in the invoke handler.
- [x] Remove the Tasks page refresh dependency loop.
- [x] Recover in-flight executions to `unknown`, approved-but-unclaimed actions to `cancelled`, running steps to `interrupted` and active tasks to `interrupted` on startup.
- [x] Display uncertain action outcomes and do not provide automatic retry/resume for interrupted tasks.
- [x] Keep Chat Plan/Agent/Goal modes disabled until the model-driven loop exists.
- [ ] Verify the UI on Windows with a real project folder and native dialogs.
- [ ] Add tests for approval detail rendering, accessibility, keyboard operation and theme states.

Acceptance:
- Tasks and approvals survive application restart.
- A recovered unknown tool is clearly identified and is never replayed automatically.
- The UI does not claim model-driven autonomous execution is active.
- All Tauri commands called by the frontend are registered by the native backend.

### 0.4-E. Validation and release boundary

- [x] Keep documentation consolidated in `README.md`, `plan.md`, `task.md` and the existing `SECURITY.md`/`CONTRIBUTING.md`.
- [x] Update package, Cargo and Tauri versions to `0.4.0`.
- [x] Add Rust unit tests for relative-path validation and sensitive-path filtering in source.
- [x] Transition a queued task to `ready` atomically when its first plan step is added.
- [x] Prevent a paused task from starting a new running step.
- [x] Cancel an approved-but-unclaimed tool if its permission or parent-task precondition is lost; pause the task for review.
- [x] Make Pause/Cancel and tool-claim preconditions atomic at the SQLite statement level so an in-flight tool cannot be hidden by a later task-state update.
- [x] Prevent read/write permission revocation while a running tool depends on that permission.
- [x] Refresh task and approval details after an approval/execution error so the UI does not retain stale state.
- [x] Validate migration SQL, schema constraints and lifecycle/permission SQL using SQLite-compatible checks.
- [x] Check frontend syntax and component contracts using local TypeScript tooling/stubs.
- [x] Confirm every Agent Tauri command is registered and every frontend invoke has a native handler.
- [x] Parse the stylesheet and validate package/Cargo/Tauri configuration versions.
- [ ] Run `npm install`, `npm run build`, `cargo fmt --check`, `cargo test` and `cargo clippy` with the pinned toolchains.
- [ ] Perform a full Windows Tauri run and verify the OS credential store, native path access, file approvals and task recovery.

**Not included in 0.4.0:** model-driven planning/tool calling, automatic agent loop, file overwrite/edit/delete, terminal/shell, Git, browser, MCP, plugins, computer control, automatic task resume or cross-provider fallback.

## Validation record for v0.4.0 work session — 2026-12-25

- [x] Confirmed the existing v0.3.0 project tree was continued; no parallel repository was created.
- [x] Aligned `package.json`, Cargo and Tauri bundle versions to `0.4.0`.
- [x] Confirmed all 14 Agent Tauri commands are registered in `generate_handler!`.
- [x] Matched all 32 frontend `invoke` command names to Rust command handlers.
- [x] Applied both SQLite migrations with foreign keys enabled and confirmed the expected 10 application tables.
- [x] Prepared 44 static SQL statements extracted from `agent.rs` using SQLite `EXPLAIN`.
- [x] Exercised SQLite invariants for default-deny permissions, write-implies-read, first-step `queued` → `ready`, conditional tool claim, duplicate claim rejection and permission revocation.
- [x] Exercised both serialized orderings for tool claim versus Pause: Pause-first blocks the claim; claim-first makes Pause fail while the tool is running. Cancel also refuses while a tool is running; Cancel-first likewise prevents the later execution claim.
- [x] Prepared and exercised the permission upsert condition: revoking read access during a read action and write access during a create-file action is rejected; unrelated permission changes remain possible.
- [x] Ran TypeScript/TSX syntax validation for 12 source files with zero diagnostics.
- [x] Ran a strict local TypeScript component-contract check using temporary declaration stubs with `noUnusedLocals` and `noUnusedParameters`. This is not a substitute for the actual React/Tauri package type definitions.
- [x] Parsed the project CSS and validated JSON/TOML configuration files.
- [x] Reviewed the capability-filesystem API and pinned `cap-std` 4.0.3; versions through 4.0.2 are affected by a critical symlink-following advisory.
- [!] Run `npm install` and the real `npm run build` — blocked because the environment cannot currently resolve the npm registry; dependencies are not installed.
- [!] Run `cargo fmt --check`, `cargo test` and `cargo clippy` — blocked because Cargo/Rust are not installed in this execution environment.
- [!] Run the Tauri app and execute filesystem, native-dialog, Credential Manager, junction/reparse-point and recovery tests on Windows — requires a Windows machine with the pinned toolchains.
- [ ] Add concurrent-runtime integration tests for Pause/Cancel/approval/permission changes around real tool execution; current checks validate the SQL transition ordering, not multi-threaded end-to-end behavior.

## Previous milestone: 0.3.0 — Persistence & Workspace

**Objective:** keep conversations and workspace metadata locally across restarts, associate conversations with projects, and create a safe foundation for later agent recovery without granting filesystem access to the model.

### 0.3-A. SQLite and migration foundation

- [x] Add SQLx 0.8.6 with SQLite, migrations, derive macros and Tokio runtime support.
- [x] Keep the Rust baseline at 1.92 and select SQLx 0.8.6 to avoid the higher MSRV of SQLx 0.9.x.
- [x] Initialize the database under Tauri's per-user application data directory.
- [x] Add `0001_initial.sql` with projects, conversations, messages, attachments and task checkpoint tables.
- [x] Enable SQLite foreign keys, WAL mode, normal synchronous mode and a bounded busy timeout.
- [x] Apply migrations lazily before the first storage command.
- [x] Expose database path and successful migration version to the Settings screen.
- [x] Bound message content, project instructions, IDs and checkpoint JSON.
- [~] Exercise the migration using SQLite-compatible validation; SQLx runtime migration test still requires `cargo test`.
- [ ] Run `cargo fmt --check`, `cargo clippy` and `cargo test` on Windows with the pinned toolchain.
- [ ] Test opening an existing database after a future schema migration and test recovery from a locked/corrupt database.

Acceptance:
- A fresh native app creates the database and applies migrations once.
- Foreign-key constraints prevent orphan messages and invalid project associations.
- Reopening the app uses the same per-user database.
- A database initialization error is visible and does not silently switch to volatile storage.

### 0.3-B. Conversation and message persistence

- [x] Create conversations locally, with an optional project association.
- [x] Persist user messages before sending an API request.
- [x] Persist the assistant placeholder and model identifier.
- [x] Save partial streaming content on a 450 ms throttled checkpoint; serialize writes per assistant message so a late streaming write cannot overwrite the final state.
- [x] Persist error and cancelled states while retaining partial output.
- [x] Restore the latest conversation on native app startup.
- [x] Load a selected conversation from the sidebar and restore its messages.
- [x] Detect a message left in `streaming` state after restart and mark it interrupted/error while keeping saved content.
- [x] Provide Rust commands for rename and delete conversation operations.
- [ ] Add rename and delete controls to the conversation UI with appropriate confirmation.
- [x] Add a project-selection action; New Chat creates a conversation in that selected project and the chat header shows its context.
- [ ] Add export/backup and retention controls only when a concrete user requirement is defined.
- [ ] Test rapid new-chat/navigation actions while a response is streaming.

Acceptance:
- A normal conversation survives closing and reopening the desktop app.
- The message order and partial response content are preserved.
- A stopped or interrupted response is never displayed as completed.
- No API key or raw credential is stored in conversation rows or message metadata.

### 0.3-C. Project and workspace foundation

- [x] Add a native folder picker using `rfd` without increasing the Tauri dialog plugin's MSRV requirement.
- [x] Canonicalize the selected directory in Rust and reject non-directory/missing paths.
- [x] Prevent registering the same canonical root path more than once.
- [x] Store project name, canonical path, optional notes and timestamps.
- [x] Add a project creation form and a list of registered projects.
- [x] Add a project selection action in the sidebar and Projects page.
- [x] Associate new chats with the currently selected project.
- [x] Restore the project association when opening a conversation.
- [x] Add a return-to-personal-workspace action.
- [x] Save project last-opened timestamp.
- [ ] Add project rename/edit/remove controls; removing a project must detach, not delete, its conversations and never delete its folder.
- [ ] Decide whether project notes should be included in model context; if enabled later, show the exact content sent to the provider.
- [ ] Test paths with Unicode, spaces, symlinks, removable drives and directories that disappear after registration.

Acceptance:
- A project is only a local reference to an existing folder.
- Creating/opening a project does not read or modify files.
- A conversation created in a project retains its association after restart.
- The user can leave project context and create a personal conversation.

### 0.3-D. Library file references

- [x] Add a native multi-file picker with a 50-file per-import limit.
- [x] Canonicalize selected file paths and record name, extension, size and best-effort MIME type.
- [x] List imported references in Library and remove a reference.
- [x] Ensure removing a Library row never deletes the original file.
- [x] State clearly in the UI that file contents are not copied, read, indexed or uploaded.
- [ ] Attach references to a conversation and build a bounded file-reading pipeline in a later milestone, behind explicit user/provider data-transfer rules.
- [ ] Surface missing/unavailable original files in Library.
- [ ] Add tests for large files, duplicate selection and paths on removable drives.

Acceptance:
- Library import stores metadata and a path only.
- No file content is sent to a provider in this milestone.
- Removing an item affects only the Library record.

### 0.3-E. Checkpoint storage primitives

- [x] Add a checkpoint table with task ID, optional conversation ID, status and JSON state.
- [x] Validate checkpoint JSON and cap it at 1 MiB.
- [x] Add save/load/delete Tauri commands.
- [ ] Integrate checkpoints with a real agent state machine and append-only tool execution journal in milestone 0.4.
- [ ] Add crash recovery rules that inspect real side effects before resuming.

Acceptance:
- Invalid JSON, unsupported statuses and oversized payloads are rejected.
- Checkpoint storage is not presented as an active agent/recovery feature until the agent runtime exists.

### 0.3-F. Frontend and documentation

- [x] Connect Projects, Library, Recents and Settings to SQLite-backed data.
- [x] Show current project context in the chat header.
- [x] Add Project Notes field with an explicit note that it is not yet included in model context.
- [x] Keep chat's plus action honest: it opens Library; selected file references are not attached to the current prompt yet.
- [x] Consolidate current feature status into `README.md`.
- [x] Update the technical persistence design and roadmap in `plan.md`.
- [x] Update this tracker with granular statuses and acceptance criteria.
- [x] Update `SECURITY.md` to reflect what local metadata is stored and what the app cannot yet do.
- [ ] Verify all UI flows on Windows, including keyboard-only navigation and light/dark mode.

## Validation record for v0.3.0 work session

- [x] Confirmed and continued the existing Xyloraq source tree rather than creating a parallel project.
- [x] Aligned `package.json`, Cargo package and Tauri bundle versions to `0.3.0`.
- [x] Added SQLx 0.8.6, SQLite migration and a lazily initialized database pool.
- [x] Added project, conversation, message, Library reference and checkpoint commands.
- [x] Connected persistence to the frontend chat, Recents, Projects, Library and Settings screens.
- [x] Added project-scoped conversation creation/opening and a return-to-personal-workspace action.
- [x] Added project notes with a clear notice that they are not yet sent to the AI.
- [x] Updated `README.md`, `plan.md`, `task.md` and `SECURITY.md`; no extra per-release documentation files were added.
- [x] Applied `0001_initial.sql` with SQLite 3.46 and exercised project/conversation/message/attachment/checkpoint inserts, preview query, unique/FK constraints, project detachment and message cascade behavior.
- [x] Ran TypeScript/TSX transpile syntax validation for 9 source files with zero diagnostics.
- [x] Ran a temporary-stub TypeScript component-contract check with `noUnusedLocals` and `noUnusedParameters`; this checks local component prop wiring but is not a substitute for real React/Tauri package type definitions.
- [x] Validated package/Tauri/Cargo JSON/TOML configuration and aligned all app versions to `0.3.0`.
- [!] Run `npm install` and `npm run build` — blocked because `registry.npmjs.org` returned DNS `EAI_AGAIN`; no frontend production build was produced.
- [!] Run `cargo fmt --check`, `cargo test` and `cargo clippy` — blocked because Cargo/Rust are not installed in this execution environment.
- [!] Run `npm run tauri:dev` on Windows and verify database path, migrations and restart restoration — requires the native build toolchain and a Windows test machine.
- [ ] Verify Windows folder/file dialogs and path canonicalization on Windows 10/11.
- [ ] Test a real conversation restart/recovery with an OpenAI account.

## Previous milestone record: 0.2.0 — Provider Foundation

- [x] Added the OS credential-store boundary and OpenAI Responses API adapter in source.
- [x] Added model catalog pagination, streaming, cancellation and provider error classification in source.
- [x] Connected Accounts and model selection UI.