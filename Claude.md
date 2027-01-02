# Claude — Xyloraq Project Handoff

> Handoff snapshot updated: 2027-01-02 (Asia/Ho_Chi_Minh). Re-check actual checkout and CI before changing code.

## 1. Start here — repository and correct baseline

- Repository: https://github.com/phamtranlinh211-jpg/Xyloraq
- **Active working branch:** `feature/p9-runtime-completion` (branched from `feature/agent-file-operations` @ `acd0b39669591ed3e5f01fd3b47804de782544d4`)
- PR #12 (`feature/agent-file-operations`) is not merged into `main`. Do not base work on old `main` (`688ea59f`).
- Key P9 modules added/updated:
  - `src-tauri/migrations/0022_p9_runtime_completion.sql` (`awaiting_approval` run status, retry metadata, plugin verification columns)
  - `src-tauri/migrations/0023_browser_cdp_approvals.sql` (single-use approval journal for isolated CDP browser actions)
  - `src-tauri/migrations/0024_plugin_runtime.sql` (`plugin_executions` audit journal for declarative plugin actions; schema v24)
  - `src-tauri/src/automation.rs` (30s background scheduler, real plan+run dispatch with cost-pricing lookup, conditional evaluator with 4 safe predicates + 60s cooldown, one-time completion sync, retry backoff, SHA-256-verified project-scoped `build_project_memory_context`)
  - `src-tauri/src/remote_mcp.rs` & `src-tauri/src/mcp.rs` (unified local+remote MCP Agent gateway, single-use server-side `approval_id` replacing boolean `approved: bool`)
  - `src-tauri/src/browser_runtime.rs` & `src-tauri/src/agent.rs` (pure-Rust loopback WebSocket CDP runtime with fragmented frame reassembly, isolated Edge/Chrome profiles, denied downloads, DOM/console/network inspection, PNG screenshots, approval-gated `click`/`fill`/`submit`/`eval_js`, and Agent tool-calling via `browser_agent_tool_catalog()`: `browser.navigate`, `browser.inspect`, `browser.screenshot`, `browser.action`)
  - `src-tauri/src/plugins.rs` (SHA-256 mismatch revocation, anti-escalation capability reset, fail-closed `require_plugin_capability`, and declarative capability-scoped action runtime `execute_plugin_declarative_action` / `list_plugin_executions`)
  - `src/lib/agentBudgets.ts` (single shared source of truth for Agent budgets across Chat, Tasks, and Automation)
- Honest current limits: Arbitrary native plugin code execution is intentionally **not implemented** (plugins run only bounded declarative actions with audit logs). Native Windows QEMU WHPX / Sandbox / NSIS+MSI acceptance remains pending on an elevated Windows host with QEMU/WHPX/Sandbox/MSVC.

Before editing, run:
```powershell
git status --short --branch
git branch --show-current
git log -5 --oneline --decorate
```
Confirm the checkout is `feature/agent-file-operations` and inspect any uncommitted changes. Do not reset, clean, force-push, or overwrite user work. Do not assume this handoff SHA is still the newest commit after download.

## 2. What Xyloraq is

Xyloraq is a Windows-first, local-first AI desktop workspace inspired by the Codex desktop experience. The intended product is **one continuous Chat Agent workspace**, not a collection of separate Terminal and Computer Control destinations.

The user describes an outcome in Chat. Xyloraq routes normal questions to a conversational response and work requests to a persistent Agent task. Plans, tool calls, approvals, file changes, terminal output, computer observations, progress and verified results should appear in the same conversation timeline.

Primary goals:
- Modern, polished, Codex-like chat UX with clear hierarchy, smooth transitions and responsive interaction.
- Multi-provider AI, with provider-specific adapters behind a common Rust interface.
- Persistent Agent work that can plan, use tools, inspect results and continue after approvals/restarts.
- Safe file operations and project-scoped permissions.
- Sandboxed developer commands and a separate virtual desktop for AI computer use.
- Git worktrees and parallel agents without uncontrolled file collisions.
- A packaged Windows app; the end user should not need Rust installed just to run the packaged app.

## 3. Owner requirements — preserve these

1. Target Windows 10/11 first. Do not spend time on macOS/Linux parity unless specifically requested.
2. Chat is the user-facing work surface. **Do not add separate sidebar destinations for Terminal or Computer Control.** Keep their runtimes and controls integrated into Chat: tool timeline, expandable terminal/process tabs, screen viewer, approvals and results.
3. The AI mouse/desktop must be independent of the user's real physical mouse and keyboard. AI actions must not move/click/type into the user's interactive host desktop. Use the isolated QEMU guest path only. No silent host fallback.
4. Preserve the user's ability to use the real Windows desktop normally while the AI is working in its guest VM.
5. Keep the interface visually close to a high-quality Codex-style workspace: cohesive layout, restrained surfaces, strong contrast, polished spacing, clear activity states and fluid transitions. Avoid clutter, tiny low-contrast text, overlapping panels and decorative motion that harms usability.
6. Respect reduced-motion and accessibility. Animation must not block input or make the app feel slow.
7. Long-running goals should not be artificially cut off at a small fixed number of turns. Use durable checkpoints, configurable action/time/token/cost budgets, visible progress, cancellation and safe resume. Never claim unlimited execution; make real limits visible.
8. User prefers implementation to progress in coherent slices and consolidated testing near the end, rather than repeatedly rerunning the entire test suite after every tiny edit. However, the known red CI below is a real blocker: diagnose and repair it before treating the branch as healthy.
9. Do not revisit completed phases just to redo them. Reopen earlier work only for a concrete regression, security issue, dependency or acceptance blocker.
10. Explain meaningful changes in plain Vietnamese when reporting back to the owner. Avoid requiring the owner to perform technical steps unless necessary.

## 4. Current source status

The current `task.md` on the inspected branch records P0–P6 as **DONE at source-implementation level**. This is not the same as runtime acceptance.

| Phase | Scope | Recorded source status |
|---|---|---|
| P0 | Unified Chat execution + continuous Agent lifecycle | Done |
| P1 | File Workspace, folder grants/revocation, verified file operations | Done |
| P2 | Agent harness, typed/native tool calling, parallel reads, budgets and recovery | Done |
| P3 | Windows Sandbox developer-command isolation | Done |
| P4 | Isolated Computer Use using QEMU guest | Done |
| P5 | Developer Workspace: task worktrees, files, Git review, integrated terminal | Done |
| P6 | Multi-Agent: parent/child graph, dependencies, parallel scheduler and shared budgets | Done |
| P7 | Integrated browser, remote MCP, Skills/plugins ecosystem | Not complete |
| P8 | Background/resumable Agent tasks, schedules and automation | Not complete |
| Final | Consolidated Windows acceptance and release readiness | Not complete |

### P0 — unified Chat and continuous Agent
- Ordinary Chat and executable work should be routed from the same Chat composer.
- Agent tasks, tool executions, approval decisions and progress are durable and associated with the conversation.
- The Agent should continue after an approved tool action without requiring a manual Continue after every step.
- Stop, cancellation, recovery and uncertain side-effect handling must remain consistent.

### P1 — file workspace
- Folder scopes are explicit and revocable; selecting a folder as context is not itself a permission grant.
- Read-only is the safe default. Write access is separately enabled; mutating operations still require approval.
- File create/read/update/move/delete-to-recovery/restore/list operations are scope-bound and verify destinations/results.
- Never widen a scope silently or fall back to a project root after revocation.

### P2 — Agent harness
- Typed tool calls/results and persistent run events.
- Provider-aware native tool calling with guarded structured-output fallback.
- Independent read-only calls may run concurrently; state-changing operations remain ordered and approval-gated.
- Configurable action, wall-clock, token and cost budgets. Usage and cost accounting are persisted.
- Unknown/interrupted side effects must not be automatically replayed.
- The latest branch includes shared parent/child budget pricing work and a recent change requiring review/confirmation before AI-delegated child task creation.

### P3 — Windows Sandbox
- Developer shell/process work runs in a disposable Windows Sandbox guest.
- Workspace and per-run result bridge are the only intended writable host mappings; host tool folders are read-only.
- Networking and host-device redirection are disabled by the current design.
- Process/output/time bounds and cancellation are required.
- Missing Windows Sandbox support must fail closed, not silently execute on the host.

### P4 — isolated AI desktop / AI Mouse
- `src-tauri/src/qemu_desktop.rs` is the QEMU-backed isolated desktop transport. It documents that pointer events travel over QMP and frames are captured from the guest framebuffer.
- The guest uses QEMU/QMP, WHPX, QCOW2, and optional guest-agent readiness/managed file-transfer mechanisms.
- Guest persistence is an explicit opt-in; snapshot/discard remains the safe default.
- Guest-only capture/input and stale-observation protection are required.
- Host pointer, host keyboard and host clipboard must remain independent. Guest files may cross the boundary only through explicit bounded transfer.
- The legacy `src-tauri/src/computer.rs` path deliberately fails closed: `ensure_isolated_input_ready` rejects dispatch because the legacy path would otherwise use Windows `SendInput` on the user's interactive desktop. **Do not remove or bypass this guard.**
- `mouse_runtime.rs` is a bounded execution scheduler; it is not proof of desktop isolation.
- Keep the AI desktop viewer and AI pointer overlay inside the Chat task experience. Do not wire Agent actions to the host desktop or revive a host-input path to make a demo appear functional.

### P5 — Developer Workspace
- Each writing Agent/task uses its own managed Git worktree, with validated repository/task identity and a dedicated permission scope.
- File explorer/editor/preview, diffs, merge review and artifact summaries should be available in the same Chat workflow.
- Terminal sessions are task-owned and run through the Windows Sandbox runtime. Chat supports process tabs, separate stdin/output and Stop.
- Parallel tasks must not write to the same working tree by default.
- The user asked for Terminal to be integrated into Chat, not a separate Terminal page. Preserve the backend/runtime; do not delete it while simplifying navigation.

### P6 — Multi-Agent
- Durable parent/child task graph, up to 8 direct children, dependency edges and cycle prevention.
- Child tasks receive their own isolated worktrees/scopes; they do not inherit the parent's write grant.
- Dependency-wave scheduler starts eligible children in parallel after prerequisites complete.
- Shared token/cost budget reservations cover planning, child decisions and synthesis; settlement must fail closed.
- Parent cancellation propagates safely; child outcomes are treated as untrusted evidence.
- Merge is reviewable and stale-safe; parent synthesis is persisted.
- User confirmation is required before the AI-delegated task drafts are created/executed.

## 5. Architecture and important files

Stack:
- Desktop shell: Tauri 2.
- Native/security/runtime layer: Rust.
- UI: React + TypeScript + Vite.
- Persistence: SQLite + SQLx migrations.
- Provider transport: Reqwest/Tokio and provider-specific adapters.
- Windows-specific isolation: Windows Sandbox for developer commands; QEMU/WHPX guest for AI desktop input.

Important paths:
- `src/App.tsx` — app shell, navigation and state composition.
- `src/components/ChatWorkspace.tsx` — Chat composer, conversation and Agent activity surface.
- `src/components/AgentChatPanel.tsx` — Agent task UI, tool timeline, approvals, terminal/process activity and isolated VM/viewer integration.
- `src/components/AppPageContent.tsx` — page routing/content composition.
- `src/components/Sidebar.tsx` — navigation.
- `src/components/TerminalWorkspace.tsx` — terminal UI/runtime integration; inspect before changing, preserve useful functionality.
- `src/components/ComputerControlPanel.tsx` — legacy standalone Computer Control UI source. The current page union/navigation does not list Terminal or Computer Control as separate destinations. Do not reintroduce them as sidebar pages; inspect usages before removing or refactoring this legacy component.
- `src/styles/tokens-base.css`, `index.css`, `feature-styles.css`, `shell-components.css`, `motion-accessibility.css` — design tokens, shared styles and motion.
- `src-tauri/src/lib.rs` — Tauri command registration and native lifecycle.
- `src-tauri/src/agent.rs` — Agent orchestration, task/tool execution and approval lifecycle.
- `src-tauri/src/workspace.rs` — scoped filesystem operations.
- `src-tauri/src/sandbox.rs` — Windows Sandbox runtime.
- `src-tauri/src/terminal.rs` — terminal/session runtime.
- `src-tauri/src/git_workspace.rs` — task-owned Git worktrees.
- `src-tauri/src/qemu_desktop.rs` — isolated QEMU desktop transport.
- `src-tauri/src/computer.rs` — legacy host computer-control path; intentionally fail-closed for input.
- `src-tauri/src/mouse_runtime.rs` — bounded native input scheduling lane; not an isolation provider.
- `src-tauri/src/multi_agent.rs` — parent/child task graph.
- `src-tauri/src/providers/` — provider adapters/types.
- `src-tauri/migrations/` — ordered SQLite migrations; current branch includes migrations through `0019_shared_budget_model_pricing.sql`.
- `scripts/check-ui-consistency.mjs` — source/contract checks; do not weaken to get CI green.
- `tests/components/`, `tests/e2e/`, `tests/agent-evaluation-cases.json` — tests and evaluation fixtures.

Source of truth:
1. `plan.md` — current product direction and architecture.
2. `task.md` — compact active roadmap/status.
3. `ketluan.md` — detailed technical review and implementation findings.
4. `SECURITY.md` — security boundaries and reporting.
5. `README.md` — user-facing setup/capability documentation (may lag the newer roadmap; update it when appropriate).

Do not create a new document for every small milestone. Keep these root docs coherent and update `plan.md` / `task.md` when phase scope or status changes.

## 6. Current CI status — do not ignore

At the inspected HEAD `54058a03`:
- Quality checks run `53153556950`: failed in the frontend job at step **Run npm run test:ui-consistency**.
  https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/53153556950
- Windows build run `53153556943`: failed at step **Test UI/source consistency rules**.
  https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/53153556943

The failure is localized by the workflow summary to the UI/source-consistency test step; the summary alone does not provide the assertion text. Open the actual job log and identify the first failing assertion before changing anything. Likely recent changes include P6 child-delegation confirmation, shared budget model pricing and adjacent fixtures, but do not guess that one of these is the cause.

Required response:
1. Reproduce/inspect the exact failing assertion.
2. Decide whether production source or a synthetic test fixture is wrong.
3. Fix the underlying behavior/fixture; preserve negative security/accessibility fixtures.
4. Run the relevant checker and its self-test, then confirm Quality and Windows build on the resulting commit.
5. Do not claim CI passed until GitHub reports success.

Do not treat old successful `main` runs from 30/12 as evidence that the newer feature branch passes.

## 7. Next work — recommended order

### First: stabilize current branch
- Fix the known `test:ui-consistency` failure without relaxing the checker.
- Review the last P6 commits, especially child-delegation confirmation and root/shared budget pricing/backfill.
- Check migration 0019, migration ordering, pricing persistence, reservation/settlement and restart/recovery behavior for consistency.
- Confirm the branch remains based on the intended P0–P6 source and no unmerged AI Mouse/UI work is accidentally omitted. Do not blindly merge other branches; compare diffs first.

### P7: browser and extensibility
- Add the integrated browser experience to Chat/Agent timeline, with navigation, screenshot/DOM/accessibility context and an explicit action broker.
- Add remote/Streamable HTTP MCP only with explicit origin/transport identity, credential handling, trust and per-tool approval.
- Improve Skills/plugin lifecycle, references/assets, provenance/hash checking, revocation and bounded loading.
- Treat browser content, MCP metadata/results and Skill instructions as untrusted data. They cannot grant themselves permissions.
- Keep browser, MCP and Skills actions in the same task/timeline and persistent execution journal.

### P8: long-running work and automation
- Durable background Agent workers, pause/resume/cancel and restart recovery.
- User-visible progress, current step, elapsed time and budget consumption.
- Scheduled/conditional runs, notifications and a review/approval inbox.
- Preserve explicit task scopes and budgets; background execution must never silently expand permissions.
- Ensure a goal can run for a substantial duration when budget/configuration permits, rather than relying on a tiny fixed turn cap. Provide checkpointing and safe continuation, not an unbounded loop.

### Final: consolidated Windows acceptance
Run only after implementation is complete:
- Windows 10/11 clean install, upgrade, uninstall and recovery.
- Chat auto-routing, long-running Agent, approval continuation, Stop and restart recovery.
- File scope/revocation, traversal/reparse-point defenses, mutation verification and recovery.
- Windows Sandbox isolation, child-process cleanup, resource/network policy and cancellation.
- QEMU guest boot/readiness, screen capture, input, persistence/discard, transfer boundaries, crash recovery, and proof that host mouse/keyboard remain usable and unchanged.
- Git worktree isolation, diff/review/merge and parallel Agent behavior.
- Integrated terminal process tabs, input/output/Stop and Chat timeline restoration.
- Browser/MCP/Skills/plugin trust and revocation.
- Accessibility, keyboard/focus, reduced motion, DPI/scaling, multi-monitor, layout clipping and performance.
- NSIS/MSI install, updater/signing, SBOM/checksums/provenance and clean-VM update recovery.

Keep status categories separate: **source implemented**, **automated CI passed**, **native Windows acceptance passed**, and **release-ready**. Never promote one category into another without evidence.

## 8. Developer workflow and commands

The repo pins `npm@10.9.2` and declares Node `>=22.12.0`. Use the committed lockfiles. Rust toolchain is pinned by `rust-toolchain.toml`.

From PowerShell at repository root:
```powershell
npm ci
npm run check:ui-consistency
npm run test:ui-consistency
npm run verify:v1-source
npm run test:v1-source
npm run tauri:dev
```

For the final native package:
```powershell
npm run tauri:build
```

Use the repository's documented CI scripts and locked dependency workflow. Do not regenerate lockfiles casually or upgrade dependencies as part of unrelated feature work. Browser-only Vite preview is not proof of native Tauri, Credential Manager, SQLite, Windows Sandbox, QEMU or input behavior.

## 9. Security rules — non-negotiable

- Rust is the authority for credentials, persistence, permissions, filesystem operations, process/VM lifecycle and OS execution. React must not execute OS commands directly.
- Provider API keys belong in the OS credential store. Never log, commit or expose secrets.
- Model output is untrusted proposal data, never authorization.
- Folder/project scope, terminal permission, network permission, MCP permission and computer permission are distinct.
- Require explicit approval for state-changing or elevated operations.
- Fail closed on missing isolation, stale observations, revoked scope, invalid paths, ambiguous identity or uncertain side effects.
- Never automatically retry an operation whose side effects are unknown.
- Never use host `SendInput` or host-window input as a fallback for AI Mouse.
- Never weaken CSP, path validation, approval rules, budget settlement, source guards or negative fixtures just to get a green check.
- Never silently overwrite user files, dirty worktrees, existing VM disks, backups or artifacts.
- Treat external pages, tool schemas, Skills, MCP outputs and project content as untrusted.

## 10. What to report to the owner

After a coherent implementation slice, summarize in Vietnamese:
- What changed and why.
- Exact files/modules changed.
- What is now source-implemented versus still pending.
- CI/build result with links or commit SHA.
- Any Windows-only acceptance still needed.
- The next concrete milestone.

Do not say “done”, “works”, “safe” or “ready to release” based only on code presence. Be explicit about evidence and limitations.
