import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");

function validate(source) {
  const failures = [];
  const check = (cond, msg) => { if (!cond) failures.push(msg); };

  // Migration 0020
  check(
    source.migration.includes("CREATE TABLE mcp_remote_endpoints")
      && source.migration.includes("CREATE TABLE browser_sessions")
      && source.migration.includes("CREATE TABLE browser_navigations")
      && source.migration.includes("CREATE TABLE skill_assets")
      && source.migration.includes("CREATE TABLE plugin_manifests")
      && source.migration.includes("CHECK (enabled = 0 OR trusted = 1)"),
    "Migration 0020 must define P7 tables and enforce trust-before-enable for plugins.",
  );

  // Integrated browser safety
  check(
    source.browser.includes("Policy::none()")
      && source.browser.includes("is_blocked_private_or_metadata_ip")
      && source.browser.includes("build_pinned_http_client")
      && source.browser.includes("to_socket_addrs")
      && source.browser.includes("resolve_to_addrs")
      && source.browser.includes("read_body_bounded")
      && source.browser.includes("Refused HTTPS-to-HTTP downgrade redirect")
      && source.browser.includes("MAX_BROWSER_BODY_BYTES")
      && source.browser.includes("untrusted_content: true")
      && !source.browser.includes("std::process::Command"),
    "Integrated browser must block SSRF/DNS-rebinding/downgrade redirects, stream-cap bodies, mark content untrusted, and avoid process execution.",
  );

  // Remote MCP safety
  check(
    source.remoteMcp.includes("if origin != allowed_origin")
      && source.remoteMcp.includes("build_pinned_http_client")
      && source.remoteMcp.includes("read_body_bounded")
      && source.remoteMcp.includes("get_remote_mcp_token_optional")
      && source.remoteMcp.includes("if trusted != 1 || enabled != 1")
      && source.remoteMcp.includes("claim_single_use_remote_approval")
      && source.remoteMcp.includes("if approval_id.trim().is_empty()")
      && source.remoteMcp.includes("untrusted_data: true"),
    "Remote MCP must pin origin/DNS, stream-cap bodies, read tokens from OS keyring, require trust+enabled, require single-use approval ID, audit calls in SQLite, and mark results untrusted.",
  );

  // Credentials OS keyring
  check(
    source.credentials.includes("pub fn save_remote_mcp_token")
      && source.credentials.includes("pub fn get_remote_mcp_token_optional")
      && source.credentials.includes("pub fn remove_remote_mcp_token"),
    "Remote MCP bearer tokens must use the OS credential store.",
  );

  // Plugins and Skill assets
  check(
    source.plugins.includes("is_safe_flat_asset_name")
      && source.plugins.includes("is_reserved_windows_device_name")
      && source.plugins.includes("file_type().is_symlink()")
      && source.plugins.includes("ALLOWED_PLUGIN_CAPABILITIES")
      && source.plugins.includes("if enabled && !trusted")
      && source.plugins.includes("trusted: false,\n        enabled: false")
      && !source.plugins.includes("Command::new"),
    "Plugins and Skill assets must reject symlinks/traversal/reserved Windows names, restrict capabilities, start untrusted/disabled, and never execute scripts.",
  );

  // Storage schema version check
  check(
    /LATEST_SCHEMA_VERSION:\s*i64\s*=\s*(2[0-9]|[3-9]\d)/.test(source.storage)
      && source.storage.includes('"mcp_remote_endpoints"')
      && source.storage.includes('"browser_sessions"')
      && source.storage.includes('"plugin_manifests"'),
    "Storage schema version and backup validation must include P7 tables.",
  );

  // Wiring
  check(
    source.lib.includes("mod browser;")
      && source.lib.includes("mod remote_mcp;")
      && source.lib.includes("mod plugins;")
      && source.lib.includes("browser::browser_navigate")
      && source.lib.includes("remote_mcp::save_remote_mcp_server")
      && source.lib.includes("plugins::register_plugin_manifest"),
    "Tauri must register all P7 browser, remote MCP, and plugin commands.",
  );

  // Chat-first UI
  check(
    source.agentChatPanel.includes("<ChatBrowserSection")
      && source.pluginsPanel.includes("<RemoteExtensionsSection")
      && source.remoteExtensions.includes('type="password"'),
    "P7 browser must live in Chat, and remote MCP/plugins must live in Extensions with masked token input.",
  );

  return failures;
}

const source = {
  migration: read("src-tauri/migrations/0020_p7_browser_mcp_plugins.sql"),
  browser: read("src-tauri/src/browser.rs"),
  remoteMcp: read("src-tauri/src/remote_mcp.rs"),
  credentials: read("src-tauri/src/credentials.rs"),
  plugins: read("src-tauri/src/plugins.rs"),
  storage: read("src-tauri/src/storage/mod.rs"),
  lib: read("src-tauri/src/lib.rs"),
  agentChatPanel: read("src/components/AgentChatPanel.tsx"),
  pluginsPanel: read("src/components/PluginsPanel.tsx"),
  remoteExtensions: read("src/components/RemoteExtensionsSection.tsx"),
};

if (process.argv.includes("--self-test")) {
  const unsafe = [
    ["allow browser redirects automatically", { ...source, browser: source.browser.replace("Policy::none()", "Policy::default()") }],
    ["remove browser SSRF IP block", { ...source, browser: source.browser.replaceAll("is_blocked_private_or_metadata_ip", "always_false") }],
    ["mark browser page trusted", { ...source, browser: source.browser.replace("untrusted_content: true", "untrusted_content: false") }],
    ["drop remote MCP origin pin", { ...source, remoteMcp: source.remoteMcp.replace("if origin != allowed_origin", "if false") }],
    ["bypass remote MCP approval", { ...source, remoteMcp: source.remoteMcp.replace("if approval_id.trim().is_empty()", "if false") }],
    ["bypass remote MCP trust check", { ...source, remoteMcp: source.remoteMcp.replaceAll("if trusted != 1 || enabled != 1", "if false") }],
    ["enable plugin before trust", { ...source, plugins: source.plugins.replace("if enabled && !trusted", "if false") }],
    ["unmask remote MCP token field", { ...source, remoteExtensions: source.remoteExtensions.replace('type="password"', 'type="text"') }],
  ];
  const baseFailures = validate(source);
  if (baseFailures.length) {
    throw new Error("Current P7 source rejected: " + baseFailures.join(" | "));
  }
  for (const [label, candidate] of unsafe) {
    if (validate(candidate).length === 0) {
      throw new Error("Unsafe P7 fixture accepted: " + label);
    }
  }
  console.log(`P7 ecosystem check self-test passed (${unsafe.length} unsafe fixtures rejected).`);
  process.exit(0);
}

const failures = validate(source);
if (failures.length) {
  console.error("P7 ecosystem source checks failed:");
  for (const f of failures) console.error("- " + f);
  process.exit(1);
}
console.log("P7 ecosystem source checks passed.");
