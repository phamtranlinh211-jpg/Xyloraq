import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");

export function validateConversationManagement(source) {
  const errors = [];
  const requireCheck = (condition, message) => { if (!condition) errors.push(message); };

  requireCheck(source.migration.includes("ADD COLUMN pinned_at INTEGER"), "Migration must persist pin state.");
  requireCheck(source.migration.includes("ADD COLUMN archived_at INTEGER"), "Migration must persist archive state.");
  requireCheck(source.migration.includes("ADD COLUMN locked_at INTEGER"), "Migration must persist read-only lock state.");
  requireCheck(source.storage.includes("LATEST_SCHEMA_VERSION: i64 = 19") || /LATEST_SCHEMA_VERSION:\s*i64\s*=\s*(1[0-9]|[2-9]\d)/.test(source.storage), "Storage schema version must include migration 0010 or newer.");

  for (const field of ["pinned_at", "archived_at", "locked_at"]) {
    requireCheck(source.workspace.includes(`pub ${field}: Option<i64>`), `Conversation summary must expose ${field}.`);
    requireCheck(source.types.includes(field.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase()) + ": number | null"), `Frontend type must expose ${field}.`);
  }

  const commands = [
    "list_archived_conversations",
    "set_conversation_pinned",
    "set_conversation_archived",
    "set_conversation_locked",
    "move_conversation_to_project",
    "export_conversation_markdown",
  ];
  for (const command of commands) {
    requireCheck(source.workspace.includes(`pub async fn ${command}`), `Backend command ${command} is missing.`);
    requireCheck(source.commands.includes(`${command}:`), `Typed IPC command ${command} is missing.`);
    requireCheck(source.lib.includes(`workspace::${command}`), `Tauri handler ${command} is not registered.`);
  }

  requireCheck(source.workspace.includes("c.archived_at IS NULL"), "Normal conversation list must exclude archived conversations.");
  requireCheck(source.workspace.includes("c.pinned_at IS NOT NULL) DESC"), "Pinned conversations must sort above recent conversations.");
  requireCheck(source.workspace.includes("locked_at IS NULL AND archived_at IS NULL"), "Rename must reject read-only/archived conversations.");
  requireCheck(source.workspace.includes("DELETE FROM conversations WHERE id = ? AND locked_at IS NULL"), "Delete must reject locked conversations.");
  requireCheck(source.workspace.includes("SELECT locked_at, archived_at FROM conversations WHERE id = ?"), "Message inserts must check conversation lock/archive state transactionally.");
  requireCheck(source.workspace.includes("c.locked_at IS NULL AND c.archived_at IS NULL"), "Message updates must reject locked/archived conversations.");
  requireCheck(source.workspace.includes("Stop the active response before archiving"), "Archive must reject in-flight responses.");
  requireCheck(source.workspace.includes("Stop the active response before locking"), "Lock must reject in-flight responses.");
  requireCheck(source.workspace.includes(".create_new(true)"), "Conversation export must never overwrite a destination file.");
  requireCheck(source.workspace.includes("file.sync_all()"), "Conversation export must flush its contents to disk.");

  for (const label of ["Pin", "Rename", "Export / Share", "Lock (read-only)", "Move to project", "Archive", "Delete"]) {
    requireCheck(source.sidebar.includes(label), `Sidebar menu action ${label} is missing.`);
  }
  requireCheck(source.sidebar.includes("aria-haspopup=\"menu\""), "Conversation action trigger must expose its menu relationship.");
  requireCheck(source.sidebar.includes('<div className="conversation-move-submenu" role="group"')
    && source.sidebar.includes('role="menuitem" key={project.id}')
    && source.sidebar.includes('role="menuitem" onClick={() => { void onMoveConversation'),
    "Move-to-project submenu options must be exposed as keyboard-navigable menu items.");
  requireCheck(source.sidebar.includes("role=\"menuitem\""), "Conversation action entries must use menuitem semantics.");
  requireCheck(source.sidebar.includes("Pinned conversations") && source.sidebar.includes("Archived conversations"), "Pinned and archived sections must be available.");
  requireCheck(source.sidebar.includes("disabled title=\"Local conversations do not have a working shareable deep link yet.\""), "Copy link must remain unavailable until deep-link handling exists.");

  requireCheck(source.navigation.includes("navigationRequestRef = useRef(0)") && source.navigation.includes("const navigationRequest = ++navigationRequestRef.current"), "Conversation navigation must allocate a monotonically increasing request identity.");
  requireCheck(source.navigation.includes("if (navigationRequest !== navigationRequestRef.current) return;"), "Stale conversation navigation responses must not commit state.");
  const loadIndex = source.navigation.indexOf('invokeTyped(invoke, "load_conversation"');
  const loadGuardIndex = source.navigation.indexOf("if (navigationRequest !== navigationRequestRef.current) return;", loadIndex);
  const mapMessagesIndex = source.navigation.indexOf("mapPersistedMessages(data);", loadIndex);
  const loadedConversationCommitIndex = source.navigation.indexOf("setActiveConversationId(data.conversation.id);", loadIndex);
  requireCheck(loadIndex >= 0 && loadGuardIndex > loadIndex && mapMessagesIndex > loadGuardIndex && loadedConversationCommitIndex > mapMessagesIndex, "Conversation loads must reject stale responses before mapping or committing messages.");
  const createIndex = source.navigation.indexOf('invokeTyped(invoke, "create_conversation"');
  const createGuardIndex = source.navigation.indexOf("if (navigationRequest !== navigationRequestRef.current) return;", createIndex);
  const activeIdIndex = source.navigation.indexOf("setActiveConversationId(conversation.id);", createIndex);
  requireCheck(createIndex >= 0 && createGuardIndex > createIndex && activeIdIndex > createGuardIndex, "New Chat must recheck navigation identity after creation before committing its active ID.");

  requireCheck(source.app.includes("handleTogglePinConversation") && source.app.includes("handleArchiveConversation"), "App must connect pin and archive handlers.");
  requireCheck(source.app.includes("handleToggleConversationLock") && source.app.includes("handleMoveConversation"), "App must connect lock and move handlers.");
  requireCheck(source.app.includes("handleShareConversation") && source.app.includes("handleDeleteConversation"), "App must connect export and delete handlers.");
  requireCheck(source.chat.includes("conversationReadOnly") && source.chat.includes("disabled={conversationReadOnly"), "Chat composer must be read-only for locked/archived conversations.");

  requireCheck(source.e2e.includes('it("manages conversation pinning, read-only state, project movement, archive, export and deletion"'), "Windows desktop E2E must exercise the conversation management journey.");
  for (const action of [
    'findMenuItem(menu, "Pin")',
    'findMenuItem(menu, "Rename")',
    'findMenuItem(menu, "Lock (read-only)")',
    'findMenuItem(menu, "Move to project")',
    'findMenuItem(menu, "Unpin")',
    'findMenuItem(menu, "Export / Share")',
    'findMenuItem(menu, "Archive")',
    'findMenuItem(menu, "Restore")',
    'findMenuItem(menu, "Delete")',
  ]) {
    requireCheck(source.e2e.includes(action), `Desktop E2E is missing a conversation action: ${action}.`);
  }
  requireCheck(source.e2e.includes('invokeNativeCommand("save_message"') && source.e2e.includes("locked read-only"), "Desktop E2E must prove the native message write guard rejects a locked conversation.");
  const requiredCollectionSelectors = [
    "menu." + "$$('[role=\"menuitem\"]')",
    '$(".pinned-section").' + '$$(".sidebar-conversation-title")',
    "moveSubmenu." + '$$("button")',
    '$(".recent-section").' + '$$(".sidebar-conversation-title")',
  ];
  for (const selector of requiredCollectionSelectors) {
    requireCheck(source.e2e.includes(selector), `Desktop E2E must use array selectors when iterating conversation elements: ${selector}.`);
  }
  requireCheck(source.workflow.includes("runs-on: windows-2022"), "Tauri WebView2 E2E must use the compatible Windows runner.");
  requireCheck(source.cargo.includes('wdio = ["dep:tauri-plugin-wdio"]') && source.cargo.includes('tauri-plugin-wdio = { version = "=2.0.0", optional = true }'), "WDIO Rust dependency must remain optional and test-feature gated.");
  requireCheck(source.lib.includes('#[cfg(feature = "wdio")]') && source.lib.includes("builder.plugin(tauri_plugin_wdio::init())"), "Native WDIO plugin must only register in feature-enabled E2E builds.");
  requireCheck(source.capabilities.includes('"wdio:default"') && source.tauri.includes('"capabilities": ["default"]'), "WDIO permissions must be isolated from the normal release capability set.");
  requireCheck(source.main.includes('import("@wdio/tauri-plugin")') && source.vite.includes("wdio-plugin-stub.ts"), "Frontend WDIO bridge must only load in dedicated E2E builds.");
  requireCheck(source.workflow.includes("npm run test:e2e:install") && source.workflow.includes("cargo build --locked --features wdio") && source.workflow.includes("TAURI_CONFIG:") && source.workflow.includes('VITE_XYLORAQ_WDIO: "true"'), "Windows E2E workflow must compile the isolated Rust and frontend WDIO bridge.");
  requireCheck(source.e2e.includes("browser.tauri.execute") && !source.e2e.includes("window.__TAURI_INTERNALS__"), "Native E2E commands must use the supported WDIO Tauri execute API.");
  requireCheck(source.wdio.includes("captureBackendLogs: true") && source.wdio.includes("captureFrontendLogs: true"), "Desktop E2E must capture frontend/backend logs for diagnostics.");

  requireCheck(source.styles.includes("@keyframes conversation-menu-enter"), "Conversation menu must have an entrance animation.");
  requireCheck(source.styles.includes("@keyframes conversation-row-enter"), "Conversation rows must animate into their organization groups.");
  requireCheck(source.styles.includes("@media (prefers-reduced-motion: reduce)"), "Conversation animation must honor reduced-motion preferences.");

  return errors;
}

if (process.argv.includes("--self-test")) {
  const fixture = {
    migration: "ALTER TABLE conversations ADD COLUMN pinned_at INTEGER; ALTER TABLE conversations ADD COLUMN archived_at INTEGER; ALTER TABLE conversations ADD COLUMN locked_at INTEGER;",
    storage: "const LATEST_SCHEMA_VERSION: i64 = 19;",
    workspace: [
      "pub pinned_at: Option<i64>",
      "pub archived_at: Option<i64>",
      "pub locked_at: Option<i64>",
      "pub async fn list_archived_conversations",
      "pub async fn set_conversation_pinned",
      "pub async fn set_conversation_archived",
      "pub async fn set_conversation_locked",
      "pub async fn move_conversation_to_project",
      "pub async fn export_conversation_markdown",
      "c.archived_at IS NULL",
      "(c.pinned_at IS NOT NULL) DESC",
      "locked_at IS NULL AND archived_at IS NULL",
      "DELETE FROM conversations WHERE id = ? AND locked_at IS NULL",
      "SELECT locked_at, archived_at FROM conversations WHERE id = ?",
      "c.locked_at IS NULL AND c.archived_at IS NULL",
      "Stop the active response before archiving",
      "Stop the active response before locking",
      ".create_new(true)",
      "file.sync_all()",
    ].join("\n"),
    types: "pinnedAt: number | null; archivedAt: number | null; lockedAt: number | null;",
    commands: [
      "list_archived_conversations:",
      "set_conversation_pinned:",
      "set_conversation_archived:",
      "set_conversation_locked:",
      "move_conversation_to_project:",
      "export_conversation_markdown:",
    ].join("\n"),
    lib: [
      '#[cfg(feature = "wdio")]',
      "builder.plugin(tauri_plugin_wdio::init())",
      "workspace::list_archived_conversations",
      "workspace::set_conversation_pinned",
      "workspace::set_conversation_archived",
      "workspace::set_conversation_locked",
      "workspace::move_conversation_to_project",
      "workspace::export_conversation_markdown",
    ].join("\n"),
    sidebar: [
      "Pin", "Rename", "Export / Share", "Lock (read-only)", "Move to project", "Archive", "Delete",
      'aria-haspopup="menu"', 'role="menuitem"', '<div className="conversation-move-submenu" role="group"',
      'role="menuitem" key={project.id}', 'role="menuitem" onClick={() => { void onMoveConversation',
      "Pinned conversations", "Archived conversations",
      'disabled title="Local conversations do not have a working shareable deep link yet."',
    ].join("\n"),
    navigation: 'navigationRequestRef = useRef(0); const navigationRequest = ++navigationRequestRef.current; invokeTyped(invoke, "load_conversation"); if (navigationRequest !== navigationRequestRef.current) return; mapPersistedMessages(data); setActiveConversationId(data.conversation.id); invokeTyped(invoke, "create_conversation"); if (navigationRequest !== navigationRequestRef.current) return; setActiveConversationId(conversation.id);',
    app: "handleTogglePinConversation handleArchiveConversation handleToggleConversationLock handleMoveConversation handleShareConversation handleDeleteConversation",
    chat: "conversationReadOnly disabled={conversationReadOnly}",
    e2e: [
      "browser.tauri.execute",
      'it("manages conversation pinning, read-only state, project movement, archive, export and deletion"',
      'findMenuItem(menu, "Pin")',
      'findMenuItem(menu, "Rename")',
      'findMenuItem(menu, "Lock (read-only)")',
      'findMenuItem(menu, "Move to project")',
      'findMenuItem(menu, "Unpin")',
      'findMenuItem(menu, "Export / Share")',
      'findMenuItem(menu, "Archive")',
      'findMenuItem(menu, "Restore")',
      'findMenuItem(menu, "Delete")',
      'invokeNativeCommand("save_message")',
      "locked read-only",
      "menu." + "$$('[role=\"menuitem\"]')",
      '$(".pinned-section").' + '$$(".sidebar-conversation-title")',
      "moveSubmenu." + '$$("button")',
      '$(".recent-section").' + '$$(".sidebar-conversation-title")',
    ].join("\\n"),
    workflow: 'runs-on: windows-2022\nnpm run test:e2e:install\ncargo build --locked --features wdio\nTAURI_CONFIG:\nVITE_XYLORAQ_WDIO: "true"',
    wdio: "captureBackendLogs: true; captureFrontendLogs: true;",
    cargo: 'wdio = ["dep:tauri-plugin-wdio"]\ntauri-plugin-wdio = { version = "=2.0.0", optional = true }',
    capabilities: '"wdio:default"',
    tauri: '"capabilities": ["default"]',
    main: 'import("@wdio/tauri-plugin")',
    vite: "wdio-plugin-stub.ts",
    styles: "@keyframes conversation-menu-enter @keyframes conversation-row-enter @media (prefers-reduced-motion: reduce)",
  };

  const assert = (condition, label) => { if (!condition) throw new Error(`Conversation management self-test failed: ${label}`); };
  assert(validateConversationManagement(fixture).length === 0, "valid source fixture should pass");

  const unsafe = [
    ["missing archive migration", { migration: fixture.migration.replace("archived_at", "missing_archive") }],
    ["missing lock migration", { migration: fixture.migration.replace("locked_at", "missing_lock") }],
    ["wrong schema version", { storage: "const LATEST_SCHEMA_VERSION: i64 = 9;" }],
    ["missing lock command registration", { lib: fixture.lib.replace("workspace::set_conversation_locked", "") }],
    ["locked messages accepted", { workspace: fixture.workspace.replace("SELECT locked_at, archived_at FROM conversations WHERE id = ?", "") }],
    ["delete bypasses lock", { workspace: fixture.workspace.replace("DELETE FROM conversations WHERE id = ? AND locked_at IS NULL", "DELETE FROM conversations WHERE id = ?") }],
    ["export overwrites existing file", { workspace: fixture.workspace.replace(".create_new(true)", ".create(true)") }],
    ["copy link shown without deep-link support", { sidebar: fixture.sidebar.replace('disabled title="Local conversations do not have a working shareable deep link yet."', "") }],
    ["project submenu actions lack menu semantics", { sidebar: fixture.sidebar.replace('role="menuitem" key={project.id}', "") }],
    ["reduced motion ignored", { styles: fixture.styles.replace("@media (prefers-reduced-motion: reduce)", "") }],
    ["stale navigation response commits", { navigation: fixture.navigation.replaceAll("if (navigationRequest !== navigationRequestRef.current) return;", "") }],
    ["missing conversation desktop E2E", { e2e: fixture.e2e.replace("manages conversation pinning", "old E2E journey") }],
    ["incompatible WebView2 runner", { workflow: "runs-on: windows-latest" }],
    ["native WDIO plugin omitted", { lib: fixture.lib.replace("builder.plugin(tauri_plugin_wdio::init())", "") }],
    ["WDIO permissions exposed in release", { tauri: '"capabilities": ["default", "wdio"]' }],
    ["native E2E bypasses WDIO execute API", { e2e: fixture.e2e.replace("browser.tauri.execute", "browser.execute") }],
    ["single element used as a collection", { e2e: fixture.e2e.replace("menu." + "$$(", "menu." + "$(") }],
  ];
  for (const [label, changes] of unsafe) {
    const candidate = { ...fixture, ...changes };
    assert(validateConversationManagement(candidate).length > 0, `unsafe fixture must be rejected: ${label}`);
  }
  console.log(`Conversation management self-test passed (${unsafe.length} unsafe fixtures rejected).`);
  process.exit(0);
}

const source = {
  migration: read("src-tauri/migrations/0010_conversation_management.sql"),
  storage: read("src-tauri/src/storage/mod.rs"),
  workspace: read("src-tauri/src/workspace.rs"),
  types: read("src/lib/types.ts"),
  commands: read("src/lib/tauriCommands.ts"),
  lib: read("src-tauri/src/lib.rs"),
  sidebar: read("src/components/Sidebar.tsx"),
  navigation: read("src/lib/useConversationActions.ts"),
  app: read("src/App.tsx"),
  chat: read("src/components/ChatWorkspace.tsx"),
  e2e: read("tests/e2e/desktop-shell.e2e.mjs"),
  workflow: read(".github/workflows/tauri-e2e.yml"),
  wdio: read("wdio.tauri.conf.mjs"),
  cargo: read("src-tauri/Cargo.toml"),
  capabilities: read("src-tauri/capabilities/wdio.json"),
  tauri: read("src-tauri/tauri.conf.json"),
  main: read("src/main.tsx"),
  vite: read("vite.config.ts"),
  styles: read("src/styles/shell-components.css") + read("src/styles/feature-styles.css"),
};
const errors = validateConversationManagement(source);
if (errors.length) {
  console.error("Conversation management source check failed:");
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}
console.log("Conversation management source contract passed.");
