import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const root = process.cwd();
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");

function validate(source) {
  const failures = [];
  const requireCheck = (condition, message) => {
    if (!condition) failures.push(message);
  };

  const eventFields = [
    "timestamp_ms",
    "operation_id",
    "subsystem",
    "operation",
    "outcome",
    "duration_ms",
  ];
  const eventBlock = source.diagnostics.match(
    /pub struct SafeDiagnosticEvent\s*\{([\s\S]*?)\n\}/,
  )?.[1] ?? "";
  const eventFieldNames = [...eventBlock.matchAll(/^\s*pub\s+([a-z_]+):/gm)].map((entry) => entry[1]);

  requireCheck(eventFields.every((field) => eventFieldNames.includes(field))
    && eventFieldNames.length === eventFields.length,
  "Safe diagnostic events must contain only timestamp, UUID, bounded operation identifiers, outcome and duration.");
  requireCheck(source.diagnostics.includes("Uuid::parse_str(operation_id).is_err()")
    && source.diagnostics.includes("is_safe_identifier(subsystem, 32)")
    && source.diagnostics.includes("is_safe_identifier(operation, 48)")
    && source.diagnostics.includes("is_allowed_operation(subsystem, operation)")
    && source.diagnostics.includes("deny_unknown_fields")
    && source.diagnostics.includes('"started" | "succeeded" | "failed" | "cancelled"'),
  "The operation logger must validate UUIDs, bounded identifiers and the closed outcome vocabulary.");
  requireCheck(source.diagnostics.includes("const MAX_LOG_BYTES: u64 = 1024 * 1024;")
    && source.diagnostics.includes("const MAX_LOG_FILES: usize = 3;")
    && source.diagnostics.includes("const MAX_RECENT_EVENTS: usize = 120;")
    && source.diagnostics.includes("line.len() > 1024")
    && source.diagnostics.includes("self.rotate_if_needed()"),
  "The local operation log must retain its line, file, rotation and recent-event bounds.");
  const asyncTrackerStart = source.diagnostics.indexOf("pub async fn track_async");
  const syncTrackerStart = source.diagnostics.indexOf("pub fn track_sync", asyncTrackerStart);
  const eventRecorderStart = source.diagnostics.indexOf("/// Append one bounded JSONL event", syncTrackerStart);
  const asyncTracker = asyncTrackerStart >= 0 && syncTrackerStart > asyncTrackerStart
    ? source.diagnostics.slice(asyncTrackerStart, syncTrackerStart) : "";
  const syncTracker = syncTrackerStart >= 0 && eventRecorderStart > syncTrackerStart
    ? source.diagnostics.slice(syncTrackerStart, eventRecorderStart) : "";
  const tracksRedactedLifecycle = (body) => body.includes("self.record(")
    && body.includes('"started"') && body.includes('"succeeded"')
    && body.includes('"failed"') && body.includes("result.is_ok()");
  requireCheck(tracksRedactedLifecycle(asyncTracker) && tracksRedactedLifecycle(syncTracker),
  "Async and sync operations must share the redacted lifecycle tracker.");

  const preview = source.diagnostics.match(/async fn build_preview\([\s\S]*?\n\}\n\n#\[tauri::command\]/)?.[0] ?? "";
  requireCheck(preview.includes("database.existing_pool()")
    && !preview.includes("database.pool().await")
    && preview.includes('integrity_check: "not_run"')
    && preview.includes('provider_connectivity: "not_probed"'),
  "A diagnostics preview must not initialize/migrate storage or claim to have run integrity/provider connectivity checks.");
  requireCheck(preview.includes("credentials::get_status")
    && preview.includes("credential_store_available")
    && preview.includes("openai_configured")
    && preview.includes("mcp.connected_count()")
    && preview.includes("tauri::webview_version()"),
  "The diagnostics preview must expose only credential-store availability, runtime versions and MCP state.");
  requireCheck(preview.includes("user_content_included: false")
    && preview.includes("credentials_included: false")
    && preview.includes("filesystem_paths_included: false")
    && preview.includes("automatic_upload_enabled: false"),
  "The diagnostics privacy declaration must exclude user content, credentials, paths and automatic uploads.");
  requireCheck(source.diagnostics.includes("if !confirmed")
    && source.diagnostics.includes("rfd::FileDialog::new()")
    && source.diagnostics.includes("if content.len() > 512 * 1024"),
  "Diagnostics export must require explicit confirmation, use a native save dialog and enforce a report size limit.");
  requireCheck(source.diagnostics.includes("fn write_diagnostics_report(")
    && source.diagnostics.includes(".create_new(true)")
    && source.diagnostics.includes(".and_then(|_| file.sync_all())")
    && source.diagnostics.includes("write_diagnostics_report(&destination, &content)?")
    && !source.diagnostics.includes("std::fs::write(&destination, content)"),
  "Diagnostics export must create a new file atomically, flush it to disk and refuse to overwrite an existing path.");
  requireCheck(source.diagnostics.includes("fn safe_events_are_uuid_correlated_and_reject_unlisted_metadata()")
    && source.diagnostics.includes("fn diagnostics_export_writer_never_overwrites_an_existing_file()"),
  "Rust regression tests must cover UUID/allow-list logging and no-clobber diagnostics export.");
  requireCheck(source.diagnostics.includes("fn ui_events_enforce_the_per_minute_allowlist_limit()")
    && source.diagnostics.includes("fn operation_log_rotation_keeps_only_the_newest_three_archives()")
    && source.diagnostics.includes("MAX_UI_EVENTS_PER_MINUTE as usize")
    && source.diagnostics.includes("exactly three rotated archives"),
  "Rust regression tests must cover the per-minute UI event cap and retention of only the newest three rotated log archives.");
  const exportDiagnostics = source.settings.match(/async function exportDiagnostics\(\) \{[\s\S]*?\n  \}/)?.[0] ?? "";
  requireCheck(exportDiagnostics.includes("window.confirm(")
    && exportDiagnostics.includes("if (!accepted) return;")
    && exportDiagnostics.includes('"export_diagnostics"')
    && exportDiagnostics.includes("{ confirmed: true }")
    && source.settings.includes('"get_diagnostics_preview"')
    && source.settings.includes("Diagnostics report preview"),
  "Settings must preview the report and request a separate explicit confirmation before export.");
  requireCheck(source.e2eSpec.includes('backs up, verifies, stages and cancels a disposable SQLite restore and checks Preview diagnostics')
    && source.e2eSpec.includes('get_diagnostics_preview')
    && source.e2eSpec.includes('releaseChannel, "preview"')
    && source.e2eSpec.includes('providerConnectivity, "not_probed"')
    && source.e2eSpec.includes('export_diagnostics", { confirmed: false }')
    && source.e2eSpec.includes('updaterCheck.isEnabled(), false'),
  "The Windows native journey must validate Preview channel metadata, truthful not-probed states, unconfirmed-export rejection and disabled Preview updater access.");
  const uiActionStart = source.diagnostics.indexOf("pub fn record_ui_action");
  const uiRecordStart = source.diagnostics.indexOf("pub async fn track_async", uiActionStart);
  const uiAction = uiActionStart >= 0 && uiRecordStart > uiActionStart
    ? source.diagnostics.slice(uiActionStart, uiRecordStart) : "";
  const allowedUiActions = ["navigate", "new_chat", "chat_submit", "stop_generation", "search_open", "diagnostics_preview"];
  requireCheck(uiAction.includes("matches!")
    && allowedUiActions.every((action) => uiAction.includes('"'+action+'"'))
    && source.diagnostics.includes("const MAX_UI_EVENTS_PER_MINUTE: u32 = 90;")
    && source.diagnostics.includes("if rate_limit.1 >= MAX_UI_EVENTS_PER_MINUTE")
    && source.diagnostics.includes("pub fn record_ui_event"),
  "UI events must be limited to fixed action names, rate-limited and accepted by a dedicated command.");
  requireCheck(source.frontend.includes('invokeTyped(invoke, "record_ui_event", { action })')
    && source.frontend.includes('recordUiEvent("navigate")')
    && source.frontend.includes('recordUiEvent("new_chat")')
    && source.frontend.includes('recordUiEvent("chat_submit")')
    && source.frontend.includes('recordUiEvent("stop_generation")')
    && source.frontend.includes('recordUiEvent("search_open")')
    && source.frontend.includes('runtimeInfo?.nativeRuntime !== true'),
  "React workspace events must send only allow-listed action labels and remain disabled in browser preview.");
  requireCheck(source.settings.includes('invokeTyped(invoke, "record_ui_event", { action: "diagnostics_preview" })'),
    "The diagnostics preview action must use the same allow-listed UI event path.");
  requireCheck(source.app.includes("diagnostics::record_ui_event")
    && source.commands.includes("record_ui_event:")
    && source.commands.includes("UiDiagnosticAction")
    && source.commands.includes("get_diagnostics_preview:")
    && source.commands.includes("export_diagnostics:")
    && source.types.includes("export interface DiagnosticsPreview"),
  "Diagnostics preview/export must remain represented in the typed frontend IPC contract.");

  requireCheck(source.app.includes('"application",\n                "startup",\n                "started"')
    && source.app.includes('"application",\n                "startup",\n                "succeeded"')
    && source.app.includes('"application", "shutdown", "succeeded"')
    && source.app.includes('"provider", "chat_stream"')
    && source.app.includes('"agent",\n                "run_start"'),
  "Application startup/shutdown, provider streaming and Agent start must be recorded without request payloads.");
  requireCheck(source.mcp.includes('track_async("mcp", "connect"')
    && source.mcp.includes('track_async("mcp", "disconnect"')
    && source.mcp.includes('track_async("mcp", "trust_change"')
    && source.mcp.includes('track_async("mcp", "enabled_change"')
    && source.mcp.includes('track_async("mcp", "agent_tool_execute"')
    && source.mcp.includes('track_async("mcp", "tool_execute"'),
  "Direct and Agent-triggered MCP lifecycle/tool operations must use the same redacted tracker.");
  requireCheck(source.terminal.includes('track_async("terminal", "session_start"')
    && source.terminal.includes('track_async("terminal", "session_stop"'),
  "Terminal session lifecycle events must be tracked without shell data.");
  requireCheck(source.workspace.includes('track_async("database", "backup"')
    && source.workspace.includes('track_async("database", "integrity_check"')
    && source.workspace.includes('track_async("database", "backup_verify"')
    && source.workspace.includes('track_async("database", "restore_stage"')
    && source.workspace.includes('track_async("database", "restore_cancel"'),
  "Database backup, integrity and restore operations must be tracked without recording file paths.");
  requireCheck(source.agent.includes('track_async("agent", "approval_decision"'),
    "Agent approval/denial decisions must be tracked without action arguments.");
  requireCheck(source.mcp.includes('track_async("mcp", "remove"')
    && source.mcp.includes('track_async("mcp", "approval_prepare"')
    && source.mcp.includes('track_async("mcp", "approval_decision"'),
  "MCP removal and the prepare/decide approval lifecycle must be tracked.");
  requireCheck(source.computer.includes('track_sync("computer", "action_prepare"')
    && source.computer.includes('track_sync("computer", "prepared_action_discard"'),
  "Computer Control preparation/discard must be tracked without logging proposed input.");
  requireCheck(source.app.includes('track_async("provider", "account_save"')
    && source.app.includes('track_async("provider", "account_remove"')
    && source.app.includes('track_async("provider", "account_default"')
    && source.app.includes('track_async("updater", "install"'),
  "Provider account-management and signed-updater operations must be tracked without logging credentials or update URLs.");
  requireCheck(source.agent.includes('track_async("agent", "approval_decision"')
    && source.workspace.includes('track_async("database", "backup"')
    && source.workspace.includes('track_async("database", "integrity_check"')
    && source.workspace.includes('track_async("database", "backup_verify"')
    && source.workspace.includes('track_async("database", "restore_stage"')
    && source.workspace.includes('track_async("database", "restore_cancel"'),
  "Agent approval and database backup/integrity/restore lifecycle must be tracked without arguments or paths.");
  requireCheck(source.mcp.includes('track_async("mcp", "remove"')
    && source.mcp.includes('track_async("mcp", "approval_prepare"')
    && source.mcp.includes('track_async("mcp", "approval_decision"'),
  "MCP removal and approval lifecycle must be tracked without tool arguments.");
  requireCheck(source.computer.includes('track_sync("computer", "action_prepare"')
    && source.computer.includes('track_sync("computer", "prepared_action_discard"'),
  "Computer Control preparation/discard events must be tracked without action contents.");
  requireCheck(source.app.includes('track_async("provider", "account_save"')
    && source.app.includes('track_async("provider", "account_remove"')
    && source.app.includes('track_async("provider", "account_default"')
    && source.app.includes('track_async("updater", "install"'),
  "Provider account and updater operations must be tracked without credentials or URLs.");
  requireCheck(source.computer.includes('track_sync("computer", "control_toggle"')
    && source.computer.includes('track_sync("computer", "emergency_stop"')
    && source.computer.includes('track_async("computer", "screen_capture"')
    && source.computer.includes('track_async("computer", "ui_inspect"')
    && source.computer.includes('track_async("computer", "approved_input"'),
  "Computer Control lifecycle, capture, UI inspection and approved input must be tracked without action payloads.");

  requireCheck(source.windowsWorkflow.includes("XYLORAQ_RELEASE_CHANNEL: preview")
    && source.e2eWorkflow.includes("XYLORAQ_RELEASE_CHANNEL: preview")
    && source.releaseWorkflow.includes("XYLORAQ_RELEASE_CHANNEL: stable"),
  "Preview and Stable build workflows must set explicit, distinct release channels.");
  requireCheck(source.releaseScript.includes('$env:XYLORAQ_RELEASE_CHANNEL = "stable"')
    && source.buildScript.includes("XYLORAQ_RELEASE_CHANNEL"),
  "Release channel changes must trigger a native rebuild and Stable signing must explicitly set the channel.");
  requireCheck(source.syft.includes("spdx-json")
    && source.syft.includes("./node_modules/**")
    && source.syft.includes("./src-tauri/target/**")
    && source.syft.includes("./release-artifacts/**"),
  "The SPDX SBOM configuration must exclude generated dependency/build/release output trees.");
  requireCheck(source.checksum.includes("createHash(\"sha256\")")
    && source.checksum.includes("lstat")
    && source.checksum.includes("isSymbolicLink")
    && source.checksum.includes("SHA256SUMS.txt"),
  "The checksum finalizer must hash regular non-symlink artifacts and refresh SHA256SUMS.txt.");
  requireCheck(source.windowsWorkflow.includes("anchore/sbom-action@66cbf4bc1f1c0d2edc94016e65bc221b6bb0ad6c")
    && source.windowsWorkflow.includes("actions/attest-build-provenance@4d101475d8b20a2381f78447822ac1eab6504dd8")
    && source.windowsWorkflow.includes("actions/attest@1e69f48acb82d1966a394da916b4c1698aa569d6"),
  "The Windows Preview workflow must generate an SPDX SBOM and attest installer provenance.");
  requireCheck(source.releaseWorkflow.includes("anchore/sbom-action@66cbf4bc1f1c0d2edc94016e65bc221b6bb0ad6c")
    && source.releaseWorkflow.includes("actions/attest-build-provenance@4d101475d8b20a2381f78447822ac1eab6504dd8")
    && source.releaseWorkflow.includes("actions/attest@1e69f48acb82d1966a394da916b4c1698aa569d6")
    && source.releaseWorkflow.includes("gh attestation verify")
    && source.releaseWorkflow.includes("attestations: read"),
  "Stable release must attest the signed files/SBOM and verify provenance before draft publication.");

  return failures;
}

const source = {
  frontend: read("src/App.tsx"),
  e2eSpec: read("tests/e2e/desktop-shell.e2e.mjs"),
  diagnostics: read("src-tauri/src/diagnostics.rs"),
  agent: read("src-tauri/src/agent.rs"),
  workspace: read("src-tauri/src/workspace.rs"),
  app: read("src-tauri/src/lib.rs"),
  mcp: read("src-tauri/src/mcp.rs"),
  terminal: read("src-tauri/src/terminal.rs"),
  computer: read("src-tauri/src/computer.rs"),
  settings: read("src/components/SettingsPage.tsx"),
  commands: read("src/lib/tauriCommands.ts"),
  types: read("src/lib/types.ts"),
  releaseScript: read("scripts/build-release.ps1"),
  buildScript: read("src-tauri/build.rs"),
  syft: read(".syft.yaml"),
  checksum: read("scripts/finalize-installer-checksums.mjs"),
  windowsWorkflow: read(".github/workflows/windows-build.yml"),
  e2eWorkflow: read(".github/workflows/tauri-e2e.yml"),
  releaseWorkflow: read(".github/workflows/release-windows.yml"),
};

if (process.argv.includes("--self-test")) {
  const fixtures = [
    ["diagnostics event accepts arbitrary payload fields", { ...source, diagnostics: source.diagnostics.replace("pub operation: String,", "pub operation: String,\n    pub raw_payload: String,") }],
    ["diagnostics logger removes bounded rotation", { ...source, diagnostics: source.diagnostics.replace("const MAX_LOG_FILES: usize = 3;", "const MAX_LOG_FILES: usize = usize::MAX;") }],
    ["preview initializes the database", { ...source, diagnostics: source.diagnostics.replace("database.existing_pool()", "database.pool().await") }],
    ["preview reports provider connectivity without probing", { ...source, diagnostics: source.diagnostics.replace('provider_connectivity: "not_probed"', 'provider_connectivity: "connected"') }],
    ["diagnostics export bypasses explicit confirmation", { ...source, diagnostics: source.diagnostics.replace("if !confirmed", "if false && !confirmed") }],
    ["Settings exports without user confirmation", { ...source, settings: source.settings.replace('const accepted = window.confirm(\n      "Export the reviewed Xyloraq diagnostics report?', 'const accepted = window.alert(\n      "Export the reviewed Xyloraq diagnostics report?') }],
    ["P6 E2E permits Diagnostics export without explicit confirmation", { ...source, e2eSpec: source.e2eSpec.replace('export_diagnostics", { confirmed: false }', '') }],
    ["P6 E2E does not verify Preview updater is disabled", { ...source, e2eSpec: source.e2eSpec.replace('updaterCheck.isEnabled(), false', '') }],
    ["React UI events send page/user content rather than an action enum", { ...source, frontend: source.frontend.replace('recordUiEvent("navigate")', 'recordUiEvent(window.location.href as UiDiagnosticAction)') }],
    ["UI diagnostics no longer enforces a per-minute rate limit", { ...source, diagnostics: source.diagnostics.replace('if rate_limit.1 >= MAX_UI_EVENTS_PER_MINUTE', 'if false') }],
    ["Agent MCP tool events are not tracked", { ...source, mcp: source.mcp.replace('track_async("mcp", "agent_tool_execute"', 'track_async("mcp", "agent_tool_call"') }],
    ["Computer Control input tracking is removed", { ...source, computer: source.computer.replace('track_async("computer", "approved_input"', 'track_async("computer", "input"') }],
    ["database restore lifecycle tracking is removed", { ...source, workspace: source.workspace.replace('track_async("database", "restore_stage"', 'track_async("database", "restore")') }],
    ["Agent approval decisions are not logged", { ...source, agent: source.agent.replace('track_async("agent", "approval_decision"', 'track_async("agent", "approval"') }],
    ["MCP approval decisions are not logged", { ...source, mcp: source.mcp.replace('track_async("mcp", "approval_decision"', 'track_async("mcp", "approval_result"') }],
    ["provider account save is not logged", { ...source, app: source.app.replace('track_async("provider", "account_save"', 'track_async("provider", "save")') }],
    ["signed updater install is not logged", { ...source, app: source.app.replace('track_async("updater", "install"', 'track_async("updater", "apply")') }],
    ["Preview build is mislabelled Stable", { ...source, windowsWorkflow: source.windowsWorkflow.replace("XYLORAQ_RELEASE_CHANNEL: preview", "XYLORAQ_RELEASE_CHANNEL: stable") }],
    ["Stable release omits SBOM generation", { ...source, releaseWorkflow: source.releaseWorkflow.replace("anchore/sbom-action@", "attacker/sbom-action@") }],
    ["Stable release skips provenance verification", { ...source, releaseWorkflow: source.releaseWorkflow.replace("gh attestation verify", "echo skipped") }],
    ["Checksum finalizer omits SHA-256", { ...source, checksum: source.checksum.replace('createHash("sha256")', 'createHash("md5")') }],
    ["Diagnostics export can overwrite an existing file", { ...source, diagnostics: source.diagnostics.replace(".create_new(true)", ".create(true)") }],
    ["Diagnostics export skips flushing the report to disk", { ...source, diagnostics: source.diagnostics.replace(".and_then(|_| file.sync_all())", ".and_then(|_| Ok(()))") }],
    ["Diagnostics UI event rate-limit test is removed", { ...source, diagnostics: source.diagnostics.replace("fn ui_events_enforce_the_per_minute_allowlist_limit()", "fn ui_events_are_unbounded()") }],
    ["Diagnostics log rotation retention test is removed", { ...source, diagnostics: source.diagnostics.replace("fn operation_log_rotation_keeps_only_the_newest_three_archives()", "fn operation_log_rotation_is_unbounded()") }],
  ];
  for (const [label, candidate] of fixtures) {
    if (validate(candidate).length === 0) {
      throw new Error(`Unsafe diagnostics/release fixture was accepted: ${label}`);
    }
  }
  const failures = validate(source);
  if (failures.length) throw new Error(`Current diagnostics/release source rejected: ${failures.join(" | ")}`);
  console.log(`Diagnostics/release source contracts passed; ${fixtures.length} unsafe fixtures were rejected.`);
  process.exit(0);
}

const failures = validate(source);
if (failures.length) {
  console.error("Diagnostics/release source checks failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log("Diagnostics and release source contracts passed.");
