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
4. `a197aab` — `docs(p9.7): update task, plan, README, Claude handoff, and ANTIGRAVITY_REPORT`
5. `e0369f0` / `7e6c97d` — CI workflow trigger on `feature/p9-runtime-completion` + `cargo fmt`
6. `def03e7` — `feat(p9): resolve automation pricing, verify memory hashes, add run history and remote MCP loopback test`
7. `c95b24b` — `feat(p9.1,p9.4,p9.5): conditional automation evaluator, isolated CDP browser runtime, and plugin capability gate`
8. Schema v24 commit (this commit) — `feat(p9.4,p9.5): wire CDP browser tools into Agent and add declarative plugin runtime`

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

## 5. Additional Completion Batch (P9.1 Conditional, P9.4 Isolated CDP Browser, P9.5 Capability Gate)

- **P9.1 Conditional Automation Evaluator (`src-tauri/src/automation.rs`, `src/components/AutomationInboxPanel.tsx`):**
  - Implemented 4 validated predicates evaluated on the 30s background scheduler with a 60s cooldown: `file_exists:<rel-path>` (canonicalized path check, no traversal/drive letters), `pending_approvals>=<N>`, `task_failed:<N>`, and `memory_key_exists:<key>` (SHA-256 verified).
  - Re-enabled `Conditional (evaluated every 30s)` in `AutomationInboxPanel.tsx`. Added SQLite unit/integration tests covering false → true → cooldown skip.
- **P9.4 Isolated CDP Browser Runtime (`src-tauri/src/browser_runtime.rs`, `src-tauri/migrations/0023_browser_cdp_approvals.sql`, `src-tauri/src/storage/mod.rs`, `src-tauri/src/lib.rs`, `src/lib/tauriCommands.ts`, `src/components/ChatBrowserSection.tsx`):**
  - Pure-Rust loopback-only WebSocket CDP client (zero new Cargo crates, keeps `--locked` intact) with RFC 6455 fragmented text frame reassembly.
  - Launches installed Microsoft Edge or Google Chrome with an isolated temp profile (or optional user-consented persistent sign-in profile), denies downloads (`Browser.setDownloadBehavior: deny`), exposes DOM/element/console/network inspection and PNG screenshots, and requires single-use server-side `approval_id` rows in `browser_action_approvals` matching exact `(session_id, action_kind, selector, value)` for `click`, `fill`, `submit`, and `eval_js`.
  - **Real headless Microsoft Edge E2E smoke test:** Verified `title: "Xyloraq CDP Test"`, form submit `"Submitted: XyloraqUser"`, click/fetch `"Ping: true"`, PNG screenshot `11,636` bytes base64, console logs (`cdp-page-loaded`, `form-submitted:XyloraqUser`), and network events (`200 /`, `200 /api/ping`).
- **P9.5 Fail-Closed Plugin Capability Gate (`src-tauri/src/plugins.rs`):**
  - Added `require_plugin_capability` checking `trusted`, `enabled`, exact SHA-256 hash match (revoking trust on mismatch), and explicit capability membership. No arbitrary native code execution.

### Prior CI Verified Green on `c95b24b`
- **`Quality checks`** (`53250750013`) → **SUCCESS**
- **`Windows build`** (`53250750085`) → **SUCCESS**

## 6. Final P9.4 & P9.5 Completion Batch (Agent CDP Tool-Calling + Declarative Plugin Runtime, Schema v24)

- **P9.4 Agent CDP Browser Tool Integration (`src-tauri/src/browser_runtime.rs`, `src-tauri/src/agent.rs`):**
  - Added `agent_start_or_navigate`, `agent_inspect`, `agent_screenshot`, and `agent_run_action` on `BrowserRuntimeState`.
  - Exposed `browser_agent_tool_catalog()` (`browser.navigate`, `browser.inspect`, `browser.screenshot`, `browser.action` — all `requiresApproval: true`) inside `generate_agent_tool_proposal_inner`, placed outside `computer_agent_tool_catalog()` / `workspace_tool_catalog_for_permissions()` checker slices so existing Computer Control and Tool Calling contracts stay strict and unmodified.
  - Failed `browser.action` calls are recorded as `unknown` to prevent unsafe automatic replay.
- **P9.5 Capability-Scoped Declarative Plugin Runtime (`src-tauri/migrations/0024_plugin_runtime.sql`, `src-tauri/src/storage/mod.rs`, `src-tauri/src/plugins.rs`, `src-tauri/src/lib.rs`, `src/lib/tauriCommands.ts`, `src/components/RemoteExtensionsSection.tsx`):**
  - Added `plugin_executions` audit journal (schema v24) and Tauri commands `execute_plugin_declarative_action` and `list_plugin_executions` supporting only safe declarative actions (`read_workspace_file`, `fetch_browser_snapshot`, `list_skill_assets`).
  - Added SQLite unit test `declarative_plugin_runtime_enforces_capabilities_and_audits`.
  - Added inline "Run action" runner and per-plugin execution audit history in `RemoteExtensionsSection.tsx`.
  - Arbitrary native plugin code execution remains intentionally disabled.
- **Local Verification (Schema v24 batch):**
  - `cargo +stable fmt --manifest-path src-tauri/Cargo.toml -- --check` → **PASS**
  - `npm run build` → **PASS**
  - `npm run test:components` (`60/60`) → **PASS**
  - `check:agent-computer-integration` / `test:agent-computer-integration` (28 unsafe fixtures rejected), `check:agent-tool-calling` / `test:agent-tool-calling` (44 unsafe fixtures rejected), `check:agent-evaluations`, `check:skill-reference-runtime`, `check:lockfiles`, `check:p7-ecosystem` / `test:p7-ecosystem` (8 rejected), `check:p8-automation` / `test:p8-automation` (5 rejected), `check:tool-gateway` / `test:tool-gateway` (22 rejected), `check:ui-consistency` / `test:ui-consistency` (317 rejected) → **ALL PASS**.

## 7. Local Host Blockers & Remaining Honest Future Work

### Local Windows Host Capabilities Checked
- `Microsoft Edge` & `Google Chrome` → **INSTALLED** (used for real CDP smoke test).
- `MSVC Build Tools (link.exe)` → **NOT installed** (Rust compile/test/clippy/NSIS/MSI run on GitHub Actions CI).
- `QEMU (qemu-system-x86_64.exe)` → **NOT installed**.
- `Windows Sandbox` → **NOT installed/enabled** (shell is also non-elevated: `ADMIN = False`).

### Remaining Future Work
1. **P9.5 Arbitrary/Sandboxed Plugin Code Runtime (intentionally out of scope):** Safe isolated sandbox if third-party executable plugin code is ever desired (only declarative capability-scoped actions + audit journal are supported).
2. **P9.7 Native Windows Host Acceptance:** Clean-VM NSIS/MSI install/upgrade/uninstall, Windows Sandbox isolation, real QEMU WHPX guest screenshot/click/scroll/type/keypress with verified Windows host mouse/keyboard independence, and long-running soak/crash/restart tests on an elevated Windows machine with QEMU/WHPX/Sandbox/MSVC.
