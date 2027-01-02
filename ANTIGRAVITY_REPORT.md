# ANTIGRAVITY_REPORT — Xyloraq P9 Runtime Completion

- **Repository:** `phamtranlinh211-jpg/Xyloraq`
- **Base branch / commit:** `feature/agent-file-operations` @ `acd0b39669591ed3e5f01fd3b47804de782544d4`
- **Working branch:** `feature/p9-runtime-completion`
- **Date:** 2027-01-02 (Asia/Ho_Chi_Minh)
- **PR #12:** Untouched / NOT merged into `main`.

---

## 1. P9.0 Audit — Runtime Acceptance Matrix (Baseline `acd0b39`)

| Area | Baseline Reality | Gap Found | Action Taken |
|---|---|---|---|
| **P0–P6 Core** | Source complete, CI green (`Quality checks` + `Windows build` passed on `acd0b39`). | Do not reopen. | Preserved intact. |
| **P9.1 Automation** | Metadata + manual `trigger_due_automations` only. | No background scheduler; never launched `agent_run`; `once` marked `completed` when queued; no `awaiting_approval` status; no retry backoff; unimplemented `conditional` shown as usable. | **Implemented (source + SQLite tests)** in `0022_p9_runtime_completion.sql`, `automation.rs`, `agent.rs`, `lib.rs`, `AutomationInboxPanel.tsx`. |
| **P9.2 Task Memory** | CRUD only (`agent_task_memory`). | Never injected into `agent.rs` prompts. | **Implemented (source + SQLite isolation test)**: bounded 3 KiB relevance-ranked untrusted context wired into `generate_agent_plan` & `generate_agent_tool_proposal_inner`. |
| **P9.3 Remote MCP** | Isolated in `remote_mcp.rs`. | Not in `mcp.rs` Agent tool catalog/validation/execution; used raw boolean `approved: bool`. | **Implemented (source + single-use approval test)**: unified into `mcp.rs` with paired atomic claim transactions; replaced `approved: bool` with single-use `approval_id`. |
| **P9.4 Browser** | Read-only HTTP snapshot (`browser.rs`). | No JS/DOM automation/CDP profile/screenshots/console/network. | **Honest boundary implemented** via `browser_runtime.rs` (`browser_get_capabilities`) + UI badge. Full CDP automation **NOT IMPLEMENTED**. |
| **P9.5 Plugins & Skills** | Asset scanner + SHA-256 registry (`plugins.rs`). | No hash-mismatch revocation command or capability-escalation trust reset; runtime vs registry blurred. | **Hardened (source + SQLite test)**: `verify_plugin_manifest_hash`, `update_plugin_capabilities` + clear UI separation. Native sandbox runtime **NOT IMPLEMENTED**. |
| **P9.6 Agent UX & Budgets** | Contradictory (`MAX_AGENT_ACTIONS_PER_RUN = 5` UI vs `10,000` passed to backend). | Two different defaults, unclear Host vs QEMU boundary. | **Unified** via `src/lib/agentBudgets.ts` (`50` actions / `30m` / `200,000` tokens / `0` cost cap default), updated `AgentChatPanel.tsx`, `AgentTasksPage.tsx`, `AutomationInboxPanel.tsx`, clarified Host read-only vs QEMU guest. |

---

## 2. Commits on `feature/p9-runtime-completion`

1. `2b8f328` — `feat(p9.1,p9.2): add background automation scheduler and wire project-scoped task memory`
2. `a1ef78b` — `feat(p9.3): unify remote MCP into Agent tool gateway with single-use approval IDs`
3. `d11dfee` — `feat(p9.4-p9.6): honest browser capabilities, plugin hash/escalation guards, and unified agent budgets`
4. Documentation commit (this commit) — `docs(p9.7): update task, plan, README, Claude handoff, and ANTIGRAVITY_REPORT`

*(Note: `acd0b39` on `feature/agent-file-operations` already contained the UI polish, Agent panel CSS, layout clipping fix, tooltip fix, regex fix, and smooth button animations.)*

---

## 3. Files Changed

- **Migrations:** `src-tauri/migrations/0022_p9_runtime_completion.sql`
- **Rust Backend:** `src-tauri/src/storage/mod.rs`, `src-tauri/src/automation.rs`, `src-tauri/src/agent.rs`, `src-tauri/src/lib.rs`, `src-tauri/src/remote_mcp.rs`, `src-tauri/src/mcp.rs`, `src-tauri/src/browser_runtime.rs`, `src-tauri/src/plugins.rs`
- **Frontend:** `src/lib/agentBudgets.ts`, `src/lib/tauriCommands.ts`, `src/components/AutomationInboxPanel.tsx`, `src/components/ChatBrowserSection.tsx`, `src/components/RemoteExtensionsSection.tsx`, `src/components/AgentChatPanel.tsx`, `src/components/AgentTasksPage.tsx`
- **Checks / Tests:** `scripts/check-p7-ecosystem.mjs`, `scripts/check-agent-tool-calling.mjs`, `tests/components/ui-components.test.mjs`
- **Docs:** `task.md`, `plan.md`, `README.md`, `Claude.md`, `ANTIGRAVITY_REPORT.md`

---

## 4. Verification Results

### Local Frontend & Security Checks
- `npm ci` → **PASS**
- `npm run build` (`tsc -p tsconfig.json && vite build`) → **PASS** (`2.88s`, zero TypeScript errors)
- `npm run test:components` → **PASS**
- All 25 source/security/self-test scripts passed:
  - `check:ui-consistency` / `test:ui-consistency`
  - `check:p7-ecosystem` / `test:p7-ecosystem` (8/8 unsafe fixtures rejected)
  - `check:p8-automation` / `test:p8-automation` (5/5 unsafe fixtures rejected)
  - `check:agent-tool-calling` / `test:agent-tool-calling`
  - `check:tool-gateway` / `test:tool-gateway` (22/22 unsafe fixtures rejected)
  - `check:computer-security`, `check:agent-computer-integration`, `check:conversation-management`, `check:qemu-isolation`, `check:security-config`, `check:diagnostics-logging`, `check:provider-credential-flow`, `check:skill-runtime`, `check:skill-reference-runtime`, `check:agent-planner`, `check:agent-evaluations`, `check:updater-wiring`, `check:lockfiles`, `check:windows-installer`, `verify:v1-source`

### GitHub Actions CI (Verified Green on `7e6c97d`)
- **`Quality checks`** (`53217142446`) → **SUCCESS**
- **`Windows build`** (`53217142465`) → **SUCCESS** — all steps passed including `cargo fmt --check`, `cargo test --locked --all-targets`, `cargo clippy --locked --all-targets`, frontend type-check & build, NSIS & MSI Windows installer packaging, SPDX SBOM generation, and provenance attestations.

### Additional Hardening Added After `7e6c97d`
- **P9.1 Automation (`automation.rs`, `AutomationInboxPanel.tsx`, `tauriCommands.ts`):**
  - Resolves model `prompt_price`/`completion_price` via `providers::fetch_account_models` when `max_cost_microusd > 0` (failing closed if unavailable).
  - Exposes `attemptCount` and `nextRetryAt` in `AutomationRunRecord` and adds a collapsible per-automation **History** audit log panel in `AutomationInboxPanel.tsx`.
- **P9.2 Task Memory (`automation.rs`):**
  - Verifies `sha256_hex(summary_text) == content_hash` before injecting any memory entry into Agent prompts, skipping tampered/corrupted rows (covered by SQLite test).
- **P9.3 Remote MCP (`remote_mcp.rs`):**
  - Added `full_remote_mcp_loopback_lifecycle_and_journal` integration test exercising a live loopback HTTP JSON-RPC server (`initialize` → `tools/list` → single-use approval → `tools/call` → journal `succeeded` → replay rejected).
- **P9.5 Plugins UI (`RemoteExtensionsSection.tsx`):**
  - Replaced native `window.prompt` with an inline SHA-256 verification input and added per-plugin capability toggle checkboxes wired to `update_plugin_capabilities`.

---

## 5. Local Environment Blockers & Remaining Real Work

### Local Tool Blocker
- **MSVC C++ Build Tools (`link.exe`) is NOT installed** on this Windows host, so `cargo fmt`, `cargo clippy`, `cargo test --locked --all-targets`, and `tauri build` cannot link locally. **Must be verified via GitHub Actions CI (`Quality checks` + `Windows build`) after pushing `feature/p9-runtime-completion`.**

### Features Honestly Left Incomplete (Future Work)
1. **P9.4 Interactive Browser Automation:** Isolated Chromium/Edge CDP runtime (JS execution, click/fill/submit, screenshots, console/network inspection, login profile, approval-gated mutations).
2. **P9.1 Conditional Automation Evaluator:** Event/condition DSL evaluator (option is disabled in UI until implemented).
3. **P9.5 Sandboxed Plugin Code Runtime:** Safe isolated execution runtime for plugin code (registry + hash/capability checks only today).
4. **P9.7 Native Windows Acceptance:** Clean-VM NSIS/MSI install/upgrade/uninstall, Windows Sandbox isolation, real QEMU WHPX guest screenshot/click/scroll/type/keypress with verified Windows host mouse/keyboard independence, live remote MCP server E2E, and long-running soak/crash/restart tests.
