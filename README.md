# Xyloraq

**Xyloraq** is a Windows-first AI desktop workspace built with Tauri 2, Rust, React and TypeScript. It combines a Codex-like chat workspace with multiple AI providers, local projects, an approval-controlled agent foundation and a user-operated developer terminal.

> **Current source version: 1.0.0 — Stable Release Candidate source snapshot, not a public Stable Release.** On 2026-12-29, the latest main commit at validation time passed Quality checks #1069, Format Rust sources #937 and Windows build #1081. The Windows job built both NSIS and MSI installers, generated an SPDX 2.3 SBOM, finalized SHA-256 checksums, created GitHub/Sigstore build-provenance attestations for the installer bundle and SBOM attestations for each installer, then uploaded artifact [Xyloraq-v1.0.0-Windows-Installers](https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/52517665888/artifacts/18144286055). The downloaded bundle and all four manifest-listed file hashes were independently verified. **Important distinction:** the bundle's `START-HERE.txt` marks both Windows installers `NotSigned` (no Authenticode signature); Sigstore provenance/SBOM attestations do not replace Windows code signing. The release-readiness report remains blocked: native Computer Control acceptance, the manual Windows WebView2 E2E run, protected signing environment/material, clean-VM install and updater interruption/recovery are still open. Do not publish the `v1.0.0` Stable tag until those gates have real evidence.

## 1. Current capabilities

### Desktop workspace and persistence
- Desktop UI for Chat, Projects, Library, Accounts, Tasks, Terminal, Computer Control, Plugins and Settings, including a signed-update status/check/install screen for configured release builds.
- Persistent Sidebar width and Terminal panel height with pointer and keyboard resizing, shared semantic page headings, Ctrl+K commands for Theme and Motion preferences, grouped Agent execution history by plan step, and per-message Copy plus safe retry for the final failed/cancelled assistant response. Retry replaces the failed turn in provider context rather than duplicating its prompt and never retries partial or uncertain tool side effects.
- SQLite/SQLx storage for conversations, projects, messages, file references, tasks, approvals, execution journals, MCP catalog and Skills metadata. A process-lifetime OS file lock gives one Xyloraq process ownership of the local database; a second launch cannot initialize database-backed features and is rejected before migrations or startup recovery can affect live tasks. The active database path itself must also be a regular non-symlink file before SQLite opens it.
- Conversation recovery and bounded partial-stream checkpoints.
- Settings provides SQLite backup, integrity verification and staged restore. Backups use SQLite `VACUUM INTO` snapshots in a unique temporary subfolder, are verified against the exact embedded SQLx migration descriptions/checksums before being published, and use no-clobber publication so a destination created concurrently is never overwritten. Restore candidates are validated and applied only on the next startup under the exclusive database process lock; a pre-restore snapshot is retained and interrupted swaps have rollback handling. Migration v5 adds composite/partial indexes for global Agent task ordering, task-scoped approval counts/history, MCP server approval history and running-call existence checks.
- Project registration stores a canonical folder reference; it does not by itself grant file access.

### Provider Hub — source implementation
- OpenAI Responses API, Gemini GenerateContent, Anthropic Messages, Groq, OpenRouter and Custom OpenAI-compatible text adapters.
- Provider/account-scoped credentials stored by Rust in the operating-system credential store; API keys are not returned to React or stored in SQLite/localStorage.
- Dynamic model catalogs, normalized text-stream events, normalized provider errors and conservative fallback-candidate ranking.
- Model capabilities remain nullable when a provider does not publish reliable metadata.
- Automatic provider switching and automatic retry are not enabled. The user selects a specific connected model.

### Agent and developer foundations
- Persistent task/step state, project-scoped read tools, approval-required create-new-file tool and execution journal. Tasks can now generate a bounded, structured AI plan through the selected OpenAI, Gemini, Anthropic, Groq, OpenRouter or Custom provider; the plan is validated and stored atomically, and generation does not execute tools or modify project files. Agent recovery runs automatically after migrations and before the first database pool is exposed; in-flight outcomes become `unknown`, unclaimed executions and pending approvals are cancelled, and active tasks/steps are interrupted. Concurrent requests for the same execution record are guarded by one atomic database claim. Approval, execution and parent-task decisions now commit as one transaction; if the parent task is no longer awaiting approval, all decision updates roll back. A worker panic or partial create-file write is recorded as `unknown`, never as a clean retryable failure. No tool action is replayed automatically.
- User-operated PowerShell/Command Prompt terminal using PTY/ConPTY, bounded sessions and Windows Job Objects where supported.
- Read-oriented Git diagnostics and separately approved fixed project checks.

### MCP, Skills and extension foundation — 0.7.0
- Local **MCP stdio** server configuration, explicit process start, tool discovery and schema checks.
- Separate server trust and enable states. Discovery alone does not authorize tool execution.
- Each MCP tool call is prepared, shown with exact JSON arguments, approved by the user and run once. Results and uncertain outcomes are recorded in SQLite.
- MCP environment values are stored in the OS credential store; only environment variable names are shown in the UI.
- Agent Skills scanning for user, application and selected-project folders using `SKILL.md` YAML frontmatter, with on-demand safe reference loading.
- Skills start untrusted and disabled. Preview is separate from activation. A SHA-256 content pin invalidates trust when `SKILL.md` changes.

## 2. Important current boundaries

- **MCP transport:** local stdio only. Streamable HTTP and remote MCP servers are not implemented.
- **MCP execution:** a configured server is never started automatically. Connecting starts a local process with the current Windows user's privileges. The confirmation displays the executable and each argument as an exact JSON array (so spaces/quotes are unambiguous). Tool discovery is capped at 30 seconds; an unresponsive session is retired and closed. After inspecting the command and discovered tools, the user must trust the server and enable tools separately. Every MCP tool call still requires individual approval, including calls proposed by Agent Tasks.
- **Agent loop is bounded, not autonomous:** AI planning and a five-turn user-started Rust Agent run are implemented in Agent Tasks. Its catalog combines project-permission-filtered workspace tools with MCP aliases only from servers that remain trusted, enabled and connected. Up to three trusted/enabled Skills can contribute untrusted `SKILL.md` guidance per model decision; they do not add tools or permissions. Workspace read/list/search actions can run under granted project Read access; file creation and every MCP call pause for explicit approval. After approval and execution, the user starts the next run explicitly. The model cannot access shell, Terminal or Computer Control through this route, and it cannot grant itself permissions.
- **MCP Agent catalog boundary:** MCP tools can be offered to Agent tasks only when the server is trusted, enabled and connected. An MCP proposal is stored in the generic Agent journal and MCP history with the same execution ID; both approval records are decided together. After current-schema/session preflight, the generic execution and MCP approval are atomically claimed as `running` in one SQLite transaction before RPC dispatch. Disconnect, trust revocation, disable, catalog refresh and startup recovery cancel unclaimed linked approvals in one transaction, return the step for review and pause the task. Pre-dispatch failures/cancellations also reconcile both journals. A claimed/uncertain call is never cancelled as if it had no side effect; its outcome remains `unknown` and the session is quarantined when needed.
- **No arbitrary plugin runtime:** this milestone does not load third-party native code or install/run plugin packages inside Xyloraq. The term Plugins currently groups MCP servers and Agent Skills.
- **Skill Reference Loader and context management:** after Skill activation, the model can request up to four exact direct-child reference files. Rust rejects traversal, symlinks, unsupported types, Windows device names and trailing dots; scans at most 256 entries, exposes at most 12 sorted filenames and reads no more than 8 KiB + 1 byte per file. Skill instructions plus references are capped at 16 KiB, history at 8 KiB, tool catalog at 16 KiB and the complete decision prompt at 48 KiB. These are byte budgets, not tokenizer-aware context-window guarantees.
- **Offline Agent policy evaluations:** `tests/agent-evaluation-cases.json` records 16 deterministic policy scenarios for tool selection, project permission filtering, Skills/reference selection, filesystem boundaries, context-budget failure and unknown-outcome recovery. `npm run check:agent-evaluations` checks source-to-test mapping; `npm run test:agent-evaluations` mutates source fixtures and verifies that unsafe regressions are detected. This is an offline source-contract suite, not a live model-quality benchmark or proof of native runtime behavior.
- **Skills Runtime:** trusted/enabled Skills are discovered from metadata first. The selected model chooses up to three relevant Skills; Rust rechecks trust, scope and the scanned SHA-256 before loading their `SKILL.md` instructions. After activation, the model may choose up to four exact reference filenames total across all selected Skills; Rust rejects symlinks, path escape, nested/hidden paths and unsupported file types, caps each file at 8 KiB, scans at most 256 directory entries and exposes a deterministic sorted catalog of at most 12 filenames, and caps all Skill instructions/references at 16 KiB per turn. File reads are bounded to 8 KiB + 1 byte and audit records path/hash/size without storing the content. Both instructions and references remain untrusted context and cannot grant tools or permissions. `assets/` are not dynamically loaded, `scripts/` are never executed, and `allowed-tools` is not a permission grant.
- **Skill limits:** `SKILL.md` is limited to 128 KiB; scanning is limited to 500 folders per root and 1,500 discovered skills overall. An incomplete scan does not revoke existing entries; a complete scan disables entries that are missing or invalid.
- **MCP limits:** up to 64 command arguments, 32 environment variables, 300 tools, 128 KiB per tool schema, 256 KiB per tool arguments object, 512 KiB stored result, 30-second connection and MCP tools/list discovery timeouts, plus a 90-second tool-call timeout. A timed-out discovery retires/closes the MCP session; it does not leave an indefinitely waiting tools/list request. Unsupported asynchronous task responses and transport errors are marked `unknown`; uncertain calls are never replayed automatically.
- **Credential-size limit:** secrets stored through the Windows generic credential backend are limited to 2,400 UTF-16 bytes per value, below the documented 2,560-byte CredentialBlob maximum.
- **Terminal:** PowerShell/CMD sessions run with the current Windows user's permissions. A project working directory is not a sandbox.
- **Automatic model fallback:** candidate ranking exists, but automatic dispatch/retry is disabled until checkpoint-safe orchestration is implemented. AI plan generation uses only the explicitly selected account/model and does not silently switch providers.
- **Agent execution guarantee:** the execution journal provides an atomic, one-winner claim for a given execution ID and prevents automatic replay after recovery. Approval, execution and parent task state changes are committed together. It does not promise exactly-once external side effects: a crash after a filesystem effect but before its success record is committed remains `unknown` and must be manually verified.
- **1.0.0 release-candidate boundary:** source manifests are versioned 1.0.0, but publication remains blocked while 0.8.x native acceptance and the listed release gates remain open. v0.9.2 adds lockfile generation/validation tooling, v0.9.3-v0.9.5 add database snapshot, restore and migration/path integrity, v0.9.6 adds measured query indexes and MCP uncertain-session retirement, v0.9.7 adds separate signed NSIS/MSI update targets, and v0.9.8 isolates signing secrets and separates read-only build from draft publishing. v0.9.9 tightens manifest origin/tag/filename validation, makes local artifact publication recoverable without deleting a previous backup, adds cleanup for partial PFX imports and reports release blockers. v0.9.10 restricts signed publication to the exact v1.0.0 tag and adds regression tests for workflow triggers, job gates and permissions. Rust and Windows behavior still requires native verification; the release pipeline has not yet been executed. This source milestone is not a public stable release and does not imply Windows verification.
- **Computer Control — 0.8.9 hardening revision (retained in 0.8.11):** manual desktop capture capped at 10 million pixels/40 MiB with multi-monitor virtual-desktop coordinates; read-only Windows UI Automation tree preview; a preview overlay for the last known pointer position; and one-time approved left/right click, literal text entry, allowlisted keypress and bounded wheel-scroll actions. Input execution is serialized; a dispatch read/write gate lets Stop wait for active native input, screenshot capture or UI inspection while blocking later native operations; Stop/disable increments a generation so an old action cannot resume after re-enable; control transitions are serialized and Enable/Disable commands must carry the current status generation, preventing a stale queued Enable from undoing Emergency Stop; prepare/capture/UI-inspection requests also carry that generation, and preparing an approval is serialized with Stop so an old request cannot create a pending approval after a new session starts; the UI also ignores stale status/action responses from earlier control epochs; pointer actions targeting Xyloraq itself are rejected; long text is dispatched in short batches and bound to one foreground window.
- Computer Control is disabled at startup. Every action is prepared, displayed and approved once; prepared actions expire after 60 seconds and remain only in process memory. On graceful Tauri exit, a monotonic shutdown latch invalidates the generation, reports disabled/stopped state and attempts a non-blocking clear of pending approvals. Enable performs a final shutdown-latch check after its registry wait and rolls back to disabled/stopped if exit won the race; any remaining in-memory state is discarded with the process. A new process starts disabled with an empty approval registry. Abrupt process termination cannot run the graceful-exit callback. The F12 emergency stop is active while the Xyloraq window is focused, and a Stop now button is also available in the Computer Control page.
- Screenshots are returned to the frontend as in-memory BMP data URLs. They are not saved to disk, stored in SQLite or sent to an AI provider by this feature. UI inspection reads bounded metadata only (at most 180 elements and depth 4); it does not request UI ValuePattern/text-field contents. UIA names are shown only for a small allowlist of action-like roles (such as buttons and menu items); text, list, document, unknown and value-bearing control names are hidden to avoid exposing visible content through the UIA Name property. Typing/key input re-checks the focused element password property immediately before every text batch and key dispatch; a failed password-property check blocks input. Stop/disable shares the native-operation gate with screenshot/UI-tree reads, waits for an already-running observation to finish, rejects new observations after the transition, and clears in-memory previews from the page. Prepare/capture/UI-inspection requests carry the generation from the status snapshot; the backend rejects stale requests, and pending-approval insertion is serialized with Stop so a late prepare request cannot recreate an approval after Stop cleared the registry. Text, key and wheel-scroll actions wait 2.5 seconds after approval so the user can switch to the target app; the backend refuses keyboard input while Xyloraq owns the foreground window and permits wheel input only when the pointer target and active external application belong to the same process.
- **Computer Control boundaries:** the complete text payload is displayed in the one-time approval card and the form is locked until that approval is consumed or discarded. No model-driven action loop, background screen monitoring, arbitrary key chords, text entry into detected password controls, cross-session hotkey service or automatic elevation. It does not bypass Windows UAC or the secure desktop. After an input is dispatched, the UI reports whether the input API confirmed dispatch and attempts to read back the pointer position; a readback failure is not treated as permission to retry, and the UI does not claim that the target application completed the intended operation. Windows DPI, monitor topology, focus changes, elevation and runtime behavior still need native testing.

- **Content Security Policy:** production `connect-src` permits only the Tauri IPC origins. Vite's `127.0.0.1:1420` HTTP/WebSocket origins are isolated in Tauri `devCsp` and are not permitted by the production CSP. `scripts/check-security-config.mjs` enforces this split in CI.
- **Toolchain baseline:** Node.js is pinned through `.nvmrc` to 22.16.0 and npm is declared as `npm@10.9.2` in `package.json`; Rust is pinned by `rust-toolchain.toml` to 1.94.0 with the Windows MSVC target, Clippy and rustfmt. v0.9.2 adds lockfile validation/bootstrap tooling; v0.9.7 adds a Windows signed-release pipeline; v0.9.8 adds least-privilege job separation and updater-wiring regression checks; v0.9.9 adds exact release-manifest validation and a machine-readable readiness report; v0.9.10 restricts the signed release workflow to the exact v1.0.0 tag. The signed release helper requires both reviewed lockfiles, which are now tracked in `main`; Windows build/release commands use `npm ci` and Cargo `--locked` where applicable.

## 3. Requirements

For Windows development, install:
1. Node.js 22.16.0 (pinned in `.nvmrc`).
2. Rust 1.94.0 with the MSVC toolchain (pinned in `rust-toolchain.toml`).
3. Microsoft C++ Build Tools with **Desktop development with C++**.
4. Microsoft Edge WebView2 Runtime.

See the official [Tauri Windows prerequisites](https://v2.tauri.app/start/prerequisites/).

Frontend direct dependency versions are exact in `package.json`; Rust dependencies use Cargo version requirements. The reviewed `package-lock.json` and `src-tauri/Cargo.lock` are now committed and validated by `scripts/check-lockfiles.mjs`. Dependency bootstrap run #14 completed successfully on 2026-12-27, including npm audit and a Cargo audit scoped to the active Windows dependency graph.

When dependency manifests change, regenerate and review the lockfiles with the pinned toolchains:

```powershell
.\scripts\prepare-lockfiles.ps1
```

The helper creates both lockfiles, validates npm root metadata and resolved package integrity fields, validates Cargo in `--locked` mode, and fetches the exact Cargo graph. Review both diffs and rerun the lockfile and advisory checks before committing. The dependency-bootstrap workflow also uploads the lockfiles, checksums and JSON audit reports for review. Normal frontend CI now uses `npm ci`; Windows build and signed-release validation use `npm ci` and Cargo `--locked` where applicable.


All third-party GitHub Actions in `.github/workflows/` are pinned to full 40-character commit SHAs with upstream version comments. `npm run check:github-actions` validates the approved repository/SHA/version map; `npm run test:github-actions` verifies rejection of floating tags, short hashes, unapproved actions and comment drift. The action pin checker runs in all CI and signed-release workflows. Node 24-based actions require a GitHub Actions runner `2.328.0` or later; self-hosted runners must be checked before use.

## 4. Run locally

From the repository root in PowerShell, run the source checks before launching the app:

```powershell
npm run check:ui-consistency
npm run test:ui-consistency
npm run check:provider-credential-flow
npm run test:provider-credential-flow
npm run verify:v1-source
npm run test:v1-source
```

The informational verifier reports unresolved release prerequisites. The `--strict` mode is reserved for a fully provisioned Windows stable-release run and intentionally fails while any blocker remains.

From the repository root in PowerShell:

```powershell
npm ci
npm run tauri:dev
```

Run only the frontend for visual work:

```powershell
npm run dev
```

Browser preview does not provide Rust commands, Windows Credential Manager, ConPTY, local SQLite persistence, MCP process integration or Computer Control.

## 5. Connect an AI provider

1. Open **Accounts**.
2. Choose OpenAI, Gemini, Anthropic, Groq, OpenRouter or Custom.
3. Enter a local account label and the provider API key.
4. For Custom, configure an OpenAI-compatible base URL. Use only an endpoint you trust: the API key and prompts are sent to that endpoint.
5. Save the account and refresh its model catalog.
6. Select a specific model in the Chat composer.

A successful key save does not guarantee that the provider grants access to every catalog model. Model catalog visibility is not proof of tool, vision or audio support.

## 6. Configure MCP servers and Skills

### MCP stdio server

1. Open **Plugins → MCP Servers** and add a native executable path (for example, `node.exe` or a server `.exe`), argument array, optional working directory and environment entries. Xyloraq starts the selected executable directly and does not automatically invoke a shell; `.cmd`/`.bat` aliases such as `npx.cmd` are not launched as executable files. For a Node server, use `node.exe` as the executable and the server's JavaScript entrypoint as an argument.
2. Press **Connect & inspect** to open a dedicated, scrollable consent dialog. Review the complete executable/argv JSON array and working directory; the dialog does not abbreviate the argument list. Continue only when you trust that process. A local MCP server can execute code with the current Windows user's permissions and is not sandboxed.
3. Inspect the discovered tool names, descriptions and input schemas.
4. Trust the server, then separately enable its tools.
5. Select a tool, enter a JSON object and request approval. Review the exact arguments before choosing **Allow & run once**.

Environment values are stored in the operating-system credential store, not SQLite. The process receives a small allowlist of inherited Windows environment variables plus the configured values. The executable and argument strings are stored in local SQLite without application-level encryption; do not put secrets in command arguments or working-directory paths. MCP results may contain sensitive information and are stored in the local SQLite history; the database is not application-level encrypted.

MCP servers do not auto-start after application restart. Previous pending/approved calls are cancelled during recovery; calls that were running at shutdown become `unknown`. Reconnect and review tools manually. Never repeat an `unknown` action until its external side effects have been checked.

### Agent Skills

Xyloraq scans these locations when the user explicitly presses **Scan folders**:
- User: `~/.agents/skills/`
- Project: `<project>/.agents/skills/`
- Application: `<app-data>/skills/`

Each skill must be a folder containing a valid `SKILL.md` file with YAML frontmatter. New skills are untrusted and disabled. Preview the content before trusting and enabling it. Xyloraq stores a SHA-256 hash for the scanned `SKILL.md`; changing the file invalidates trust and requires a new scan/review. For Agent tasks, the model first selects relevant names from a metadata-only catalog; Rust reloads only selected trusted/enabled instructions after checking scope, root path and hash. At most three skills and 16 KiB of combined instruction/reference text are injected per turn. After activation, the model may request at most four exact direct-child files total across the selected Skills' `references/` folders; only regular UTF-8 `.md`, `.txt` and `.json` files are accepted, with an 8 KiB per-file cap; names must also avoid Windows device names and trailing dots. The catalog scans at most 256 entries and lists the first 12 sorted valid filenames. Reference load audit stores the task/run, skill, relative path, content hash and byte count, never the document body. Rust regression-test source covers sorted discovery, oversized and invalid UTF-8 files, and symlink rejection; these tests still require execution with the pinned Cargo toolchain. The Skill reference-selection prompt uses a Rust raw string literal so its embedded JSON example parses correctly; a source-policy regression fixture guards this formatting-sensitive prompt. Skill text and references are untrusted context; they cannot grant capabilities or change approval rules. Bundled scripts are never executed and `assets/` are not loaded.

## 6A. Generate an AI task plan

The Chat composer’s Work mode menu keeps **Ask** as the normal chat mode. **Plan** and **Agent** are shortcuts that open **Tasks**, where persistent planning and bounded approval-gated Agent runs are implemented; they do not switch the chat request into a different execution mode or grant permissions. **Goal** orchestration is not available in this release.

1. Connect a provider account and refresh its model catalog in **Accounts**.
2. Select a model in the Chat composer.
3. Open **Tasks**, create a task under a project, and open its details.
4. Choose **Generate AI plan**. Xyloraq sends the task title, task goal and project instructions to the explicitly selected provider/model. The provider response must contain a bounded JSON plan; Rust validates it and stores the steps in one SQLite transaction.
5. Review the generated steps. This feature only creates a plan: it does not read project files, execute terminal commands, call MCP tools, change files or grant permissions.

A task can generate a plan only while queued/ready and before it has existing steps or tool actions. A malformed/oversized response is rejected without saving partial steps. Provider request timeout is 120 seconds. If the task changes state during generation, the generated plan is discarded.
Pause and Cancel remain available while a plan is being generated. If either state transition wins before the save transaction, the generated plan is discarded. The current provider HTTP request is not actively aborted and may continue until it finishes or reaches its 120-second timeout.

## 6B. Run the Agent with bounded workspace tools

After a plan exists, the user can start a bounded Agent run. Each click allows at most **five model/tool turns** for the current step:

1. Open the task details and make sure the project has the required permission. Read/list/search actions require project **Read access**; creating or updating a file requires project **Write access** as well.
2. Choose **Run Agent (up to 5 actions)**. The selected model receives the task, current step, project instructions, available tool schemas and a compact history of recent tool results.
3. The Rust backend accepts only one strict JSON decision and offers project-scoped workspace tools (`workspace.list_directory`, `workspace.read_file`, `workspace.search_text`, `workspace.create_file`, `workspace.update_file`) plus MCP aliases from trusted, enabled, connected servers. Workspace tools are filtered by project permissions; MCP aliases are filtered by server trust, enablement and live session state.
4. Workspace read actions are recorded and executed under the project's existing Read permission. A `workspace.create_file` proposal is stored first and waits for the user to review exact arguments and choose **Approve & run** or **Deny**. An existing-file `workspace.update_file` proposal also requires explicit approval and includes the expected SHA-256, proposed SHA-256, byte-size delta and a bounded before/after diff; execution rejects a stale hash. Every MCP call also pauses for explicit approval in the Agent Tasks approval card, even if its schema appears read-only. `workspace.create_file` never overwrites an existing file.
5. Review each result in **Execution journal**. Successful workspace read actions are returned to the model for the next turn in the same bounded run. An MCP or write proposal stops the run until approved and executed; after it finishes, click Run Agent again to continue. Plan-step completion remains a separate user action.

The run controller is owned by the Rust runtime, not the React page. It continues when the user navigates away from Tasks and persists each turn/action count in `agent_runs`. A run makes at most five model/tool turns, stopping earlier on `no_tool`, a write approval, an error, an uncertain outcome or a task-state change. Pause/Cancel signal a Rust cancellation token; an in-flight provider request is dropped and its stale proposal is not committed. A workspace action or MCP RPC already claimed for execution is not forcibly interrupted; Pause/Cancel are rejected while that action is running and must be retried after it returns. Closing or crashing the application interrupts the run; startup recovery marks it `interrupted` and never replays it. The user can choose **Resume safely** for the same logical run only when the Rust backend confirms there are no unresolved executions, unknown outcomes or pending approvals and there are remaining turns. Each Agent-created tool execution stores its `agent_run_id`; successful outcomes are reconciled from that exact run relationship, never inferred from timestamps, so unrelated or manual task executions cannot inflate the resumed run counter. An uncertain or running side effect blocks resume and requires manual review.

The decision contract is strict JSON-over-text through the selected provider's bounded completion adapter, not provider-native function calling. Agent MCP calls share the generic execution ID and finalization journal, but their dispatch uses a paired atomic claim: the generic execution and MCP approval must both transition from approved to running in one SQLite transaction immediately before RPC. A failed claim rolls both changes back; pre-dispatch failure/cancellation reconciles both journals. Every call requires approval and is mirrored in MCP history. The Agent cannot call Terminal, Computer Control or arbitrary executables, and it cannot grant itself permissions. Existing files can only be replaced through the separate `workspace.update_file` action after explicit approval and a matching expected SHA-256; only regular UTF-8 project files within the configured bound are eligible. There are still no file/folder rename, move, create-directory or delete tools. If startup recovery finds a tool execution with an `unknown` outcome, **Resume safely** remains blocked; inspect the actual workspace effect before any manual recovery. The current UI does not offer an automatic “mark unknown as resolved” action. When an MCP server is disconnected, disabled, has trust revoked or its catalog is refreshed before a call starts, the linked Agent and MCP approvals/execution are cancelled transactionally; the task is paused and the step is returned for review. Calls already running cannot be treated as cancelled; uncertain results remain `unknown`.

Before each model turn, the UI discloses that the task, current step, project instructions, tool schema and recent tool results may be sent to the selected provider. Recent results can include text read from project files. Review private or confidential project content before continuing. The backend compacts historical arguments/results and bounds the overall prompt, but that is not a secret scanner.

## 7. Data, privacy and security

- Database: `xyloraq.sqlite3` in Tauri's per-user application data directory.
- Database backups are standalone SQLite snapshots and are not encrypted by Xyloraq. They contain local conversations, project metadata, Agent/MCP history and other database records; provider keys and MCP environment values remain in the OS credential store and are not copied into the database backup. Keep backup files in a location protected by the user's operating-system account.
- Restore validates SQLite integrity, foreign keys and the Xyloraq migration history (schema v1-v9), copies the selected file to a staged path, and requires an application restart. Startup creates and verifies a pre-restore safety snapshot, checkpoints the current database, swaps the staged file before opening the pool, then applies any forward migrations and Agent recovery. Invalid staged files are quarantined; a Cancel staged restore action is available in Settings.
- Provider keys and MCP environment values: OS credential store through the Rust backend.
- Provider prompts: chat messages are sent to the selected AI provider for inference. AI plan generation sends the task title, goal and project instructions. Asking the Agent for a workspace action additionally sends the current step, project instructions, available tool schemas and compact recent tool history; read-file results can contain project text. The Agent does not upload the whole project or scan the workspace automatically.
- MCP process: runs locally with the current user's permissions; stdio is the only implemented transport. If a tool call ends with an uncertain outcome (`unknown`), Xyloraq closes and retires that session, disables the server and cancels other unclaimed approvals for it. The user must reconnect, re-inspect and approve any new call; an uncertain protocol session is never reused.
- Computer Control: screen captures and UI tree snapshots are returned only to the local UI and are not persisted by the feature; input is user-approved and dispatched with the current user's Windows permissions.
- MCP history and agent journals: stored in local SQLite without application-level database encryption. A sibling `.instance.lock` file coordinates one local database owner across app processes; its OS lock is released when the owning process closes the handle, including after process termination. The empty lock file is intentionally retained.
- Skill instructions, MCP tool descriptions/results, project files and model responses are untrusted input. They cannot grant themselves permissions.

Read `SECURITY.md` before connecting accounts, MCP servers or running project scripts.

## 8. Back up and restore local data

Open **Settings → Privacy & security → Backup & recovery** in the native desktop app:

- **Create backup** opens a Save dialog and creates a consistent SQLite snapshot. Existing files are never overwritten.
- **Check integrity** runs SQLite integrity and foreign-key checks against the active database.
- **Verify backup** checks a selected Xyloraq backup, including its migration table and required tables.
- **Restore backup** validates and stages a selected backup. Close and reopen Xyloraq to apply it. The active database is left untouched until startup; a pre-restore safety snapshot is retained beside the application database. Use **Cancel staged restore** before restart to discard the pending restore or roll back an interrupted swap.

Only backups with a valid sequential Xyloraq migration history from schema v1 through v9 are accepted; older supported schemas are migrated forward on startup. The current implementation limits a backup file to 8 GiB. Backups are not encrypted and should be protected like the original local database. Restoring application history does not restore provider credentials from the operating-system credential store, and Agent recovery still marks uncertain executions `unknown` rather than replaying them.

## Use a prebuilt Windows installer (end users)

An already-built Xyloraq installer is a normal Windows application package. The target computer does **not** need Rust, Cargo, Node.js, npm, Visual Studio or developer build tools. Those are needed only by the machine/CI runner that compiles the source.

For an individual Windows user, use the NSIS file ending in `-setup.exe`; it is configured for the current Windows user and normally does not require administrator rights. The `.msi` is provided as an alternative for managed installation. Run the installer, then launch Xyloraq from the Start Menu.

Xyloraq's Windows build statically links the Visual C++ runtime. It also uses WebView2. Windows 11 and supported Windows 10 releases normally include WebView2. If it is missing, the installer uses Tauri's silent `downloadBootstrapper` mode, which requires internet access to download Microsoft's bootstrapper. This is not an offline WebView2 bundle.

To obtain the testing installer, the source must first be present in a GitHub repository you control. Open **Actions → Windows build → Run workflow** and start the run on the `main` branch. When it finishes successfully, download the artifact named `Xyloraq-v1.0.0-Windows-Installers`; GitHub provides it as one ZIP containing both installers, `START-HERE.txt` and `SHA256SUMS.txt`. This preview build is unsigned unless a separate Authenticode signing setup is configured; it is not the official signed release.

## 9. Build and release Windows installers

### Local development build

```powershell
npm install
npm run tauri:build
```

The base configuration deliberately has no updater public key or endpoint and does not create updater artifacts. A local build is unsigned unless the developer separately configures Windows code signing; do not distribute it as an official trusted release.

### Configure the signed release channel

The updater uses a Tauri updater key pair in addition to the Windows Authenticode certificate. Generate the updater key interactively on a trusted Windows machine:

```powershell
# Run from the repository root after `npm ci`.
./scripts/generate-updater-key.ps1
```

The private key stays outside the repository under `$HOME\.tauri\xyloraq-updater.key`. Store the private key and its passphrase in protected GitHub environment secrets. Put only the generated public-key contents into the `XYLORAQ_UPDATER_PUBLIC_KEY` variable.

Create a GitHub Environment named `signed-release`, require reviewer approval, and restrict deployment to the exact protected `v1.0.0` tag only. Configure these environment secrets:

- `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` — Tauri updater private key and passphrase.
- `WINDOWS_CERTIFICATE_PFX_BASE64` and `WINDOWS_CERTIFICATE_PASSWORD` — a currently valid Windows Code Signing certificate PFX and its password.

Configure the environment variable `XYLORAQ_UPDATER_PUBLIC_KEY` with the public key contents. `WINDOWS_TIMESTAMP_URL` is optional; the workflow defaults to DigiCert's RFC 3161 timestamp endpoint. Never commit or upload the updater private key, PFX or passwords.

The signed workflow is intentionally gated to the exact `v1.0.0` tag; it has no `workflow_dispatch` or wildcard tag trigger. Non-stable `v0.9.x` tags cannot enter the signing job or receive signing secrets. `.github/workflows/release-windows.yml` uses a read-only Windows build/signing job with secrets scoped only to its build step, transfers verified artifacts, then uses a separate minimal `contents: write` job to create a **draft** GitHub Release. It checks reviewed lockfiles, runs npm/Rust tests and audits, builds NSIS and MSI separately, and validates Authenticode signatures and updater signature sidecars. The artifact verifier requires the exact release asset base URL/tag and expected Xyloraq NSIS/MSI filenames, and verifies `SHA256SUMS.txt` after the staged copy. `npm run check:release-readiness` reports open prerequisites; `npm run verify:v1-source` runs the consolidated source checkers, while `npm run verify:v1-source -- --strict` also requires reviewed committed lockfiles, pinned toolchains and a fully provisioned Windows release host. `npm run check:release-workflow` and `npm run test:release-workflow` verify the stable-only trigger and least-privilege job gates. Review the assets and manifest before publishing the draft.

The static updater manifest uses two custom platform targets: `windows-x86_64-nsis` and `windows-x86_64-msi`. Each installed flavor receives only its matching signed updater package. The updater feed is `https://github.com/<owner>/<repo>/releases/latest/download/latest.json`; it becomes available to clients after the draft release is published. The Settings page checks for updates only in a build compiled with a public key and HTTPS endpoint.

The release workflow is a source pipeline, not proof that signed installers have been produced. The committed lockfiles close the dependency-lock gate, but a protected `signed-release` environment, updater key pair, Authenticode certificate, required reviewers and clean-VM installer/updater acceptance are still needed before a signed release can run and be approved.

## 10. Repository map

```text
src/                    React UI and frontend integration
src-tauri/src/          Rust commands, providers, credentials, persistence, agents and runtimes
src-tauri/migrations/   Ordered SQLite migrations
src-tauri/capabilities/ Tauri window and event permissions
scripts/                Source policy checkers, regression harnesses and Windows build helpers
tests/                  Offline Agent policy evaluation scenarios
.github/workflows/      CI checks and Windows build
plan.md                 Product architecture, decisions and roadmap
task.md                 Detailed task tracker, acceptance criteria and validation evidence
ketluan.md              Source review, open-source research and technical recommendations
SECURITY.md             Security reporting and capability boundaries
CONTRIBUTING.md         Contribution workflow
```

## GitHub Actions dependency cache behavior

- All `actions/setup-node` steps explicitly set `package-manager-cache: false` as a repository CI policy. This remains a deliberate choice, not a workaround for missing lockfiles: the reviewed npm lockfile is now committed, and deterministic installs are provided by `npm ci` plus Cargo `--locked` where applicable. Re-enable implicit caching only as a separate change that updates the checker and its regression fixtures.
- `npm run check:github-actions` validates immutable action pins and the explicit setup-node cache policy. Its self-test rejects a setup-node step that omits the setting.
- Windows build CI verifies the committed source/lockfiles before native steps; Rust tests and Clippy run with `--locked`, and frontend dependencies are installed with `npm ci`.


## Local diagnostics and release supply chain

Xyloraq keeps operational diagnostics local by default. The JSONL operation log stores only a UUID, an allow-listed subsystem/operation, a bounded outcome and duration; it does not accept conversation text, files, credentials, environment values, terminal content, MCP arguments/results, desktop captures or filesystem paths. Logs rotate at a bounded size and are not uploaded.

In Settings → Diagnostics & support, the user can inspect a JSON preview before explicitly confirming export. Export opens a native Save dialog and does not send the report to a server. The preview labels database integrity as not run and provider connectivity as not probed; it does not initialize storage, run integrity scans or contact providers.

React shell telemetry is limited to fixed operation labels (navigation, new chat, chat submit, stop generation, Search and diagnostics preview), is disabled outside the native runtime, and is rate-limited by the backend. No page name, route, prompt, message, URL or model label is collected.

Regular Windows builds are labelled **Preview**. The protected v1.0.0 signed-tag workflow is the only source path labelled **Stable**. Release workflows generate an SPDX JSON SBOM, include it in the SHA-256 manifest, create GitHub provenance and SBOM attestations for installer subjects, and verify NSIS/MSI provenance before creating a draft release. An attestation describes artifact origin; it is not a vulnerability/security audit. The source configuration alone does not mean a workflow has run or that an installer is signed.

## 11. Development rules

- Rust owns credentials, provider requests, persistence, MCP process lifecycle and system execution; frontend code never executes OS commands directly.
- Keep provider-specific API details inside provider adapters.
- AI-generated plans are untrusted suggestions. Validate their schema and limits, review them before tool execution, and never treat the text of a step as authorization.
- Never trust tool schemas, MCP server descriptions, skill instructions or content returned by external systems.
- Never let a model, MCP server or skill grant itself permissions.
- Keep every new permission opt-in and visible.
- Record side-effect outcomes before considering a retry; never replay an uncertain action automatically.
- Update `plan.md` and `task.md` each milestone. Keep the root documentation set consolidated; do not add a per-milestone update file.

## 12. Current Capability Status (`feature/p9-runtime-completion`)

- **Integrated Chat-first Agent:** Unified Chat composer/timeline with durable Agent tasks, typed tool journal, task-owned Git worktrees, persistent Windows Sandbox terminal tabs, and Multi-Agent child task graph.
- **Shared Safe Budgets:** `src/lib/agentBudgets.ts` defaults to `50` actions, `30` minutes, `200,000` tokens, and `0` cost cap (explicit opt-in for `Unlimited` via `0` on time/token/cost).
- **Background Automation Scheduler & Conditional Rules:** 30s Tokio scheduler automatically claims and runs due `interval`, `once`, and `conditional` automations using saved provider/account/model/budgets (including model pricing lookup when cost limits are set) with atomic claiming, restart recovery, bounded retry backoff, and a per-automation **History** log. Safe conditional predicates: `file_exists:<rel-path>`, `pending_approvals>=<N>`, `task_failed:<N>`, and `memory_key_exists:<key>` (60s cooldown).
- **Project-Scoped Task Memory:** Bounded, SHA-256 verified, untrusted project notes (`agent_task_memory`) injected into Agent planning and decision prompts only within the originating project.
- **Local & Remote MCP Gateway:** Local stdio MCP and origin-pinned Streamable HTTP remote MCP share the Agent tool catalog and require single-use server-side approval IDs and explicit trust/enablement.
- **Browser & Plugins:**
  - Integrated browser supports both **read-only SSRF-hardened HTTP snapshots** (`browser.rs`) and an **isolated Chromium/Edge CDP runtime** (`browser_runtime.rs`, migration `0023_browser_cdp_approvals.sql`) with separate temp/persistent profiles, denied downloads, DOM/element/console/network inspection, PNG screenshots, and single-use server-side approval IDs for `click`, `fill`, `submit`, and `eval_js`. Approval-gated `browser.navigate`, `browser.inspect`, `browser.screenshot`, and `browser.action` are also wired into the Agent tool-calling loop in `agent.rs` (failed `browser.action` calls are recorded as `unknown` and never auto-replayed).
  - Plugins provide a **SHA-256 manifest trust/revocation registry**, anti-escalation capability checks, a fail-closed `require_plugin_capability` gate, and a **capability-scoped declarative action runtime** (`0024_plugin_runtime.sql`, `execute_plugin_declarative_action`, `list_plugin_executions`) supporting `read_workspace_file`, `fetch_browser_snapshot`, and `list_skill_assets` with an execution audit log in `RemoteExtensionsSection.tsx`. Arbitrary native plugin code execution is intentionally not supported.
- **Computer Use Boundary:** AI Computer Use actions run only inside the isolated QEMU guest desktop. Host screen analysis is read-only and user-consented; legacy host input remains fail-closed.
