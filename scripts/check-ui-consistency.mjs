import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { normalizePaletteText, scorePaletteMatch, rankPaletteItems } from '../src/lib/paletteSearch.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

function runPaletteSearchBehaviorTests() {
  const assert = (condition, label) => {
    if (!condition) throw new Error(`Palette search behavior test failed: ${label}`);
  };

  assert(normalizePaletteText("Đặng Thị Hồng") === "dang thi hong", "Vietnamese accents and đ/Đ normalize to ASCII");

  const exactScore = scorePaletteMatch("xyl", ["Xyl"]);
  const prefixScore = scorePaletteMatch("xyl", ["Xyloraq"]);
  const wordStartScore = scorePaletteMatch("tool", ["Workspace tool settings"]);
  const substringScore = scorePaletteMatch("pace", ["workspace"]);
  const fuzzyScore = scorePaletteMatch("xyrq", ["Xyloraq"]);
  assert(exactScore === 100, "exact matches receive the top score");
  assert(prefixScore === 88, "prefix score is deterministic");
  assert(wordStartScore === 76, "word-start matches outrank substrings");
  assert(Math.abs(substringScore - 60) < 0.0001, "substring score reflects the match offset");
  assert(Math.abs(fuzzyScore - 30) < 0.0001, "fuzzy subsequence score penalizes gaps");
  assert(scorePaletteMatch("xq", ["Xyloraq"]) === 0, "short tokens do not use fuzzy fallback");

  const ordered = rankPaletteItems(
    [
      { id: "substring", label: "prexylsuffix" },
      { id: "word", label: "Workspace Xyloraq" },
      { id: "prefix", label: "Xyloraq" },
      { id: "exact", label: "Xyl" },
    ],
    (item) => [item.label],
    "xyl",
  );
  assert(ordered.map((item) => item.id).join(",") === "exact,prefix,word,substring", "ranking sorts exact, prefix, word and substring matches");

  const ties = rankPaletteItems(
    [
      { id: "first", label: "Bảo" },
      { id: "second", label: "Bao" },
      { id: "prefix", label: "Bao mật" },
    ],
    (item) => [item.label],
    "bao",
  );
  assert(ties.map((item) => item.id).join(",") === "first,second,prefix", "equal scores preserve source order");

  const crossField = rankPaletteItems(
    [{ id: "cross", title: "Bảo mật", project: "Xyloraq" }],
    (item) => [item.title, item.project],
    "bao xyl",
  );
  assert(crossField.length === 1 && crossField[0].id === "cross", "multi-token queries can match across item fields");

  const missingToken = rankPaletteItems(
    [{ id: "incomplete", label: "Bảo mật" }],
    (item) => [item.label],
    "bao missing",
  );
  assert(missingToken.length === 0, "every query token must match");

  const original = [{ id: "one", label: "One" }, { id: "two", label: "Two" }];
  assert(rankPaletteItems(original, (item) => [item.label], "  ") === original, "empty queries preserve the original list and order");
  console.log("Palette search behavior tests passed (11 assertions).");
}

runPaletteSearchBehaviorTests();

function extractThemeTokens(styles, dark) {
  const match = dark
    ? styles.match(/:root\[data-theme=['"]dark['"]\]\s*\{([^{}]*)\}/)
    : styles.match(/:root\s*\{([^{}]*)\}/);
  if (!match) return null;
  const values = Object.fromEntries(
    [...match[1].matchAll(/--([a-z-]+):\s*(#[0-9a-f]{3}(?:[0-9a-f]{3})?)\s*;/gi)]
      .map((entry) => [entry[1], entry[2]]),
  );
  return { readColor: (name) => values[name] ?? null };
}

function relativeLuminance(hex) {
  const raw = hex.replace("#", "");
  const expanded = raw.length === 3 ? [...raw].map((value) => value + value).join("") : raw;
  if (!/^[0-9a-f]{6}$/i.test(expanded)) return null;
  const [red, green, blue] = [0, 2, 4].map((index) => parseInt(expanded.slice(index, index + 2), 16) / 255);
  const linear = (value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

function contrastRatio(foreground, background) {
  const foregroundLuminance = relativeLuminance(foreground);
  const backgroundLuminance = relativeLuminance(background);
  if (foregroundLuminance === null || backgroundLuminance === null) return 0;
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

function hasReadableThemeTokens(styles) {
  const themes = [
    { name: "light", dark: false },
    { name: "dark", dark: true },
  ];
  const foregroundNames = ["text", "text-strong", "text-muted", "text-faint", "accent-strong"];
  const surfaceNames = ["app-bg", "surface", "surface-soft", "surface-hover", "surface-active", "sidebar-bg"];

  return themes.every((theme) => {
    const tokens = extractThemeTokens(styles, theme.dark);
    if (!tokens) return false;
    const foregrounds = foregroundNames.map((name) => tokens.readColor(name));
    const surfaces = surfaceNames.map((name) => tokens.readColor(name));
    if (foregrounds.some((value) => value === null) || surfaces.some((value) => value === null)) return false;
    return foregrounds.every((foreground) =>
      surfaces.every((surface) => contrastRatio(foreground, surface) >= 4.5),
    );
  });
}

function readMediaQueryBlock(styles, query) {
  const queryStart = styles.indexOf(query);
  if (queryStart < 0) return "";
  const blockStart = styles.indexOf("{", queryStart);
  if (blockStart < 0) return "";

  let depth = 0;
  for (let index = blockStart; index < styles.length; index += 1) {
    if (styles[index] === "{") depth += 1;
    if (styles[index] === "}") {
      depth -= 1;
      if (depth === 0) return styles.slice(blockStart + 1, index);
    }
  }

  return "";
}

function extractRegisteredTauriCommands(source) {
  const marker = "tauri::generate_handler![";
  const start = source.indexOf(marker);
  if (start < 0) return [];
  const open = source.indexOf("[", start);
  if (open < 0) return [];

  let depth = 0;
  let close = -1;
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === "[") depth += 1;
    if (source[index] === "]") {
      depth -= 1;
      if (depth === 0) {
        close = index;
        break;
      }
    }
  }
  if (close < 0) return [];

  return source.slice(open + 1, close)
    .split(/\r?\n/)
    .map((entry) => entry.trim().replace(/,$/, ""))
    .filter(Boolean)
    .map((entry) => entry.split("::").at(-1))
    .filter((name) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(name));
}

function extractTypedTauriCommands(source) {
  const marker = source.indexOf("export interface TauriCommandMap");
  const open = marker >= 0 ? source.indexOf("{", marker) : -1;
  if (open < 0) return [];

  const commands = [];
  let depth = 1;
  let memberStart = open + 1;
  let quote = "";
  let escaped = false;

  const appendMember = (end) => {
    const member = source.slice(memberStart, end).trim();
    const match = member.match(/^([a-z][a-z0-9_]*):\s*\{/);
    if (match) commands.push(match[1]);
  };

  for (let index = open + 1; index < source.length; index += 1) {
    const character = source[index];
    if (quote) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === quote) quote = "";
      continue;
    }
    if (character === '"' || character === "'" || character === String.fromCharCode(96)) {
      quote = character;
      continue;
    }
    if (character === "{") {
      depth += 1;
      continue;
    }
    if (character === "}") {
      if (depth === 1) {
        appendMember(index);
        break;
      }
      depth -= 1;
      continue;
    }
    if (depth === 1 && (character === ";" || character === "\n")) {
      appendMember(index);
      memberStart = index + 1;
    }
  }
  return commands;
}

export function validateUiConsistency({ version, rustLib, app, appPageContent, focusManagement, dialogKeyboard, componentTestRuntime, componentTests, componentTestCommand, agentTypes, searchPalette, searchPaletteHook, searchPaletteActionsHook, searchPaletteModel, globalShortcutsHook, databaseMaintenanceHook, windowActionsHook, appNavigationHook, appPreferences, workspacePersistence, toastHook, providerAccountsHook, providerHubPanel, workspaceCollections, projectActions, libraryActions, chatStreaming, chatHistory, pageHeading, agentJournal, nativeRuntimeHook, persistedMessageMapper, conversationActions, errorTextUtil, tauriCommands, ipcTypes, projectPermissionPanel, paletteSearch, terminalWorkspace, agentTasksPage, computerControl, secondaryPage, settingsPage, projectsPage, libraryPage, titleBar, sidebar, chatWorkspace, workModeMenu, pluginsPanel, skillsCatalog, skillsPanel, styles, stylesEntry, credentials, providers, readme, e2eInstallCommand, e2eRunCommand, wdioE2eConfig, wdioE2eSpec, wdioE2eWorkflow, mcpE2eFixture, nativeTerminal = '', nativeAgent = '', nativeProviders = '', nativeDevtools = '', providerE2eFixture = '', nativeComputer = '', nativeLib = '', agentChatPanel = '', nativeSandbox = '', nativeWorkspace, nativeStorage, computerTargetFixture, windowsFileDialogFixture }) {
  const errors = [];
  const mcpCancelTitle = 'cancels the MCP process consent dialog without starting a server';
  const mcpCancelStart = wdioE2eSpec.indexOf(`it("${mcpCancelTitle}"`);
  const mcpCancelNextTest = mcpCancelStart >= 0 ? wdioE2eSpec.indexOf('\n  it(', mcpCancelStart + 1) : -1;
  const mcpCancelJourney = mcpCancelStart >= 0
    ? wdioE2eSpec.slice(mcpCancelStart, mcpCancelNextTest >= 0 ? mcpCancelNextTest : undefined)
    : "";
  const requireCheck = (condition, message) => { if (!condition) errors.push(message); };
  requireCheck(app.includes('projectsPage: {')
    && app.includes('onChooseProjectFolder: chooseProjectFolder,')
    && app.includes('onCreateProject: createProject,')
    && app.includes('onSelectProject: openProject,')
    && secondaryPage.includes('import ProjectsPage, { type ProjectsPageProps } from "./ProjectsPage";')
    && secondaryPage.includes('projectsPage: Omit<ProjectsPageProps, "active">;')
    && secondaryPage.includes('<ProjectsPage active={page === "projects"} {...projectsPage} />')
    && !secondaryPage.includes('{page === "projects" && <ProjectsPage')
    && !secondaryPage.includes('const [projectFormOpen')
    && !secondaryPage.includes('async function submitProject(')
    && projectsPage.includes('export interface ProjectsPageProps')
    && projectsPage.includes('loadStatus: "loading" | "ready" | "unavailable" | "error"')
    && projectsPage.includes('aria-busy={loadStatus === "loading"}')
    && projectsPage.includes('loadStatus === "loading"')
    && projectsPage.includes("Loading saved projects…")
    && projectsPage.includes('role="status" aria-live="polite" aria-atomic="true"')
    && projectsPage.includes('Projects require the desktop app')
    && projectsPage.includes('!runtimeReady ? (')
    && projectsPage.includes("Projects couldn't be loaded")
    && componentTests.includes('Runtime metadata request failed')
    && componentTests.includes('Retry loading projects')
    && projectsPage.includes('Retry loading projects')
    && projectsPage.includes('disabled={!runtimeReady || loadStatus !== "ready"}')
    && componentTests.includes('Loading saved projects')
    && componentTests.includes('Project database unavailable')
    && componentTests.includes('Projects require the desktop app')
    && projectsPage.includes('const [projectFormOpen, setProjectFormOpen] = useState(false);')
    && projectsPage.includes('if (!active) return null;')
    && projectsPage.includes('await onCreateProject(projectName.trim(), selectedFolder.path, projectInstructions.trim())')
    && projectsPage.includes('setProjectFormOpen(false);')
    && projectsPage.includes('setSelectedFolder(null);')
    && projectsPage.includes('await onSelectProject(project.id);')
    && projectsPage.includes('<ProjectPermissionPanel projectId={project.id} runtimeReady={runtimeReady} onToast={onToast} />'),
    'Projects page UI and registration flow must live in an always-mounted feature component, retain its draft state across secondary-page switches, and mount permission panels only while active.');
  requireCheck(app.includes('libraryPage: {')
    && (app.includes('onImportFiles: importLibraryFiles,') || app.includes('onImportFiles: async () => { await importLibraryFiles(); },'))
    && app.includes('const imported = await importLibraryFiles({ showToast: false });')
    && libraryActions.includes('return imported;')
    && app.includes('onRemoveAttachment: removeLibraryAttachment,')
    && secondaryPage.includes('import LibraryPage, { type LibraryPageProps } from "./LibraryPage";')
    && secondaryPage.includes('libraryPage: Omit<LibraryPageProps, "active">;')
    && secondaryPage.includes('<LibraryPage active={page === "library"} {...libraryPage} />')
    && !secondaryPage.includes('{page === "library" && <LibraryPage')
    && !secondaryPage.includes('const [libraryBusy')
    && !secondaryPage.includes('async function importFiles(')
    && !secondaryPage.includes('function formatBytes(')
    && libraryPage.includes('export interface LibraryPageProps')
    && libraryPage.includes('loadStatus: "loading" | "ready" | "unavailable" | "error"')
    && libraryPage.includes('aria-busy={loadStatus === "loading"}')
    && libraryPage.includes('loadStatus === "loading"')
    && libraryPage.includes("Loading local Library metadata…")
    && libraryPage.includes('role="status" aria-live="polite" aria-atomic="true"')
    && libraryPage.includes('Library requires the desktop app')
    && libraryPage.includes("Library couldn't be loaded")
    && libraryPage.includes('Retry loading Library')
    && libraryPage.includes('disabled={libraryBusy || loadStatus !== "ready"}')
    && componentTests.includes('Loading local Library metadata')
    && componentTests.includes('Library database unavailable')
    && componentTests.includes('Library requires the desktop app')
    && libraryPage.includes('const [libraryBusy, setLibraryBusy] = useState(false);')
    && libraryPage.includes('if (!active) return null;')
    && libraryPage.includes('await onImportFiles();')
    && libraryPage.includes('onToast(error instanceof Error ? error.message : String(error));')
    && libraryPage.includes('setLibraryBusy(false);')
    && libraryPage.includes('onRemoveAttachment(file.id)')
    && libraryPage.includes('formatBytes(file.sizeBytes)')
    && libraryPage.includes('1024 * 1024')
    && libraryPage.includes('1024 * 1024 * 1024'),
    'Library list/import/remove UI and local busy state must live in an always-mounted LibraryPage, with size formatting and existing error feedback preserved.');
  requireCheck(app.includes('settingsPage: {')
    && app.includes('onBackupDatabase: backupDatabase,')
    && app.includes('onCheckDatabaseIntegrity: checkDatabaseIntegrity,')
    && app.includes('onVerifyDatabaseBackup: verifyDatabaseBackup,')
    && app.includes('onStageDatabaseRestore: stageDatabaseRestore,')
    && app.includes('onCancelDatabaseRestore: cancelDatabaseRestore,')
    && secondaryPage.includes('import SettingsPage, { type SettingsPageProps } from "./SettingsPage";')
    && secondaryPage.includes('settingsPage: Omit<SettingsPageProps, "active">;')
    && secondaryPage.includes('<SettingsPage active={page === "settings"} {...settingsPage} />')
    && !secondaryPage.includes('{page === "settings" && <SettingsPage')
    && !secondaryPage.includes('const [databaseBusy')
    && !secondaryPage.includes('const [updateBusy')
    && !secondaryPage.includes('async function checkForUpdates(')
    && !secondaryPage.includes('install_signed_update')
    && settingsPage.includes('const [databaseBusy, setDatabaseBusy]')
    && settingsPage.includes('const [updateBusy, setUpdateBusy]')
    && settingsPage.includes('const [availableUpdate, setAvailableUpdate]')
    && settingsPage.includes('if (!active) return null;')
    && settingsPage.includes('invokeTyped(invoke, "install_signed_update", { expectedVersion: availableUpdate.version })')
    && settingsPage.includes('unlisten?.();')
    && settingsPage.includes('onBackupDatabase()')
    && settingsPage.includes('onStageDatabaseRestore()'),
    'Settings state, database maintenance and signed-update lifecycle must live in an always-mounted SettingsPage with typed IPC and existing callback ordering.');
  requireCheck(app.includes('import AppPageContent, { type AppPageContentProps } from "./components/AppPageContent";')
    && app.includes('<AppPageContent')
    && !app.includes('<main className="main-panel">')
    && appPageContent.includes('export interface AppPageContentProps')
    && appPageContent.includes('ComponentProps<typeof ChatWorkspace>')
    && appPageContent.includes('ComponentProps<typeof AgentTasksPage>')
    && appPageContent.includes('Omit<ComponentProps<typeof SecondaryPage>, "page">')
    && appPageContent.includes('<ChatWorkspace {...chat} />')
    && !appPageContent.includes('ComputerControlPanel')
    && !appPageContent.includes('TerminalWorkspace')
    && !sidebar.includes('page: "computer"')
    && !sidebar.includes('page: "terminal"')
    && !chatWorkspace.includes('onNavigate("computer")')
    && !chatWorkspace.includes('onNavigate("terminal")')
    && !app.includes('openProjectInTerminal')
    && !projectActions.includes('openProjectInTerminal')
    && !searchPaletteActionsHook.includes('Open Terminal')
    && !searchPaletteActionsHook.includes('Open Computer Control')
    && !searchPaletteActionsHook.includes('openProjectInTerminal'),
    'Terminal and Computer Control must not be separate pages or composer destinations; their runtime services are internal to Chat Agent.');

  requireCheck((app.match(/versionLabel=\{runtimeInfo\?\.appVersion \?\? "([^"]+)"\}/g) ?? []).length === 1
    && app.includes(`versionLabel={runtimeInfo?.appVersion ?? "${version}"}`),
  'The title-bar version fallback must match package.json.');
  requireCheck(app.includes(`appVersion: runtimeInfo?.appVersion ?? "${version}"`),
    'The settings-page version fallback must match package.json.');
  requireCheck(/accounts:\s*"Accounts"/.test(app), 'The global Accounts page label must be “Accounts”.');
  requireCheck(/title:\s*"Accounts"/.test(secondaryPage), 'The Accounts page title must be “Accounts”.');
  requireCheck(!/List Account/i.test(`${app}\n${secondaryPage}\n${sidebar}\n${chatWorkspace}\n${credentials}\n${providers}\n${readme}`),
    'Current UI, credential and README copy must not use the obsolete “List Account” name.');
  requireCheck(!/Provider Hub\s*[·|•]\s*0\.7\.0/.test(secondaryPage),
    'The Accounts page must not display the obsolete Provider Hub 0.7.0 sub-version.');
  requireCheck(/Notifications are not available in this release\./.test(app),
    'The notification action must disclose that the notification center is unavailable.');
  requireCheck(!/notification-dot/.test(`${titleBar}\n${styles}`),
    'The notification button must not show a false unread indicator.');
  requireCheck(titleBar.includes('title="Search (Ctrl+K / ⌘K)"'),
    'The title-bar Search action must disclose the Ctrl/Cmd+K shortcut.');
  requireCheck(app.includes('import { useAppPreferences } from "./lib/useAppPreferences";')
    && app.includes('} = useAppPreferences();')
    && !app.includes('function readMotionPreference(): MotionPreference')
    && !app.includes('function readThemePreference(): ThemePreference')
    && !app.includes('function readSidebarCollapsed(): boolean')
    && appPreferences.includes('export function useAppPreferences()')
    && appPreferences.includes('function readMotionPreference(): MotionPreference')
    && appPreferences.includes('stored === "system" || stored === "reduced" || stored === "full" ? stored : "system"')
    && appPreferences.includes('useState<MotionPreference>(readMotionPreference)')
    && appPreferences.includes('document.documentElement.dataset.motionPreference = motionPreference')
    && appPreferences.includes('window.localStorage.setItem(MOTION_PREFERENCE_STORAGE_KEY, motionPreference)')
    && settingsPage.includes('<strong>Motion</strong>')
    && settingsPage.includes('aria-label="Motion preference"')
    && settingsPage.includes('<option value="system">Follow system</option>')
    && settingsPage.includes('<option value="reduced">Reduced</option>')
    && settingsPage.includes('<option value="full">Full</option>')
    && settingsPage.includes('Full motion overrides the Windows reduced-motion preference.'),
    'Motion preference must live in the preference hook, offer validated Follow system/Reduced/Full choices and persist safely.');
  requireCheck(styles.includes(':root[data-motion-preference="reduced"]')
    && styles.includes(':root[data-motion-preference="reduced"] *::after')
    && styles.includes('@media (prefers-reduced-motion: reduce)')
    && styles.includes(':root:not([data-motion-preference="full"]) *::after')
    && styles.includes('animation: none !important;')
    && styles.includes('transition-duration: 0.01ms !important;'),
    'Explicit Reduced and OS Follow system must reduce motion while explicit Full may override the OS request.');
  requireCheck(appPreferences.includes('function readThemePreference(): ThemePreference')
    && appPreferences.includes('stored === "system" || stored === "light" || stored === "dark" ? stored : "light"')
    && appPreferences.includes('function readSidebarCollapsed(): boolean')
    && appPreferences.includes('window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === "true"')
    && appPreferences.includes('useState<boolean>(readSidebarCollapsed)')
    && appPreferences.includes('useState<ThemePreference>(readThemePreference)')
    && appPreferences.includes('window.localStorage.setItem(THEME_PREFERENCE_STORAGE_KEY, themePreference)')
    && appPreferences.includes('window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, String(sidebarCollapsed))'),
    'Theme and collapsed-sidebar preferences must be restored, validated and persisted inside the focused preference hook.');
  requireCheck(app.includes('"--sidebar-expanded-width": `${sidebarWidth}px`')
    && app.includes('expandedWidth={sidebarWidth}')
    && app.includes('onExpandedWidthChange={setSidebarWidth}')
    && appPreferences.includes('function readSidebarWidth(): number')
    && appPreferences.includes('Number.isFinite(parsed) ? clampSidebarWidth(parsed) : DEFAULT_SIDEBAR_WIDTH')
    && appPreferences.includes('useState<number>(readSidebarWidth)')
    && appPreferences.includes('window.localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(sidebarWidth))')
    && sidebar.includes('role="separator"')
    && sidebar.includes('aria-label="Resize sidebar"')
    && sidebar.includes('aria-controls="main-sidebar"')
    && sidebar.includes('aria-valuemin={MIN_SIDEBAR_WIDTH}')
    && sidebar.includes('aria-valuemax={MAX_SIDEBAR_WIDTH}')
    && sidebar.includes('onPointerMove={handleResizePointerMove}')
    && sidebar.includes('dataset.resizeStartWidth = String(expandedWidth)')
    && sidebar.includes('dataset.resizeStartX = String(event.clientX)')
    && sidebar.includes('startWidth + event.clientX - startX')
    && sidebar.includes('getNextSidebarWidth(expandedWidth, event.key, event.shiftKey)')
    && componentTests.includes('assert.match(sidebarResizeSource, /ArrowLeft/)')
    && styles.includes('.sidebar-resize-handle:focus-visible')
    && styles.includes('min-height: 24px;'),
    'Sidebar width must be clamped, persisted, keyboard/pointer operable and exposed as an accessible separator.');
  requireCheck(wdioE2eSpec.includes('resizes the sidebar with keyboard controls and persists width')
    && wdioE2eSpec.includes('xyloraq.sidebar-width')
    && wdioE2eSpec.includes('aria-valuemin'),
    'Manual Windows E2E must cover accessible sidebar resizing and preference persistence.');
  requireCheck(app.includes('import { useToast } from "./lib/useToast";')
    && app.includes('const { toast, showToast, clearToast } = useToast();')
    && !app.includes('interface ToastMessage')
    && !app.includes('setToast(')
    && app.includes('onClick={clearToast} aria-label="Dismiss notification"')
    && toastHook.includes('export function useToast()')
    && toastHook.includes('setToast({ id: Date.now(), text })')
    && toastHook.includes('window.setTimeout(() => setToast(null), 4200)')
    && toastHook.includes('return () => window.clearTimeout(timeout)'),
    'Toast state, timeout cleanup and dismissal must be owned by the isolated notification hook.');
  requireCheck(nativeSandbox.includes('active: HashMap<String, ActiveTerminalRun>')
    && nativeSandbox.includes('session.active.len() >= 4')
    && nativeSandbox.includes("request-*.json")
    && nativeSandbox.includes('StandardOutput.ReadAsync')
    && nativeSandbox.includes('StandardError.ReadAsync')
    && agentChatPanel.includes('terminalLiveProcessesRef.current')
    && agentChatPanel.includes('Run in persistent terminal')
    && agentChatPanel.includes('Stop selected process'),
    'The persistent Sandbox terminal must multiplex up to four independently polled, interactive foreground processes in one session.');
  const registeredTauriCommands = extractRegisteredTauriCommands(rustLib);
  const typedTauriCommandNames = extractTypedTauriCommands(tauriCommands);
  const registeredTauriCommandSet = new Set(registeredTauriCommands);
  const typedTauriCommands = new Set(typedTauriCommandNames);
  requireCheck(registeredTauriCommands.length > 0
    && registeredTauriCommandSet.size === registeredTauriCommands.length
    && typedTauriCommandNames.length === typedTauriCommands.size
    && registeredTauriCommandSet.size === typedTauriCommands.size
    && [...registeredTauriCommandSet].every((command) => typedTauriCommands.has(command))
    && [...typedTauriCommands].every((command) => registeredTauriCommandSet.has(command)),
    'Rust generate_handler! and TauriCommandMap must contain the same unique command names in both directions.');
  requireCheck(tauriCommands.includes('export interface TauriCommandMap {')
    && tauriCommands.includes('get_runtime_info: { args: NoArgs; result: NativeRuntimeInfo }')
    && tauriCommands.includes('list_conversations: { args: { projectId: string | null }; result: ConversationSummary[] }')
    && tauriCommands.includes('save_message:')
    && tauriCommands.includes('send_provider_message: { args: { request: ProviderChatRequest }; result: void }')
    && tauriCommands.includes('export function invokeTyped<K extends TauriCommandName>(')
    && nativeRuntimeHook.includes('invokeTyped(invoke, "recover_agent_runtime", {})')
    && workspaceCollections.includes('invokeTyped(invoke, "list_projects", {})')
    && providerAccountsHook.includes('invokeTyped(invoke, "fetch_provider_models", {')
    && projectActions.includes('invokeTyped(invoke, "mark_project_opened", {')
    && libraryActions.includes('invokeTyped(invoke, "import_library_files", {')
    && conversationActions.includes('invokeTyped(invoke, "load_conversation", {')
    && chatStreaming.includes('invokeTyped(invoke, "send_provider_message", {'),
    'High-traffic workspace, provider and chat IPC calls must use the typed command map and shared invoke adapter.');
  requireCheck(agentTasksPage.includes('import { errorText } from "../lib/errorText";')
    && pluginsPanel.includes('import { errorText } from "../lib/errorText";')
    && skillsCatalog.includes('import { errorText } from "./errorText";')
    && terminalWorkspace.includes('import { errorText } from "../lib/errorText";')
    && !agentTasksPage.includes('function errorText(error: unknown)')
    && !pluginsPanel.includes('function errorText(error: unknown)')
    && !skillsCatalog.includes('function errorText(error: unknown)')
    && !terminalWorkspace.includes('function errorText(error: unknown)'),
    'Agent Tasks, MCP/Skills and Terminal must share the same normalized error formatter.');
  const typedIpcCallSites = [
    app, agentTasksPage, pluginsPanel, skillsCatalog, projectPermissionPanel, terminalWorkspace, secondaryPage, settingsPage,
    nativeRuntimeHook, workspaceCollections, providerAccountsHook, projectActions, libraryActions,
    conversationActions, chatStreaming,
  ];
  const untypedInvokePattern = /(?:^|[^\w])invoke(?:<[^>]+>)?\s*\(/;
  requireCheck(ipcTypes.includes('export interface ComputerStatus')
    && ipcTypes.includes('export interface ComputerActionInput')
    && ipcTypes.includes('export interface McpServerRecord')
    && ipcTypes.includes('export interface SkillRecord')
    && ipcTypes.includes('export interface TerminalSessionInfo')
    && ipcTypes.includes('export interface DeveloperCommandResult')
    && ipcTypes.includes('export interface FallbackCandidate')
    && ipcTypes.includes('export interface LegacyOpenAIModel')
    && ipcTypes.includes('export interface LegacyOpenAIChatRequest')
    && tauriCommands.includes('list_agent_tasks: { args: NoArgs; result: AgentTaskSummary[] }')
    && tauriCommands.includes('computer_set_enabled: { args: { enabled: boolean; expectedGeneration: number }; result: ComputerStatus }')
    && tauriCommands.includes('save_mcp_server: { args: { input: SaveMcpServerInput }; result: McpServerRecord }')
    && tauriCommands.includes('scan_skills: { args: { projectId: string | null }; result: string[] }')
    && tauriCommands.includes('create_terminal_session: { args: { request: CreateTerminalRequest }; result: TerminalSessionInfo }')
    && tauriCommands.includes('run_prepared_project_check: { args: { proposalId: string }; result: DeveloperCommandResult }')
    && tauriCommands.includes('backup_database: { args: NoArgs; result: string }')
    && [
      'rank_provider_fallbacks:', 'save_openai_api_key:', 'remove_openai_api_key:',
      'fetch_openai_models:', 'send_openai_message:', 'cancel_openai_request:',
      'delete_project:', 'rename_conversation:', 'delete_conversation:',
      'save_task_checkpoint:', 'load_task_checkpoint:', 'delete_task_checkpoint:',
      'get_workspace_tool_catalog:',
    ].every((entry) => tauriCommands.includes(entry))
    && app.includes('invokeTyped(invoke, "get_runtime_info", {})')
    && globalShortcutsHook.includes('invokeTyped(invoke, "computer_emergency_stop", {})')
    && agentTasksPage.includes('invokeTyped(invoke, "start_agent_run", {')
    && computerControl.includes('return invokeTyped(tauriInvoke, command, args);')
    && computerControl.includes('import type { ComputerActionInput, ComputerActionResult as ActionResult')
    && computerControl.includes('const action: ComputerActionInput = { kind };')
    && agentTypes.includes('export interface WorkspaceToolCatalogEntry')
    && agentTypes.includes('inputSchema: Record<string, unknown>;')
    && tauriCommands.includes('get_workspace_tool_catalog: { args: { projectId: string }; result: WorkspaceToolCatalogEntry[] }')
    && pluginsPanel.includes('invokeTyped(invoke, "save_mcp_server", {')
    && skillsCatalog.includes('invokeTyped(invoke, "scan_skills", {')
    && skillsCatalog.includes('invokeTyped(invoke, "list_skills", {')
    && skillsCatalog.includes('invokeTyped(invoke, "preview_skill_content", {')
    && skillsCatalog.includes('invokeTyped(invoke, "set_skill_state", {')
    && skillsCatalog.includes('invokeTyped(invoke, "remove_skill", {')
    && terminalWorkspace.includes('invokeTyped(invoke, "create_terminal_session", {')
    && terminalWorkspace.includes('invokeTyped(invoke, "run_prepared_project_check", {')
    && projectPermissionPanel.includes('invokeTyped(invoke, "get_project_permissions", { projectId })')
    && projectPermissionPanel.includes('invokeTyped(invoke, "set_project_permissions", {')
    && settingsPage.includes('invokeTyped(invoke, "install_signed_update", { expectedVersion: availableUpdate.version })')
    && typedIpcCallSites.every((source) => !untypedInvokePattern.test(source)),
    'Agent, Computer Control, MCP/Skills, Terminal/DevTools, project permissions and app maintenance must use shared typed command contracts; no frontend call site may bypass invokeTyped.');
  requireCheck(app.includes('import { useConversationActions } from "./lib/useConversationActions";')
    && app.includes('const { openConversation, startNewChat } = useConversationActions({')
    && !app.includes('const openConversation = useCallback(')
    && !app.includes('const startNewChat = useCallback(')
    && conversationActions.includes('export function useConversationActions({')
    && conversationActions.includes('invokeTyped(invoke, "load_conversation", {')
    && conversationActions.includes('invokeTyped(invoke, "cancel_provider_request", { requestId: activeRequestId })')
    && conversationActions.includes('invokeTyped(invoke, "create_conversation", { projectId: activeProjectId })')
    && conversationActions.includes('mapPersistedMessages(data)')
    && conversationActions.includes('setActiveRequestId(null)')
    && conversationActions.includes('refreshConversations()'),
    'Conversation open/new-chat actions must preserve cancellation, interrupted-message recovery, saved-message mapping and workspace context.');
  requireCheck(app.includes('import { useNativeRuntime } from "./lib/useNativeRuntime";')
    && nativeRuntimeHook.includes('import { mapPersistedMessages } from "./mapPersistedMessages";')
    && app.includes('useNativeRuntime({')
    && !app.includes('async function initializeNativeRuntime()')
    && !app.includes('function mapPersistedMessages(data: ConversationData)')
    && nativeRuntimeHook.includes('export function useNativeRuntime({')
    && nativeRuntimeHook.includes('invokeTyped(invoke, "get_runtime_info", {})')
    && nativeRuntimeHook.includes('invokeTyped(invoke, "get_storage_status", {})')
    && nativeRuntimeHook.includes('invokeTyped(invoke, "load_conversation", {')
    && nativeRuntimeHook.includes('invokeTyped(invoke, "recover_agent_runtime", {})')
    && nativeRuntimeHook.includes('invokeTyped(invoke, "get_provider_status", {})')
    && nativeRuntimeHook.includes('return () => { active = false; }')
    && persistedMessageMapper.includes('export function mapPersistedMessages(data: ConversationData): ChatMessage[]')
    && persistedMessageMapper.includes('message.status === "streaming" ? "error" : message.status'),
    'Native startup, interrupted-run recovery and saved-workspace hydration must live in the runtime hook, using a shared persisted-message mapper.');
  requireCheck(app.includes('import { useChatStreaming } from "./lib/useChatStreaming";')
    && app.includes('} = useChatStreaming({')
    && !app.includes('const sendMessage = useCallback(')
    && !app.includes('const stopMessage = useCallback(')
    && !app.includes('streamContentRef')
    && !app.includes('persistTimersRef')
    && chatStreaming.includes('export function useChatStreaming({')
    && chatStreaming.includes('assistant-stream-delta')
    && chatStreaming.includes('assistant-stream-complete')
    && chatStreaming.includes('if (event.payload.requestId !== requestId) return;')
    && chatStreaming.includes('persistWritesRef.current.get(assistantId)')
    && chatStreaming.includes('}, 450)')
    && chatStreaming.includes('unlistenDelta?.()')
    && chatStreaming.includes('unlistenComplete?.()')
    && chatStreaming.includes('setActiveRequestId((current) => current === requestId ? null : current)')
    && errorTextUtil.includes('export function errorText(error: unknown): string')
    && providerAccountsHook.includes('import { errorText } from "./errorText";'),
    'Chat streaming must keep request-ID event filtering, serialized message writes, throttled persistence and listener cleanup in its controller.');
  requireCheck(app.includes('import { useLibraryActions } from "./lib/useLibraryActions";')
    && app.includes('const { importLibraryFiles, removeLibraryAttachment } = useLibraryActions({')
    && !app.includes('const importLibraryFiles = useCallback(')
    && !app.includes('const removeLibraryAttachment = useCallback(')
    && libraryActions.includes('export function useLibraryActions({ refreshAttachments, onToast }: UseLibraryActionsOptions)')
    && libraryActions.includes('invokeTyped(invoke, "import_library_files", { projectId: null })')
    && libraryActions.includes('await invokeTyped(invoke, "remove_attachment", { attachmentId })')
    && libraryActions.includes('await refreshAttachments()'),
    'Library import/removal actions must remain separated from the App shell while preserving refresh and storage semantics.');
  requireCheck(app.includes('import { useProjectActions } from "./lib/useProjectActions";')
    && app.includes('const { chooseProjectFolder, createProject, openProject } = useProjectActions({')
    && !app.includes('const openProject = useCallback(')
    && !app.includes('const createProject = useCallback(')
    && projectActions.includes('export function useProjectActions({')
    && projectActions.includes('await invokeTyped(invoke, "cancel_provider_request", { requestId: activeRequestId })')
    && projectActions.includes('await invokeTyped(invoke, "mark_project_opened", { projectId })')
    && projectActions.includes('await refreshProjects()')
    && projectActions.includes('await openConversation(projectConversations[0].id)')
    && !projectActions.includes('openProjectInTerminal')
    && projectActions.includes('return { chooseProjectFolder, createProject, openProject };')
    && projectActions.includes('await invokeTyped(invoke, "create_conversation", { projectId })'),
    'Project creation/opening and request-cancellation sequence must be owned by the project action hook.');
  requireCheck(app.includes('import { useWorkspaceCollections } from "./lib/useWorkspaceCollections";')
    && app.includes('} = useWorkspaceCollections();')
    && !app.includes('const refreshConversations = useCallback(')
    && !app.includes('const refreshProjects = useCallback(')
    && !app.includes('const refreshAttachments = useCallback(')
    && workspaceCollections.includes('export function useWorkspaceCollections()')
    && workspaceCollections.includes('useState<ProjectRecord[]>([])')
    && workspaceCollections.includes('useState<ConversationSummary[]>([])')
    && workspaceCollections.includes('useState<AttachmentRecord[]>([])')
    && workspaceCollections.includes('invokeTyped(invoke, "list_conversations", { projectId: null })')
    && workspaceCollections.includes('invokeTyped(invoke, "list_projects", {})')
    && workspaceCollections.includes('invokeTyped(invoke, "list_attachments", {})')
    && app.includes('const [workspaceLoadStatus, setWorkspaceLoadStatus] = useState<"loading" | "ready" | "unavailable" | "error">("loading")')
    && app.includes('const [workspaceLoadError, setWorkspaceLoadError] = useState<string | null>(null)')
    && app.includes('refreshProjects(),\n        refreshConversations(),\n        refreshArchivedConversations(),\n        refreshAttachments(),')
    && app.includes('setConversations(conversationList);')
    && app.includes('setArchivedConversations(archivedConversationList);')
    && nativeRuntimeHook.includes('setArchivedConversations(archivedConversationList);')
    && app.includes('const { initialConversation, savedProject } = resolveInitialWorkspaceSelection(projectList, conversationList);')
    && app.includes('invokeTyped(invoke, "load_conversation", { conversationId: initialConversation.id })')
    && app.includes('setMessages(mapPersistedMessages(conversation));')
    && app.includes('setWorkspaceRestoreComplete(true);')
    && app.includes('loadStatus: workspaceLoadStatus')
    && app.includes('onRetryLoad: retryWorkspaceCollections')
    && nativeRuntimeHook.includes('setWorkspaceLoadStatus("unavailable")')
    && nativeRuntimeHook.includes('setWorkspaceLoadStatus("ready")')
    && nativeRuntimeHook.includes('setWorkspaceLoadStatus("error")')
    && nativeRuntimeHook.includes('setWorkspaceLoadError(errorText(error))'),
    'Project, conversation and Library attachment collections and refresh actions must be owned by the workspace collections hook.');
  requireCheck(app.includes('import { useProviderAccounts } from "./lib/useProviderAccounts";')
    && app.includes('} = useProviderAccounts({ onToast: showToast });')
    && !app.includes('providerCatalogGenerationRef')
    && !app.includes('const refreshProviderModels = useCallback(')
    && providerAccountsHook.includes('export function useProviderAccounts({ onToast }: UseProviderAccountsOptions)')
    && providerAccountsHook.includes('const [providerAccountsLoading, setProviderAccountsLoading] = useState(true);')
    && providerAccountsHook.includes('const [providerAccountsError, setProviderAccountsError] = useState<string | null>(null);')
    && providerAccountsHook.includes('const providerAccountsGenerationRef = useRef(0);')
    && providerAccountsHook.includes('const nextProviderAccountsGeneration = useCallback(() => {')
    && providerAccountsHook.includes('const generation = nextProviderAccountsGeneration();')
    && providerAccountsHook.includes('if (generation !== providerAccountsGenerationRef.current) return accounts;')
    && providerAccountsHook.includes('if (generation === providerAccountsGenerationRef.current) setProviderAccountsError(errorText(error));')
    && providerAccountsHook.includes('if (generation === providerAccountsGenerationRef.current) setProviderAccountsLoading(false);')
    && providerAccountsHook.includes('const accountsGeneration = nextProviderAccountsGeneration();')
    && providerAccountsHook.includes('setProviderAccountsLoading(true);')
    && providerAccountsHook.includes('setProviderAccountsError(errorText(error));')
    && providerAccountsHook.includes('providerAccountsLoading,')
    && providerAccountsHook.includes('providerAccountsError,')
    && app.includes('providerAccountsLoading,')
    && app.includes('providerAccountsError,')
    && secondaryPage.includes('accountsLoading={providerAccountsLoading}')
    && secondaryPage.includes('onRetryAccounts={onRetryProviderAccounts}')
    && providerHubPanel.includes('aria-busy={accountsLoading}')
    && providerHubPanel.includes('accountsLoading ? (')
    && providerHubPanel.includes('Loading saved provider accounts')
    && providerHubPanel.includes('Saved account list unavailable')
    && providerHubPanel.includes('Retry account list')
    && providerHubPanel.includes('onClick={() => void onRetryAccounts().catch(() => undefined)}')
    && providerAccountsHook.includes('setProviderAccountsLoading(true);\n    setProviderAccountsError(null);')
    && providerAccountsHook.includes('for (const accountId of providerCatalogGenerationRef.current.keys()) nextProviderCatalogGeneration(accountId);')
    && providerAccountsHook.includes('setProviderAccounts(accounts);\n      setProviderAccountsLoading(false);')
    && providerAccountsHook.includes('if (generation === providerAccountsGenerationRef.current) setProviderAccountsLoading(false);')
    && componentTests.includes('Loading saved provider accounts')
    && componentTests.includes('Credential store unavailable')
    && providerAccountsHook.includes('const providerCatalogGenerationRef = useRef<Map<string, number>>(new Map())')
    && providerAccountsHook.includes('if (providerCatalogGenerationRef.current.get(account.id) !== generation) return catalog.length;')
    && providerAccountsHook.includes('if (providerCatalogGenerationRef.current.get(result.accountId) !== result.generation) continue;')
    && providerAccountsHook.includes('Promise.all(configured.map(async (account) =>')
    && providerAccountsHook.includes('selectedModel.startsWith(account.provider + ":" + account.id + ":")')
    && providerAccountsHook.includes('await invokeTyped(invoke, "remove_provider_account", {')
    && providerAccountsHook.includes('await invokeTyped(invoke, "set_default_provider_account", {'),
    'Provider accounts, model loading/errors and generation-guarded catalog refresh must be owned by the provider domain hook.');
  requireCheck(app.includes('import { resolveInitialWorkspaceSelection, useWorkspacePersistence } from "./lib/useWorkspacePersistence";')
    && app.includes('useWorkspacePersistence({ activeProjectId, activeConversationId, restoreComplete: workspaceRestoreComplete });')
    && nativeRuntimeHook.includes('resolveInitialWorkspaceSelection(projectList, conversationList)')
    && /if \(!active\) return;\s+setWorkspaceRestoreComplete\(true\);/.test(nativeRuntimeHook)
    && !app.includes('LAST_PROJECT_STORAGE_KEY')
    && !app.includes('LAST_CONVERSATION_STORAGE_KEY')
    && workspacePersistence.includes('export function resolveInitialWorkspaceSelection(')
    && workspacePersistence.includes('conversationList.find((conversation) => conversation.id === preferredConversationId)')
    && workspacePersistence.includes('conversationList.find((conversation) => conversation.projectId === preferredProjectId)')
    && workspacePersistence.includes('savedConversation ?? savedProjectConversation ?? conversationList[0]')
    && workspacePersistence.includes('projectList.find((project) => project.id === preferredProjectId)')
    && workspacePersistence.includes('export function useWorkspacePersistence(')
    && workspacePersistence.includes('if (!restoreComplete) return;')
    && workspacePersistence.includes('window.localStorage.setItem(LAST_PROJECT_STORAGE_KEY, activeProjectId)')
    && workspacePersistence.includes('window.localStorage.setItem(LAST_CONVERSATION_STORAGE_KEY, activeConversationId)')
    && workspacePersistence.includes('window.localStorage.removeItem(LAST_PROJECT_STORAGE_KEY)')
    && workspacePersistence.includes('window.localStorage.removeItem(LAST_CONVERSATION_STORAGE_KEY)'),
    'Workspace selection must validate saved IDs inside the runtime hook and persist only after startup restoration completes.');

  requireCheck(searchPalette.includes('aria-describedby="search-result-announcement search-keyboard-help"')
    && searchPalette.includes('aria-controls="search-modal-result-list"')
    && searchPalette.includes('id="search-modal-result-list"')
    && searchPalette.includes('role="group" aria-labelledby="search-actions-heading"')
    && searchPalette.includes('role="group" aria-labelledby="search-pages-heading"')
    && searchPalette.includes('role="group" aria-labelledby="search-projects-heading"')
    && searchPalette.includes('role="group" aria-labelledby="search-conversations-heading"')
    && searchPalette.includes('className="search-no-results" role="note"')
    && searchPalette.includes('id="search-keyboard-help"'),
    'Search Palette must describe its dialog/input, label every result group, and expose keyboard help and no-result context.');
  requireCheck(app.includes('import { useSearchPaletteActions } from "./lib/useSearchPaletteActions";')
    && app.includes('const { searchActions, runSearchAction } = useSearchPaletteActions({')
    && app.includes('activeConversationId,')
    && !app.includes('const searchActions = [')
    && !app.includes('const runSearchAction = (actionId: string) =>')
    && searchPaletteActionsHook.includes('export function useSearchPaletteActions({')
    && searchPaletteActionsHook.includes('id: "new-conversation"')
    && searchPaletteActionsHook.includes('id: "toggle-sidebar"')
    && searchPaletteActionsHook.includes('...(activeRequestId ? [{')
    && searchPaletteActionsHook.includes('id: "stop-response"')
    && searchPaletteActionsHook.includes('id: "view-current-project"')
    && searchPaletteActionsHook.includes('id: "open-current-conversation"')
    && searchPaletteActionsHook.includes('activeConversationId')
    && searchPaletteActionsHook.includes('navigate("projects")')
    && searchPaletteActionsHook.includes('navigate("chat")')
    && searchPaletteActionsHook.includes('id: "return-personal-workspace"')
    && searchPaletteActionsHook.includes('id: "import-library-files"')
    && searchPaletteActionsHook.includes('id: "open-agent-tasks"')
    && !searchPaletteActionsHook.includes('id: "open-project-terminal"')
    && !searchPaletteActionsHook.includes('id: "open-terminal"')
    && !searchPaletteActionsHook.includes('id: "open-computer-control"')
    && searchPaletteActionsHook.includes('id: "open-provider-accounts"')
    && searchPaletteActionsHook.includes('id: "open-extensions"')
    && searchPaletteActionsHook.includes('id: "open-settings"')
    && searchPaletteActionsHook.includes('id: "open-library"')
    && searchPaletteActionsHook.includes('navigate("tasks")')
    && !searchPaletteActionsHook.includes('navigate("terminal")')
    && !searchPaletteActionsHook.includes('navigate("computer")')
    && searchPaletteActionsHook.includes('navigate("accounts")')
    && searchPaletteActionsHook.includes('navigate("plugins")')
    && searchPaletteActionsHook.includes('navigate("settings")')
    && searchPaletteActionsHook.includes('navigate("library")')
    && searchPaletteActionsHook.includes('id: "theme-light"')
    && searchPaletteActionsHook.includes('id: "theme-dark"')
    && searchPaletteActionsHook.includes('id: "theme-system"')
    && searchPaletteActionsHook.includes('void startNewChat().catch')
    && searchPaletteActionsHook.includes('setSidebarCollapsed((current) => !current)')
    && searchPaletteActionsHook.includes('void stopMessage()')
    && !searchPaletteActionsHook.includes('openProjectInTerminal')
    && searchPaletteActionsHook.includes('returnToPersonalWorkspace()')
    && searchPaletteActionsHook.includes('else if (actionId === "import-library-files") {\n      navigate("library");')
    && searchPaletteActionsHook.includes('navigate("library")')
    && searchPaletteActionsHook.includes('void importLibraryFiles().catch')
    && searchPaletteActionsHook.includes('setThemePreference("light")')
    && searchPaletteActionsHook.includes('setThemePreference("dark")')
    && searchPaletteActionsHook.includes('setThemePreference("system")'),
    'Search action availability and dispatch must be owned by useSearchPaletteActions.');
  requireCheck(app.includes('import SearchPalette from "./components/SearchPalette";')
    && app.includes('<SearchPalette')
    && searchPalette.includes('export default function SearchPalette({')
    && searchPalette.includes('role="dialog"')
    && searchPalette.includes('data-search-result="true"')
    && searchPalette.includes('onRunAction(action.id)')
    && searchPalette.includes('onNavigate(page)')
    && searchPalette.includes('onOpenProject(project.id)')
    && searchPalette.includes('onOpenConversation(conversation.id)'),
    'Search Palette rendering must live in a focused component with explicit callbacks for each result domain.');
  requireCheck(app.includes('import { useSearchPalette } from "./lib/useSearchPalette";')
    && app.includes('} = useSearchPalette();')
    && !app.includes('function keepFocusInside(event: KeyboardEvent)')
    && !app.includes('const searchReturnFocusRef = useRef')
    && searchPaletteHook.includes('export function useSearchPalette()')
    && searchPaletteHook.includes('searchReturnFocusRef.current = activeElement')
    && searchPaletteHook.includes('searchInputRef.current?.focus()')
    && searchPaletteHook.includes('activeDialog.addEventListener("keydown", keepFocusInside)')
    && searchPaletteHook.includes('activeDialog.removeEventListener("keydown", keepFocusInside)')
    && searchPaletteHook.includes('dismissDialogOnEscape(event, () => setSearchOpen(false), true)')
    && searchPaletteHook.includes('event.key === "ArrowDown"')
    && searchPaletteHook.includes('event.key === "ArrowUp"')
    && searchPaletteHook.includes('event.key === "Home"')
    && searchPaletteHook.includes('event.key === "End"')
    && searchPaletteHook.includes('event.key === "Enter"')
    && searchPaletteHook.includes('trapDialogTab(event, activeDialog, document.activeElement)')
    && searchPaletteHook.includes('restoreFocus(returnTarget, document.getElementById("titlebar-search-button"))'),
    'Search Palette state, keyboard navigation, focus trap and return-focus lifecycle must be owned by useSearchPalette.');
  requireCheck(searchPaletteHook.includes('button[data-search-result="true"]:not([disabled])')
    && searchPaletteHook.includes('event.key === "ArrowDown"')
    && searchPaletteHook.includes('event.key === "ArrowUp"')
    && searchPaletteHook.includes('event.key === "Home"')
    && searchPaletteHook.includes('event.key === "End"')
    && searchPaletteHook.includes('results[nextIndex].focus()')
    && searchPaletteHook.includes('event.key === "Enter" && document.activeElement === searchInputRef.current')
    && /const firstResult = activeDialog\.querySelector<HTMLButtonElement>\(\s*'button\[data-search-result="true"\]:not\(\[disabled\]\)'\s*,?\s*\)/s.test(searchPaletteHook)
    && searchPaletteHook.includes('firstResult.click()')
    && searchPaletteHook.includes('if (event.isComposing || event.keyCode === 229) return;')
    && searchPalette.includes('data-search-result="true" onClick={() => onNavigate(page)}')
    && searchPalette.includes('↑ ↓ Move · Home/End Jump · Enter Open / Run · Esc Close'),
    'The Ctrl+K page search must support ArrowUp/Down, Home/End, native Enter activation and visible keyboard help.');
  requireCheck(app.includes('import { useWindowActions } from "./lib/useWindowActions";')
    && app.includes('const { handleWindowAction } = useWindowActions({ onToast: showToast });')
    && !app.includes('async function handleWindowAction(')
    && windowActionsHook.includes('export function useWindowActions({ onToast }: UseWindowActionsOptions)')
    && windowActionsHook.includes('getCurrentWindow()')
    && windowActionsHook.includes('await appWindow.minimize()')
    && windowActionsHook.includes('await appWindow.toggleMaximize()')
    && windowActionsHook.includes('await appWindow.close()')
    && windowActionsHook.includes('Window controls are available when Xyloraq runs as a native Tauri desktop app.'),
    'Native window controls must be isolated behind a hook with a safe browser-preview fallback.');
  requireCheck(app.includes('import { useAppNavigation } from "./lib/useAppNavigation";')
    && app.includes('const { navigate, returnToPersonalWorkspace } = useAppNavigation({')
    && !app.includes('const navigate = useCallback((page: Page)')
    && !app.includes('const returnToPersonalWorkspace = useCallback(')
    && appNavigationHook.includes('export function useAppNavigation({')
    && appNavigationHook.includes('setActivePage(page)')
    && appNavigationHook.includes('setActiveProjectId(null)')
    && appNavigationHook.includes('setActiveConversationId(null)')
    && appNavigationHook.includes('setMessages([])')
    && appNavigationHook.includes('setActivePage("chat")')
    && appNavigationHook.includes('setSearchOpen(false)'),
    'App navigation must share one focused boundary for page changes and clearing project/conversation context.');
  requireCheck(app.includes('import { useDatabaseMaintenance } from "./lib/useDatabaseMaintenance";')
    && app.includes('} = useDatabaseMaintenance();')
    && !app.includes('const invokeDatabaseAction = useCallback(')
    && databaseMaintenanceHook.includes('export function useDatabaseMaintenance()')
    && databaseMaintenanceHook.includes('DatabaseMaintenanceCommand')
    && databaseMaintenanceHook.includes('invokeTyped(invoke, command, {})')
    && databaseMaintenanceHook.includes('backupDatabase')
    && databaseMaintenanceHook.includes('checkDatabaseIntegrity')
    && databaseMaintenanceHook.includes('verifyDatabaseBackup')
    && databaseMaintenanceHook.includes('stageDatabaseRestore')
    && databaseMaintenanceHook.includes('cancelDatabaseRestore'),
    'Database maintenance actions must be owned by a dedicated hook and use typed IPC.');
  requireCheck(app.includes('import { useGlobalShortcuts } from "./lib/useGlobalShortcuts";')
    && app.includes('useGlobalShortcuts({')
    && !app.includes('function handleShortcuts(event: KeyboardEvent)')
    && globalShortcutsHook.includes('export function useGlobalShortcuts({')
    && globalShortcutsHook.includes('event.key.toLowerCase() === "k"')
    && globalShortcutsHook.includes('event.key.toLowerCase() === "n"')
    && globalShortcutsHook.includes('event.key === "F12"')
    && globalShortcutsHook.includes('invokeTyped(invoke, "computer_emergency_stop", {})')
    && globalShortcutsHook.includes('window.addEventListener("keydown", handleShortcuts)')
    && globalShortcutsHook.includes('return () => window.removeEventListener("keydown", handleShortcuts)'),
    'Global Ctrl/Cmd shortcuts and F12 Emergency Stop must be registered and cleaned up by the dedicated shortcut hook.');
  requireCheck(app.includes('import { buildSearchPaletteResults } from "./lib/searchPaletteModel";')
    && app.includes('} = buildSearchPaletteResults({')
    && searchPaletteModel.includes('export function buildSearchPaletteResults({')
    && searchPaletteModel.includes('import { normalizePaletteText, rankPaletteItems } from "./paletteSearch.mjs";')
    && paletteSearch.includes('export function normalizePaletteText(value)')
    && paletteSearch.includes('.replace(/[đĐ]/g, "d")')
    && paletteSearch.includes('export function scorePaletteMatch(query, values)')
    && paletteSearch.includes('token.length >= 3')
    && paletteSearch.includes('export function rankPaletteItems(')
    && paletteSearch.includes('.sort((left, right) => right.score - left.score || left.index - right.index)')
    && searchPaletteModel.includes('const normalizedSearchQuery = normalizePaletteText(query)')
    && /rankPaletteItems\(\s*pageEntries/.test(searchPaletteModel)
    && /rankPaletteItems\(\s*projects/.test(searchPaletteModel)
    && /rankPaletteItems\(\s*conversations/.test(searchPaletteModel)
    && /rankPaletteItems\(\s*actions/.test(searchPaletteModel)
    && /const filteredSearchProjects = normalizedSearchQuery\s*\?/.test(searchPaletteModel)
    && searchPaletteModel.includes('(project) => [project.name, project.rootPath]')
    && /const filteredSearchConversations = normalizedSearchQuery\s*\?/.test(searchPaletteModel)
    && searchPaletteModel.includes('conversation.preview ?? ""')
    && app.includes('onOpenProject={(projectId) => void openProject(projectId).catch')
    && app.includes('onOpenConversation={(conversationId) => void openConversation(conversationId).catch')
    && searchPalette.includes('PROJECTS') && searchPalette.includes('CONVERSATIONS')
    && searchPalette.includes('No matching pages, projects, conversations or actions.'),
    'The Ctrl+K palette must use the shared Vietnamese-aware matcher for page/project/conversation/action ranking.');
  requireCheck(searchPaletteModel.includes('const searchResultCount = filteredSearchActions.length')
    && searchPaletteModel.includes('+ filteredSearchConversations.length')
    && searchPaletteModel.includes('No results for " + query + ".')
    && searchPaletteModel.includes('"Search ready. " + filteredSearchPages.length + " pages available.')
    && searchPalette.includes('className="search-result-announcement" role="status" aria-live="polite" aria-atomic="true">')
    && styles.includes('.search-result-announcement { position: absolute; width: 1px; height: 1px;')
    && styles.includes('clip: rect(0, 0, 0, 0);'),
    'The search model must announce result counts, empty results and initial page availability through a visually-hidden polite live region.');
  requireCheck(app.includes('import { useSearchPaletteActions } from "./lib/useSearchPaletteActions";')
    && app.includes('const { searchActions, runSearchAction } = useSearchPaletteActions({')
    && app.includes('activeConversationId,')
    && !app.includes('const searchActions = [')
    && !app.includes('const runSearchAction = (actionId: string) =>')
    && searchPaletteActionsHook.includes('id: "new-conversation"')
    && searchPaletteActionsHook.includes('id: "toggle-sidebar"')
    && searchPaletteActionsHook.includes('...(activeRequestId ? [{')
    && searchPaletteActionsHook.includes('id: "stop-response"')
    && searchPaletteActionsHook.includes('id: "view-current-project"')
    && searchPaletteActionsHook.includes('id: "open-current-conversation"')
    && searchPaletteActionsHook.includes('activeConversationId')
    && searchPaletteActionsHook.includes('navigate("projects")')
    && searchPaletteActionsHook.includes('navigate("chat")')
    && searchPaletteActionsHook.includes('id: "return-personal-workspace"')
    && searchPaletteActionsHook.includes('id: "import-library-files"')
    && searchPaletteActionsHook.includes('id: "open-agent-tasks"')
    && !searchPaletteActionsHook.includes('id: "open-terminal"')
    && !searchPaletteActionsHook.includes('id: "open-computer-control"')
    && searchPaletteActionsHook.includes('id: "open-provider-accounts"')
    && searchPaletteActionsHook.includes('id: "open-extensions"')
    && searchPaletteActionsHook.includes('id: "open-settings"')
    && searchPaletteActionsHook.includes('id: "open-library"')
    && searchPaletteActionsHook.includes('navigate("tasks")')
    && !searchPaletteActionsHook.includes('navigate("terminal")')
    && !searchPaletteActionsHook.includes('navigate("computer")')
    && searchPaletteActionsHook.includes('navigate("accounts")')
    && searchPaletteActionsHook.includes('navigate("plugins")')
    && searchPaletteActionsHook.includes('navigate("settings")')
    && searchPaletteActionsHook.includes('navigate("library")')
    && searchPaletteActionsHook.includes('id: "theme-light"')
    && searchPaletteActionsHook.includes('id: "theme-dark"')
    && searchPaletteActionsHook.includes('id: "theme-system"')
    && searchPaletteActionsHook.includes('id: "motion-reduced"')
    && searchPaletteActionsHook.includes('id: "motion-full"')
    && searchPaletteActionsHook.includes('id: "motion-system"')
    && searchPaletteActionsHook.includes('setMotionPreference("reduced")')
    && searchPaletteActionsHook.includes('setMotionPreference("full")')
    && searchPaletteActionsHook.includes('setMotionPreference("system")')
    && app.includes('setMotionPreference,')
    && searchPaletteActionsHook.includes('void startNewChat().catch')
    && searchPaletteActionsHook.includes('setSidebarCollapsed((current) => !current)')
    && searchPaletteActionsHook.includes('void stopMessage()')
    && !searchPaletteActionsHook.includes('openProjectInTerminal')
    && searchPaletteActionsHook.includes('returnToPersonalWorkspace()')
    && searchPaletteActionsHook.includes('else if (actionId === "import-library-files") {\n      navigate("library");')
    && searchPaletteActionsHook.includes('navigate("library")')
    && searchPaletteActionsHook.includes('void importLibraryFiles().catch')
    && searchPaletteActionsHook.includes('setThemePreference("light")')
    && searchPaletteActionsHook.includes('setThemePreference("dark")')
    && searchPaletteActionsHook.includes('setThemePreference("system")')
    && searchPaletteModel.includes('.slice(0, 12)')
    && wdioE2eSpec.includes('changes Motion through Ctrl+K commands and restores the original preference')
    && wdioE2eSpec.includes('runMotionCommand(action.label, action.value)')
    && wdioE2eSpec.includes('const originalLabel = actions.find((item) => item.value === originalMotion)?.label')
    && wdioE2eSpec.includes('await runMotionCommand(action.label, action.value)')
    && wdioE2eSpec.includes('await runMotionCommand(originalLabel, originalMotion)')
    && wdioE2eSpec.includes('denies and executes one-shot Agent file approvals without replaying completed actions')
    && wdioE2eSpec.includes('button=Deny')
    && wdioE2eSpec.includes('button=Approve & run')
    && wdioE2eSpec.includes('xyloraq-agent-approved.txt')
    && wdioE2eSpec.includes('xyloraq-agent-denied.txt')
    && wdioE2eSpec.includes('connects a local OpenAI-compatible provider, streams chat and reports a provider timeout')
    && wdioE2eSpec.includes('setModelMode("timeout")')
    && wdioE2eSpec.includes('XYLORAQ_PROVIDER_STREAM_FIRST_')
    && wdioE2eSpec.includes('inspects Git and runs a prepared project check through the internal developer tool service')
    && wdioE2eSpec.includes('execFileSync("git"')
    && wdioE2eSpec.includes('list_available_project_checks')
    && wdioE2eSpec.includes('inspect_project_git')
    && wdioE2eSpec.includes('prepare_project_check')
    && wdioE2eSpec.includes('run_prepared_project_check')
    && wdioE2eSpec.includes('XYLORAQ_PREPARED_CHECK_E2E')
    && searchPalette.includes('onClick={() => onRunAction(action.id)}')
    && searchPalette.includes('ACTIONS'),
    'The Ctrl+K palette must expose context-aware actions through its dedicated action hook.');

  requireCheck(focusManagement.includes('!element?.isConnected')
    && focusManagement.includes('element.matches(":disabled")')
    && focusManagement.includes('[hidden], [inert], [aria-hidden="true"]')
    && focusManagement.includes('canReceiveFocus(fallback)')
    && focusManagement.includes('destination?.focus();')
    && terminalWorkspace.includes('restoreFocus(returnTarget, projectChecksFallbackRef.current)')
    && terminalWorkspace.includes('aria-labelledby="project-checks-heading"')
    && pluginsPanel.includes('restoreFocus(returnTarget, mcpServerDetailRef.current)')
    && searchPaletteHook.includes('restoreFocus(returnTarget, document.getElementById("titlebar-search-button"))')
    && titleBar.includes('id="titlebar-search-button"'),
    'Dialog focus restoration must skip detached, disabled or hidden controls and use a stable per-dialog fallback.');
  requireCheck(terminalWorkspace.includes('const activeDialog: HTMLDivElement = dialog;')
    && terminalWorkspace.includes('trapDialogTab(event, activeDialog, document.activeElement)')
    && terminalWorkspace.includes('activeDialog.addEventListener("keydown", keepApprovalFocusInside)'),
    'The Terminal approval focus trap must capture a non-null HTMLDivElement before registering its keyboard callback.');
  requireCheck(dialogKeyboard.includes('export function dismissDialogOnEscape(')
    && dialogKeyboard.includes('event.key !== "Escape"')
    && dialogKeyboard.includes('if (stopPropagation) event.stopPropagation();')
    && dialogKeyboard.includes('export function trapDialogTab(')
    && dialogKeyboard.includes('event.key !== "Tab"')
    && dialogKeyboard.includes('element.getAttribute("aria-hidden") !== "true"')
    && terminalWorkspace.includes('dismissDialogOnEscape(event, () => setProposal(null), true)')
    && terminalWorkspace.includes('trapDialogTab(event, activeDialog, document.activeElement)')
    && pluginsPanel.includes('dismissDialogOnEscape(event, () => setPendingConnectServer(null))')
    && pluginsPanel.includes('trapDialogTab(event, event.currentTarget, document.activeElement)')
    && searchPaletteHook.includes('dismissDialogOnEscape(event, () => setSearchOpen(false), true)')
    && searchPaletteHook.includes('trapDialogTab(event, activeDialog, document.activeElement)')
    && componentTests.includes('test("Dialog keyboard helpers dismiss Escape')
    && componentTests.includes('dismissDialogOnEscape(escape')
    && componentTests.includes('trapDialogTab(forwardFromLast')
    && componentTests.includes('trapDialogTab(backwardFromFirst'),
    'Terminal, MCP and Search Palette must share deterministic Escape/Tab dialog keyboard helpers with direct boundary tests.');
    requireCheck(componentTestCommand === "node --test tests/components/*.test.mjs"
    && componentTestRuntime.includes('from "typescript/sync"')
    && componentTestRuntime.includes("compiler.transpileModule")
    && componentTestRuntime.includes("flattenDiagnosticMessage")
    && componentTestRuntime.includes("src/lib/")
    && componentTestRuntime.includes("relativePath.includes(\"..\")")
    && componentTestRuntime.includes("relativePath.startsWith(\"src/components/\")")
    && componentTestRuntime.includes("relativePath.startsWith(\"src/lib/\")")
    && componentTests.includes('test("Component test runtime rejects unapproved paths')
    && componentTests.includes('test("Computer Control remains disabled until the native runtime is ready')
    && componentTests.includes('test("Provider Hub keeps API keys masked')
    && componentTests.includes('test("Settings disables native database and updater actions without a ready runtime')
    && componentTests.includes('test("Projects keeps its creation disclosure target mounted')
    && componentTests.includes('test("Library keeps file references metadata-only')
    && componentTestRuntime.includes("async function copy(relativePath)")
    && componentTestRuntime.includes("copyFile(sourcePath, outputPath)")
    && componentTestRuntime.includes('specifier.endsWith(".mjs")')
    && componentTestRuntime.includes("outputText = result.outputText.replace")
    && componentTestRuntime.includes("mkdtemp")
    && componentTestRuntime.includes("await rm(runtimeRoot")
    && componentTests.includes('test("TitleBar exposes named window controls')
    && componentTests.includes('test("Sidebar keeps collapsed navigation names')
    && componentTests.includes('assert.match(collapsedMarkup, /aria-controls="main-sidebar"/)')
    && componentTests.includes('getNextSidebarWidth(256, "ArrowRight", false)')
    && componentTests.includes('assert.deepEqual(calculatedWidths, [264, 232, 224, 360])')
    && sidebar.includes('getNextSidebarWidth(expandedWidth, event.key, event.shiftKey)')
    && componentTests.includes('test("Search Palette labels its dialog')
    && componentTests.includes('test("Search Palette handles closed and no-result states')
    && componentTests.includes('test("Agent Tasks requires native runtime before exposing task controls')
    && componentTests.includes('test("Skills renders inactive, empty, warning and trust/preview states')
    && componentTests.includes('test("Search result model ranks all domains')
    && componentTests.includes("buildSearchPaletteResults")
    && componentTests.includes("result.filteredSearchProjects.length, 6")
    && componentTests.includes("result.filteredSearchConversations.length, 8")
    && componentTests.includes("result.filteredSearchActions.length, 12")
    && componentTests.includes('test("Focus restoration rejects invalid targets')
    && componentTests.includes("canReceiveFocus(null)")
    && componentTests.includes("restoreFocus(invalid, fallback)")
    && componentTests.includes("renderToStaticMarkup"),
    'The dependency-free Node suite must cover presentation components, capped search results and safe focus fallback using the existing TypeScript dependency.');

  requireCheck(e2eInstallCommand.includes("@wdio/cli@10.2.0")
    && e2eInstallCommand.includes("@wdio/local-runner@10.2.0")
    && e2eInstallCommand.includes("@wdio/mocha-framework@10.2.0")
    && e2eInstallCommand.includes("@wdio/spec-reporter@10.2.0")
    && e2eInstallCommand.includes("@wdio/tauri-service@2.0.0")
    && e2eInstallCommand.includes("axe-core@4.14.1")
    && e2eInstallCommand.includes("--no-save --package-lock=false")
    && e2eRunCommand.includes("npm exec --no -- wdio run wdio.tauri.conf.mjs")
    && wdioE2eConfig.includes('driverProvider: "external"')
    && wdioE2eConfig.includes("autoInstallTauriDriver: true")
    && wdioE2eConfig.includes("autoDownloadEdgeDriver: false")
    && !wdioE2eConfig.includes("edgeDriverVersion:")
    && wdioE2eWorkflow.includes('node-version: "22.23.4"')
    && wdioE2eWorkflow.includes("Install repository-pinned npm")
    && wdioE2eWorkflow.includes("npm install --global npm@10.9.2")
    && wdioE2eWorkflow.includes("Download and pin the matching WebView2 EdgeDriver")
    && wdioE2eWorkflow.includes("https://msedgedriver.microsoft.com/$driverVersion/edgedriver_win64.zip")
    && wdioE2eWorkflow.includes("Add-Content -Path $env:GITHUB_PATH -Value $driver.DirectoryName")
    && wdioE2eWorkflow.includes('Get-Command "msedgedriver.exe"')
    && wdioE2eWorkflow.includes("$versionOutput -notmatch [regex]::Escape($driverVersion)")
    && wdioE2eWorkflow.includes("EDGEDRIVER_VERSION=$driverVersion")
    && wdioE2eConfig.includes("XYLORAQ_E2E_APP_BINARY")
    && wdioE2eConfig.includes("@wdio/tauri-service")
    && wdioE2eSpec.includes('button[aria-label="Search"]')
    && wdioE2eSpec.includes('section[role="dialog"][aria-label="Search Xyloraq"]')
    && wdioE2eSpec.includes('button[aria-label="Projects"]')
    && wdioE2eSpec.includes("#project-create-form")
    && wdioE2eSpec.includes('require("axe-core")')
    && wdioE2eSpec.includes("browser.execute(axe.source)")
    && wdioE2eSpec.includes("window.axe.run")
    && wdioE2eSpec.includes('"wcag22aa"')
    && wdioE2eSpec.includes('expectNoAxeViolations("#main-sidebar"')
    && wdioE2eSpec.includes('expectNoAxeViolations("#project-create-form"')
    && wdioE2eSpec.includes('button[aria-label="New conversation"]')
    && wdioE2eSpec.includes('textarea[aria-label="Message Xyloraq"]')
    && wdioE2eSpec.includes('expectNoAxeViolations(".chat-workspace", "Idle Chat workspace")')
    && wdioE2eSpec.includes('keeps Terminal and Computer Control inside the Chat composer instead of standalone pages')
    && wdioE2eSpec.includes('button[aria-label="Add to chat"]')
    && wdioE2eSpec.includes('[role="menu"][aria-label="Add to chat"]')
    && !wdioE2eSpec.includes('expectNoAxeViolations(".terminal-workspace"')
    && wdioE2eSpec.includes('button[aria-label="Tasks"]')
    && wdioE2eSpec.includes('expectNoAxeViolations(".secondary-page", "Tasks page")')
    && wdioE2eSpec.includes('expectNoAxeViolations("#agent-task-create-form", "Task creation form open")')
    && wdioE2eSpec.includes('await createForm.$("button=Cancel").click();')
    && wdioE2eSpec.includes('createForm.isDisplayed(), false')
    && wdioE2eSpec.includes('createTask.getAttribute("aria-expanded"), "false"')
    && wdioE2eSpec.includes('captures and scans the desktop through the internal Computer service without dispatching user input')
    && !wdioE2eSpec.includes('expectNoAxeViolations(".computer-page"')
    && !wdioE2eSpec.includes('button=Enable control')
    && !wdioE2eSpec.includes('button=Approve & run once')
    && wdioE2eSpec.includes("focusedLabel")
    && wdioE2eSpec.includes("returnedFocusLabel")
    && wdioE2eSpec.includes('document.activeElement?.getAttribute("aria-label")')
    && wdioE2eSpec.includes('select[aria-label="Theme preference"]')
    && wdioE2eSpec.includes('select[aria-label="Motion preference"]')
    && wdioE2eSpec.includes('loads Projects and Library states before showing empty-data messages')
    && wdioE2eSpec.includes('.projects-page-content')
    && wdioE2eSpec.includes('.library-page-content')
    && wdioE2eSpec.includes('Projects after workspace hydration')
    && wdioE2eSpec.includes('Library after workspace hydration')
    && wdioE2eSpec.includes('keeps Extensions tabs keyboard-operable and Skills search local')
    && wdioE2eSpec.includes('$("#extension-tab-skills")')
    && wdioE2eSpec.includes('await browser.keys("ArrowRight")')
    && wdioE2eSpec.includes('input[aria-label="Search skills"]')
    && wdioE2eSpec.includes('__xyloraq_e2e_filter_no_match__')
    && wdioE2eSpec.includes('expectNoAxeViolations("#extension-panel-skills", "Agent Skills tab panel")')
    && wdioE2eSpec.includes('await skillsPanel.$(".extension-panel").getAttribute("aria-busy")')
    && wdioE2eSpec.includes('h3=No matching skills')
    && wdioE2eSpec.includes('button=Clear search')
    && wdioE2eSpec.includes('const initialSkillCards = await $$("#extension-panel-skills .skill-card")')
    && wdioE2eSpec.includes('(await $$("#extension-panel-skills .skill-card").length)')
    && !wdioE2eSpec.includes('await $("#extension-panel-skills .skill-card")') && wdioE2eSpec.includes('=== initialSkillCards.length')
    && ((wdioE2eSpec.split('it("keeps Extensions tabs keyboard-operable and Skills search local"')[1]?.split('it("cancels the MCP process consent dialog without starting a server"')[0] ?? "").match(/const mcpTab =/g) ?? []).length === 1
    && wdioE2eSpec.includes('initialSkillCards.length > 0')
    && wdioE2eSpec.includes('h3=No skills discovered')
    && wdioE2eSpec.includes('const mcpTab = await $("#extension-tab-mcp")')
    && wdioE2eSpec.includes('const originalToolRows = await $$("#extension-panel-mcp .mcp-tool-row")')
    && wdioE2eSpec.includes('(await $$("#extension-panel-mcp .mcp-tool-row")).length')
    && !wdioE2eSpec.includes('(await $("#extension-panel-mcp .mcp-tool-row")).length')
    && wdioE2eSpec.includes('input[aria-label="Filter MCP tools"]')
    && wdioE2eSpec.includes('__xyloraq_e2e_filter_no_tool_match__')
    && wdioE2eSpec.includes('h3=No matching tools')
    && wdioE2eSpec.includes('button=Clear tool filter')
    && wdioE2eSpec.includes('cancels the MCP process consent dialog without starting a server')
    && wdioE2eSpec.includes('button=Connect & inspect')
    && wdioE2eSpec.includes('This starts code on your computer')
    && wdioE2eSpec.includes('not sandboxed')
    && mcpCancelJourney.includes('await browser.keys("Escape")')
    && wdioE2eSpec.includes('disconnectedServerCard.getText(), /Disconnected/')
    && mcpCancelStart >= 0
    && !mcpCancelJourney.includes('await consent.$("button=Start this process").click()')
    && wdioE2eSpec.includes('previews redacted diagnostics without exporting the report')
    && wdioE2eSpec.includes('button=Preview report')
    && wdioE2eSpec.includes('role="region"][aria-label="Diagnostics report preview"]')
    && wdioE2eSpec.includes('report.storage.integrityCheck, "not_run"')
    && wdioE2eSpec.includes('report.providerConnectivity, "not_probed"')
    && wdioE2eSpec.includes('report.privacy.credentialsIncluded, false')
    && wdioE2eSpec.includes('expectedEventKeys')
    && wdioE2eSpec.includes('button=Confirm & export report')
    && wdioE2eSpec.includes('button=Close preview')
    && wdioE2eSpec.includes('const exportButton = await previewRegion.$("button=Confirm & export report");\n    const closeButton = await previewRegion.$("button=Close preview");\n    assert.equal(await exportButton.isDisplayed(), true);\n    assert.equal(await closeButton.isDisplayed(), true);\n    await closeButton.click();\n    await previewRegion.waitForDisplayed({ reverse: true });')
    && wdioE2eSpec.includes('button[aria-label="Accounts"]')
    && wdioE2eSpec.includes('.provider-hub')
    && wdioE2eSpec.includes('Provider Hub after account loading')
    && wdioE2eSpec.includes('const serverCards = await $$("#extension-panel-mcp .mcp-server-card")')
    && wdioE2eSpec.includes('const originalToolRows = await $$("#extension-panel-mcp .mcp-tool-row")')
    && wdioE2eSpec.includes('(await $$("#extension-panel-mcp .mcp-tool-row")).length')
    && wdioE2eSpec.includes('aria-busy')
    && wdioE2eSpec.includes('$("#provider-api-key")')
    && wdioE2eSpec.includes('button[aria-label="Show API key"]')
    && wdioE2eSpec.includes('button[aria-label="Hide API key"]')
    && wdioE2eSpec.includes('await apiKey.getAttribute("type"), "password"')
    && wdioE2eSpec.includes('await apiKey.getAttribute("type"), "text"')
    && wdioE2eSpec.includes('assert.equal(await submit.isEnabled(), false)')
    && wdioE2eSpec.includes('expectNoAxeViolations(".provider-config-card"')
    && wdioE2eSpec.includes('keeps provider API keys masked and prevents empty-key submission')
    && wdioE2eSpec.includes('for (const value of ["light", "dark", "system"])')
    && wdioE2eSpec.includes('for (const value of ["reduced", "full", "system"])')
    && wdioE2eSpec.includes('document.documentElement.dataset.theme ?? "system"')
    && wdioE2eSpec.includes('document.documentElement.dataset.motionPreference')
    && wdioE2eSpec.includes('window.getComputedStyle(target).transitionDuration')
    && wdioE2eSpec.includes('window.matchMedia("(prefers-reduced-motion: reduce)").matches')
    && wdioE2eSpec.includes('motionProbe.durationMs <= 0.01')
    && wdioE2eSpec.includes('motionProbe.durationMs > 0.01')
    && wdioE2eSpec.includes('const originalTheme = await theme.getValue();')
    && wdioE2eSpec.includes('const originalMotion = await motion.getValue();')
    && wdioE2eSpec.includes('browser.setWindowSize(size.width, size.height)')
    && wdioE2eSpec.includes('browser.getWindowSize()')
    && wdioE2eSpec.includes('test-results/screenshots')
    && wdioE2eSpec.includes('browser.saveScreenshot')
    && wdioE2eSpec.includes('expectNoAxeViolations(".settings-layout", `Settings in ${value} theme at ${size.width}x${size.height}`)')
    && wdioE2eSpec.includes('settings-${value}-${size.width}x${size.height}.png')
    && wdioE2eSpec.includes('await browser.setWindowSize(originalWindow.width, originalWindow.height)')
    && wdioE2eWorkflow.includes("workflow_dispatch:")
    && !wdioE2eWorkflow.includes("push:")
    && !wdioE2eWorkflow.includes("pull_request:")
    && wdioE2eWorkflow.includes("npm run test:e2e")
    && wdioE2eWorkflow.includes("npm run test:e2e:install")
    && wdioE2eWorkflow.includes("npm exec --no -- wdio run wdio.tauri.conf.mjs")
    && wdioE2eWorkflow.includes("cargo build --locked --features wdio --manifest-path src-tauri/Cargo.toml")
    && wdioE2eWorkflow.includes('VITE_XYLORAQ_WDIO: "true"')
    && wdioE2eWorkflow.includes("TAURI_CONFIG:")
    && wdioE2eWorkflow.includes("actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9")
    && wdioE2eWorkflow.includes("Xyloraq-P5-Visual-Captures-")
    && wdioE2eWorkflow.includes("test-results/screenshots/"),
    'Tauri E2E must use pinned WebdriverIO packages and the external tauri-driver provider, with a manual-only workflow and non-destructive shell journeys.');
  requireCheck(wdioE2eSpec.includes('defaults new workspaces to expanded navigation and preserves explicit saved preference')
    && wdioE2eSpec.includes('window.localStorage.removeItem(key)')
    && wdioE2eSpec.includes('window.localStorage.setItem(key, "true")')
    && wdioE2eSpec.includes('#main-sidebar.sidebar-collapsed'),
    'Tauri E2E must verify the first-run expanded sidebar default and preserve explicit saved collapse preference.');
  requireCheck(wdioE2eSpec.includes('opens profile Diagnostics and About shortcuts and exposes native Quit safely')
    && wdioE2eSpec.includes('button[aria-label="Open Diagnostics and support"]')
    && wdioE2eSpec.includes('button[aria-label="Open About Xyloraq"]')
    && wdioE2eSpec.includes('button[aria-label="Quit Xyloraq"]')
    && wdioE2eSpec.includes('#settings-diagnostics')
    && wdioE2eSpec.includes('#settings-about')
    && wdioE2eSpec.includes('document.activeElement?.id === "settings-diagnostics"')
    && wdioE2eSpec.includes('document.activeElement?.id === "settings-about"')
    && wdioE2eSpec.includes('Do not click Quit'),
    'Tauri E2E must verify profile Diagnostics/About routes and the native Quit action without terminating the test runner.');
  requireCheck(wdioE2eSpec.includes('routes Plan and Agent through the Work mode menu into Tasks without changing chat mode')
    && wdioE2eSpec.includes('modeMenu.getAttribute("aria-label"), "Work mode and Tasks navigation"')
    && wdioE2eSpec.includes('await browser.keys("ArrowUp")')
    && wdioE2eSpec.includes('await browser.keys("ArrowDown")')
    && wdioE2eSpec.includes('await browser.keys("Enter")')
    && wdioE2eSpec.includes('button[aria-label="Work mode: Ask"]')
    && wdioE2eSpec.includes('h1=Tasks'),
    'Tauri E2E must prove the Plan/Agent Work mode menu uses real keyboard routing to Tasks without mutating Ask mode.');
  requireCheck(wdioE2eSpec.includes('runs a disposable MCP echo process through consent, trust, approval and shutdown')
    && wdioE2eSpec.includes('tests/fixtures/mcp-echo-server.mjs')
    && wdioE2eSpec.includes('process.execPath')
    && wdioE2eSpec.includes('const cards = await $$("#extension-panel-mcp .mcp-server-card")')
    && wdioE2eSpec.includes('const inputs = await form.$$("input")')
    && wdioE2eSpec.includes('const textareas = await form.$$("textarea")')
    && wdioE2eSpec.includes('const toolRows = await $$("#extension-panel-mcp .mcp-tool-row")')
    && wdioE2eSpec.includes('const rows = await $$("#extension-panel-mcp .mcp-history-row")')
    && wdioE2eSpec.includes('const historyRows = await $$("#extension-panel-mcp .mcp-history-row")')
    && wdioE2eSpec.includes('const openConsent = await')
    && wdioE2eSpec.includes('button=Connect & inspect')
    && wdioE2eSpec.includes('button=Start this process')
    && wdioE2eSpec.includes('button=Trust server')
    && wdioE2eSpec.includes('button=Enable tools')
    && wdioE2eSpec.includes('button=Request approval')
    && wdioE2eSpec.includes('button=Allow & run once')
    && wdioE2eSpec.includes('button=Disconnect')
    && wdioE2eSpec.includes('Remove MCP server')
    && wdioE2eSpec.includes('xyloraq-e2e:approved-once')
    && mcpE2eFixture.includes('case "initialize"')
    && mcpE2eFixture.includes('case "tools/list"')
    && mcpE2eFixture.includes('case "tools/call"')
    && mcpE2eFixture.includes('name: "echo"')
    && mcpE2eFixture.includes('xyloraq-e2e:')
    && mcpE2eFixture.includes('value.length > 256')
    && !mcpE2eFixture.includes('fetch(')
    && !mcpE2eFixture.includes('readFile')
    && !mcpE2eFixture.includes('writeFile')
    && !mcpE2eFixture.includes('spawn('),
    'Manual Windows E2E must exercise a disposable local MCP process, explicit trust/enable and one-shot tool approval using a bounded offline fixture.');
  requireCheck(projectPermissionPanel.includes('!runtimeReady ? "Native runtime required" : permissions ? "Explicit permission" : "Loading permissions"')
    && projectPermissionPanel.includes('checked={permissions?.readAccess ?? false}')
    && projectPermissionPanel.includes('checked={permissions?.writeAccess ?? false}')
    && projectPermissionPanel.includes('disabled={!runtimeReady || !permissions || busy}')
    && componentTests.includes('test("Project permissions stay unchecked and disabled until native permissions load')
    && componentTests.includes('every((element) => element.includes(\'disabled=""\'))')
    && componentTests.includes('every((element) => !element.includes("checked"))'),
    'Project permissions must remain unchecked and disabled until native state loads, with an explicit runtime-unavailable status.');
    requireCheck(projectsPage.includes('aria-expanded={projectFormOpen}')
    && projectsPage.includes('aria-controls="project-create-form"')
    && projectsPage.includes('<form id="project-create-form"')
    && projectsPage.includes('aria-labelledby="project-create-title"')
    && projectsPage.includes('hidden={!projectFormOpen}')
    && styles.includes('.project-form-card[hidden], .task-create-card[hidden], .extension-form-card[hidden] { display: none !important; }'),
    'The Project creation disclosure must expose expanded state, a stable labelled form target and a reliable hidden style.');
  requireCheck(sidebar.includes('aria-label="New chat"')
    && sidebar.includes('aria-label="Application sidebar"')
    && sidebar.includes('aria-label={label}')
    && sidebar.includes('aria-label="Projects"')
    && sidebar.includes('aria-label="Recent conversations"')
    && sidebar.includes('Open project')
    && sidebar.includes('Open conversation')
    && sidebar.includes('aria-label="Local profile and settings"'),
    'Sidebar controls and landmarks must retain meaningful accessible names in collapsed and expanded layouts.');
  requireCheck(agentTasksPage.includes('aria-expanded={showCreate}')
    && agentTasksPage.includes('aria-controls="agent-task-create-form"')
    && agentTasksPage.includes('<form id="agent-task-create-form"')
    && agentTasksPage.includes('aria-labelledby="agent-task-create-title"')
    && agentTasksPage.includes('hidden={!showCreate}'),
    'The task-creation disclosure must expose expanded state, reference a stable hidden form and label it from its heading.');
  requireCheck(pluginsPanel.includes('aria-expanded={showServerForm}')
    && pluginsPanel.split('aria-controls="mcp-server-config-form"').length - 1 >= 2
    && pluginsPanel.includes('<form id="mcp-server-config-form"')
    && pluginsPanel.includes('hidden={!showServerForm}')
    && pluginsPanel.includes('aria-pressed={selectedServerId === server.id}')
    && pluginsPanel.includes('aria-pressed={selectedToolId === tool.id}'),
    'MCP configuration disclosure and selected server/tool controls must expose their current state to assistive technology.');
  requireCheck(chatWorkspace.includes('AI model:')
    && chatWorkspace.includes('Work mode:')
    && chatWorkspace.includes('aria-expanded={modelMenuOpen}')
    && chatWorkspace.includes('aria-controls="xyloraq-model-menu"')
    && chatWorkspace.includes('aria-expanded={modeMenuOpen}')
    && chatWorkspace.includes('aria-controls="xyloraq-mode-menu"'),
    'Model and work-mode popover triggers must announce their current selection and expose expanded/controlled relationships.');
  requireCheck(styles.includes('.task-create-card[hidden], .extension-form-card[hidden] { display: none !important; }'),
    'Persistent disclosure form targets must remain visually hidden when their hidden state is set.');
  requireCheck(agentTasksPage.includes('aria-label="Mark step complete"')
    && agentTasksPage.includes('aria-label="Skip step"'),
    'Agent task step icon actions must expose explicit accessible names.');
  requireCheck((agentTasksPage.match(/className="task-recovery-warning" role="alert"/g) ?? []).length >= 2
    && agentTasksPage.includes('selectedTask.toolExecutions.some((tool) => tool.status === "unknown") && (')
    && agentTasksPage.includes('selectedTask.task.status === "interrupted" && !selectedTask.toolExecutions.some((tool) => tool.status === "unknown") && <div className="task-recovery-warning" role="alert">')
    && !agentTasksPage.includes('Safe resume is blocked because at least one workspace action has an unknown outcome.'),
    'Task recovery must announce the unknown outcome or manual interruption without duplicate recovery messages.');
  requireCheck(agentTasksPage.includes('className={`journal-status journal-${tool.status}`} aria-hidden="true"')
    && agentTasksPage.includes('className={`journal-status-label journal-label-${tool.status}`}')
    && styles.includes('.journal-proposed, .journal-awaiting_approval { background: var(--status-warning); }')
    && styles.includes('.journal-approved, .journal-running { background: var(--status-info); }')
    && styles.includes('.journal-succeeded { background: var(--status-success); }')
    && styles.includes('.journal-failed { background: var(--status-danger); }')
    && styles.includes('.journal-denied, .journal-cancelled { background: var(--text-faint); }')
    && styles.includes('.journal-unknown { background: var(--status-warning); }')
    && styles.includes('.journal-label-approved, .journal-label-running { color: var(--status-info-foreground); }')
    && styles.includes('.journal-label-succeeded { color: var(--status-success-foreground); }')
    && styles.includes('.journal-label-failed { color: var(--status-danger-foreground); }')
    && styles.includes('.journal-label-proposed, .journal-label-awaiting_approval, .journal-label-unknown { color: var(--status-warning-foreground); }')
    && styles.includes('.journal-label-denied, .journal-label-cancelled { color: var(--text-muted); }')
    && agentTasksPage.includes('className={`task-journal-message journal-label-${tool.status}`}>{tool.errorMessage}</small>')
    && styles.includes('.task-journal-message { font-size: var(--type-metadata); line-height: 1.5; overflow-wrap: anywhere; }'),
    'Agent execution journal must show semantic dot/label colors for all persisted tool states, with error text inheriting the correct outcome color and wrapping safely.');
  requireCheck(terminalWorkspace.includes('aria-label="Refresh project checks"'),
    'The Terminal project-check refresh icon must expose an accessible name.');
  requireCheck(agentTasksPage.includes('role="status" aria-live="polite" aria-atomic="true"')
    && agentTasksPage.includes('aria-busy={loading}')
    && agentTasksPage.includes('Loading saved tasks…')
    && agentTasksPage.includes('Refreshing saved tasks…')
    && agentTasksPage.includes(': loading ? null : ('),
    'Agent Tasks loading must be announced, mark the list busy, and not show an empty state before the initial load completes.');
  requireCheck(/<section ref=\{projectChecksFallbackRef\} className="developer-tool-card" tabIndex=\{-1\} aria-labelledby="project-checks-heading" aria-busy=\{checksBusy\}>/.test(terminalWorkspace)
    && (terminalWorkspace.match(/role="status" aria-live="polite" aria-atomic="true"/g) ?? []).length >= 2
    && terminalWorkspace.includes('Inspecting project...')
    && terminalWorkspace.includes('No supported test/build script was detected for this project.')
    && styles.includes('.inline-loading-status, .developer-empty { display: flex; align-items: center; gap: 7px; min-height: 43px; color: var(--text-muted); font-size: var(--type-metadata); }'),
    'Terminal project-check loading/empty states must expose polite status announcements and share the inline status style.');
  requireCheck(/\.icon-action-button\s*\{[^}]*min-width:\s*24px;[^}]*min-height:\s*24px;/s.test(styles)
    && styles.includes('.icon-action-button:hover:not(:disabled)')
    && styles.includes('.icon-action-button):disabled'),
    'Agent task step icon actions must use a 24-by-24-pixel target with hover and disabled states.');
  const narrowDesktopRules = readMediaQueryBlock(styles, "@media (max-width: 1050px)");
  requireCheck(narrowDesktopRules.includes('.sidebar:not(.sidebar-collapsed) { flex-basis: var(--sidebar-expanded-width, 256px); width: var(--sidebar-expanded-width, 256px); min-width: var(--sidebar-expanded-width, 256px); }')
    && narrowDesktopRules.includes('.secondary-page { padding-left: 28px; padding-right: 28px; }')
    && narrowDesktopRules.includes('.context-left { flex: 1; min-width: 0; overflow: hidden; }')
    && narrowDesktopRules.includes('.context-title, .context-muted { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }')
    && narrowDesktopRules.includes('.context-right { flex: 0 0 auto; }')
    && narrowDesktopRules.includes('.project-card-title h3 { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }')
    && narrowDesktopRules.includes('.project-card-meta { align-items: flex-start; flex-wrap: wrap; gap: 6px 10px; }')
    && narrowDesktopRules.includes('.feature-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }')
    && projectsPage.includes('<h3 title={project.name}>{project.name}</h3>'),
    'The 980–1050 px desktop layout must prevent long context/project labels and card metadata from overflowing.');
  const mediumDesktopRules = readMediaQueryBlock(styles, "@media (min-width: 1051px) and (max-width: 1280px)");
  requireCheck(mediumDesktopRules.includes('.sidebar:not(.sidebar-collapsed) { flex-basis: var(--sidebar-expanded-width, 256px); width: var(--sidebar-expanded-width, 256px); min-width: var(--sidebar-expanded-width, 256px); }')
    && mediumDesktopRules.includes('.secondary-page { padding-left: 36px; padding-right: 36px; }')
    && mediumDesktopRules.includes('.chat-scroll { padding-left: 24px; padding-right: 24px; }')
    && mediumDesktopRules.includes('.composer-zone { padding-left: 20px; padding-right: 20px; }')
    && mediumDesktopRules.includes('.terminal-workspace { padding-left: 20px; padding-right: 20px; }')
    && mediumDesktopRules.includes('.project-card-meta { align-items: flex-start; flex-wrap: wrap; gap: 6px 10px; }'),
    'The 1051–1280 px desktop layout must use the medium sidebar/gutters and allow key content toolbars and metadata to wrap.');
  requireCheck(styles.includes('.section-toolbar { min-height: 42px; min-width: 0; display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 13px; flex-wrap: wrap; }')
    && styles.includes('.task-toolbar-actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; min-width: 0; flex-wrap: wrap; }')
    && styles.includes('.extension-panel-heading { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 15px; min-width: 0; }')
    && styles.includes('.extension-subsection-heading { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 9px; padding-top: 3px; min-width: 0; }')
    && terminalWorkspace.includes('className="terminal-toolbar"')
    && agentTasksPage.includes('className="task-toolbar-actions"')
    && pluginsPanel.includes('className="extension-panel-heading"')
    && pluginsPanel.includes('className="extension-subsection-heading"')
    && secondaryPage.includes('className="section-toolbar"'),
    'Shared Section, Tasks, Extensions and Terminal toolbars must wrap their action groups instead of forcing horizontal overflow.');
  requireCheck(terminalWorkspace.includes('TERMINAL_PANEL_HEIGHT_KEY')
    && terminalWorkspace.includes('window.localStorage.setItem(TERMINAL_PANEL_HEIGHT_KEY, String(terminalPanelHeight))'),
    'Terminal panel height must persist across sessions.');
  requireCheck(terminalWorkspace.includes('aria-controls="terminal-panel"')
    && terminalWorkspace.includes('aria-valuenow={terminalPanelHeight}')
    && terminalWorkspace.includes('aria-label="Resize terminal panel"'),
    'The terminal panel resize handle must expose an accessible control relationship and current value.');
  const filledDangerRules = [...styles.matchAll(/\.danger-button\s*\{([^}]*)\}/g)].map((match) => match[1]);
  requireCheck(filledDangerRules.some((rule) =>
    rule.includes('background: var(--action-stop-bg);')
    && rule.includes('color: var(--action-stop-text);')
  )
    && styles.includes('.secondary-button.danger-outline {')
    && styles.includes('border-color: var(--action-danger-border);')
    && styles.includes('color: var(--action-danger-text);')
    && terminalWorkspace.includes('className="danger-button"')
    && agentTasksPage.includes('className="secondary-button danger-outline"'),
    'Terminal destructive approval and Tasks cancellation must use the shared semantic danger button variants.');
  requireCheck(titleBar.includes('aria-expanded={!sidebarCollapsed}')
    && titleBar.includes('aria-controls="main-sidebar"') && sidebar.includes('id="main-sidebar"'),
    'The sidebar toggle must expose its expanded state and controlled navigation region.');
  requireCheck(sidebar.includes('aria-current={activePage === page ? "page" : undefined}')
    && sidebar.includes('aria-pressed={activeProjectId === project.id}')
    && sidebar.includes('aria-pressed={activeConversationId === conversation.id}'),
    'Sidebar navigation and selected project/conversation states must be announced semantically.');
  requireCheck(/description:\s*"Connect AI provider accounts, manage credentials and refresh the models available to each account\."/.test(secondaryPage),
    'The Accounts description must describe its current capabilities.');
  requireCheck(/role="tablist"[^>]*onKeyDown=\{handleExtensionTabKeyDown\}/.test(pluginsPanel)
    && pluginsPanel.includes('ArrowRight') && pluginsPanel.includes('ArrowLeft')
    && pluginsPanel.includes('Home') && pluginsPanel.includes('End')
    && pluginsPanel.includes('tabIndex={tab === "mcp" ? 0 : -1}')
    && pluginsPanel.includes('aria-controls="extension-panel-mcp"')
    && pluginsPanel.includes('role="tabpanel" aria-labelledby="extension-tab-mcp"'),
    'The Extensions tablist must expose arrow/Home/End navigation, roving focus and linked tab panels.');
  requireCheck(pluginsPanel.includes('const { skills, busy: skillsBusy, loading: skillsLoading, loadError: skillsLoadError, refreshSkills')
    && pluginsPanel.includes('const busy = mcpBusy || skillsBusy || skillsLoading;')
    && pluginsPanel.includes('const [detailsBusy, setDetailsBusy] = useState(false);')
    && pluginsPanel.includes('const detailsGenerationRef = useRef(0);')
    && pluginsPanel.includes('generation !== detailsGenerationRef.current')
    && pluginsPanel.includes('if (generation === detailsGenerationRef.current) setDetailsBusy(false);')
    && pluginsPanel.includes('detailsGenerationRef.current += 1;')
    && pluginsPanel.includes('setDetailsBusy(true)')
    && pluginsPanel.includes('setDetailsBusy(false)')
    && pluginsPanel.includes('aria-busy={detailsBusy}')
    && pluginsPanel.includes('Loading discovered tools')
    && pluginsPanel.includes('tools.length > 0')
    && pluginsPanel.includes('No matching tools')
    && pluginsPanel.includes('onClick={() => setToolQuery("")}')
    && pluginsPanel.includes('Clear tool filter')
    && pluginsPanel.includes('No tools were discovered for this server')
    && pluginsPanel.includes('Promise.all([refreshServers(), refreshSkills()])')
    && pluginsPanel.includes('<SkillsPanel\n          active={tab === "skills"}')
    && !/\{tab === "skills" && <SkillsPanel/.test(pluginsPanel)
    && !pluginsPanel.includes('async function scanSkills(')
    && !pluginsPanel.includes('const [skills, setSkills')
    && skillsCatalog.includes('export function useSkillsCatalog')
    && skillsCatalog.includes('if (!runtimeReady || !isTauri()) return;')
    && skillsCatalog.includes('const [loading, setLoading] = useState(false);')
    && skillsCatalog.includes('const refreshGenerationRef = useRef(0);')
    && skillsCatalog.includes('const generation = ++refreshGenerationRef.current;')
    && skillsCatalog.includes('if (generation !== refreshGenerationRef.current) return next;')
    && skillsCatalog.includes('if (generation === refreshGenerationRef.current) setLoadError(errorText(error));')
    && skillsCatalog.includes('if (generation === refreshGenerationRef.current) setLoading(false);')
    && skillsCatalog.includes('const [loadError, setLoadError] = useState<string | null>(null);')
    && skillsCatalog.includes('setLoading(true);')
    && skillsCatalog.includes('setLoadError(errorText(error));')
    && skillsCatalog.includes('if (generation === refreshGenerationRef.current) setLoading(false);')
    && skillsCatalog.includes('setScanWarnings(warnings);')
    && skillsCatalog.includes('await refreshSkills();')
    && skillsCatalog.includes('setSkillPermissions')
    && skillsCatalog.includes('setSkillPreview((current) => current?.skill.id === skill.id ? null : current)')
    && skillsPanel.includes('const [skillSearch, setSkillSearch] = useState("");')
    && skillsPanel.includes('if (!active) return null;')
    && skillsPanel.includes('runtimeReady: boolean;')
    && skillsPanel.includes('loadError: string | null;')
    && skillsPanel.includes('onRetryLoad: () => Promise<SkillRecord[]>;')
    && skillsPanel.includes('!runtimeReady ? (')
    && skillsPanel.includes('Skills require the desktop app')
    && skillsPanel.includes('loadError && skills.length === 0')
    && skillsPanel.includes('Retry loading Skills')
    && skillsPanel.includes('onRetryLoad().catch(() => undefined)')
    && skillsPanel.includes('loading && skills.length === 0')
    && skillsPanel.includes('aria-busy={loading}')
    && pluginsPanel.includes('loading: skillsLoading')
    && pluginsPanel.includes('loadError={skillsLoadError}')
    && pluginsPanel.includes('onRetryLoad={refreshSkills}')
    && pluginsPanel.includes('runtimeReady={runtimeReady}')
    && componentTests.includes('Skills require the desktop app')
    && componentTests.includes('Skill directory could not be read')
    && componentTests.includes('Retry loading Skills')
    && componentTests.includes('loading: true,')
    && componentTests.includes('loading: false,')
    && skillsPanel.includes('Loading Skills catalog')
    && skillsPanel.includes('role="status" aria-live="polite" aria-atomic="true"')
    && skillsPanel.includes('skills.length > 0')
    && skillsPanel.includes('No matching skills')
    && skillsPanel.includes('onClick={() => setSkillSearch("")}')
    && skillsPanel.includes('aria-busy={loading}')
    && skillsPanel.includes('onSetPermissions(skill, true, false)')
    && skillsPanel.includes('onSetPermissions(skill, false, false)')
    && skillsPanel.includes('onSetPermissions(skill, true, !skill.enabled)')
    && skillsPanel.includes('onPreview(skill)')
    && skillsPanel.includes('onRemove(skill)')
    && skillsPanel.includes('onClosePreview'),
    'Agent Skills catalog actions and UI must be isolated from MCP orchestration, with the tab child remaining mounted and retaining its local filter draft.');
  requireCheck(pluginsPanel.includes('<small>Configured · {server.connected ? "Connected" : "Disconnected"}</small>')
    && pluginsPanel.includes('<small>{server.trusted ? "Trusted" : "Not trusted"} · Tools {server.enabled ? "enabled" : "disabled"}</small>')
    && pluginsPanel.includes('disabled={!runtimeReady || busy} aria-label="Refresh extensions"')
    && pluginsPanel.includes('disabled={!runtimeReady || busy}><Plus size={15} /> Add server</button>')
    && pluginsPanel.includes('MCP requires the desktop app')
    && pluginsPanel.includes('aria-hidden="true"')
    && pluginsPanel.includes('<span className="status-chip pending">Pending</span>')
    && pluginsPanel.includes('<span className={`status-chip ${entry.status === "succeeded" ? "ready" : entry.status === "pending" || entry.status === "approved" ? "pending" : "danger"}`}>{entry.status}</span>'),
    'MCP configured, connected, trusted, tools-enabled and per-call approval states must remain explicitly distinct.');
  requireCheck(pluginsPanel.includes('dismissDialogOnEscape(event, () => setPendingConnectServer(null))')
    && pluginsPanel.includes('trapDialogTab(event, event.currentTarget, document.activeElement)')
    && pluginsPanel.includes('mcpLaunchReturnFocusRef.current = null;')
    && pluginsPanel.includes('restoreFocus(returnTarget, mcpServerDetailRef.current)'),
    'The MCP launch dialog must close on Escape, keep Tab focus inside, and return focus to its invoker or safe fallback.');
    requireCheck(hasReadableThemeTokens(styles),
    'Light and dark primary, muted, faint and accent-strong text tokens must achieve at least 4.5:1 against all six configured application surfaces.');
  requireCheck(styles.includes('var(--focus-ring)') && styles.includes(':focus-visible'),
    'Shared controls must retain the semantic keyboard focus ring.');
  requireCheck(styles.includes('.version-pill { padding: 3px 6px; border: 1px solid var(--border); border-radius: 5px; color: var(--text-faint); font: 600 var(--type-metadata) var(--font-family-sans); letter-spacing: .2px; }')
    && styles.includes('.eyebrow, .page-eyebrow, .eyebrow-label { display: inline-block; color: var(--text); font-size: var(--type-metadata);')
    && styles.includes('.computer-approval-preview') && styles.includes('font: 500 var(--type-metadata)/1.55 var(--font-family-sans);'),
    'Visible version, eyebrow and Computer Control approval text must use the shared readable metadata type token.');
  requireCheck(styles.includes('.provider-empty-state { min-height: 105px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; border: 1px dashed var(--border-strong); border-radius: var(--radius-feature); color: var(--text-faint); font-size: var(--type-metadata); }')
    && styles.includes('.provider-empty-state strong { color: var(--text); font-size: var(--type-label); }')
    && styles.includes('.extension-empty-state p { max-width: 440px; margin: 0 0 4px; color: var(--text-muted); font-size: var(--type-metadata); line-height: 1.6; }')
    && styles.includes('.mcp-launch-dialog-heading small { color: var(--text-muted); font-size: var(--type-metadata); overflow-wrap: anywhere; }')
    && styles.includes('.mcp-launch-dialog-label { margin: 0; color: var(--text-muted); font-size: var(--type-metadata); font-weight: 800; letter-spacing: .45px; }')
    && styles.includes('.mcp-launch-metadata > span { display: flex; flex-direction: column; gap: 4px; min-width: 0; color: var(--text-muted); font-size: var(--type-metadata); line-height: 1.5; overflow-wrap: anywhere; }'),
    'Provider empty-state copy, Extensions descriptions and MCP consent metadata must use the shared readable type scale.');
  requireCheck(styles.includes('.task-create-title strong, .task-approval-copy strong, .task-step-copy strong { color: var(--text-strong); font-size: var(--type-label); }')
    && styles.includes('.agent-task-card > strong { color: var(--text-strong); font-size: var(--type-label); }')
    && styles.includes('.task-goal-text { margin: 12px 0; color: var(--text-muted); font-size: var(--type-metadata); line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }')
    && styles.includes('.mcp-detail-title h3 { margin: 0 0 3px; color: var(--text); font-size: var(--type-label); }')
    && styles.includes('.computer-control-state strong { color: var(--text-strong); font-size: var(--type-label); }')
    && styles.includes('.computer-empty-preview strong { color: var(--text-muted); font-size: var(--type-metadata); }')
    && styles.includes('.sidebar-project { height: 33px; font-size: var(--type-metadata); }')
    && styles.includes('.profile-copy strong { color: var(--text); font-size: var(--type-metadata); font-weight: 700; }')
    && styles.includes('.context-title { color: var(--text); font-size: var(--type-metadata); font-weight: 700; }')
    && styles.includes('.welcome-copy p { margin: 0 auto; max-width: 515px; color: var(--text-muted); font-size: var(--type-label); line-height: 1.7; }')
    && styles.includes('.starter-card-copy strong { color: var(--text); font-size: var(--type-metadata); font-weight: 700; }')
    && styles.includes('.message-author { margin-bottom: 7px; color: var(--text); font-size: var(--type-metadata); font-weight: 700; }')
    && styles.includes('.message-text { color: var(--text); font-size: var(--type-label); line-height: 1.75; white-space: pre-wrap; overflow-wrap: anywhere; }')
    && styles.includes('.composer textarea { display: block; width: 100%; min-height: 37px; max-height: 180px; padding: 2px 2px 8px; resize: none; field-sizing: content; overflow-y: auto; border: 0; outline: 0; background: transparent; color: var(--text); font-size: var(--type-label); line-height: 1.6; }')
    && styles.includes('.provider-card-copy h3, .project-card-content h3 { margin: 0 0 4px; color: var(--text); font-size: var(--type-label); font-weight: 700; }')
    && styles.includes('.project-create-card strong { color: var(--text); font-size: var(--type-metadata); }')
    && styles.includes('.plugin-intro-card h3 { margin: 1px 0 5px; color: var(--text); font-size: var(--type-label); }')
    && styles.includes('.search-modal-input-wrap input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--text); font-size: var(--type-label); }'),
    'Tasks, shell, Chat, MCP and Computer Control labels must share the semantic type scale.');
  requireCheck(styles.includes('.provider-config-brand h3 { margin: 0 0 4px; color: var(--text); font-size: var(--type-control); }')
    && styles.includes('.section-subheading h2 { margin: 0 0 4px; color: var(--text); font-size: var(--type-control); }')
    && styles.includes('.task-detail-heading h2 { margin: 9px 0 0; color: var(--text-strong); font-size: var(--type-section-title); letter-spacing: -.4px; }')
    && styles.includes('.developer-approval-copy strong { color: var(--text-strong); font-size: var(--type-control); }')
    && styles.includes('.mcp-launch-dialog-heading strong { color: var(--text-strong); font-size: var(--type-control); }')
    && styles.includes(".titlebar-brand { gap: 8px; color: var(--text-strong); font-family: 'Segoe UI Variable', 'Segoe UI', sans-serif; font-size: var(--type-control); font-weight: 800; letter-spacing: -.3px; }"),
    'Provider, section, Task, MCP dialog and title-bar headings must use named type tokens.');


  requireCheck(styles.includes('.eyebrow, .page-eyebrow, .eyebrow-label { display: inline-block; color: var(--text);')
    && styles.includes('.local-tag { padding: 3px 5px; border-radius: 4px; color: var(--accent-strong); background: var(--accent-soft);'),
    'Small visible eyebrow and local-status labels must use theme-aware high-contrast text tokens.');
  requireCheck(styles.includes('.computer-approval-top button { display: inline-flex; min-width: 24px; min-height: 24px;')
    && styles.includes('align-items: center; justify-content: center;')
    && computerControl.includes('aria-label="Discard prepared action"'),
    'The Computer Control discard action must retain an accessible name and a 24-by-24-pixel minimum hit target.');
  requireCheck(computerControl.includes('className="computer-control-state" role="status" aria-live="polite" aria-atomic="true"')
    && /className="computer-approval-card"[^>]*role="region"[^>]*aria-labelledby="computer-approval-heading"/.test(computerControl)
    && computerControl.includes('id="computer-approval-heading" role="status" aria-live="polite" aria-atomic="true"')
    && computerControl.includes('className="computer-result" role="status" aria-live="polite" aria-atomic="true"')
    && computerControl.includes('aria-hidden="true"'),
    'Computer Control state changes, prepared approval and dispatched result must be announced while decorative dots/icons stay hidden.');
  requireCheck(styles.includes('--focus-border: var(--accent-strong);')
    && styles.includes('--focus-shadow: 0 0 0 3px color-mix(in srgb, var(--accent-strong) 10%, transparent);')
    && styles.includes('border-color: var(--focus-border)')
    && styles.includes('box-shadow: var(--focus-shadow)'),
    'Form focus states must use shared theme-aware border and shadow tokens.');
  requireCheck(styles.includes('--focus-border: Highlight;') && styles.includes('--focus-shadow: none;'),
    'Windows forced-colors must replace decorative focus shadows with system-color focus borders.');
  requireCheck(styles.includes('.status-dot.active { background: var(--status-success);')
    && styles.includes('.extension-state-dot.enabled { background: var(--status-success);')
    && styles.includes('.extension-state-dot.trusted { background: var(--status-warning);')
    && styles.includes('.computer-state-dot.active { background: var(--status-success);')
    && styles.includes('.developer-approval-icon')
    && styles.includes('color: var(--status-warning-foreground);'),
    'Status indicators and approval warnings must use semantic theme tokens.');
  requireCheck(styles.includes('.welcome-copy h1, .secondary-page-heading h1, .terminal-page-header h1 { margin: 9px 0 8px; color: var(--text-strong); font-family: var(--font-family-sans); font-size: var(--type-page-title); letter-spacing: -1.2px; line-height: 1.2; font-weight: 800; }')
    && styles.includes('.secondary-page-heading h1, .terminal-page-header h1 { margin-top: 8px; }')
    && styles.includes('.terminal-page-header h1 { margin: 8px 0; }')
    && styles.includes('.secondary-page-heading p, .terminal-page-header p { max-width: 650px; margin: 0; color: var(--text-muted); font-size: var(--type-label); line-height: 1.7; }')
    && terminalWorkspace.includes('eyebrowClassName="page-eyebrow"')
    && computerControl.includes('eyebrowClassName="eyebrow-label"')
    && agentTasksPage.includes('PageHeading eyebrow="AGENT RUNTIME" title="Tasks"'),
    'Terminal, Computer Control, Tasks and Secondary pages must use one shared title/description scale and eyebrow styles.');
  requireCheck(styles.includes('@media (forced-colors: active)'),
    'The shared UI styles must retain Windows forced-colors support.');
  requireCheck(chatWorkspace.includes('className="send-button stop-send-button"')
    && chatWorkspace.includes('aria-label="Stop response and Agent work"')
    && styles.includes('.send-button.stop-send-button { background: var(--action-stop-bg); color: var(--action-stop-text);')
    && styles.includes('transition: none;')
    && styles.includes('.send-button.stop-send-button:hover:not(:disabled) { background: var(--action-stop-hover); transform: none; }'),
    'Emergency Stop must remain immediate and must not inherit animated send-button hover movement.');
  requireCheck(appPageContent.includes('key={activePage} className="app-page-motion"')
    && appPageContent.includes('activePage === "chat"')
    && !appPageContent.includes('terminal-page-layer')
    && !appPageContent.includes('ComputerControlPanel')
    && !appPageContent.includes('TerminalWorkspace')
    && styles.includes('.app-page-motion {')
    && styles.includes('animation: xyloraq-page-enter var(--motion-layout) var(--ease-enter) both;')
    && styles.includes('@keyframes xyloraq-page-enter')
    && styles.includes(':where([role="tab"])')
    && styles.includes('transition-duration: var(--motion-feedback);'),
    'Page entry and tab-state motion must use shared tokens; terminal and computer interaction are no longer separate pages.');
  const titlebarMotionRule = styles.match(/\.titlebar-icon-button,\s*\.window-control\s*\{([^}]*)\}/)?.[1] ?? "";
  const composerMotionRule = styles.match(/\.composer\s*\{([^}]*)\}/)?.[1] ?? "";
  const taskCardMotionRule = styles.match(/\.agent-task-card\s*\{([^}]*)\}/)?.[1] ?? "";
  const progressMotionRule = styles.match(/\.agent-progress-track > span\s*\{([^}]*)\}/)?.[1] ?? "";
  const layoutMotionPattern = /(?:transition|animation)\s*:[^;]*(?:\bwidth\b|\bheight\b|\bmin-width\b|\bleft\b|\btop\b)/i;
  requireCheck(chatWorkspace.includes('motionPreference: MotionPreference;')
    && chatWorkspace.includes('motionPreference === "reduced"')
    && chatWorkspace.includes('motionPreference !== "full"')
    && chatWorkspace.includes('window.matchMedia("(prefers-reduced-motion: reduce)").matches')
    && chatWorkspace.includes('behavior: reduceMotion ? "auto" : "smooth"'),
    'Chat auto-scroll must honor the in-app Reduced/Full preference as well as the operating-system setting.');
  requireCheck(chatWorkspace.includes('window.navigator.clipboard.writeText(stripPromptAttachmentMarkup(content))')
    && chatWorkspace.includes('aria-label={`Copy ${message.role') && chatWorkspace.includes('title="Copy message"')
    && chatWorkspace.includes('role="group" aria-label={message.role === "user" ? "Your message actions" : "Response actions"}')
    && chatWorkspace.includes('aria-label="Retry response"')
    && chatWorkspace.includes('const lastAssistantMessageId = [...messages].reverse().find')
    && chatWorkspace.includes('message.status === "error" || message.status === "cancelled"')
    && chatWorkspace.includes('message.id === lastAssistantMessageId')
    && chatWorkspace.includes('messageIndex === messages.length - 1')
    && chatWorkspace.includes('onRetry(content, assistantMessageId)')
    && app.includes('onRetry: handleRetryMessage')
    && app.includes('sendMessage(message, selectedModel, assistantMessageId)')
    && chatStreaming.includes('buildProviderHistory(messages, content, retryAssistantId)')
    && chatHistory.includes('if (assistantIndex < 0) return null;')
    && chatHistory.includes('messages.slice(userIndex, assistantIndex + 1)')
    && chatHistory.includes('assistantIndex !== messages.length - 1')
    && chatHistory.includes('targetAssistant.status !== "error"')
    && chatHistory.includes('originalUserMessage.content !== content')
    && chatHistory.includes('!retriedTurnIds.has(message.id)')
    && chatHistory.includes('.slice(-48)')
    && chatHistory.includes('return null;')
    && componentTests.includes('test("Chat exposes copy actions and a retry action for the latest failed response"')
    && componentTests.includes('test("Provider retry history replaces the failed turn without duplicating its prompt"')
    && componentTests.includes("missing-assistant")
    && styles.includes('.message-actions {')
    && styles.includes('.message-action-button:focus-visible')
    && styles.includes('width: fit-content;')
    && styles.includes('background: var(--surface-soft);')
    && styles.includes('.message-action-button {')
    && styles.includes('min-height: 27px;')
    && styles.includes('.message-action-button:disabled'),
    'Chat must expose accessible copy/retry actions and replace a failed provider turn without duplicate context.');
  requireCheck(componentTests.includes("aria-valuemin")
    && componentTests.includes("getNextSidebarWidth")
    && componentTests.includes('assert.deepEqual(calculatedWidths, [264, 232, 224, 360])')
    && sidebar.includes('getNextSidebarWidth(expandedWidth, event.key, event.shiftKey)'),
    'Sidebar component contracts must cover the accessible separator and keyboard resize bounds.');
  requireCheck(styles.includes('.composer:focus-within { border-color: var(--focus-border); box-shadow: var(--focus-shadow); }')
    && /\.context-icon\s*\{[^}]*color:\s*var\(--accent-strong\);[^}]*background:\s*var\(--accent-soft\);[^}]*\}/.test(styles)
    && styles.includes('.starter-card-icon {') && styles.includes('.option-icon, .mode-option-icon {')
    && styles.includes('.empty-page-icon {') && styles.includes('.plugin-intro-icon {')
    && styles.includes('.feature-list-icon {') && styles.includes('.skills-location-card > svg { color: var(--accent-strong); }')
    && styles.includes('.skill-card-icon {')
    && styles.includes('.mcp-tool-row:hover, .mcp-tool-row.selected { border-color: var(--focus-border);')
    && styles.includes('.mode-indicator {') && styles.includes('background: var(--status-success);')
    && /\.local-status span,\s*\.status-dot\s*\{[^}]*background:\s*var\(--text-faint\);[^}]*\}/.test(styles)
    && styles.includes('.window-close:hover { background: var(--status-danger);')
    && styles.includes('.toast-mark {') && styles.includes('background: var(--accent-strong);'),
    'Theme-sensitive shell, Composer, MCP and Skills accents must use semantic tokens instead of fixed light-only colors.');
  requireCheck(pageHeading.includes('export default function PageHeading')
    && pageHeading.includes('<header className={className}>')
    && pageHeading.includes('<h1>{title}</h1>')
    && pageHeading.includes('<p>{description}</p>')
    && secondaryPage.includes('<PageHeading eyebrow={meta.eyebrow} title={meta.title} description={meta.description} />')
    && agentTasksPage.includes('PageHeading eyebrow="AGENT RUNTIME" title="Tasks"')
    && computerControl.includes('eyebrowClassName="eyebrow-label"')
    && terminalWorkspace.includes('contentClassName="terminal-page-heading"')
    && terminalWorkspace.includes('className="terminal-page-status"')
    && styles.includes('.terminal-page-heading { min-width: 0; flex: 1 1 auto; }')
    && componentTests.includes('test("Shared PageHeading provides a semantic heading and supports a trailing status slot"'),
    'Secondary, Tasks, Computer Control and Terminal must share the semantic PageHeading contract while preserving Terminal status.');
  requireCheck(wdioE2eSpec.includes('keeps Terminal and Computer Control inside the Chat composer instead of standalone pages')
    && wdioE2eSpec.includes('Add files to prompt')
    && wdioE2eSpec.includes('Browse Library')
    && wdioE2eSpec.includes('Connect apps & Skills')
    && !wdioE2eSpec.includes('xyloraq.terminal-panel-height'),
    'The Chat composer plus menu must replace standalone Terminal and Computer Control navigation.');
  requireCheck(wdioE2eSpec.includes('starts, streams output from, stops and closes a disposable Terminal PTY session through the native service')
    && wdioE2eSpec.includes('invokeNativeCommand("create_terminal_session"')
    && wdioE2eSpec.includes('invokeNativeCommand("write_terminal_input"')
    && wdioE2eSpec.includes('invokeNativeCommand("get_terminal_output_snapshot"')
    && wdioE2eSpec.includes('invokeNativeCommand("list_terminal_sessions"')
    && wdioE2eSpec.includes('invokeNativeCommand("stop_terminal_session"')
    && wdioE2eSpec.includes('invokeNativeCommand("close_terminal_session"')
    && wdioE2eSpec.includes('echo XYLORAQ_TERMINAL_E2E_%RANDOM%')
    && !wdioE2eSpec.includes('The freshly registered Terminal E2E project was not hydrated')
    && wdioE2eSpec.includes('await rm(projectRoot, { recursive: true, force: true })'),
    'Terminal PTY lifecycle must be tested through its internal native service, not a separate page.');
  requireCheck(wdioE2eSpec.includes('inspects Git and runs a prepared project check through the internal developer tool service')
    && wdioE2eSpec.includes('invokeNativeCommand("inspect_project_git"')
    && wdioE2eSpec.includes('invokeNativeCommand("list_available_project_checks"')
    && wdioE2eSpec.includes('invokeNativeCommand("prepare_project_check"')
    && wdioE2eSpec.includes('invokeNativeCommand("run_prepared_project_check"')
    && nativeDevtools.includes('fn git_diagnostic_args(operation: &str)')
    && nativeDevtools.includes('"status", "--short", "--branch"')
    && nativeDevtools.includes('pub async fn prepare_project_check')
    && nativeDevtools.includes('pub async fn run_prepared_project_check')
    && nativeDevtools.includes('.remove(&proposal_id)')
    && nativeDevtools.includes('PROPOSAL_LIFETIME_SECONDS'),
    'Developer checks must be invoked through internal native services, not a standalone Terminal page.');
  requireCheck(wdioE2eSpec.includes('captures and scans the desktop through the internal Computer service without dispatching user input')
    && wdioE2eSpec.includes('computer_inspect_ui_tree')
    && wdioE2eSpec.includes('valueHidden')
    && wdioE2eSpec.includes('computer_prepare_action')
    && wdioE2eSpec.includes('computer_emergency_stop')
    && wdioE2eSpec.includes('computer_capture_screen')
    && wdioE2eSpec.includes('computer_approve_action')
    && wdioE2eSpec.includes('pendingActions, 0')
    && !wdioE2eSpec.includes('button=Approve & run once')
    && computerControl.includes('data-action-id={prepared.id}')
    && computerTargetFixture.includes('XYLORAQ_PRIVATE_INPUT_SHOULD_REDACT')
    && nativeComputer.includes('pub async fn computer_capture_screen')
    && nativeComputer.includes('pub async fn computer_inspect_ui_tree')
    && nativeComputer.includes('pub fn computer_emergency_stop')
    && nativeComputer.includes('take_pending_action')
    && nativeComputer.includes('dispatch_gate'),
    'Computer observation E2E must verify screenshot/UIA redaction and pending-action cancellation without dispatching input to the user desktop.');
  requireCheck(wdioE2eSpec.includes('backs up, verifies, stages and cancels a disposable SQLite restore and checks Preview diagnostics')
    && wdioE2eSpec.includes('Save Xyloraq database backup')
    && wdioE2eSpec.includes('Verify a Xyloraq database backup')
    && wdioE2eSpec.includes('Choose a verified Xyloraq database backup')
    && wdioE2eSpec.includes('export_diagnostics')
    && wdioE2eSpec.includes('cancel_staged_database_restore')
    && windowsFileDialogFixture.includes('FindWindow("#32770", $DialogTitle)')
    && windowsFileDialogFixture.includes('SendWait($FilePath)')
    && nativeWorkspace.includes('track_async("database", "backup"')
    && nativeWorkspace.includes('track_async("database", "backup_verify"')
    && nativeWorkspace.includes('track_async("database", "restore_stage"')
    && nativeWorkspace.includes('track_async("database", "restore_cancel"')
    && nativeStorage.includes('VACUUM INTO ?')
    && nativeStorage.includes('PRAGMA integrity_check')
    && nativeStorage.includes('apply_staged_restore'),
    'Database E2E must create and verify a standalone SQLite backup, stage/cancel restore with native dialogs and preserve integrity.');
  const agentJournalChronologicalSorts = agentJournal.split('left.createdAt - right.createdAt').length - 1;
  requireCheck(agentJournal.includes('export function groupToolExecutionsByStep')
    && agentJournal.includes('execution.stepId === step.id')
    && agentJournal.includes('execution.stepId === null || !knownStepIds.has(execution.stepId)')
    && agentJournalChronologicalSorts >= 2
    && agentTasksPage.includes('groupToolExecutionsByStep(selectedTask.steps, selectedTask.toolExecutions)')
    && agentTasksPage.includes('const progress = task.stepCount > 0 ? Math.max(0, Math.min(100, Math.round((task.completedSteps / task.stepCount) * 100))) : 0;')
    && agentTasksPage.includes('executionJournalGroups.map((group)')
    && agentTasksPage.includes('{group.title}')
    && styles.includes('.task-journal-group-heading {')
    && componentTests.includes('test("Agent execution journal groups actions by plan step and retains unlinked history"'),
    'Agent execution journal must preserve chronological tool actions grouped by plan step, including unlinked history.');
  const expectedStyleImports = [
    '@import "./tokens-base.css";',
    '@import "./shell-components.css";',
    '@import "./feature-styles.css";',
    '@import "./motion-accessibility.css";',
  ];
  const styleEntryLines = stylesEntry.trim().split(/\r?\n/);
  const optionalFeatureStyleImports = ['@import "./chat-markdown.css";'];
  const hasOnlyApprovedStyleLayers = styleEntryLines.length === expectedStyleImports.length
    || (styleEntryLines.length === expectedStyleImports.length + 1
      && optionalFeatureStyleImports.includes(styleEntryLines.at(-1)));
  requireCheck(expectedStyleImports.every((entry) => stylesEntry.includes(entry))
    && expectedStyleImports.every((entry, index) => index === 0 || stylesEntry.indexOf(expectedStyleImports[index - 1]) < stylesEntry.indexOf(entry))
    && hasOnlyApprovedStyleLayers,
    'The stylesheet entrypoint must retain the four consolidated layers in their original order; only an approved feature layer may follow them.');
  requireCheck(styles.includes('--motion-fast: 120ms;')
    && styles.includes('--motion-normal: 160ms;')
    && styles.includes('--motion-slow: 220ms;')
    && styles.includes('--motion-distance-sm: 5px;')
    && styles.includes('--motion-distance-md: 8px;')
    && styles.includes('--ease-standard: cubic-bezier(.2, 0, 0, 1);')
    && styles.includes('--motion-feedback: 120ms;')
    && styles.includes('--motion-popover: 160ms;')
    && styles.includes('--motion-message: 180ms;')
    && styles.includes('--motion-layout: 220ms;')
    && styles.includes('--ease-enter: cubic-bezier(.16, 1, .3, 1);')
    && styles.includes('--ease-exit: cubic-bezier(.4, 0, 1, 1);')
    && titlebarMotionRule.includes('transition: background var(--motion-fast) var(--ease-standard), color var(--motion-fast) var(--ease-standard);')
    && styles.includes('transition: border-color var(--motion-normal) var(--ease-standard), transform var(--motion-normal) var(--ease-standard), background var(--motion-normal) var(--ease-standard);')
    && composerMotionRule.includes('transition: border-color var(--motion-normal) var(--ease-standard);')
    && !/transition:[^;]*box-shadow/.test(composerMotionRule)
    && taskCardMotionRule.includes('transition: border-color var(--motion-feedback) var(--ease-standard), transform var(--motion-feedback) var(--ease-standard);')
    && !/transition:[^;]*box-shadow/.test(taskCardMotionRule)
    && progressMotionRule.includes('width: 100%;')
    && progressMotionRule.includes('transform-origin: left center;')
    && progressMotionRule.includes('transition: transform var(--motion-layout) var(--ease-standard);')
    && !layoutMotionPattern.test(styles)
    && styles.includes('animation: pop-in var(--motion-popover) var(--ease-enter);')
    && styles.includes('animation: toast-in var(--motion-message) var(--ease-enter);')
    && styles.includes('translateY(var(--motion-distance-sm))')
    && styles.includes('translateY(var(--motion-distance-md))')
    && !styles.includes('backdrop-filter:'),
    'Interactive surfaces must use shared motion tokens, avoid layout/box-shadow animation, use transform for task progress and avoid expensive backdrop blur.');
  requireCheck(styles.includes('@media (prefers-reduced-motion: reduce)'),
    'The shared UI styles must respect the operating-system reduced-motion preference.');
  requireCheck(styles.includes('input:not([type="checkbox"]):not([type="radio"]):disabled')
    && styles.includes('textarea:disabled') && styles.includes('select:disabled'),
    'Editable disabled form controls must use shared disabled-state styling without replacing native checkbox/radio rendering.');
  const planMode = workModeMenu.match(/\{[^{}]*name:\s*"Plan"[^{}]*\}/)?.[0] ?? "";
  const agentMode = workModeMenu.match(/\{[^{}]*name:\s*"Agent"[^{}]*\}/)?.[0] ?? "";
  requireCheck(planMode.includes('available: false')
    && !planMode.includes('actionPage')
    && planMode.includes('Planning is being moved into the Chat execution flow.'),
    'Plan mode must no longer route to the standalone Tasks page while its Chat execution flow is being built.');
  requireCheck(agentMode.includes('available: true')
    && !agentMode.includes('actionPage')
    && agentMode.includes('Start a new task in this conversation') && agentMode.includes('Continue an existing task from its activity card'),
    'Agent mode must submit tasks from the Chat composer and must not navigate to a separate Tasks page.');
  requireCheck(String(agentChatPanel ?? '').includes('invokeTyped(invoke, "computer_get_status", {})')
    && String(agentChatPanel ?? '').includes('invokeTyped(invoke, "computer_set_enabled", {')
    && app.includes('Agent will continue without desktop tools'),
    'Starting an Agent task must activate the approval-gated desktop tool capability on supported Windows systems without bypassing an emergency stop.');
  requireCheck(chatWorkspace.includes('onAgentSend(message, selectedFolderContext?.scopeId ?? null)')
    && chatWorkspace.includes('const message = selectedFolderContext')
    && chatWorkspace.includes('<AgentChatPanel'),
    'Agent prompts must enter the native Agent lifecycle and render activity inside Chat.');
  requireCheck(chatWorkspace.includes('invokeTyped(invoke, "choose_and_grant_workspace_scope", {')
    && chatWorkspace.includes('[Authorized workspace folder scope:')
    && chatWorkspace.includes('composer-context-chips'),
    'The Chat composer must attach a removable folder path context chip and pass its bounded path hint with the next message.');
  requireCheck(chatWorkspace.includes('invokeTyped(invoke, "list_mcp_servers", {})')
    && chatWorkspace.includes('invokeTyped(invoke, "list_skills", { projectId: agent.projectId })')
    && chatWorkspace.includes('set_mcp_server_enabled')
    && chatWorkspace.includes('set_skill_state')
    && chatWorkspace.includes('server.trusted')
    && chatWorkspace.includes('skill.trusted'),
    'The inline Chat context picker must list apps and skills and must not enable untrusted integrations.');
  requireCheck(chatWorkspace.includes('Choose apps &amp; Skills')
    && chatWorkspace.includes('aria-label="Active context"')
    && chatWorkspace.includes('aria-label="Remove folder context"'),
    'The Chat composer must expose inline app/skill selection and removable context chips.');
  requireCheck(chatWorkspace.indexOf('className="agent-chat-timeline"') > chatWorkspace.indexOf('chat-scroll')
    && chatWorkspace.indexOf('className="agent-chat-timeline"') < chatWorkspace.indexOf('className="composer-zone"'),
    'Agent activity must be rendered inside the scrollable Chat message timeline, before the composer.');
  requireCheck(chatWorkspace.includes('setAgentTasks')
    && chatWorkspace.includes('.filter((task) => task.conversationId === agent.conversationId)')
    && chatWorkspace.includes('agentTaskIdsByMessage')
    && chatWorkspace.includes('message.id === `agent-task-${task.id}`')
    && chatWorkspace.includes('message.content.trim() === goal')
    && chatWorkspace.includes('Agent activity for this message')
    && chatWorkspace.includes('attachedAgentTaskIds')
    && app.includes('const messageId = `agent-task-${task.id}`;'),
    'Chat must restore all conversation tasks and persistently attach each Agent activity panel to its exact originating user message.');
  requireCheck(nativeAgent.includes('Conversation continuity context from previous Agent tasks')
    && nativeAgent.includes('GROUP_CONCAT(s.title'),
    'Follow-up Agent plans must receive bounded outcomes from earlier tasks in the same conversation.');
  requireCheck(chatWorkspace.includes('aria-label="Add to chat"')
    && chatWorkspace.includes('popover-heading" role="presentation">Add to chat</div>')
    && !chatWorkspace.includes('<strong>Terminal</strong>')
    && !chatWorkspace.includes('<strong>Computer Control</strong>'),
    'The composer plus menu must be a Codex-style Add to chat menu without standalone Terminal or Computer Control actions.');
  requireCheck(chatWorkspace.includes('project-context-button')
    && chatWorkspace.includes('Project context:')
    && chatWorkspace.includes('onNavigate("projects")'),
    'The composer must expose the current project context as a separate Codex-style toolbar selector.');
  requireCheck(String(agentChatPanel ?? '').includes('Start follow-up in Agent')
    && agentChatPanel.includes('detail.approvals.some((approval) => approval.status === "pending")')
    && agentChatPanel.includes('detail.steps.length === 0 && ["queued", "ready"].includes(detail.task.status)')
    && agentChatPanel.includes('["proposed", "awaiting_approval", "approved", "running", "unknown"]')
    && chatWorkspace.includes('onFollowUp={() =>')
    && chatWorkspace.includes('onModeChange("Agent")'),
    'Agent follow-up must be a separate Chat turn and remain unavailable while the previous task has unresolved approvals or tool executions.');
  requireCheck(nativeAgent.includes('"name": "computer.guest_click"')
    && nativeAgent.includes('"name": "computer.guest_type_text"')
    && nativeAgent.includes('"name": "computer.guest_press_key"')
    && !nativeAgent.includes('"name": "computer.click"'),
    'Agent Computer Control must expose isolated-guest input tools and must not expose host synthetic click tools.');
  requireCheck(nativeAgent.includes('"name": "computer.analyze_screen"')
    && nativeAgent.includes('explicit user approval before screen pixels are transferred')
    && nativeAgent.includes('"requiresApproval": true'),
    'Agent screenshot analysis must require explicit approval and disclose that isolated guest pixels are sent to the selected provider.');
  requireCheck(nativeAgent.includes("e.tool_name NOT IN ('computer.analyze_screen', 'terminal.create_session'")
    && String(nativeLib ?? '').includes('cancel_agent_vision_requests')
    && nativeAgent.includes('cancel_agent_vision_requests(&provider_state'),
    'Stopping an Agent task must cancel in-flight desktop vision requests while preserving the guard against interrupting other running tools.');
  requireCheck(nativeComputer.includes('agent_capture_desktop_for_vision')
    && nativeAgent.includes('analyze_agent_desktop_vision')
    && nativeProviders.includes('complete_vision_text_for_account')
    && String(agentChatPanel ?? '').includes('xyloraq-agent-screen-preview'),
    'Approved Agent vision scans must capture, analyze and preview the same task-scoped desktop image without persisting pixels in the tool journal.');
  requireCheck(nativeComputer.includes('fn invoke_ui_automation_control_impl')
    && nativeComputer.includes('UIInvokePattern')
    && nativeComputer.includes('UITogglePattern')
    && nativeComputer.includes('UISelectionItemPattern')
    && nativeComputer.includes('UIValuePattern')
    && nativeComputer.includes('set_ui_automation_value_impl')
    && nativeComputer.includes('"syntheticInputDispatched": false')
    && nativeComputer.includes('independent_uia_invoke_requires_the_exact_fresh_unique_observed_control')
    && nativeComputer.includes('independent_uia_value_entry_requires_a_fresh_unique_edit_target'),
    'Independent Computer Control must use exact fresh UIA targets and must not inject mouse or keyboard input.');
  requireCheck(nativeAgent.includes('xyloraq-agent-control-focus')
    && nativeComputer.includes('xyloraq-agent-screen-preview')
    && String(agentChatPanel ?? '').includes('xyloraq-agent-control-focus')
    && String(agentChatPanel ?? '').includes('agent-chat-focus-overlay')
    && String(agentChatPanel ?? '').includes('physical pointer unchanged'),
    "The AI focus marker must be a separate visual-only overlay over the captured screen and must never be represented as the user's physical pointer.");
  requireCheck(nativeAgent.includes('"name": "terminal.run_command"')
    && nativeAgent.includes('run_agent_terminal_command')
    && nativeAgent.includes('Windows Sandbox')
    && String(agentChatPanel ?? '').includes('sandbox_terminal_start')
    && String(agentChatPanel ?? '').includes('sandbox_terminal_run')
    && String(agentChatPanel ?? '').includes('sandbox_terminal_input')
    && String(agentChatPanel ?? '').includes('sandbox_terminal_stop'),
    'Agent shell execution must remain task-scoped to Windows Sandbox, with interactive stdin and Stop inside Chat and no host PTY fallback.');
  requireCheck(nativeTerminal.includes('agent_task_id')
    && nativeTerminal.includes('create_agent_terminal_session')
    && nativeTerminal.includes('write_agent_terminal_input')
    && nativeTerminal.includes('snapshot_from')
    && nativeTerminal.includes('xyloraq-agent-terminal')
    && nativeTerminal.includes('stop_agent_task_sessions'),
    'Agent PTY sessions must be task-owned, replayable, streamed and stopped with their task.');
  requireCheck(String(agentChatPanel ?? '').includes('formatApprovalDetails')
    && String(agentChatPanel ?? '').includes('terminal.write_input')
    && String(agentChatPanel ?? '').includes('xyloraq-agent-terminal')
    && String(agentChatPanel ?? '').includes('Scan screen')
    && String(agentChatPanel ?? '').includes('screenScanConsent'),
    'Chat must show approved PTY input, stream terminal output inline and require consent before desktop vision scans.');
  requireCheck(String(agentChatPanel ?? '').includes('terminalStreamsRef')
    && String(agentChatPanel ?? '').includes('payload.sequenceStart < stream.sequence')
    && String(agentChatPanel ?? '').includes('new TextDecoder()'),
    'Agent PTY output streaming must preserve UTF-8 boundaries and deduplicate/reconcile sequence gaps.');
  return errors;
}

if (process.argv.includes('--self-test')) {
  let fixture = {
    version: '1.0.0',
    e2eInstallCommand: "npm install --no-save --package-lock=false @wdio/cli@10.2.0 @wdio/local-runner@10.2.0 @wdio/mocha-framework@10.2.0 @wdio/spec-reporter@10.2.0 @wdio/tauri-service@2.0.0 axe-core@4.14.1",
    e2eRunCommand: "npm run test:e2e:install && npm exec --no -- wdio run wdio.tauri.conf.mjs",
    wdioE2eConfig: "export const config = { services: [[\"@wdio/tauri-service\", { driverProvider: \"external\", autoInstallTauriDriver: true, autoDownloadEdgeDriver: false, appBinaryPath: process.env.XYLORAQ_E2E_APP_BINARY }]] };",
    wdioE2eSpec: 'it("keeps Terminal and Computer Control inside the Chat composer instead of standalone pages"); button[aria-label="Add to chat"]; [role="menu"][aria-label="Add to chat"]; Add files to prompt; Browse Library; Connect apps & Skills; it("starts, streams output from, stops and closes a disposable Terminal PTY session through the native service"); invokeNativeCommand("create_project"); invokeNativeCommand("create_terminal_session"); invokeNativeCommand("write_terminal_input"); invokeNativeCommand("get_terminal_output_snapshot"); invokeNativeCommand("list_terminal_sessions"); invokeNativeCommand("stop_terminal_session"); invokeNativeCommand("close_terminal_session"); invokeNativeCommand("delete_project"); echo XYLORAQ_TERMINAL_E2E_%RANDOM%; await rm(projectRoot, { recursive: true, force: true }); it("inspects Git and runs a prepared project check through the internal developer tool service"); invokeNativeCommand("inspect_project_git"); invokeNativeCommand("list_available_project_checks"); invokeNativeCommand("prepare_project_check"); invokeNativeCommand("run_prepared_project_check"); const cards = await $$("#extension-panel-mcp .mcp-server-card"); const inputs = await form.$$("input"); const textareas = await form.$$("textarea"); const toolRows = await $$("#extension-panel-mcp .mcp-tool-row"); const rows = await $$("#extension-panel-mcp .mcp-history-row"); const historyRows = await $$("#extension-panel-mcp .mcp-history-row"); const openConsent = await; import { createRequire } from "node:module"; const axe = require("axe-core"); const wcagTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]; browser.execute(axe.source); window.axe.run(root, { runOnly: { type: "tag", values: tags } }); expectNoAxeViolations("#main-sidebar"); expectNoAxeViolations("#project-create-form"); expectNoAxeViolations(".provider-config-card"); button[aria-label="Accounts"]; $("#provider-api-key"); button[aria-label="Show API key"]; button[aria-label="Hide API key"]; apiKey.type === "password"; apiKey.type === "text"; submit.isEnabled() === false; focusedLabel = document.activeElement?.getAttribute("aria-label"); returnedFocusLabel = document.activeElement?.getAttribute("aria-label"); select[aria-label="Theme preference"]; select[aria-label="Motion preference"]; for (const value of ["light", "dark", "system"]); for (const value of ["reduced", "full", "system"]); document.documentElement.dataset.theme ?? "system"; document.documentElement.dataset.motionPreference; window.getComputedStyle(target).transitionDuration; window.matchMedia("(prefers-reduced-motion: reduce)").matches; motionProbe.durationMs <= 0.01; motionProbe.durationMs > 0.01; const originalTheme = await theme.getValue(); const originalMotion = await motion.getValue(); finally { restorePreferences(); } button[aria-label="Search"]; section[role="dialog"][aria-label="Search Xyloraq"]; button[aria-label="Projects"]; #project-create-form; resizes the sidebar with keyboard controls and persists width; xyloraq.sidebar-width; aria-valuemin;  changes Motion through Ctrl+K commands and restores the original preference; runMotionCommand(action.label, action.value); const originalLabel = actions.find((item) => item.value === originalMotion)?.label; captures and scans the desktop through the internal Computer service without dispatching user input; computer_inspect_ui_tree; valueHidden; computer_prepare_action; computer_emergency_stop; computer_capture_screen; computer_approve_action; pendingActions, 0; backs up, verifies, stages and cancels a disposable SQLite restore and checks Preview diagnostics; Save Xyloraq database backup; Verify a Xyloraq database backup; Choose a verified Xyloraq database backup; export_diagnostics; cancel_staged_database_restore',
    nativeSandbox: 'active: HashMap<String, ActiveTerminalRun>; session.active.len() >= 4; request-*.json; StandardOutput.ReadAsync; StandardError.ReadAsync',
    nativeTerminal: 'fn shell_command(shell: &str) { "powershell"; "cmd"; "Unsupported shell. Choose PowerShell or Command Prompt." } ProcessGuard::attach(child.as_ref()); pub async fn stop_terminal_session(); pub fn close_terminal_session(); track_async("terminal", "session_start"); track_async("terminal", "session_stop"); const MAX_REPLAY_OUTPUT_BYTES: usize = 512 * 1024; struct TerminalOutputChunk; while self.retained_bytes > MAX_REPLAY_OUTPUT_BYTES; pub fn get_terminal_output_snapshot(); sequence_start: Some(sequence_start); fn terminal_output_history_replays_a_bounded_tail_with_byte_sequences(); agent_task_id; create_agent_terminal_session; write_agent_terminal_input; snapshot_from; xyloraq-agent-terminal; stop_agent_task_sessions;',
    nativeAgent: 'if approval.status != "pending"; This approval has already been decided.; A partial file may remain; UPDATE tool_executions SET status = \'unknown\'; status IN (\'proposed\', \'awaiting_approval\', \'approved\'); unknown_tool_outcomes; pending_approvals_cancelled; unstarted_actions_cancelled; "name": "terminal.run_command"; run_agent_terminal_command; Windows Sandbox; "requiresApproval": true; "name": "computer.guest_click"; "name": "computer.guest_type_text"; "name": "computer.guest_press_key"; xyloraq-agent-control-focus; This does not move the user\'s pointer and does not inject mouse or keyboard input.; "name": "computer.analyze_screen"; explicit user approval before screen pixels are transferred; analyze_agent_desktop_vision; e.tool_name NOT IN (\'computer.analyze_screen\', \'terminal.create_session\', \'terminal.write_input\'); cancel_agent_vision_requests(&provider_state; Conversation continuity context from previous Agent tasks; GROUP_CONCAT(s.title;',
    nativeProviders: 'pub async fn fetch_account_models; complete_vision_text_for_account; .timeout(common::bounded_page_limit()); pub fn bounded_page_limit() { Duration::from_secs(40) }; ProviderErrorKind::Timeout; pub async fn stream_chat; common::consume_sse; assistant-stream-delta;',
    nativeLib: 'cancel_agent_vision_requests',
    nativeDevtools: 'fn git_diagnostic_args(operation: &str); "status", "--short", "--branch"; "diff", "--no-ext-diff", "--no-textconv"; "log", "-8"; pub async fn prepare_project_check; pub async fn run_prepared_project_check; .remove(&proposal_id); PROPOSAL_LIFETIME_SECONDS; run_agent_terminal_command; ProjectCheckJob::attach; JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;',
    agentChatPanel: 'formatApprovalDetails JSON.stringify(args.arguments, null, 2) computer_emergency_stop Emergency stop desktop terminalStreamsRef payload.sequenceStart < stream.sequence new TextDecoder() terminal.write_input xyloraq-agent-terminal xyloraq-agent-screen-preview sandbox_terminal_start sandbox_terminal_run sandbox_terminal_input sandbox_terminal_stop computer.analyze_screen computer.set_value xyloraq-agent-control-focus agent-chat-focus-overlay physical pointer unchanged Scan screen screenScanConsent',
    providerE2eFixture: 'export async function createProviderMockServer(); /v1/models; /v1/chat/completions; 45_000; text/event-stream; Bearer ${API_KEY}; modelMode = "timeout"; data: [DONE];',
    nativeComputer: 'pub async fn computer_capture_screen; pub async fn computer_inspect_ui_tree; pub fn computer_emergency_stop; fn take_pending_action; dispatch_gate; MAX_SCREEN_PIXELS; fn invoke_ui_automation_control_impl; UIInvokePattern; UITogglePattern; UISelectionItemPattern; UIValuePattern; set_ui_automation_value_impl; "syntheticInputDispatched": false; independent_uia_invoke_requires_the_exact_fresh_unique_observed_control; independent_uia_value_entry_requires_a_fresh_unique_edit_target; agent_capture_desktop_for_vision; xyloraq-agent-screen-preview;',
    nativeWorkspace: 'track_async("database", "backup"; track_async("database", "backup_verify"; track_async("database", "restore_stage"; track_async("database", "restore_cancel";',
    nativeStorage: 'VACUUM INTO ?; PRAGMA integrity_check; async fn apply_staged_restore;',
    computerTargetFixture: 'XYLORAQ_PRIVATE_INPUT_SHOULD_REDACT; SetForegroundWindow; FocusSignalPath;',
    windowsFileDialogFixture: 'FindWindow("#32770", $DialogTitle); SendWait($FilePath);',

    mcpE2eFixture: 'switch (message.method) { case "initialize": case "tools/list": case "tools/call": name: "echo"; if (value.length > 256) return; xyloraq-e2e: }',
    wdioE2eWorkflow: "on: workflow_dispatch: node-version: \"22.23.4\"; Install repository-pinned npm; npm install --global npm@10.9.2; Download and pin the matching WebView2 EdgeDriver; https://msedgedriver.microsoft.com/$driverVersion/edgedriver_win64.zip; $versionOutput -notmatch [regex]::Escape($driverVersion); Add-Content -Path $env:GITHUB_PATH -Value $driver.DirectoryName; Get-Command \"msedgedriver.exe\"; EDGEDRIVER_VERSION=$driverVersion; run: npm ci; npm run build; cargo build --locked --manifest-path src-tauri/Cargo.toml; npm run test:e2e; uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9; name: Xyloraq-P5-Visual-Captures-; path: test-results/screenshots/",
    dialogKeyboard: 'export function dismissDialogOnEscape(event) { if (event.key !== "Escape") return false; event.preventDefault(); event.stopPropagation(); return true; } export function trapDialogTab(event, dialog, activeElement) { if (event.key !== "Tab") return false; return dialog.querySelectorAll("button:not([disabled])"); }',
    componentTestCommand: 'node --test tests/components/*.test.mjs',
    componentTestRuntime: "import * as ts from \"typescript\"; await mkdtemp(); ts.transpileModule(source); const isComponent = relativePath.startsWith(\"src/components/\") && relativePath.endsWith(\".tsx\"); const isLibraryModule = relativePath.startsWith(\"src/lib/\") && relativePath.endsWith(\".ts\"); if ((!isComponent && !isLibraryModule) || relativePath.includes(\"..\")) throw new Error(); async function copy(relativePath) { if (!relativePath.startsWith(\"src/lib/\") || !relativePath.endsWith(\".mjs\") || relativePath.includes(\"..\")) throw new Error(); copyFile(sourcePath, outputPath); } const outputText = result.outputText.replace((match, prefix, specifier, suffix) => `${prefix}${specifier.endsWith(\".mjs\") ? specifier : `${specifier}.mjs`}${suffix}`); await rm(runtimeRoot);",
    componentTests: "test(\"Shared PageHeading provides a semantic heading and supports a trailing status slot\"); test(\"Agent execution journal groups actions by plan step and retains unlinked history\"); groupToolExecutionsByStep(steps, executions); test(\"TitleBar exposes named window controls\"); test(\"Sidebar keeps collapsed navigation names\"); test(\"Shared PageHeading provides a semantic heading and supports a trailing status slot\"); aria-valuemin; resizeHandle.props.onKeyDown; assert.deepEqual(calls.widths, [264, 232, 224, 360]); test(\"Search Palette labels its dialog\"); test(\"Search Palette handles closed and no-result states\"); test(\"Agent Tasks requires native runtime before exposing task controls\"); test(\"Skills renders inactive, empty, warning and trust/preview states\"); test(\"Search result model ranks all domains\"); result.filteredSearchProjects.length, 6; result.filteredSearchConversations.length, 8; result.filteredSearchActions.length, 12; motionActions; motionResult.filteredSearchActions[0]?.id; buildSearchPaletteResults(); test(\"Focus restoration rejects invalid targets\"); canReceiveFocus(null); restoreFocus(invalid, fallback); test(\"Component test runtime rejects unapproved paths\"); test(\"Projects keeps its creation disclosure target mounted\"); test(\"Library keeps file references metadata-only\"); test(\"Project permissions stay unchecked and disabled until native permissions load\"); test(\"Computer Control remains disabled until the native runtime is ready\"); test(\"Provider Hub keeps API keys masked and cannot submit an empty key\"); test(\"Settings disables native database and updater actions without a ready runtime\"); test(\"Chat exposes copy actions and a retry action for the latest failed response\"); test(\"Provider retry history replaces the failed turn without duplicating its prompt\"); missing-assistant; renderToStaticMarkup();",
    appPageContent: `export interface AppPageContentProps { activePage: Page; chat: ComponentProps<typeof ChatWorkspace>; tasks: ComponentProps<typeof AgentTasksPage>; secondary: Omit<ComponentProps<typeof SecondaryPage>, "page">; }
<div key={activePage} className="app-page-motion">{activePage === "chat" ? <ChatWorkspace {...chat} /> : activePage === "tasks" ? <AgentTasksPage {...tasks} /> : <SecondaryPage page={activePage} {...secondary} />}</div>`,
    focusManagement: `export function canReceiveFocus(element) { if (!element?.isConnected || element.matches(":disabled")) return false; return element.closest('[hidden], [inert], [aria-hidden="true"]') === null; } export function restoreFocus(target, fallback = null) { const destination = canReceiveFocus(target) ? target : canReceiveFocus(fallback) ? fallback : null; destination?.focus(); }`,
    searchPaletteModel: `export function buildSearchPaletteResults({ query, pageEntries, projects, conversations, actions }) {
const normalizedSearchQuery = normalizePaletteText(query);
const filteredSearchPages = rankPaletteItems(pageEntries, ([, label]) => [label], normalizedSearchQuery);
const filteredSearchProjects = normalizedSearchQuery ? rankPaletteItems(projects, (project) => [project.name, project.rootPath], normalizedSearchQuery).slice(0, 6) : [];
const filteredSearchConversations = normalizedSearchQuery ? rankPaletteItems(conversations, (conversation) => [conversation.title, conversation.preview ?? "", projects.find((project) => project.id === conversation.projectId)?.name ?? ""], normalizedSearchQuery).slice(0, 8) : [];
const filteredSearchActions = normalizedSearchQuery ? rankPaletteItems(actions, (action) => [action.label, action.detail, action.keywords], normalizedSearchQuery).slice(0, 12) : [];
const searchResultCount = filteredSearchActions.length + filteredSearchPages.length + filteredSearchProjects.length + filteredSearchConversations.length;
const searchResultAnnouncement = normalizedSearchQuery ? searchResultCount === 0 ? "No results for " + query + "." : searchResultCount + (searchResultCount === 1 ? " result for " : " results for ") + query + "." : "Search ready. " + filteredSearchPages.length + " pages available.";
}`,
    searchPaletteActionsHook: `export function useSearchPaletteActions({ activeRequestId, activeProjectId, activeConversationId }) { const searchActions = [{ id: "new-conversation" }, { id: "toggle-sidebar" }, ...(activeRequestId ? [{ id: "stop-response" }] : []), ...(activeProjectId ? [{ id: "view-current-project" }, { id: "return-personal-workspace" }] : []), ...(activeConversationId ? [{ id: "open-current-conversation" }] : []), { id: "import-library-files" }, { id: "open-agent-tasks" }, { id: "open-provider-accounts" }, { id: "open-extensions" }, { id: "open-settings" }, { id: "open-library" }, { id: "theme-light" }, { id: "theme-dark" }, { id: "theme-system" }, { id: "motion-reduced" }, { id: "motion-full" }, { id: "motion-system" }]; const runSearchAction = (actionId) => { void startNewChat().catch(() => {}); setSidebarCollapsed((current) => !current); void stopMessage(); if (actionId === "view-current-project") navigate("projects"); if (actionId === "open-current-conversation") navigate("chat"); returnToPersonalWorkspace(); navigate("library"); void importLibraryFiles().catch(() => {}); navigate("tasks"); navigate("accounts"); navigate("plugins"); navigate("settings"); navigate("library"); setThemePreference("light"); setThemePreference("dark"); setThemePreference("system"); setMotionPreference("reduced"); setMotionPreference("full"); setMotionPreference("system"); }; }`,
    windowActionsHook: `export function useWindowActions({ onToast }: UseWindowActionsOptions) { const handleWindowAction = async (action) => { const appWindow = getCurrentWindow(); if (action === "minimize") await appWindow.minimize(); if (action === "maximize") await appWindow.toggleMaximize(); if (action === "close") await appWindow.close(); onToast("Window controls are available when Xyloraq runs as a native Tauri desktop app."); }; }`,
    appNavigationHook: `export function useAppNavigation({ setActivePage, setActiveProjectId, setActiveConversationId, setMessages, setSearchOpen }) { const navigate = (page) => { setActivePage(page); setSearchOpen(false); }; const returnToPersonalWorkspace = () => { setActiveProjectId(null); setActiveConversationId(null); setMessages([]); setActivePage("chat"); setSearchOpen(false); }; }`,
    databaseMaintenanceHook: `export function useDatabaseMaintenance() { const invokeDatabaseAction = async (command: DatabaseMaintenanceCommand) => invokeTyped(invoke, command, {}); const backupDatabase = () => invokeDatabaseAction("backup_database"); const checkDatabaseIntegrity = () => invokeDatabaseAction("check_database_integrity"); const verifyDatabaseBackup = () => invokeDatabaseAction("verify_database_backup"); const stageDatabaseRestore = () => invokeDatabaseAction("stage_database_restore"); const cancelDatabaseRestore = () => invokeDatabaseAction("cancel_staged_database_restore"); }`,
    globalShortcutsHook: `export function useGlobalShortcuts({ openSearch, startNewChat, nativeRuntimeReady }) { function handleShortcuts(event) { if (event.key.toLowerCase() === "k") openSearch(); if (event.key.toLowerCase() === "n") startNewChat(); if (event.key === "F12") invokeTyped(invoke, "computer_emergency_stop", {}); } window.addEventListener("keydown", handleShortcuts); return () => window.removeEventListener("keydown", handleShortcuts); }`,
    searchPaletteHook: `export function useSearchPalette() { const searchReturnFocusRef = useRef(null); searchReturnFocusRef.current = activeElement; searchInputRef.current?.focus(); function keepFocusInside(event) { if (event.key === "Escape") setSearchOpen(false); if (event.key === "ArrowDown") results[0].focus(); if (event.key === "ArrowUp") results[0].focus(); if (event.key === "Home") results[0].focus(); if (event.key === "End") results[0].focus(); if (event.key === "Enter") firstResult.click(); if (event.key !== "Tab") return; } activeDialog.addEventListener("keydown", keepFocusInside); activeDialog.removeEventListener("keydown", keepFocusInside); restoreFocus(returnTarget, document.getElementById("titlebar-search-button")); }`,
    rustLib: 'tauri::generate_handler![\n get_runtime_info,\n workspace::list_projects,\n terminal::get_terminal_output_snapshot,\n]',
    agentTypes: `export interface WorkspaceToolCatalogEntry { name: string; description: string; requiresApproval: boolean; inputSchema: Record<string, unknown>; }`,
    ipcTypes: `export interface ComputerStatus {} export interface ComputerActionInput {} export interface McpServerRecord {} export interface SkillRecord {} export interface TerminalSessionInfo {} export interface TerminalOutputSnapshot { sessionId: string; fromSequence: number; throughSequence: number; dataBase64: string; truncated: boolean; } export interface TerminalEvent { sequenceStart: number | null; } export interface DeveloperCommandResult {} export interface FallbackCandidate {} export interface LegacyOpenAIModel {} export interface LegacyOpenAIChatRequest {}`,
    tauriCommands: `export interface TauriCommandMap { list_agent_tasks: { args: NoArgs; result: AgentTaskSummary[] }; computer_set_enabled: { args: { enabled: boolean; expectedGeneration: number }; result: ComputerStatus }; save_mcp_server: { args: { input: SaveMcpServerInput }; result: McpServerRecord }; scan_skills: { args: { projectId: string | null }; result: string[] }; create_terminal_session: { args: { request: CreateTerminalRequest }; result: TerminalSessionInfo }; get_terminal_output_snapshot: { args: { sessionId: string }; result: TerminalOutputSnapshot }; run_prepared_project_check: { args: { proposalId: string }; result: DeveloperCommandResult }; backup_database: { args: NoArgs; result: string }; rank_provider_fallbacks: { args: { requested: AiModel; catalog: AiModel[]; excludedKeys: string[] }; result: FallbackCandidate[] }; save_openai_api_key: { args: { apiKey: string }; result: void }; remove_openai_api_key: { args: NoArgs; result: void }; fetch_openai_models: { args: NoArgs; result: LegacyOpenAIModel[] }; send_openai_message: { args: { request: LegacyOpenAIChatRequest }; result: void }; cancel_openai_request: { args: { requestId: string }; result: boolean }; delete_project: { args: { projectId: string }; result: void }; rename_conversation: { args: { conversationId: string; title: string }; result: void }; delete_conversation: { args: { conversationId: string }; result: void }; save_task_checkpoint: { args: { taskId: string; conversationId: string | null; status: string; stateJson: string }; result: void }; load_task_checkpoint: { args: { taskId: string }; result: string | null }; delete_task_checkpoint: { args: { taskId: string }; result: void }; get_workspace_tool_catalog: { args: { projectId: string }; result: WorkspaceToolCatalogEntry[] }; get_runtime_info: { args: NoArgs; result: NativeRuntimeInfo }; list_projects: { args: NoArgs; result: ProjectRecord[] }; list_conversations: { args: { projectId: string | null }; result: ConversationSummary[] }; save_message: { args: SaveMessageInput; result: void }; send_provider_message: { args: { request: ProviderChatRequest }; result: void }; } export function invokeTyped<K extends TauriCommandName>(invoke, command, args) { return invoke(command, args); }`,
    conversationActions: `export function useConversationActions({ activeRequestId, activeProjectId }) { const openConversation = async (conversationId) => { await invokeTyped(invoke, "cancel_provider_request", { requestId: activeRequestId }); const data = await invokeTyped(invoke, "load_conversation", { conversationId }); mapPersistedMessages(data); setActiveRequestId(null); }; const startNewChat = async () => { const conversation = await invokeTyped(invoke, "create_conversation", { projectId: activeProjectId }); await refreshConversations(); setActiveRequestId(null); }; }`,
    nativeRuntimeHook: `import { mapPersistedMessages } from "./mapPersistedMessages"; export function useNativeRuntime({}) { const initializeNativeRuntime = async () => { invokeTyped(invoke, "get_runtime_info", {}); invokeTyped(invoke, "get_storage_status", {}); invokeTyped(invoke, "recover_agent_runtime", {}); invokeTyped(invoke, "load_conversation", { conversationId }); resolveInitialWorkspaceSelection(projectList, conversationList); if (!active) return; setWorkspaceRestoreComplete(true); invokeTyped(invoke, "get_provider_status", {}); }; return () => { active = false; }; }`,
    persistedMessageMapper: `export function mapPersistedMessages(data: ConversationData): ChatMessage[] { return data.messages.map((message) => ({ status: message.status === "streaming" ? "error" : message.status })); }`,
    chatStreaming: `export function useChatStreaming({}) { const streamContentRef = useRef(new Map()); const persistTimersRef = useRef(new Map()); const persistWritesRef = useRef(new Map()); buildProviderHistory(messages, content, retryAssistantId); if (event.payload.requestId !== requestId) return; await eventApi.listen("assistant-stream-delta", callback); await eventApi.listen("assistant-stream-complete", callback); const previousWrite = persistWritesRef.current.get(assistantId); setTimeout(callback, 450); unlistenDelta?.(); unlistenComplete?.(); await invokeTyped(invoke, "send_provider_message", { request }); setActiveRequestId((current) => current === requestId ? null : current); }`,
    errorTextUtil: `export function errorText(error: unknown): string { if (typeof error === "string") return error; if (error instanceof Error) return error.message; return String(error); }`,
    libraryActions: `export function useLibraryActions({ refreshAttachments, onToast }: UseLibraryActionsOptions) { const importLibraryFiles = useCallback(async () => invokeTyped(invoke, "import_library_files", { projectId: null }), [refreshAttachments]); const removeLibraryAttachment = useCallback(async (attachmentId) => { await invokeTyped(invoke, "remove_attachment", { attachmentId }); await refreshAttachments(); }, [refreshAttachments]); }`,
    projectActions: `export function useProjectActions({ activeRequestId }) { const chooseProjectFolder = async () => invokeTyped(invoke, "choose_project_folder", {}); const createProject = async () => invokeTyped(invoke, "create_project", { name, rootPath, instructions }); const openProject = async (projectId) => { if (activeRequestId) await invokeTyped(invoke, "cancel_provider_request", { requestId: activeRequestId }); await invokeTyped(invoke, "mark_project_opened", { projectId }); await refreshProjects(); if (projectConversations.length) await openConversation(projectConversations[0].id); else await invokeTyped(invoke, "create_conversation", { projectId }); }; return { chooseProjectFolder, createProject, openProject }; }`,
    workspaceCollections: `export function useWorkspaceCollections() { const [projects, setProjects] = useState<ProjectRecord[]>([]); const [conversations, setConversations] = useState<ConversationSummary[]>([]); const [attachments, setAttachments] = useState<AttachmentRecord[]>([]); const refreshConversations = useCallback(async () => invokeTyped(invoke, "list_conversations", { projectId: null }), []); const refreshProjects = useCallback(async () => invokeTyped(invoke, "list_projects", {}), []); const refreshAttachments = useCallback(async () => invokeTyped(invoke, "list_attachments", {}), []); }`,
    providerHubPanel: `<div className="provider-hub" aria-busy={accountsLoading}>accountsLoading ? ( "Loading saved provider accounts" ) : accountsError ? ( "Saved account list unavailable" <button onClick={() => void onRetryAccounts().catch(() => undefined)}>Retry account list</button> ) : accounts.length === 0 ? ( "No provider accounts yet" ) : ( "Provider account list" )} provider === "custom" provider-base-url`,
    providerAccountsHook: `export function useProviderAccounts({ onToast }: UseProviderAccountsOptions) { const [providerAccountsLoading, setProviderAccountsLoading] = useState(true); const [providerAccountsError, setProviderAccountsError] = useState(null); const providerCatalogGenerationRef = useRef<Map<string, number>>(new Map()); await invokeTyped(invoke, "fetch_provider_models", { provider, accountId }); if (providerCatalogGenerationRef.current.get(account.id) !== generation) return catalog.length; if (providerCatalogGenerationRef.current.get(result.accountId) !== result.generation) continue; const results = await Promise.all(configured.map(async (account) => account)); if (selectedModel.startsWith(account.provider + ":" + account.id + ":")) setSelectedModel(""); await invokeTyped(invoke, "remove_provider_account", { provider, accountId }); await invokeTyped(invoke, "set_default_provider_account", { provider, accountId }); }`,
    toastHook: `export function useToast() { const [toast, setToast] = useState(null); const showToast = useCallback((text) => setToast({ id: Date.now(), text }), []); const clearToast = useCallback(() => setToast(null), []); useEffect(() => { if (!toast) return; const timeout = window.setTimeout(() => setToast(null), 4200); return () => window.clearTimeout(timeout); }, [toast]); return { toast, showToast, clearToast }; }`,
    stylesEntry: '@import "./tokens-base.css";\n@import "./shell-components.css";\n@import "./feature-styles.css";\n@import "./motion-accessibility.css";',
    workspacePersistence: `export function resolveInitialWorkspaceSelection(projectList, conversationList) {
const preferredConversationId = window.localStorage.getItem(LAST_CONVERSATION_STORAGE_KEY);
const preferredProjectId = window.localStorage.getItem(LAST_PROJECT_STORAGE_KEY);
const savedConversation = preferredConversationId ? conversationList.find((conversation) => conversation.id === preferredConversationId) : undefined;
const savedProjectConversation = !savedConversation && preferredProjectId ? conversationList.find((conversation) => conversation.projectId === preferredProjectId) : undefined;
const initialConversation = savedConversation ?? savedProjectConversation ?? conversationList[0];
const savedProject = preferredProjectId ? projectList.find((project) => project.id === preferredProjectId) : undefined;
}
export function useWorkspacePersistence({ activeProjectId, activeConversationId, restoreComplete }) {
if (!restoreComplete) return;
window.localStorage.setItem(LAST_PROJECT_STORAGE_KEY, activeProjectId);
window.localStorage.setItem(LAST_CONVERSATION_STORAGE_KEY, activeConversationId);
window.localStorage.removeItem(LAST_PROJECT_STORAGE_KEY);
window.localStorage.removeItem(LAST_CONVERSATION_STORAGE_KEY);
}`,
    appPreferences: `const SIDEBAR_WIDTH_STORAGE_KEY = "xyloraq.sidebar-width"; const DEFAULT_SIDEBAR_WIDTH = 256; const MIN_SIDEBAR_WIDTH = 224; const MAX_SIDEBAR_WIDTH = 360; function clampSidebarWidth(width: number): number { return Math.round(Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, width))); }
 function readThemePreference(): ThemePreference { const stored = window.localStorage.getItem(THEME_PREFERENCE_STORAGE_KEY); return stored === "system" || stored === "light" || stored === "dark" ? stored : "light"; }
 function readMotionPreference(): MotionPreference { const stored = window.localStorage.getItem(MOTION_PREFERENCE_STORAGE_KEY); return stored === "system" || stored === "reduced" || stored === "full" ? stored : "system"; }
 function readSidebarCollapsed(): boolean { return window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === "true"; }
 function readSidebarWidth(): number { const parsed = Number(stored); return Number.isFinite(parsed) ? clampSidebarWidth(parsed) : DEFAULT_SIDEBAR_WIDTH; }
 export function useAppPreferences() {
 const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(readSidebarCollapsed);
 const [sidebarWidth, setSidebarWidthState] = useState<number>(readSidebarWidth);
 const [themePreference, setThemePreference] = useState<ThemePreference>(readThemePreference);
 const [motionPreference, setMotionPreference] = useState<MotionPreference>(readMotionPreference);
 document.documentElement.dataset.motionPreference = motionPreference;
 window.localStorage.setItem(MOTION_PREFERENCE_STORAGE_KEY, motionPreference);
 window.localStorage.setItem(THEME_PREFERENCE_STORAGE_KEY, themePreference);
 window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, String(sidebarCollapsed));
 window.localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(sidebarWidth));
 }`,
    paletteSearch: `export function normalizePaletteText(value) { return value.normalize("NFD").replace(/[đĐ]/g, "d").replace(/[\\u0300-\\u036f]/g, "").toLowerCase().trim(); }
export function scorePaletteMatch(query, values) { const token = query; const field = values[0] ?? ""; if (field === token) return 100; if (field.startsWith(token)) return 88; if (token.length >= 3) return 20; return 0; }
export function rankPaletteItems(items, getSearchFields, query) { const normalizedQuery = normalizePaletteText(query); if (!normalizedQuery) return items; return items.map((item, index) => ({ item, index, score: scorePaletteMatch(normalizedQuery, getSearchFields(item)) })).filter((entry) => entry.score > 0).sort((left, right) => right.score - left.score || left.index - right.index).map((entry) => entry.item); }`,
    computerControl: 'import { invokeTyped } from "../lib/tauriCommands"; import type { ComputerActionInput, ComputerActionResult as ActionResult } from "../lib/ipcTypes"; const action: ComputerActionInput = { kind }; <PageHeading eyebrowClassName="eyebrow-label" title="Computer Control" /> const invoke = async (command, args) => invokeTyped(tauriInvoke, command, args); <div className="eyebrow-label">WINDOWS DESKTOP · USER-OPERATED</div><div className="computer-control-state" role="status" aria-live="polite" aria-atomic="true"><span className="computer-state-dot" aria-hidden="true"></span>Control disabled</div><div className="computer-approval-card" data-action-id={prepared.id} role="region" aria-labelledby="computer-approval-heading"><span id="computer-approval-heading" role="status" aria-live="polite" aria-atomic="true">One-time approval</span></div><div className="computer-result" role="status" aria-live="polite" aria-atomic="true">Input dispatched</div><button type="button" aria-label="Discard prepared action"><XCircle /></button>',
    agentTasksPage: 'import { errorText } from "../lib/errorText"; <PageHeading eyebrow="AGENT RUNTIME" title="Tasks" /> const executionJournalGroups = groupToolExecutionsByStep(selectedTask.steps, selectedTask.toolExecutions); executionJournalGroups.map((group) => <div>{group.title}</div>); import { invokeTyped } from "../lib/tauriCommands"; void invokeTyped(invoke, "start_agent_run", { taskId, provider, accountId, model }); const progress = task.stepCount > 0 ? Math.max(0, Math.min(100, Math.round((task.completedSteps / task.stepCount) * 100))) : 0; <div className="agent-progress-track"><span style={{ transform: `scaleX(${progress / 100})` }} /></div><button className="icon-action-button" aria-label="Mark step complete"><Check /></button><button className="icon-action-button" aria-label="Skip step"><X /></button><button aria-expanded={showCreate} aria-controls="agent-task-create-form">New task</button><form id="agent-task-create-form" aria-labelledby="agent-task-create-title" hidden={!showCreate}><strong id="agent-task-create-title">Create a task record</strong></form><button className="secondary-button danger-outline">Cancel</button><div className="task-toolbar-actions"></div><span className="eyebrow">AGENT RUNTIME</span><div className="inline-loading-status" role="status" aria-live="polite" aria-atomic="true">Loading saved tasks…</div><div>Refreshing saved tasks…</div><div className="agent-task-list" aria-busy={loading}></div><div className="task-recovery-warning" role="alert">Uncertain action outcome</div><div className="task-recovery-warning" role="alert">Manual recovery required</div><article className="task-journal-row"><span className={`journal-status journal-${tool.status}`} aria-hidden="true"></span><small><span className={`journal-status-label journal-label-${tool.status}`}>Awaiting approval</span></small><small className={`task-journal-message journal-label-${tool.status}`}>{tool.errorMessage}</small></article>{selectedTask.toolExecutions.some((tool) => tool.status === "unknown") && (<div>Uncertain action outcome</div>)}{selectedTask.task.status === "interrupted" && !selectedTask.toolExecutions.some((tool) => tool.status === "unknown") && <div className="task-recovery-warning" role="alert">Manual recovery required</div>}The Agent run stopped when Xyloraq closed.; result.status === "unknown"; No uncertain or unstarted tool action was replayed.: loading ? null : (',
    app: `import AppPageContent, { type AppPageContentProps } from "./components/AppPageContent";
const handleRetryMessage = (message, assistantMessageId) => sendMessage(message, selectedModel, assistantMessageId); onRetry: handleRetryMessage;
import { buildSearchPaletteResults } from "./lib/searchPaletteModel";
import SearchPalette from "./components/SearchPalette";
import { useSearchPalette } from "./lib/useSearchPalette";
import { useGlobalShortcuts } from "./lib/useGlobalShortcuts";
import { useDatabaseMaintenance } from "./lib/useDatabaseMaintenance";
import { useWindowActions } from "./lib/useWindowActions";
import { useAppNavigation } from "./lib/useAppNavigation";
import { useProjectActions } from "./lib/useProjectActions";
import { useLibraryActions } from "./lib/useLibraryActions";\nimport { useChatStreaming } from "./lib/useChatStreaming";
import { useNativeRuntime } from "./lib/useNativeRuntime";
import { useConversationActions } from "./lib/useConversationActions";
\nimport { errorText } from "./lib/errorText";\nimport { useWorkspaceCollections } from "./lib/useWorkspaceCollections";\nimport { useProviderAccounts } from "./lib/useProviderAccounts";\nimport { useToast } from "./lib/useToast";\nimport { useWorkspacePersistence } from "./lib/useWorkspacePersistence";\nimport { useAppPreferences } from "./lib/useAppPreferences";\nconst pageLabels = { accounts: "Accounts" };\n<TitleBar versionLabel={runtimeInfo?.appVersion ?? "1.0.0"} />\n<SecondaryPage appVersion={runtimeInfo?.appVersion ?? "1.0.0"} />\nonNotify={() => showToast("Notifications are not available in this release.")}\nconst { sidebarCollapsed, setSidebarCollapsed, themePreference, setThemePreference, motionPreference, setMotionPreference, dark } = useAppPreferences();\nconst { toast, showToast, clearToast } = useToast();
const { searchOpen, setSearchOpen, searchQuery, setSearchQuery, searchDialogRef, searchInputRef, openSearch, closeSearch } = useSearchPalette();
<AppPageContent activePage={activePage} chat={chatPageProps} tasks={tasksPageProps} secondary={secondaryPageProps} />
<SearchPalette open={searchOpen} onRunAction={runSearchAction} onNavigate={navigate} onOpenProject={(projectId) => openProject(projectId)} onOpenConversation={(conversationId) => openConversation(conversationId)} />\nconst invokeDatabaseAction = async (command: DatabaseMaintenanceCommand) => invokeTyped(invoke, command, {}); await invokeTyped(invoke, "computer_emergency_stop", {});
const { activeRequestId, setActiveRequestId, sendMessage, stopMessage } = useChatStreaming({ activeConversationId, activeProjectId, messages, models, providerAccounts, nativeRuntimeReady: runtimeInfo?.nativeRuntime === true, storageReady: storageStatus?.ready === true, refreshConversations, setActiveConversationId, setMessages, onToast: showToast });
const { openConversation, startNewChat } = useConversationActions({ activeRequestId, activeProjectId, storageReady: storageStatus?.ready === true, refreshConversations, setActiveConversationId, setActiveProjectId, setMessages, setActivePage, setActiveRequestId, setMode, setSearchOpen, onToast: showToast });
useGlobalShortcuts({ openSearch, startNewChat, nativeRuntimeReady: runtimeInfo?.nativeRuntime === true, onToast: showToast });
const { backupDatabase, checkDatabaseIntegrity, verifyDatabaseBackup, stageDatabaseRestore, cancelDatabaseRestore } = useDatabaseMaintenance();
const { handleWindowAction } = useWindowActions({ onToast: showToast }); const { navigate, returnToPersonalWorkspace } = useAppNavigation({ setActivePage, setActiveProjectId, setActiveConversationId, setMessages, setSearchOpen });
const { searchActions, runSearchAction } = useSearchPaletteActions({ activeRequestId, activeProjectId, activeConversationId, sidebarCollapsed, startNewChat, setSidebarCollapsed, stopMessage, returnToPersonalWorkspace, navigate, importLibraryFiles, setThemePreference, setMotionPreference, closeSearch, onToast: showToast });
const { normalizedSearchQuery, filteredSearchPages, filteredSearchProjects, filteredSearchConversations, filteredSearchActions, searchResultCount, searchResultAnnouncement } = buildSearchPaletteResults({ query: searchQuery, pageEntries, projects, conversations, actions: searchActions });
const { providerAccounts, models, modelsLoadingByAccount, modelErrorsByAccount, selectedModel, setSelectedModel, refreshProviderModels, refreshProviderAccounts, saveProviderAccount, removeProviderAccount, setDefaultProviderAccount } = useProviderAccounts({ onToast: showToast });
const { projects, setProjects, conversations, setConversations, attachments, setAttachments, refreshConversations, refreshProjects, refreshAttachments } = useWorkspaceCollections();
const { chooseProjectFolder, createProject, openProject } = useProjectActions({ activeRequestId, openConversation, refreshConversations, refreshProjects, setActiveRequestId, setActiveProjectId, setActiveConversationId, setMessages, setActivePage, setSearchOpen, showToast });
const { importLibraryFiles, removeLibraryAttachment } = useLibraryActions({ refreshAttachments, onToast: showToast });\nconst secondaryPageProps = { projectsPage: { projects, runtimeReady: runtimeInfo?.nativeRuntime === true, onToast: showToast, onChooseProjectFolder: chooseProjectFolder, onCreateProject: createProject, onSelectProject: openProject }, libraryPage: { attachments, onToast: showToast, onImportFiles: importLibraryFiles, onRemoveAttachment: removeLibraryAttachment }, settingsPage: { dark, runtimeReady: runtimeInfo?.nativeRuntime === true, updaterConfigured: runtimeInfo?.updaterConfigured === true, appVersion: runtimeInfo?.appVersion ?? "1.0.0", themePreference, onThemePreferenceChange: setThemePreference, motionPreference, onMotionPreferenceChange: setMotionPreference, providerStatus, storageStatus, onToast: showToast, onBackupDatabase: backupDatabase, onCheckDatabaseIntegrity: checkDatabaseIntegrity, onVerifyDatabaseBackup: verifyDatabaseBackup, onStageDatabaseRestore: stageDatabaseRestore, onCancelDatabaseRestore: cancelDatabaseRestore } };\nuseWorkspacePersistence({ activeProjectId, activeConversationId, restoreComplete: workspaceRestoreComplete });
useNativeRuntime({ refreshProviderAccounts, setRuntimeInfo, setProviderStatus, setStorageStatus, setProjects, setConversations, setAttachments, setActiveConversationId, setActiveProjectId, setMessages, setWorkspaceRestoreComplete, onToast: showToast });
const activeDialog: HTMLElement = dialog;\nactiveDialog.querySelectorAll;\nactiveDialog.addEventListener("keydown", keepFocusInside); if (event.isComposing || event.keyCode === 229) return;
const results = Array.from(activeDialog.querySelectorAll<HTMLButtonElement>('button[data-search-result="true"]:not([disabled])'));
if (event.key === "ArrowDown" || event.key === "ArrowUp") {
  const nextIndex = 0;
  results[nextIndex].focus();
}
if (event.key === "Home" || event.key === "End") results[0].focus();
if (event.key === "Enter" && document.activeElement === searchInputRef.current) {
  const firstResult = activeDialog.querySelector<HTMLButtonElement>('button[data-search-result="true"]:not([disabled])');
  if (!firstResult) return;
  event.preventDefault();
  firstResult.click();
  return;
}
<button type="button" data-search-result="true" onClick={() => navigate(page)} />
↑ ↓ Move · Home/End Jump · Enter Open / Run · Esc Close
const normalizedSearchQuery = normalizePaletteText(searchQuery);
const pageEntries = Object.entries(pageLabels) as [Page, string][];
const filteredSearchPages = rankPaletteItems(pageEntries, ([, label]) => [label], normalizedSearchQuery);
const filteredSearchProjects = normalizedSearchQuery ? rankPaletteItems(projects, (project) => [project.name, project.rootPath], normalizedSearchQuery).slice(0, 6) : [];
const filteredSearchConversations = normalizedSearchQuery ? rankPaletteItems(conversations, (conversation) => [conversation.title, conversation.preview ?? "", projects.find((project) => project.id === conversation.projectId)?.name ?? ""], normalizedSearchQuery).slice(0, 8) : [];
<button data-search-result="true" onClick={() => void openProject(project.id).catch((error) => showToast(errorText(error)))} />
<button data-search-result="true" onClick={() => void openConversation(conversation.id).catch((error) => showToast(errorText(error)))} />
<div>PROJECTS</div><div>CONVERSATIONS</div><div>ACTIONS</div><div>No matching pages, projects, conversations or actions.</div>
const searchActions = [{id: "new-conversation"}, {id: "toggle-sidebar"}, ...(activeRequestId ? [{id: "stop-response"}] : []), ...(activeProjectId ? [{id: "return-personal-workspace"}] : []), {id: "import-library-files"}, {id: "theme-light"}, {id: "theme-dark"}, {id: "theme-system"}];
const filteredSearchActions = normalizedSearchQuery ? rankPaletteItems(searchActions, (action) => [action.label, action.detail, action.keywords], normalizedSearchQuery).slice(0, 9) : [];
const searchResultCount = filteredSearchActions.length + filteredSearchPages.length + filteredSearchProjects.length + filteredSearchConversations.length;
const searchResultAnnouncement = normalizedSearchQuery ? (searchResultCount === 0 ? "No results for " + searchQuery + "." : searchResultCount + (searchResultCount === 1 ? " result for " : " results for ") + searchQuery + ".") : "Search ready. " + filteredSearchPages.length + " pages available. Type to search projects, conversations and actions.";
<div className="search-result-announcement" role="status" aria-live="polite" aria-atomic="true">{searchResultAnnouncement}</div>
function runSearchAction(actionId) { if (actionId === "new-conversation") void startNewChat().catch((error) => showToast(errorText(error))); else if (actionId === "toggle-sidebar") setSidebarCollapsed((current) => !current); else if (actionId === "stop-response") void stopMessage(); else if (actionId === "return-personal-workspace") returnToPersonalWorkspace(); else if (actionId === "import-library-files") { navigate("library"); void importLibraryFiles().catch((error) => showToast(errorText(error))); } else if (actionId === "theme-light") setThemePreference("light"); else if (actionId === "theme-dark") setThemePreference("dark"); else if (actionId === "theme-system") setThemePreference("system"); }
<button data-search-result="true" onClick={() => runSearchAction(action.id)} />`,
    terminalWorkspace: `import { errorText } from "../lib/errorText"; import { invokeTyped } from "../lib/tauriCommands"; void invokeTyped(invoke, "create_terminal_session", { request }); void invokeTyped(invoke, "run_prepared_project_check", { proposalId }); const terminalEventListenerReadyRef = useRef<Promise<boolean>>(Promise.resolve(false)); if (!selectedProjectId) { setTerminalSessions([]); return; } setTerminalSessions([]); if (!listenerReady) throw new Error("The native terminal event stream is unavailable"); "The native terminal event stream is unavailable; input was not sent."; await terminalEventListenerReadyRef.current; const appendSequencedOutput = useCallback(() => { if (endOffset <= currentOffset) return; if (sequenceStart > currentOffset) return; }, []); await terminalEventListenerReadyRef.current; invokeTyped(invoke, "list_terminal_sessions", {}); invokeTyped(invoke, "get_terminal_output_snapshot", { sessionId }); renderedOutputOffsetRef.current = snapshot.throughSequence; sessionIdRef.current = existing.sessionId; while (pendingEventsRef.current.has(existing.sessionId)) { pending.forEach(handleTerminalEvent); } function switchSession(target: TerminalSessionInfo) {} className="terminal-session-tabs"; setTerminalSessions((current) => current.map((item) => item.sessionId === payload.sessionId)); if (!selectedProjectId || sessionBusy || sessionRestoreBusy || !runtimeReady) return; if (payload.eventType === "exit") { setTerminalSessions(); } if (requestId === checksRequestRef.current) setChecks(list); async function stopSession() { const selectedStatus = terminalSessions.find((item) => item.sessionId === current?.sessionId)?.status; if (selectedStatus === "stopping" || sessionBusy || sessionRestoreBusy) return; const requested = await invokeTyped(invoke, "stop_terminal_session", { sessionId: current.sessionId }); if (!requested) { await invokeTyped(invoke, "list_terminal_sessions", {}); } } async function closeSession() { if (!current || current.status === "running" || sessionBusy || sessionRestoreBusy) return; setSessionBusy(true); try { await invokeTyped(invoke, "close_terminal_session", { sessionId: current.sessionId }); } finally { setSessionBusy(false); } } disabled={sessionBusy || sessionRestoreBusy || terminalSessions.some((item) => item.sessionId === session?.sessionId && item.status === "stopping")} const activeDialog: HTMLDivElement = dialog;\nactiveDialog.querySelectorAll;\nactiveDialog.addEventListener("keydown", keepApprovalFocusInside); restoreFocus(returnTarget, projectChecksFallbackRef.current); <section tabIndex={-1} aria-labelledby="project-checks-heading"><strong id="project-checks-heading">Project checks</strong></section>\\n<button aria-label="Refresh project checks"><RefreshCw /></button>\\n<button className="danger-button">Approve and run</button>const TERMINAL_PANEL_HEIGHT_KEY = "xyloraq.terminal-panel-height"; const TERMINAL_PANEL_MIN_HEIGHT = 260; const TERMINAL_PANEL_MAX_HEIGHT = 620; function readTerminalPanelHeight(): number { const parsed = Number(stored); return Number.isFinite(parsed) ? clampTerminalPanelHeight(parsed) : TERMINAL_PANEL_DEFAULT_HEIGHT; } window.localStorage.setItem(TERMINAL_PANEL_HEIGHT_KEY, String(terminalPanelHeight)); role="separator"; aria-label="Resize terminal panel"; aria-controls="terminal-panel"; aria-valuenow={terminalPanelHeight}; handleTerminalResizePointerMove; handleTerminalResizeKeyDown; async function runGit; async function prepareCheck; async function runCheck; inspect_project_git; prepare_project_check; run_prepared_project_check; <div className="terminal-resize-handle"></div><div className="terminal-toolbar"></div><PageHeading className="terminal-page-header" contentClassName="terminal-page-heading" eyebrowClassName="page-eyebrow" title="Terminal"><div className="terminal-page-status"></div></PageHeading><span className="page-eyebrow">DEVELOPER ENVIRONMENT</span><section className="developer-tool-card" aria-busy={checksBusy}><div className="developer-empty" role="status" aria-live="polite" aria-atomic="true">Inspecting project...</div><div className="developer-empty" role="status" aria-live="polite" aria-atomic="true">No supported test/build script was detected for this project.</div></section>`, 
    pageHeading: `export default function PageHeading({ eyebrow, title, description, className = "secondary-page-heading", children }) { return <header className={className}><div><span>{eyebrow}</span><h1>{title}</h1><p>{description}</p></div>{children}</header>; }`,
     agentJournal: `export function groupToolExecutionsByStep(steps, executions) { for (const step of steps) { executions.filter((execution) => execution.stepId === step.id).slice().sort((left, right) => left.createdAt - right.createdAt); } const unlinkedExecutions = executions.filter((execution) => execution.stepId === null || !knownStepIds.has(execution.stepId)).slice().sort((left, right) => left.createdAt - right.createdAt); return [{ title: "Unlinked actions", executions: unlinkedExecutions }]; }`,
    secondaryPage: `import ProjectsPage, { type ProjectsPageProps } from "./ProjectsPage"; import LibraryPage, { type LibraryPageProps } from "./LibraryPage"; import SettingsPage, { type SettingsPageProps } from "./SettingsPage"; accounts: { title: "Accounts", description: "Connect AI provider accounts, manage credentials and refresh the models available to each account." } <PageHeading eyebrow={meta.eyebrow} title={meta.title} description={meta.description} />
interface SecondaryPageProps { projectsPage: Omit<ProjectsPageProps, "active">; libraryPage: Omit<LibraryPageProps, "active">; settingsPage: Omit<SettingsPageProps, "active">; }
<ProjectsPage active={page === "projects"} {...projectsPage} />
<LibraryPage active={page === "library"} {...libraryPage} />
<SettingsPage active={page === "settings"} {...settingsPage} />
<div className="section-toolbar"></div>` ,
    settingsPage: `import { invokeTyped } from "../lib/tauriCommands"; import { check } from "@tauri-apps/plugin-updater";
const [databaseBusy, setDatabaseBusy] = useState(null);
const [updateBusy, setUpdateBusy] = useState(null);
const [availableUpdate, setAvailableUpdate] = useState(null);
async function runDatabaseAction(action) { await onBackupDatabase(); await onCheckDatabaseIntegrity(); await onStageDatabaseRestore(); }
async function checkForUpdates() { await check(); }
async function installAvailableUpdate() { await invokeTyped(invoke, "install_signed_update", { expectedVersion: availableUpdate.version }); unlisten?.(); }
if (!active) return null;
<strong>Motion</strong><small>Full motion overrides the Windows reduced-motion preference.</small>
<select aria-label="Motion preference" value={motionPreference}><option value="system">Follow system</option><option value="reduced">Reduced</option><option value="full">Full</option></select>
` ,
    projectsPage: `export interface ProjectsPageProps { active: boolean; projects: ProjectRecord[]; runtimeReady: boolean; onChooseProjectFolder: () => Promise<WorkspaceFolder | null>; onCreateProject: (name: string, rootPath: string, instructions: string) => Promise<ProjectRecord>; onSelectProject: (projectId: string) => Promise<void>; <button aria-expanded={projectFormOpen} aria-controls="project-create-form">New project</button><form id="project-create-form" aria-labelledby="project-create-title" hidden={!projectFormOpen}><strong id="project-create-title">Create a project</strong></form>
export default function ProjectsPage({ active, projects, runtimeReady, onToast, onChooseProjectFolder, onCreateProject, onSelectProject }: ProjectsPageProps) {
const [projectFormOpen, setProjectFormOpen] = useState(false);
async function chooseFolder() { const folder = await onChooseProjectFolder(); if (folder) setSelectedFolder(folder); }
async function submitProject(event: FormEvent<HTMLFormElement>) { const project = await onCreateProject(projectName.trim(), selectedFolder.path, projectInstructions.trim()); setProjectFormOpen(false); setProjectName(""); setProjectInstructions(""); setSelectedFolder(null); await onSelectProject(project.id); }
if (!active) return null;
<ProjectsPage><form onSubmit={submitProject}><button onClick={chooseFolder}>Browse</button></form><ProjectPermissionPanel projectId={project.id} runtimeReady={runtimeReady} onToast={onToast} /></ProjectsPage>
}
<h3 title={project.name}>{project.name}</h3>`,
    libraryPage: `export interface LibraryPageProps { active: boolean; attachments: AttachmentRecord[]; onToast: (message: string) => void; onImportFiles: () => Promise<void>; onRemoveAttachment: (attachmentId: string) => Promise<void>; }
export default function LibraryPage({ active, attachments, onToast, onImportFiles, onRemoveAttachment }: LibraryPageProps) {
const [libraryBusy, setLibraryBusy] = useState(false);
async function importFiles() { setLibraryBusy(true); try { await onImportFiles(); } catch (error) { onToast(error instanceof Error ? error.message : String(error)); } finally { setLibraryBusy(false); } }
function formatBytes(bytes: number) { if (bytes < 1024) return "B"; if (bytes < 1024 * 1024) return "KB"; if (bytes < 1024 * 1024 * 1024) return "MB"; return "GB"; }
if (!active) return null;
{attachments.map((file) => <button onClick={() => void onRemoveAttachment(file.id)}>{formatBytes(file.sizeBytes)}</button>)}
<button onClick={() => void importFiles()} disabled={libraryBusy} />
}`,
    projectPermissionPanel: `import { invokeTyped } from "../lib/tauriCommands"; void invokeTyped(invoke, "get_project_permissions", { projectId }); void invokeTyped(invoke, "set_project_permissions", { projectId, readAccess, writeAccess });<span>{!runtimeReady ? "Native runtime required" : permissions ? "Explicit permission" : "Loading permissions"}</span><input type="checkbox" checked={permissions?.readAccess ?? false} disabled={!runtimeReady || !permissions || busy} /><input type="checkbox" checked={permissions?.writeAccess ?? false} disabled={!runtimeReady || !permissions || busy} />`,
    titleBar: '<button aria-expanded={!sidebarCollapsed} aria-controls="main-sidebar" aria-label="Expand sidebar"><PanelLeftOpen /></button><button aria-label="Notifications"><Bell /></button><button id="titlebar-search-button" className="titlebar-icon-button" aria-label="Search" title="Search (Ctrl+K / ⌘K)"><Search /></button>',
    sidebar: '<aside id="main-sidebar" aria-label="Application sidebar"><button aria-label="New chat" /><nav><button aria-label={label}>Accounts</button></nav><section aria-label="Projects"><button aria-label="Open project" aria-pressed={activeProjectId === project.id} /></section><section aria-label="Recent conversations"><button aria-label="Open conversation" aria-pressed={activeConversationId === conversation.id} /></section><button aria-label="Local profile and settings" /></aside><div role="separator" aria-label="Resize sidebar" aria-controls="main-sidebar" aria-valuemin={MIN_SIDEBAR_WIDTH} aria-valuemax={MAX_SIDEBAR_WIDTH} dataset.resizeStartWidth = String(expandedWidth); dataset.resizeStartX = String(event.clientX); startWidth + event.clientX - startX; onPointerMove={handleResizePointerMove} onKeyDown={handleResizeKeyDown}>event.key === "ArrowLeft"</div>',
    workModeMenu: 'export const workModeMenuOptions = [{ name: "Ask", available: true }, { name: "Plan", description: "Planning is being moved into the Chat execution flow.", available: false }, { name: "Agent", description: "Start a new task in this conversation. Continue an existing task from its activity card.", available: true }, { name: "Goal", available: false }];',
    chatWorkspace: `aria-label="Add to chat" aria-label="Stop response and Agent work" popover-heading" role="presentation">Add to chat</div> const message = selectedFolderContext onAgentSend(message, selectedFolderContext?.scopeId ?? null) invokeTyped(invoke, "choose_and_grant_workspace_scope", { projectId: agent.projectId, readAccess: true, writeAccess: false }) [Authorized workspace folder scope: composer-context-chips invokeTyped(invoke, "list_mcp_servers", {}) invokeTyped(invoke, "list_skills", { projectId: agent.projectId }) set_mcp_server_enabled set_skill_state server.trusted skill.trusted Choose apps &amp; Skills aria-label="Active context" aria-label="Remove folder context" setAgentTaskIds  .filter((task) => task.conversationId === agent.conversationId) agentTaskIds.map((taskId) Conversation continuity context from previous Agent tasks GROUP_CONCAT(s.title className="chat-scroll" className="agent-chat-timeline" <AgentChatPanel className="composer-zone" project-context-button Project context: Connect an account in Accounts.
      motionPreference: MotionPreference;
      const motionPreference = "system" as MotionPreference;
      const reduceMotion = motionPreference === "reduced" || (motionPreference !== "full" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
      behavior: reduceMotion ? "auto" : "smooth";
      { name: "Plan", description: "Planning is being moved into the Chat execution flow.", available: false },
      { name: "Agent", description: "Agent execution is being moved into Chat with inline tool activity.", available: false },
      const lastAssistantMessageId = [...messages].reverse().find((message) => message.role === "assistant")?.id ?? null; message.id === lastAssistantMessageId; messageIndex === messages.length - 1; await window.navigator.clipboard.writeText(content); aria-label="Copy your message"; role="group" aria-label={message.role === "user" ? "Your message actions" : "Response actions"}; aria-label="Retry response"; message.status === "error" || message.status === "cancelled"; onRetry(content, assistantMessageId); <button className="send-button stop-send-button" aria-label="Stop response" /><button aria-label="AI model: selected" aria-expanded={modelMenuOpen} aria-controls="xyloraq-model-menu" /><button aria-label="Work mode: Ask" aria-expanded={modeMenuOpen} aria-controls="xyloraq-mode-menu" />`,
    chatHistory: `export function buildProviderHistory(messages, content, retryAssistantId) { const retriedTurnIds = new Set(); if (retryAssistantId && !foundAssistant) return null; if (assistantIndex !== messages.length - 1) return null; const targetAssistant = messages[assistantIndex]; if (!targetAssistant || (targetAssistant.status !== "error" && targetAssistant.status !== "cancelled")) return null; const originalUserMessage = messages[userIndex]; if (!originalUserMessage || originalUserMessage.content !== content) return null; messages.slice(userIndex, assistantIndex + 1).forEach((message) => retriedTurnIds.add(message.id)); return messages.filter((message) => !retriedTurnIds.has(message.id)).slice(-48).map((message) => ({ role: message.role, content: message.content })).concat({ role: "user", content }); }`,
    searchPalette: `export default function SearchPalette({}) {
<section className="search-modal" role="dialog" aria-describedby="search-result-announcement search-keyboard-help" />
<input aria-controls="search-modal-result-list" aria-describedby="search-result-announcement search-keyboard-help" />
<div className="search-result-announcement" role="status" aria-live="polite" aria-atomic="true">{announcement}</div>
<div id="search-modal-result-list" aria-label="Search results"><div role="group" aria-labelledby="search-actions-heading"><div id="search-actions-heading" className="search-modal-label">ACTIONS</div></div><div role="group" aria-labelledby="search-pages-heading"><div id="search-pages-heading" className="search-modal-label">PAGES</div></div><div role="group" aria-labelledby="search-projects-heading"><div id="search-projects-heading" className="search-modal-label">PROJECTS</div></div><div role="group" aria-labelledby="search-conversations-heading"><div id="search-conversations-heading" className="search-modal-label">CONVERSATIONS</div></div></div>
<button data-search-result="true" onClick={() => onRunAction(action.id)} />
<button data-search-result="true" onClick={() => onNavigate(page)} />
<button data-search-result="true" onClick={() => onOpenProject(project.id)} />
<button data-search-result="true" onClick={() => onOpenConversation(conversation.id)} />
<div className="search-no-results" role="note">No matching pages, projects, conversations or actions.</div>
<span id="search-keyboard-help">↑ ↓ Move · Home/End Jump · Enter Open / Run · Esc Close</span>
}`,
    pluginsPanel: `import { errorText } from "../lib/errorText"; import { invokeTyped } from "../lib/tauriCommands"; import SkillsPanel from "./SkillsPanel"; import { useSkillsCatalog } from "../lib/useSkillsCatalog"; import type { McpServerRecord } from "../lib/ipcTypes"; void invokeTyped(invoke, "save_mcp_server", { input }); const { skills, busy: skillsBusy, refreshSkills } = useSkillsCatalog({ runtimeReady, activeProjectId, onToast }); const busy = mcpBusy || skillsBusy; await Promise.all([refreshServers(), refreshSkills()]); <div role="tablist" onKeyDown={handleExtensionTabKeyDown}><button role="tab" tabIndex={tab === "mcp" ? 0 : -1} aria-controls="extension-panel-mcp" /></div>
      const tabs = ["mcp", "skills"]; ["ArrowRight", "ArrowLeft", "Home", "End"]
      <div id="extension-panel-mcp" role="tabpanel" aria-labelledby="extension-tab-mcp" />
      <SkillsPanel
          active={tab === "skills"}
      <small>Configured · {server.connected ? "Connected" : "Disconnected"}</small>
      <small>{server.trusted ? "Trusted" : "Not trusted"} · Tools {server.enabled ? "enabled" : "disabled"}</small>
      <span className="extension-state-dot" aria-hidden="true" />restoreFocus(returnTarget, mcpServerDetailRef.current);
      <span className="status-chip pending">Pending</span>{entry.status}<div className="extension-panel-heading"></div><div className="extension-subsection-heading"></div><button aria-expanded={showServerForm} aria-controls="mcp-server-config-form">Add server</button><form id="mcp-server-config-form" hidden={!showServerForm}></form><button aria-pressed={selectedServerId === server.id}></button><button aria-pressed={selectedToolId === tool.id}></button><section role="dialog" aria-modal="true" aria-labelledby="mcp-launch-dialog-title" aria-describedby="mcp-launch-dialog-warning" onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); setPendingConnectServer(null); return; } if (event.key !== "Tab") return; }}><button>Cancel</button></section><div>mcpLaunchReturnFocusRef.current = null; returnTarget.focus();</div>`,
    skillsCatalog: `import { errorText } from "./errorText"; import { invokeTyped } from "./tauriCommands";
export function useSkillsCatalog({ runtimeReady, activeProjectId, onToast }) {
const refreshSkills = async () => invokeTyped(invoke, "list_skills", { projectId: activeProjectId });
if (!runtimeReady || !isTauri()) return;
const warnings = await invokeTyped(invoke, "scan_skills", { projectId: activeProjectId }); setScanWarnings(warnings); await refreshSkills();
const preview = await invokeTyped(invoke, "preview_skill_content", { skillId: skill.id });
const updated = await invokeTyped(invoke, "set_skill_state", { skillId: skill.id, trusted, enabled });
await invokeTyped(invoke, "remove_skill", { skillId: skill.id });
setSkillPreview((current) => current?.skill.id === skill.id ? null : current);
}`,
    skillsPanel: `import { useMemo, useState } from "react"; import type { SkillContent, SkillRecord } from "../lib/ipcTypes";
export default function SkillsPanel({ active, runtimeReady, skills, busy, loading, loadError, scanWarnings, preview, onScan, onRetryLoad, onPreview, onSetPermissions, onRemove, onClosePreview }) {
const [skillSearch, setSkillSearch] = useState("");
if (!active) return null;
if (!runtimeReady) return "Skills require the desktop app";
<section className="extension-panel" aria-busy={loading}>{loading && skills.length === 0 ? "Loading Skills catalog" : loadError && skills.length === 0 ? "Skills catalog unavailable" : "Skills catalog"}</section>
<button onClick={() => void onScan()} disabled={!runtimeReady || busy || loading}>Scan folders</button>
<button onClick={() => void onRetryLoad().catch(() => undefined)}>Retry loading Skills</button>
<input value={skillSearch} onChange={(event) => setSkillSearch(event.target.value)} aria-label="Search skills" />
<button onClick={() => void onPreview(skill)}>Preview</button>
<button onClick={() => void onSetPermissions(skill, true, false)}>Trust</button>
<button onClick={() => void onSetPermissions(skill, false, false)}>Revoke</button>
<button onClick={() => void onSetPermissions(skill, true, !skill.enabled)}>Enable</button>
<button onClick={() => void onRemove(skill)}>Remove</button>
<button onClick={onClosePreview}>Close preview</button>
{preview && <pre>{preview.content}</pre>}
}`,
    styles: '.task-create-card[hidden], .extension-form-card[hidden] { display: none !important; }\\n:root { --app-bg: #f3f5f9; --surface: #ffffff; --surface-soft: #f8f9fc; --surface-hover: #f1f3f8; --surface-active: #eaf0fb; --sidebar-bg: #fbfcfe; --text: #202735; --text-strong: #151c29; --text-muted: #596679; --text-faint: #5f6d80; --accent-strong: #3568d0; --focus-border: var(--accent-strong); --focus-shadow: 0 0 0 3px color-mix(in srgb, var(--accent-strong) 10%, transparent); --motion-fast: 120ms; --motion-normal: 160ms; --motion-slow: 220ms; --motion-distance-sm: 5px; --motion-distance-md: 8px; --ease-standard: cubic-bezier(.2, 0, 0, 1); }\\n:root[data-theme="dark"] { --app-bg: #111720; --surface: #19222e; --surface-soft: #1d2835; --surface-hover: #273343; --surface-active: #263a58; --sidebar-bg: #151d28; --text: #d9e0e9; --text-strong: #f4f6fa; --text-muted: #a3b0c2; --text-faint: #9aaabe; --accent-strong: #8bb0fa; }\n.icon-action-button { min-width: 24px; min-height: 24px; display: inline-flex; align-items: center; justify-content: center; }\\n.icon-action-button:hover:not(:disabled) {}\\n:is(.titlebar-icon-button, .subtle-icon-button, .composer-icon-button, .window-control, .icon-danger-button, .extension-refresh, .icon-action-button):disabled {}\\n.inline-loading-status, .developer-empty { display: flex; align-items: center; gap: 7px; min-height: 43px; color: var(--text-muted); font-size: var(--type-metadata); }.journal-proposed, .journal-awaiting_approval { background: var(--status-warning); }\n.journal-approved, .journal-running { background: var(--status-info); }\n.journal-succeeded { background: var(--status-success); }\n.journal-failed { background: var(--status-danger); }\n.journal-denied, .journal-cancelled { background: var(--text-faint); }\n.journal-unknown { background: var(--status-warning); }\n.journal-status-label { font-weight: 700; }\n.task-journal-message { font-size: var(--type-metadata); line-height: 1.5; overflow-wrap: anywhere; }\n.journal-label-proposed, .journal-label-awaiting_approval, .journal-label-unknown { color: var(--status-warning-foreground); }\n.journal-label-approved, .journal-label-running { color: var(--status-info-foreground); }\n.journal-label-succeeded { color: var(--status-success-foreground); }\n.journal-label-failed { color: var(--status-danger-foreground); }\n.journal-label-denied, .journal-label-cancelled { color: var(--text-muted); }\n\\n.danger-button { border: 1px solid var(--action-stop-bg); background: var(--action-stop-bg); color: var(--action-stop-text); }\n.secondary-button.danger-outline { border-color: var(--action-danger-border); background: transparent; color: var(--action-danger-text); }\n\n.section-toolbar { min-height: 42px; min-width: 0; display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 13px; flex-wrap: wrap; }\n.task-toolbar-actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; min-width: 0; flex-wrap: wrap; }\n.extension-panel-heading { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 15px; min-width: 0; }\n.extension-subsection-heading { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 9px; padding-top: 3px; min-width: 0; }\n.terminal-toolbar { flex-wrap: wrap; }\n\n@media (min-width: 1051px) and (max-width: 1280px) { .sidebar:not(.sidebar-collapsed) { width: 242px; min-width: 242px; } .secondary-page { padding-left: 36px; padding-right: 36px; } .chat-context-bar { padding-left: 22px; padding-right: 22px; } .chat-scroll { padding-left: 24px; padding-right: 24px; } .composer-zone { padding-left: 20px; padding-right: 20px; } .context-left { flex: 1; min-width: 0; overflow: hidden; } .context-title, .context-muted { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .context-right { flex: 0 0 auto; } .section-toolbar { flex-wrap: wrap; } .project-card-title { min-width: 0; } .project-card-title h3 { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .project-card-meta { align-items: flex-start; flex-wrap: wrap; gap: 6px 10px; } .terminal-workspace { padding-left: 20px; padding-right: 20px; } .terminal-page-header { flex-wrap: wrap; } }\n@media (max-width: 1050px) { .sidebar { width: 224px; min-width: 224px; } .secondary-page { padding-left: 28px; padding-right: 28px; } .context-left { flex: 1; min-width: 0; overflow: hidden; } .context-title, .context-muted { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .context-right { flex: 0 0 auto; } .section-toolbar { flex-wrap: wrap; } .project-card-title h3 { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .project-card-meta { align-items: flex-start; flex-wrap: wrap; gap: 6px 10px; } .feature-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); } }\n.search-result-announcement { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }\n.field:focus { border-color: var(--focus-border); box-shadow: var(--focus-shadow); }\\n.status-dot.active { background: var(--status-success); }\\n.extension-state-dot.enabled { background: var(--status-success); }\\n.extension-state-dot.trusted { background: var(--status-warning); }\\n.computer-state-dot.active { background: var(--status-success); }\\n.developer-approval-icon { background: var(--status-warning-background); color: var(--status-warning-foreground); }\\n.version-pill { font: 600 var(--type-metadata) var(--font-family-sans); }\\n.eyebrow, .page-eyebrow, .eyebrow-label { display: inline-block; color: var(--text); font-size: var(--type-metadata); }\\n.welcome-copy h1, .secondary-page-heading h1, .terminal-page-header h1 { margin: 9px 0 8px; color: var(--text-strong); font-family: var(--font-family-sans); font-size: var(--type-page-title); letter-spacing: -1.2px; line-height: 1.2; font-weight: 800; }\\n.secondary-page-heading h1, .terminal-page-header h1 { margin-top: 8px; }\\n.terminal-page-header h1 { margin: 8px 0; }\\n.secondary-page-heading p, .terminal-page-header p { max-width: 650px; margin: 0; color: var(--text-muted); font-size: var(--type-label); line-height: 1.7; }\\n.local-tag { padding: 3px 5px; border-radius: 4px; color: var(--accent-strong); background: var(--accent-soft); font-size: var(--type-metadata); }\\n.computer-approval-preview { font: 500 var(--type-metadata)/1.55 var(--font-family-sans); }\\n.computer-approval-top button { display: inline-flex; min-width: 24px; min-height: 24px; align-items: center; justify-content: center; }\\nbutton:focus-visible { outline: var(--focus-ring); }\\n@media (forced-colors: active) { :root { --focus-border: Highlight; --focus-shadow: none; } }\\n:root[data-motion-preference="reduced"] * { animation: none !important; scroll-behavior: auto !important; transition-duration: 0.01ms !important; transition-delay: 0ms !important; }\\n@media (prefers-reduced-motion: reduce) { :root:not([data-motion-preference="full"]) * { animation: none !important; scroll-behavior: auto !important; transition-duration: 0.01ms !important; transition-delay: 0ms !important; } }\\n\\n.titlebar-icon-button, .window-control { transition: background var(--motion-fast) var(--ease-standard), color var(--motion-fast) var(--ease-standard); }\\n.starter-card { transition: border-color var(--motion-normal) var(--ease-standard), transform var(--motion-normal) var(--ease-standard), background var(--motion-normal) var(--ease-standard); }\\n.composer { transition: border-color var(--motion-normal) var(--ease-standard), box-shadow var(--motion-normal) var(--ease-standard); }\\n.composer { transition: border-color var(--motion-normal) var(--ease-standard); }\\n.agent-task-card { transition: border-color var(--motion-fast) var(--ease-standard), transform var(--motion-fast) var(--ease-standard); }\\n.agent-progress-track > span { width: 100%; transform: scaleX(0); transform-origin: left center; transition: transform var(--motion-slow) var(--ease-standard); }\\n.search-modal { animation: pop-in var(--motion-fast) var(--ease-standard); }\\n.toast-message { animation: toast-in var(--motion-normal) var(--ease-standard); }\\n.mcp-server-card { transition: border-color var(--motion-normal) var(--ease-standard), background var(--motion-normal) var(--ease-standard); }\\n@keyframes pop-in { from { opacity: 0; transform: translateY(var(--motion-distance-sm)) scale(.99); } to { opacity: 1; transform: translateY(0) scale(1); } }\\n@keyframes toast-in { from { opacity: 0; transform: translateY(var(--motion-distance-md)); } to { opacity: 1; transform: translateY(0); } }\\n\\n.send-button.stop-send-button { background: var(--action-stop-bg); color: var(--action-stop-text); transition: none; }\\n.send-button.stop-send-button:hover:not(:disabled) { background: var(--action-stop-hover); transform: none; }input:not([type="checkbox"]):not([type="radio"]):disabled, textarea:disabled, select:disabled {}\\n.sidebar-resize-handle:focus-visible { outline: var(--focus-ring); }\\n.sidebar-resize-handle { min-height: 24px; }\\n.message-actions { width: fit-content; border: 1px solid var(--border); background: var(--surface-soft); display: flex; }\\n.message-action-button { min-height: 27px; }\\n.message-action-button:focus-visible { outline: var(--focus-ring); }\\n.message-action-button:disabled { opacity: .55; }\\n.terminal-page-heading { min-width: 0; flex: 1 1 auto; }\\n.terminal-resize-handle:focus-visible { outline: var(--focus-ring); }\\n.terminal-session-tabs { display: flex; }\\n.terminal-session-tab:focus-visible { outline: var(--focus-ring); }\\n.task-journal-group-heading { display: flex; }\\n.composer:focus-within { border-color: var(--focus-border); box-shadow: var(--focus-shadow); }\\n.context-icon { color: var(--accent-strong); background: var(--accent-soft); }\\n.starter-card-icon { color: var(--accent-strong); }\\n.option-icon, .mode-option-icon { color: var(--accent-strong); }\\n.empty-page-icon { color: var(--accent-strong); }\\n.plugin-intro-icon { color: var(--accent-strong); }\\n.feature-list-icon { color: var(--accent-strong); }\\n.skills-location-card > svg { color: var(--accent-strong); }\\n.skill-card-icon { color: var(--accent-strong); }\\n.mcp-tool-row:hover, .mcp-tool-row.selected { border-color: var(--focus-border); }\\n.mode-indicator { background: var(--status-success); }\\n.local-status span, .status-dot { background: var(--text-faint); }\\n.window-close:hover { background: var(--status-danger); }\\n.toast-mark { background: var(--accent-strong); }',
    credentials: 'Add one in Accounts.',
    providers: 'Refresh Accounts and try again.',
    readme: 'Open Accounts.',
  };
  fixture.rustLib = `tauri::generate_handler![\n${extractTypedTauriCommands(fixture.tauriCommands).join(",\n")}\n]`;
  fixture.styles += `
.task-create-title strong, .task-approval-copy strong, .task-step-copy strong { color: var(--text-strong); font-size: var(--type-label); }
.agent-task-card > strong { color: var(--text-strong); font-size: var(--type-label); }
.task-goal-text { margin: 12px 0; color: var(--text-muted); font-size: var(--type-metadata); line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }
.mcp-detail-title h3 { margin: 0 0 3px; color: var(--text); font-size: var(--type-label); }
.computer-control-state strong { color: var(--text-strong); font-size: var(--type-label); }
.computer-empty-preview strong { color: var(--text-muted); font-size: var(--type-metadata); }
.sidebar-project { height: 33px; font-size: var(--type-metadata); }
.profile-copy strong { color: var(--text); font-size: var(--type-metadata); font-weight: 700; }
.context-title { color: var(--text); font-size: var(--type-metadata); font-weight: 700; }
.welcome-copy p { margin: 0 auto; max-width: 515px; color: var(--text-muted); font-size: var(--type-label); line-height: 1.7; }
.starter-card-copy strong { color: var(--text); font-size: var(--type-metadata); font-weight: 700; }
.message-author { margin-bottom: 7px; color: var(--text); font-size: var(--type-metadata); font-weight: 700; }
.message-text { color: var(--text); font-size: var(--type-label); line-height: 1.75; white-space: pre-wrap; overflow-wrap: anywhere; }
.composer textarea { display: block; width: 100%; min-height: 37px; max-height: 180px; padding: 2px 2px 8px; resize: none; field-sizing: content; overflow-y: auto; border: 0; outline: 0; background: transparent; color: var(--text); font-size: var(--type-label); line-height: 1.6; }
.provider-card-copy h3, .project-card-content h3 { margin: 0 0 4px; color: var(--text); font-size: var(--type-label); font-weight: 700; }
.project-create-card strong { color: var(--text); font-size: var(--type-metadata); }
.plugin-intro-card h3 { margin: 1px 0 5px; color: var(--text); font-size: var(--type-label); }
.search-modal-input-wrap input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--text); font-size: var(--type-label); }
`;

  fixture.styles += `
.provider-config-brand h3 { margin: 0 0 4px; color: var(--text); font-size: var(--type-control); }
.section-subheading h2 { margin: 0 0 4px; color: var(--text); font-size: var(--type-control); }
.task-detail-heading h2 { margin: 9px 0 0; color: var(--text-strong); font-size: var(--type-section-title); letter-spacing: -.4px; }
.developer-approval-copy strong { color: var(--text-strong); font-size: var(--type-control); }
.mcp-launch-dialog-heading strong { color: var(--text-strong); font-size: var(--type-control); }
.titlebar-brand { gap: 8px; color: var(--text-strong); font-family: 'Segoe UI Variable', 'Segoe UI', sans-serif; font-size: var(--type-control); font-weight: 800; letter-spacing: -.3px; }
`;
  fixture.pluginsPanel += `
const { skills, busy: skillsBusy, loading: skillsLoading, loadError: skillsLoadError, refreshSkills } = useSkillsCatalog();
const busy = mcpBusy || skillsBusy || skillsLoading;
<SkillsPanel runtimeReady={runtimeReady} loading={skillsLoading} loadError={skillsLoadError} onRetryLoad={refreshSkills} />
<button disabled={!runtimeReady || busy} aria-label="Refresh extensions"></button>
<button disabled={!runtimeReady || busy}><Plus size={15} /> Add server</button>
{!runtimeReady ? "MCP requires the desktop app" : "No MCP servers configured"}
`;
  fixture.skillsCatalog += `
const [loading, setLoading] = useState(false);
const [loadError, setLoadError] = useState<string | null>(null);
setLoading(true);
setLoadError(null);
setLoadError(errorText(error));
finally {
  setLoading(false);
}
`;

  fixture.providerAccountsHook += `
const providerAccountsGenerationRef = useRef(0);
const nextProviderAccountsGeneration = useCallback(() => {
  providerAccountsGenerationRef.current += 1;
  return providerAccountsGenerationRef.current;
}, []);
const generation = nextProviderAccountsGeneration();
if (generation !== providerAccountsGenerationRef.current) return accounts;
if (generation === providerAccountsGenerationRef.current) setProviderAccountsError(errorText(error));
if (generation === providerAccountsGenerationRef.current) setProviderAccountsLoading(false);
const accountsGeneration = nextProviderAccountsGeneration();
`;
  fixture.skillsCatalog += `
const refreshGenerationRef = useRef(0);
const generation = ++refreshGenerationRef.current;
if (generation !== refreshGenerationRef.current) return next;
if (generation === refreshGenerationRef.current) setLoadError(errorText(error));
if (generation === refreshGenerationRef.current) setLoading(false);
`;

  const currentPackage = JSON.parse(read("package.json"));
  fixture = {
    version: currentPackage.version,
    componentTestCommand: currentPackage.scripts["test:components"] ?? "",
    e2eInstallCommand: currentPackage.scripts["test:e2e:install"] ?? "",
    e2eRunCommand: currentPackage.scripts["test:e2e"] ?? "",
    wdioE2eConfig: read("wdio.tauri.conf.mjs"),
    wdioE2eSpec: read("tests/e2e/desktop-shell.e2e.mjs"),
    mcpE2eFixture: read("tests/fixtures/mcp-echo-server.mjs"),
    wdioE2eWorkflow: read(".github/workflows/tauri-e2e.yml"),
    componentTestRuntime: read("tests/helpers/tsxRuntime.mjs"),
    componentTests: read("tests/components/ui-components.test.mjs"),
    rustLib: read("src-tauri/src/lib.rs"),
    app: read("src/App.tsx"),
    appPageContent: read("src/components/AppPageContent.tsx"),
    focusManagement: read("src/lib/focusManagement.ts"),
    dialogKeyboard: read("src/lib/dialogKeyboard.ts"),
    searchPalette: read("src/components/SearchPalette.tsx"),
    searchPaletteActionsHook: read("src/lib/useSearchPaletteActions.ts"),
    searchPaletteModel: read("src/lib/searchPaletteModel.ts"),
    searchPaletteHook: read("src/lib/useSearchPalette.ts"),
    globalShortcutsHook: read("src/lib/useGlobalShortcuts.ts"),
    databaseMaintenanceHook: read("src/lib/useDatabaseMaintenance.ts"),
    windowActionsHook: read("src/lib/useWindowActions.ts"),
    appNavigationHook: read("src/lib/useAppNavigation.ts"),
    appPreferences: read("src/lib/useAppPreferences.ts"),
    toastHook: read("src/lib/useToast.ts"),
    providerAccountsHook: read("src/lib/useProviderAccounts.ts"),
    providerHubPanel: read("src/components/ProviderHubPanel.tsx"),
    workspaceCollections: read("src/lib/useWorkspaceCollections.ts"),
    projectActions: read("src/lib/useProjectActions.ts"),
    libraryActions: read("src/lib/useLibraryActions.ts"),
    chatStreaming: read("src/lib/useChatStreaming.ts"),
    chatHistory: read("src/lib/chatHistory.ts"),
    pageHeading: read("src/components/PageHeading.tsx"),
    nativeRuntimeHook: read("src/lib/useNativeRuntime.ts"),
    persistedMessageMapper: read("src/lib/mapPersistedMessages.ts"),
    conversationActions: read("src/lib/useConversationActions.ts"),
    tauriCommands: read("src/lib/tauriCommands.ts"),
    ipcTypes: read("src/lib/ipcTypes.ts"),
    agentTypes: read("src/lib/agentTypes.ts"),
    errorTextUtil: read("src/lib/errorText.ts"),
    workspacePersistence: read("src/lib/useWorkspacePersistence.ts"),
    paletteSearch: read("src/lib/paletteSearch.mjs"),
    terminalWorkspace: read("src/components/TerminalWorkspace.tsx"),
    nativeTerminal: read("src-tauri/src/terminal.rs"),
    nativeSandbox: read("src-tauri/src/sandbox.rs"),
    nativeAgent: read("src-tauri/src/agent.rs"),
    nativeLib: read("src-tauri/src/lib.rs"),
    nativeProviders: [
      read("src-tauri/src/providers/mod.rs"),
      read("src-tauri/src/providers/common.rs"),
      read("src-tauri/src/providers/compatible.rs"),
    ].join("\\n"),
    nativeDevtools: read("src-tauri/src/devtools.rs"),
    providerE2eFixture: read("tests/fixtures/provider-http-server.mjs"),
    nativeComputer: read("src-tauri/src/computer.rs"),
    nativeWorkspace: read("src-tauri/src/workspace.rs"),
    nativeStorage: read("src-tauri/src/storage/mod.rs"),
    computerTargetFixture: read("tests/fixtures/computer-control-target.ps1"),
    windowsFileDialogFixture: read("tests/fixtures/complete-windows-file-dialog.ps1"),
    agentTasksPage: read("src/components/AgentTasksPage.tsx"),
    agentJournal: read("src/lib/agentJournal.ts"),
    computerControl: read("src/components/ComputerControlPanel.tsx"),
    projectPermissionPanel: read("src/components/ProjectPermissionPanel.tsx"),
    secondaryPage: read("src/components/SecondaryPage.tsx"),
    settingsPage: read("src/components/SettingsPage.tsx"),
    projectsPage: read("src/components/ProjectsPage.tsx"),
    libraryPage: read("src/components/LibraryPage.tsx"),
    skillsCatalog: read("src/lib/useSkillsCatalog.ts"),
    skillsPanel: read("src/components/SkillsPanel.tsx"),
    titleBar: read("src/components/TitleBar.tsx"),
    sidebar: read("src/components/Sidebar.tsx"),
    chatWorkspace: read("src/components/ChatWorkspace.tsx"),
    agentChatPanel: read("src/components/AgentChatPanel.tsx"),
    workModeMenu: read("src/lib/workModeMenu.ts"),
    pluginsPanel: read("src/components/PluginsPanel.tsx"),
    styles: [
      "tokens-base.css",
      "chat-markdown.css",
      "shell-components.css",
      "feature-styles.css",
      "motion-accessibility.css",
    ].map((file) => read(`src/styles/${file}`)).join("\n"),
    stylesEntry: read("src/styles/index.css"),
    credentials: read("src-tauri/src/credentials.rs"),
    providers: read("src-tauri/src/providers/mod.rs"),
    readme: read("README.md"),
  };

  fixture.chatWorkspace += ' setAgentTasks agentTaskIdsByMessage message.id === `agent-task-${task.id}` message.content.trim() === goal Agent activity for this message attachedAgentTaskIds libraryPickerOpen Search saved files... onAddLibraryFileToPrompt(attachment.id) aria-label="Choose a Library file"';
  fixture.chatWorkspace += ' onFollowUp={() => onModeChange("Agent")';
  fixture.app += ' const messageId = `agent-task-${task.id}`; libraryAttachments: attachments; onAddLibraryFileToPrompt: handleAddLibraryFileToPrompt; invokeTyped(invoke, "computer_get_status", {}) invokeTyped(invoke, "computer_set_enabled", { Agent will continue without desktop tools';
  fixture.chatWorkspace += ' onFollowUp={() => onModeChange("Agent")';
  fixture.agentChatPanel += ' Start follow-up in Agent detail.approvals.some((approval) => approval.status === "pending") detail.steps.length === 0 && ["queued", "ready"].includes(detail.task.status) ["proposed", "awaiting_approval", "approved", "running", "unknown"]';
  const unsafe = [
    ['Stylesheet entrypoint adds an unapproved import', { ...fixture, stylesEntry: fixture.stylesEntry + '\n@import "./unreviewed-feature.css";' }],
    ['Agent guest input tools are removed', { ...fixture, nativeAgent: fixture.nativeAgent.replaceAll('"name": "computer.guest_click"', '') }],
    ['component suite drops Skills trust-state coverage', { ...fixture, componentTests: fixture.componentTests.replaceAll('Skills renders inactive, empty, warning and trust/preview states', '') }],
    ['component TSX runtime no longer resolves extensionless relative imports', { ...fixture, componentTestRuntime: fixture.componentTestRuntime.replaceAll('specifier.endsWith(".mjs")', 'false') }],
    ['component suite loses search result caps', { ...fixture, componentTests: fixture.componentTests.replaceAll('result.filteredSearchProjects.length, 6', 'result.filteredSearchProjects.length, 5') }],
    ['component suite stops testing focus fallback', { ...fixture, componentTests: fixture.componentTests.replaceAll('restoreFocus(invalid, fallback);', 'invalid.focus();') }],
    ['shared dialog helper drops Escape behavior', { ...fixture, dialogKeyboard: fixture.dialogKeyboard.replaceAll('event.key !== "Escape"', 'event.key !== "Enter"') }],
    ['shared dialog helper drops Tab trapping', { ...fixture, dialogKeyboard: fixture.dialogKeyboard.replaceAll('event.key !== "Tab"', 'event.key !== "Enter"') }],

    ['App page rendering moved back into the shell', { ...fixture, app: fixture.app.replaceAll('<AppPageContent', '<main className="main-panel"') }],
    ['Standalone Terminal page is reintroduced', { ...fixture, appPageContent: fixture.appPageContent + '<TerminalWorkspace {...terminal} />' }],
    ['Projects page unmounts during secondary-page navigation', { ...fixture, secondaryPage: fixture.secondaryPage.replaceAll('<ProjectsPage active={page === "projects"} {...projectsPage} />', '{page === "projects" && <ProjectsPage active={page === "projects"} {...projectsPage} />}') }],
    ['Library page unmounts during secondary-page navigation', { ...fixture, secondaryPage: fixture.secondaryPage.replaceAll('<LibraryPage active={page === "library"} {...libraryPage} />', '{page === "library" && <LibraryPage active={page === "library"} {...libraryPage} />}') }],
    ['Library page loses local import busy state', { ...fixture, libraryPage: fixture.libraryPage.replaceAll('const [libraryBusy, setLibraryBusy] = useState(false);', '') }],
    ['Library import does not clear busy state after failure', { ...fixture, libraryPage: fixture.libraryPage.replaceAll('setLibraryBusy(false);', '') }],
    ['Library attachment removal callback is lost', { ...fixture, libraryPage: fixture.libraryPage.replaceAll('onRemoveAttachment(file.id)', 'removeAttachment(file.id)') }],
    ['Settings component unmounts during secondary-page navigation', { ...fixture, secondaryPage: fixture.secondaryPage.replaceAll('<SettingsPage active={page === "settings"} {...settingsPage} />', '{page === "settings" && <SettingsPage active={page === "settings"} {...settingsPage} />}') }],
    ['Settings updater install command returns to the generic page shell', { ...fixture, secondaryPage: `${fixture.secondaryPage} install_signed_update` }],
    ['Settings loses local database busy state', { ...fixture, settingsPage: fixture.settingsPage.replaceAll('const [databaseBusy, setDatabaseBusy] = useState<"backup" | "check" | "verify" | "restore" | "cancel" | null>(null);', '') }],
    ['Settings update listener cleanup is removed', { ...fixture, settingsPage: fixture.settingsPage.replaceAll('unlisten?.();', '') }],
    ['Skills panel unmounts when switching extension tabs', { ...fixture, pluginsPanel: fixture.pluginsPanel.replaceAll('<SkillsPanel', '{tab === "skills" && <SkillsPanel') }],
    ['Skills catalog no longer scans current project sources', { ...fixture, skillsCatalog: fixture.skillsCatalog.replaceAll('invokeTyped(invoke, "scan_skills", { projectId: activeProjectId })', 'invokeTyped(invoke, "list_skills", { projectId: activeProjectId })') }],
    ['Skills trust and enable action contract removed', { ...fixture, skillsCatalog: fixture.skillsCatalog.replaceAll('"set_skill_state"', '"remove_skill"') }],
    ['Skills filter active guard removed', { ...fixture, skillsPanel: fixture.skillsPanel.replaceAll('if (!active) return null;', 'if (false) return null;') }],
    ['Projects page loses local form state', { ...fixture, projectsPage: fixture.projectsPage.replaceAll('const [projectFormOpen, setProjectFormOpen] = useState(false);', '') }],
    ['Project creation no longer opens the created workspace', { ...fixture, projectsPage: fixture.projectsPage.replaceAll('await onSelectProject(project.id);', 'setProjectFormOpen(false);') }],
    ['Project permission panel mounts outside the active Projects page', { ...fixture, projectsPage: fixture.projectsPage.replaceAll('if (!active) return null;', 'if (false) return null;') }],
    ['stale title-bar version', { ...fixture, app: fixture.app.replaceAll('"1.0.0"', '"0.9.7"') }],
    ['stale global page name', { ...fixture, app: fixture.app.replaceAll('accounts: "Accounts"', 'accounts: "List Account"') }],
    ['stale sidebar name', { ...fixture, sidebar: 'List Account' }],
    ['stale provider sub-version', { ...fixture, secondaryPage: fixture.secondaryPage.replaceAll('title: "Accounts"', 'title: "Accounts", label: "Provider Hub · 0.7.0"') }],
    ['false unread indicator', { ...fixture, titleBar: `${fixture.titleBar}<span className="notification-dot" />` }],
    ['section toolbar forces one row', { ...fixture, styles: fixture.styles.replaceAll('.section-toolbar { min-height: 42px; min-width: 0; display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 13px; flex-wrap: wrap; }', '.section-toolbar { min-height: 42px; min-width: 0; display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 13px; flex-wrap: nowrap; }') }],
    ['task toolbar actions force one row', { ...fixture, styles: fixture.styles.replaceAll('.task-toolbar-actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; min-width: 0; flex-wrap: wrap; }', '.task-toolbar-actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; min-width: 0; flex-wrap: nowrap; }') }],
    ['extension panel heading cannot wrap', { ...fixture, styles: fixture.styles.replaceAll('.extension-panel-heading { display: flex; flex-wrap: wrap;', '.extension-panel-heading { display: flex; flex-wrap: nowrap;') }],
    ['extension subsection heading cannot wrap', { ...fixture, styles: fixture.styles.replaceAll('.extension-subsection-heading { display: flex; flex-wrap: wrap;', '.extension-subsection-heading { display: flex; flex-wrap: nowrap;') }],
    ['page eyebrow aliases are not unified', { ...fixture, styles: fixture.styles.replaceAll('.eyebrow, .page-eyebrow, .eyebrow-label {', '.eyebrow {') }],
    ['page title returns to fixed 29px', { ...fixture, styles: fixture.styles.replaceAll('font-size: var(--type-page-title);', 'font-size: 29px;') }],
    ['page description returns to fixed 12px', { ...fixture, styles: fixture.styles.replaceAll('.secondary-page-heading p, .terminal-page-header p { max-width: 650px; margin: 0; color: var(--text-muted); font-size: var(--type-label); line-height: 1.7; }', '.secondary-page-heading p, .terminal-page-header p { max-width: 650px; margin: 0; color: var(--text-muted); font-size: 12px; line-height: 1.7; }') }],
    ['Terminal title leaves shared page-title selector', { ...fixture, styles: fixture.styles.replaceAll('.welcome-copy h1, .secondary-page-heading h1, .terminal-page-header h1 {', '.welcome-copy h1, .secondary-page-heading h1 {') }],
    ['Terminal page title diverges from shared title token', { ...fixture, styles: fixture.styles.replaceAll('.welcome-copy h1, .secondary-page-heading h1, .terminal-page-header h1 {', '.welcome-copy h1, .secondary-page-heading h1 {') }],
    ['Terminal page description is undersized', { ...fixture, styles: fixture.styles.replaceAll('.secondary-page-heading p, .terminal-page-header p { max-width: 650px; margin: 0; color: var(--text-muted); font-size: var(--type-label); line-height: 1.7; }', '.secondary-page-heading p, .terminal-page-header p { max-width: 650px; margin: 0; color: var(--text-muted); font-size: 10px; line-height: 1.4; }') }],
    ['search ArrowDown navigation missing', { ...fixture, searchPaletteHook: fixture.searchPaletteHook.replaceAll('event.key === "ArrowDown"', 'event.key === "ArrowRight"') }],
    ['Enter from input does not activate first result', { ...fixture, searchPaletteHook: fixture.searchPaletteHook.replaceAll('firstResult.click()', 'firstResult.focus()') }],
    ['Enter from input does not select search result', { ...fixture, searchPaletteHook: fixture.searchPaletteHook.replaceAll('button[data-search-result="true"]:not([disabled])', 'button:not([disabled])') }],
    ['search result selector missing', { ...fixture, searchPaletteHook: fixture.searchPaletteHook.replaceAll('button[data-search-result="true"]:not([disabled])', 'button:not([disabled])') }],
    ['Search Palette skips action callback', { ...fixture, searchPalette: fixture.searchPalette.replaceAll('onRunAction(action.id)', 'onNavigate("chat")') }],
    ['Search Palette focus lifecycle missing cleanup', { ...fixture, searchPaletteHook: fixture.searchPaletteHook.replaceAll('activeDialog.removeEventListener("keydown", keepFocusInside);', '') }],
    ['Search action dispatcher loses theme action', { ...fixture, searchPaletteActionsHook: fixture.searchPaletteActionsHook.replaceAll('setThemePreference("system");', '') }],
    ['global shortcuts listener lacks cleanup', { ...fixture, globalShortcutsHook: fixture.globalShortcutsHook.replaceAll('return () => window.removeEventListener("keydown", handleShortcuts);', '') }],
    ['search keyboard hint missing', { ...fixture, searchPalette: fixture.searchPalette.replaceAll('↑ ↓ Move · Home/End Jump · Enter Open / Run · Esc Close', 'ESC to close') }],
    ['focus restoration accepts disabled controls', { ...fixture, focusManagement: fixture.focusManagement.replaceAll('element.matches(":disabled")', 'false') }],
    ['Terminal dialog has no stable focus fallback', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replaceAll('restoreFocus(returnTarget, projectChecksFallbackRef.current)', 'returnTarget?.focus()') }],
    ['MCP dialog has no stable focus fallback', { ...fixture, pluginsPanel: fixture.pluginsPanel.replaceAll('restoreFocus(returnTarget, mcpServerDetailRef.current)', 'returnTarget?.focus()') }],
    ['Search dialog has no title-bar fallback', { ...fixture, searchPaletteHook: fixture.searchPaletteHook.replaceAll('titlebar-search-button', 'missing-search-button') }],
    ['Search Palette result groups lose accessible labels', { ...fixture, searchPalette: fixture.searchPalette.replaceAll('aria-labelledby="search-actions-heading"', '') }],
    ['Search Palette dialog no longer describes keyboard help', { ...fixture, searchPalette: fixture.searchPalette.replaceAll('aria-describedby="search-result-announcement search-keyboard-help"', '') }],
    ['Search Palette input loses its result relationship', { ...fixture, searchPalette: fixture.searchPalette.replaceAll('aria-controls="search-modal-result-list"', '') }],
    ['palette result count not announced', { ...fixture, searchPalette: fixture.searchPalette.replaceAll('className="search-result-announcement" role="status" aria-live="polite" aria-atomic="true"', 'className="search-result-announcement"') }],
    ['palette result count omits conversations', { ...fixture, searchPaletteModel: fixture.searchPaletteModel.replaceAll('+ filteredSearchConversations.length', '') }],
    ['palette empty result not announced', { ...fixture, searchPaletteModel: fixture.searchPaletteModel.replaceAll('No results for " + query + ".', '"No matches."') }],
    ['search keyboard handling interrupts IME composition', { ...fixture, searchPaletteHook: fixture.searchPaletteHook.replaceAll('if (event.isComposing || event.keyCode === 229) return;', '') }],
    ['new conversation command missing', { ...fixture, searchPaletteActionsHook: fixture.searchPaletteActionsHook.replaceAll('id: "new-conversation"', 'id: "missing-new-conversation"') }],
    ['sidebar toggle command missing', { ...fixture, searchPaletteActionsHook: fixture.searchPaletteActionsHook.replaceAll('id: "toggle-sidebar"', 'id: "missing-toggle-sidebar"') }],
    ['stop response command missing', { ...fixture, searchPaletteActionsHook: fixture.searchPaletteActionsHook.replaceAll('id: "stop-response"', 'id: "missing-stop-response"') }],
    ['current Project command missing', { ...fixture, searchPaletteActionsHook: fixture.searchPaletteActionsHook.replaceAll('id: "view-current-project"', 'id: "missing-view-current-project"') }],
    ['current Conversation command missing', { ...fixture, searchPaletteActionsHook: fixture.searchPaletteActionsHook.replaceAll('id: "open-current-conversation"', 'id: "missing-open-current-conversation"') }],
    ['Standalone project Terminal search route is reintroduced', { ...fixture, searchPaletteActionsHook: fixture.searchPaletteActionsHook + ' id: "open-project-terminal"' }],
    ['personal workspace command missing', { ...fixture, searchPaletteActionsHook: fixture.searchPaletteActionsHook.replaceAll('id: "return-personal-workspace"', 'id: "missing-return-personal-workspace"') }],
    ['Library import command missing', { ...fixture, searchPaletteActionsHook: fixture.searchPaletteActionsHook.replaceAll('id: "import-library-files"', 'id: "missing-import-library-files"') }],
    ['Agent Tasks command missing', { ...fixture, searchPaletteActionsHook: fixture.searchPaletteActionsHook.replaceAll('id: "open-agent-tasks"', 'id: "missing-open-agent-tasks"') }],
    ['Standalone Terminal search route is reintroduced', { ...fixture, searchPaletteActionsHook: fixture.searchPaletteActionsHook + ' navigate("terminal")' }],
    ['Standalone Computer Control search route is reintroduced', { ...fixture, searchPaletteActionsHook: fixture.searchPaletteActionsHook + ' navigate("computer")' }],
    ['Provider Accounts command missing', { ...fixture, searchPaletteActionsHook: fixture.searchPaletteActionsHook.replaceAll('id: "open-provider-accounts"', 'id: "missing-open-provider-accounts"') }],
    ['Extensions command missing', { ...fixture, searchPaletteActionsHook: fixture.searchPaletteActionsHook.replaceAll('id: "open-extensions"', 'id: "missing-open-extensions"') }],
    ['Settings command missing', { ...fixture, searchPaletteActionsHook: fixture.searchPaletteActionsHook.replaceAll('id: "open-settings"', 'id: "missing-open-settings"') }],
    ['Library command missing', { ...fixture, searchPaletteActionsHook: fixture.searchPaletteActionsHook.replaceAll('id: "open-library"', 'id: "missing-open-library"') }],
    ['Light appearance command missing', { ...fixture, searchPaletteActionsHook: fixture.searchPaletteActionsHook.replaceAll('id: "theme-light"', 'id: "missing-theme-light"') }],
    ['Dark appearance command missing', { ...fixture, searchPaletteActionsHook: fixture.searchPaletteActionsHook.replaceAll('id: "theme-dark"', 'id: "missing-theme-dark"') }],
    ['system appearance command missing', { ...fixture, searchPaletteActionsHook: fixture.searchPaletteActionsHook.replaceAll('id: "theme-system"', 'id: "missing-theme-system"') }],
    ['theme action does not persist preference', { ...fixture, searchPaletteActionsHook: fixture.searchPaletteActionsHook.replaceAll('setThemePreference("dark")', 'setThemePreference("system")') }],
    ['Project action exposes a standalone Terminal route', { ...fixture, projectActions: fixture.projectActions + ' openProjectInTerminal(projectId)' }],
    ['Library import command cannot navigate to Library', { ...fixture, searchPaletteActionsHook: fixture.searchPaletteActionsHook.replaceAll('navigate("library")', 'navigate("chat")') }],
    ['action result cannot run', { ...fixture, searchPalette: fixture.searchPalette.replaceAll('onRunAction(action.id)', 'onNavigate("chat")') }],
    ['search shortcut not disclosed', { ...fixture, titleBar: fixture.titleBar.replaceAll('title="Search (Ctrl+K / ⌘K)"', 'title="Search"') }],
    ['theme preference not restored', { ...fixture, appPreferences: fixture.appPreferences.replaceAll('function readThemePreference(): ThemePreference', 'function missingThemePreference(): ThemePreference') }],
    ['sidebar preference not restored', { ...fixture, appPreferences: fixture.appPreferences.replaceAll('function readSidebarCollapsed(): boolean', 'function missingSidebarPreference(): boolean') }],
    ['unsafe unvalidated theme preference', { ...fixture, appPreferences: fixture.appPreferences.replaceAll('stored === "system" || stored === "light" || stored === "dark" ? stored : "light"', 'stored as ThemePreference') }],
    ['theme preference not persisted', { ...fixture, appPreferences: fixture.appPreferences.replaceAll('window.localStorage.setItem(THEME_PREFERENCE_STORAGE_KEY, themePreference)', 'window.localStorage.setItem("theme", themePreference)') }],
    ['sidebar state not persisted', { ...fixture, appPreferences: fixture.appPreferences.replaceAll('window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, String(sidebarCollapsed))', 'window.localStorage.setItem("sidebar", String(sidebarCollapsed))') }],
    ['last conversation restore not validated', { ...fixture, workspacePersistence: fixture.workspacePersistence.replaceAll('conversationList.find((conversation) => conversation.id === preferredConversationId)', 'conversationList[0]') }],
    ['last project restore not validated', { ...fixture, workspacePersistence: fixture.workspacePersistence.replaceAll('projectList.find((project) => project.id === preferredProjectId)', 'projectList[0]') }],
    ['workspace IDs written before restore completes', { ...fixture, workspacePersistence: fixture.workspacePersistence.replaceAll('if (!restoreComplete) return;', 'if (false) return;') }],
    ['workspace restore updates state after unmount', { ...fixture, nativeRuntimeHook: fixture.nativeRuntimeHook.replaceAll('if (!active) return;', '') }],
    ['context labels can overflow at 980-1050 px', { ...fixture, styles: fixture.styles.replaceAll('.context-title, .context-muted { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }', '.context-title, .context-muted { white-space: normal; }') }],
    ['project metadata cannot wrap at 980-1050 px', { ...fixture, styles: fixture.styles.replaceAll('.project-card-meta { align-items: flex-start; flex-wrap: wrap; gap: 6px 10px; }', '.project-card-meta { align-items: center; flex-wrap: nowrap; }') }],
    ['medium desktop sidebar is not compacted', { ...fixture, styles: fixture.styles.replaceAll('--sidebar-expanded-width, 256px', '--sidebar-expanded-width, 258px') }],
    ['medium desktop uses oversized content gutters', { ...fixture, styles: fixture.styles.replaceAll('.secondary-page { padding-left: 36px; padding-right: 36px; }', '.secondary-page { padding-left: 46px; padding-right: 46px; }') }],
    ['medium desktop composer keeps wide gutters', { ...fixture, styles: fixture.styles.replaceAll('.composer-zone { padding-left: 20px; padding-right: 20px; }', '.composer-zone { padding-left: 24px; padding-right: 24px; }') }],
    ['library feature strip remains three columns at desktop narrow width', { ...fixture, styles: fixture.styles.replaceAll('.feature-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }', '.feature-strip { grid-template-columns: repeat(3, 1fr); }') }],
    ['MCP server configured and connected states merged', { ...fixture, pluginsPanel: fixture.pluginsPanel.replaceAll('Configured · {server.connected ? "Connected" : "Disconnected"}', 'Connected') }],
    ['MCP trust and enabled states merged', { ...fixture, pluginsPanel: fixture.pluginsPanel.replaceAll('{server.trusted ? "Trusted" : "Not trusted"} · Tools {server.enabled ? "enabled" : "disabled"}', 'Ready') }],
    ['MCP approval state hidden', { ...fixture, pluginsPanel: fixture.pluginsPanel.replaceAll('<span className="status-chip pending">Pending</span>', '') }],
    ['MCP history status hidden', { ...fixture, pluginsPanel: fixture.pluginsPanel.replaceAll('{entry.status}', '"Recorded"') }],
    ['project name title tooltip missing at desktop narrow width', { ...fixture, projectsPage: fixture.projectsPage.replaceAll('<h3 title={project.name}>{project.name}</h3>', '<h3>{project.name}</h3>') }],
    ['motion preference not validated', { ...fixture, appPreferences: fixture.appPreferences.replaceAll('stored === "system" || stored === "reduced" || stored === "full" ? stored : "system"', 'stored as MotionPreference') }],
    ['motion preference not persisted', { ...fixture, appPreferences: fixture.appPreferences.replaceAll('window.localStorage.setItem(MOTION_PREFERENCE_STORAGE_KEY, motionPreference)', 'window.localStorage.setItem("motion", motionPreference)') }],
    ['Motion settings control missing', { ...fixture, settingsPage: fixture.settingsPage.replaceAll('aria-label="Motion preference"', 'aria-label="Animation preference"') }],
    ['Follow system no longer honors OS reduced motion', { ...fixture, styles: fixture.styles.replaceAll(':root:not([data-motion-preference="full"])', ':root') }],
    ['explicit Reduced motion no longer applies', { ...fixture, styles: fixture.styles.replaceAll(':root[data-motion-preference="reduced"]', ':root[data-motion-preference="system"]') }],
    ['titlebar motion uses a fixed duration', { ...fixture, styles: fixture.styles.replaceAll('transition: background var(--motion-fast) var(--ease-standard), color var(--motion-fast) var(--ease-standard);', 'transition: background .14s ease, color .14s ease;') }],
    ['popover motion uses a fixed duration', { ...fixture, styles: fixture.styles.replaceAll('animation: pop-in var(--motion-popover) var(--ease-enter);', 'animation: pop-in .16s ease-out;') }],
    ['task card motion uses a fixed duration', { ...fixture, styles: fixture.styles.replaceAll('transition: border-color var(--motion-feedback) var(--ease-standard), transform var(--motion-feedback) var(--ease-standard);', 'transition: border-color .14s ease, transform .14s ease;') }],
    ['toast motion uses a fixed duration', { ...fixture, styles: fixture.styles.replaceAll('animation: toast-in var(--motion-message) var(--ease-enter);', 'animation: toast-in .18s ease-out;') }],
    ['toast movement uses a fixed distance', { ...fixture, styles: fixture.styles.replaceAll('translateY(var(--motion-distance-md))', 'translateY(8px)') }],
    ['Emergency Stop inherits send transition', { ...fixture, styles: fixture.styles.replaceAll('transition: none;', 'transition: var(--motion-fast) var(--ease-standard);') }],
    ['Emergency Stop inherits hover lift', { ...fixture, styles: fixture.styles.replaceAll('transform: none;', 'transform: translateY(-1px);') }],
    ['composer animates box shadow', { ...fixture, styles: fixture.styles.replaceAll('transition: border-color var(--motion-normal) var(--ease-standard);', 'transition: border-color var(--motion-normal) var(--ease-standard), box-shadow 160ms ease;') }],
    ['task card animates box shadow', { ...fixture, styles: fixture.styles.replaceAll('transition: border-color var(--motion-feedback) var(--ease-standard), transform var(--motion-feedback) var(--ease-standard);', 'transition: border-color var(--motion-feedback) var(--ease-standard), transform var(--motion-feedback) var(--ease-standard), box-shadow 160ms ease;') }],
    ['task progress animates width', { ...fixture, styles: fixture.styles.replaceAll('transition: transform var(--motion-layout) var(--ease-standard);', 'transition: width var(--motion-layout) var(--ease-standard);') }],
    ['task progress is not clamped', { ...fixture, agentTasksPage: fixture.agentTasksPage.replaceAll('Math.max(0, Math.min(100, Math.round((task.completedSteps / task.stepCount) * 100)))', 'Math.round((task.completedSteps / task.stepCount) * 100)') }],
    ['chat Full motion preference cannot override OS', { ...fixture, chatWorkspace: fixture.chatWorkspace.replaceAll('motionPreference !== "full" && ', '') }],
    ['dialog backdrop blur reintroduced', { ...fixture, styles: `${fixture.styles}\\n.dialog-backdrop { backdrop-filter: blur(4px); }` }],
    ['stylesheet feature layer import missing', { ...fixture, stylesEntry: fixture.stylesEntry.replaceAll('@import "./feature-styles.css";\n', '') }],
    ['toast timeout lacks cleanup', { ...fixture, toastHook: fixture.toastHook.replaceAll('return () => window.clearTimeout(timeout);', '') }],
    ['Agent task bypasses typed IPC', { ...fixture, agentTasksPage: fixture.agentTasksPage.replaceAll('invokeTyped(invoke, "start_agent_run", {', 'invoke("start_agent_run", {') }],
    ['Rust handler lacks typed contract', { ...fixture, rustLib: fixture.rustLib.replaceAll('list_projects', 'unmapped_command') }],
    ['Tauri map has an unregistered extra command', { ...fixture, tauriCommands: fixture.tauriCommands.replaceAll('export interface TauriCommandMap {', 'export interface TauriCommandMap { unregistered_extra_command: { args: NoArgs; result: void };') }],
    ['provider catalog stale-response guard missing', { ...fixture, providerAccountsHook: fixture.providerAccountsHook.replaceAll('if (providerCatalogGenerationRef.current.get(account.id) !== generation) return catalog.length;', '') }],
    ['project search unavailable', { ...fixture, searchPaletteModel: fixture.searchPaletteModel.replaceAll('const filteredSearchProjects =', 'const missingSearchProjects =') }],
    ['accent-insensitive search unavailable', { ...fixture, paletteSearch: fixture.paletteSearch.replaceAll('.replace(/[đĐ]/g, "d")', '.replace(/[đĐ]/g, "")') }],
    ['fuzzy match fallback unavailable', { ...fixture, paletteSearch: fixture.paletteSearch.replaceAll('token.length >= 3', 'token.length > 100') }],
    ['Chat copy action removed', { ...fixture, chatWorkspace: fixture.chatWorkspace.replaceAll('aria-label={`Copy ${message.role', 'aria-label="Copy unavailable"') }],
    ['Chat message action group loses its accessible name', { ...fixture, chatWorkspace: fixture.chatWorkspace.replaceAll('role="group" aria-label={message.role === "user" ? "Your message actions" : "Response actions"}', '') }],
    ['Agent execution journal loses step grouping', { ...fixture, agentJournal: fixture.agentJournal.replaceAll('execution.stepId === step.id', 'execution.stepId === "missing-step"') }],
    ['Agent execution journal drops unlinked history', { ...fixture, agentJournal: fixture.agentJournal.replaceAll('execution.stepId === null || !knownStepIds.has(execution.stepId)', 'false') }],
    ['Agent execution journal loses chronological order', { ...fixture, agentJournal: fixture.agentJournal.replaceAll('left.createdAt - right.createdAt', '0') }],
    ['Agent task page stops rendering execution groups', { ...fixture, agentTasksPage: fixture.agentTasksPage.replaceAll('executionJournalGroups.map((group)', 'selectedTask.toolExecutions.map((group)') }],
    ['Secondary pages duplicate page heading markup', { ...fixture, secondaryPage: fixture.secondaryPage.replaceAll('<PageHeading eyebrow={meta.eyebrow} title={meta.title} description={meta.description} />', '<div className="secondary-page-heading"></div>') }],
    ['Tasks page loses shared heading component', { ...fixture, agentTasksPage: fixture.agentTasksPage.replaceAll('PageHeading eyebrow="AGENT RUNTIME" title="Tasks"', 'div className="secondary-page-heading"') }],
    ['Terminal page loses trailing runtime status slot', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replaceAll('className="terminal-page-status"', 'className="terminal-status"') }],
    ['Terminal panel loses persistent height preference', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replaceAll('window.localStorage.setItem(TERMINAL_PANEL_HEIGHT_KEY, String(terminalPanelHeight))', '') }],
    ['Terminal panel resize loses accessible controls', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replaceAll('aria-controls="terminal-panel"', '') }],
    ['Chat composer plus E2E is removed', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('keeps Terminal and Computer Control inside the Chat composer instead of standalone pages', '') }],
    ['Shared page heading loses semantic heading level', { ...fixture, pageHeading: fixture.pageHeading.replaceAll('<h1>{title}</h1>', '<div>{title}</div>') }],
    ['Composer focus falls back to fixed accent colors', { ...fixture, styles: fixture.styles.replaceAll('border-color: var(--focus-border); box-shadow: var(--focus-shadow);', 'border-color: #c0cfee; box-shadow: 0 0 0 3px rgba(80, 121, 207, .07);') }],
    ['MCP selection border is not theme-aware', { ...fixture, styles: fixture.styles.replaceAll('border-color: var(--focus-border); background: var(--surface-hover);', 'border-color: #a9bce1; background: var(--surface-hover);') }],
    ['Shell accent icons use fixed light palette', { ...fixture, styles: fixture.styles.replaceAll('var(--accent-strong); background: var(--accent-soft);', '#587dd0; background: var(--accent-soft);') }],
    ['Neutral status dots use fixed palette', { ...fixture, styles: fixture.styles.replaceAll('var(--text-faint)', '#c3cad4') }],
    ['Chat retry target is not restricted to latest assistant', { ...fixture, chatWorkspace: fixture.chatWorkspace.replaceAll('message.id === lastAssistantMessageId', 'message.id !== lastAssistantMessageId') }],
    ['Chat retry reintroduces failed prompt into provider history', { ...fixture, chatHistory: fixture.chatHistory.replaceAll('!retriedTurnIds.has(message.id)', 'true') }],
    ['Chat retry accepts an unknown assistant target', { ...fixture, chatHistory: fixture.chatHistory.replaceAll('if (assistantIndex < 0) return null;', '') }],
    ['Chat retry accepts a completed assistant response', { ...fixture, chatHistory: fixture.chatHistory.replaceAll('targetAssistant.status !== "error" && targetAssistant.status !== "cancelled"', 'false') }],
    ['Chat retry accepts a mismatched prompt', { ...fixture, chatHistory: fixture.chatHistory.replaceAll('originalUserMessage.content !== content', 'false') }],
    ['Chat retry accepts a stale assistant target', { ...fixture, chatHistory: fixture.chatHistory.replaceAll('assistantIndex !== messages.length - 1', 'false') }],
    ['Chat retry remains visible after a newer user request', { ...fixture, chatWorkspace: fixture.chatWorkspace.replaceAll('messageIndex === messages.length - 1', 'true') }],
    ['Chat provider history accepts a retry before a newer prompt', { ...fixture, chatHistory: fixture.chatHistory.replaceAll('assistantIndex !== messages.length - 1', 'false') }],
    ['Chat retry bypasses retry-safe history helper', { ...fixture, chatStreaming: fixture.chatStreaming.replaceAll('buildProviderHistory(messages, content, retryAssistantId)', 'buildProviderHistory(messages, content)') }],
    ['stable ranked ordering unavailable', { ...fixture, paletteSearch: fixture.paletteSearch.replaceAll('.sort((left, right) => right.score - left.score || left.index - right.index)', '.sort((left, right) => left.index - right.index)') }],
    ['projects bypass ranked matcher', { ...fixture, searchPaletteModel: fixture.searchPaletteModel.replace(/rankPaletteItems\(\s*projects,/, 'projects.filter(') }],
    ['conversations bypass ranked matcher', { ...fixture, searchPaletteModel: fixture.searchPaletteModel.replace(/rankPaletteItems\(\s*conversations,/, 'conversations.filter(') }],
    ['conversation search unavailable', { ...fixture, searchPaletteModel: fixture.searchPaletteModel.replace(/const filteredSearchConversations =/, 'const missingSearchConversations =') }],
    ['project result cannot open project', { ...fixture, app: fixture.app.replaceAll('onOpenProject={(projectId) => void openProject(projectId).catch', 'onOpenProject={(projectId) => void navigate("projects").catch') }],
    ['conversation result cannot open conversation', { ...fixture, app: fixture.app.replaceAll('onOpenConversation={(conversationId) => void openConversation(conversationId).catch', 'onOpenConversation={(conversationId) => void navigate("chat").catch') }],
    ['Ctrl+K loses Reduced Motion command', { ...fixture, searchPaletteActionsHook: fixture.searchPaletteActionsHook.replaceAll('id: "motion-reduced"', 'id: "missing-motion-reduced"') }],
    ['Ctrl+K Motion command does not update preference', { ...fixture, searchPaletteActionsHook: fixture.searchPaletteActionsHook.replaceAll('setMotionPreference("reduced")', 'setThemePreference("reduced")') }],
    ['unnamed sidebar collapsed New chat action', { ...fixture, sidebar: fixture.sidebar.replaceAll('aria-label="New chat"', 'title="New chat"') }],
    ['sidebar resize loses accessible range', { ...fixture, sidebar: fixture.sidebar.replaceAll('aria-valuemin={MIN_SIDEBAR_WIDTH}', '') }],
    ['sidebar resize loses keyboard control', { ...fixture, componentTests: fixture.componentTests.replaceAll('assert.match(sidebarResizeSource, /ArrowLeft/)', 'assert.match(sidebarResizeSource, /ArrowDown/)') }],
    ['Sidebar pointer resize jumps on pointer-down', { ...fixture, sidebar: fixture.sidebar.replaceAll('startWidth + event.clientX - startX', 'event.clientX - sidebarElement.getBoundingClientRect().left') }],
    ['sidebar width accepts malformed values', { ...fixture, appPreferences: fixture.appPreferences.replaceAll('Number.isFinite(parsed) ? clampSidebarWidth(parsed) : DEFAULT_SIDEBAR_WIDTH', 'Number.isFinite(parsed) ? parsed : DEFAULT_SIDEBAR_WIDTH') }],
        ['sidebar navigation loses accessible names while collapsed', { ...fixture, sidebar: fixture.sidebar.replaceAll('aria-label={label}', 'title={label}') }],
        ['Tasks E2E no longer audits the open create form', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('Task creation form open', '') }],
['Tasks E2E can submit instead of cancelling the create form', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('await createForm.$("button=Cancel").click();', '') }],
    ['task-create disclosure loses expanded state', { ...fixture, agentTasksPage: fixture.agentTasksPage.replaceAll('aria-expanded={showCreate}', '') }],
        ['task-create disclosure target is removed', { ...fixture, agentTasksPage: fixture.agentTasksPage.replaceAll('id="agent-task-create-form"', 'id="task-form"') }],
        ['MCP Add server disclosure loses controls relationship', { ...fixture, pluginsPanel: fixture.pluginsPanel.replaceAll('aria-controls="mcp-server-config-form"', '') }],
    ['MCP launch dialog no longer closes on Escape', { ...fixture, pluginsPanel: fixture.pluginsPanel.replaceAll('dismissDialogOnEscape(event, () => setPendingConnectServer(null))', 'false') }],
        ['MCP selected server state is no longer exposed', { ...fixture, pluginsPanel: fixture.pluginsPanel.replaceAll('aria-pressed={selectedServerId === server.id}', '') }],
        ['model selector no longer announces selected model', { ...fixture, chatWorkspace: fixture.chatWorkspace.replaceAll('AI model:', '') }],
        ['hidden disclosure form can become visible from author display rules', { ...fixture, styles: fixture.styles.replaceAll('.task-create-card[hidden], .extension-form-card[hidden] { display: none !important; }', '') }],
    ['unnamed complete-step icon action', { ...fixture, agentTasksPage: fixture.agentTasksPage.replaceAll('aria-label="Mark step complete"', 'title="Mark step complete"') }],
    ['unnamed skip-step icon action', { ...fixture, agentTasksPage: fixture.agentTasksPage.replaceAll('aria-label="Skip step"', 'title="Skip step"') }],
    ['unnamed Terminal refresh icon action', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replaceAll('aria-label="Refresh project checks"', '') }],
    ['Tasks loading status is not announced', { ...fixture, agentTasksPage: fixture.agentTasksPage.replaceAll('aria-live="polite"', 'aria-live="off"') }],
    ['Task recovery warnings are not assertive', { ...fixture, agentTasksPage: fixture.agentTasksPage.replaceAll('role="alert"', 'role="note"') }],
    ['journal running state loses info color', { ...fixture, styles: fixture.styles.replaceAll('.journal-approved, .journal-running { background: var(--status-info); }', '.journal-approved, .journal-running { background: var(--text-faint); }') }],
    ['journal dot is exposed as status text', { ...fixture, agentTasksPage: fixture.agentTasksPage.replaceAll('className={\`journal-status journal-\${tool.status}\`} aria-hidden="true"', 'className={\`journal-status journal-\${tool.status}\`} aria-hidden="false"') }],
    ['journal status label loses outcome semantics', { ...fixture, styles: fixture.styles.replaceAll('.journal-label-failed { color: var(--status-danger-foreground); }', '.journal-label-failed { color: var(--text-muted); }') }],
    ['journal error reuses success-result styling', { ...fixture, agentTasksPage: fixture.agentTasksPage.replaceAll('className={`task-journal-message journal-label-${tool.status}`}', 'className="task-step-result"') }],
    ['manual recovery alert duplicates unknown outcome', { ...fixture, agentTasksPage: fixture.agentTasksPage.replaceAll('&& !selectedTask.toolExecutions.some((tool) => tool.status === "unknown") && <div className="task-recovery-warning" role="alert">Manual recovery required', '&& <div className="task-recovery-warning" role="alert">Manual recovery required') }],
    ['duplicate inline unknown recovery message restored', { ...fixture, agentTasksPage: fixture.agentTasksPage.replaceAll('The Agent run stopped when Xyloraq closed.', 'Safe resume is blocked because at least one workspace action has an unknown outcome.') }],
    ['Tasks empty state appears while loading', { ...fixture, agentTasksPage: fixture.agentTasksPage.replaceAll(': loading ? null : (', ': (') }],
    ['Terminal loading status is not announced', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replaceAll('aria-live="polite"', 'aria-live="off"') }],
    ['Terminal checks omit busy state', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replaceAll('aria-busy={checksBusy}', 'aria-busy={false}') }],
    ['inline loading status style missing', { ...fixture, styles: fixture.styles.replaceAll('.inline-loading-status, .developer-empty { display: flex; align-items: center; gap: 7px; min-height: 43px; color: var(--text-muted); font-size: var(--type-metadata); }', '.developer-empty { display: flex; align-items: center; gap: 7px; min-height: 43px; color: var(--text-muted); font-size: var(--type-metadata); }') }],
    ['undersized Agent task icon target', { ...fixture, styles: fixture.styles.replaceAll('.icon-action-button { min-width: 24px; min-height: 24px;', '.icon-action-button { min-width: 18px; min-height: 18px;') }],
    ['unstyled filled-danger action', { ...fixture, styles: fixture.styles.replaceAll('.danger-button { border: 1px solid var(--action-stop-bg); background: var(--action-stop-bg); color: var(--action-stop-text); }', '.danger-button { border: 1px solid var(--border); background: var(--action-primary-bg); color: var(--action-primary-text); }') }],
    ['unstyled outlined-danger action', { ...fixture, styles: fixture.styles.replaceAll('.secondary-button.danger-outline { border-color: var(--action-danger-border); background: transparent; color: var(--action-danger-text); }', '.secondary-button.danger-outline { border-color: var(--border); background: transparent; color: var(--text); }') }],
    ['nullable search-dialog capture', { ...fixture, app: fixture.app.replaceAll('const activeDialog: HTMLElement = dialog;', 'const activeDialog = searchDialogRef.current;') }],
    ['nullable Terminal-dialog capture', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replaceAll('const activeDialog: HTMLDivElement = dialog;', 'const activeDialog = approvalDialogRef.current;') }],
    ['sidebar toggle state missing', { ...fixture, titleBar: fixture.titleBar.replaceAll('aria-expanded={!sidebarCollapsed}', '') }],
    ['current sidebar page unannounced', { ...fixture, sidebar: fixture.sidebar.replaceAll('aria-current={activePage === page ? "page" : undefined}', '') }],
    ['missing shared disabled field state', { ...fixture, styles: fixture.styles.replaceAll('textarea:disabled', '') }],
    ['undersized version badge', { ...fixture, styles: fixture.styles.replaceAll('font: 600 var(--type-metadata) var(--font-family-sans);', 'font: 600 9px var(--font-family-sans);') }],
    ['hard-coded eyebrow contrast color', { ...fixture, styles: fixture.styles.replaceAll('.eyebrow, .page-eyebrow, .eyebrow-label { display: inline-block; color: var(--text);', '.eyebrow, .page-eyebrow, .eyebrow-label { display: inline-block; color: #8190a8;') }],
    ['light theme text token below AA contrast', { ...fixture, styles: fixture.styles.replaceAll('--text-faint: #5f6d80;', '--text-faint: #a4acb9;') }],
    ['dark theme text token below AA contrast', { ...fixture, styles: fixture.styles.replaceAll('--text-muted: #a3b0c2;', '--text-muted: #728096;') }],
    ['hard-coded LOCAL badge contrast color', { ...fixture, styles: fixture.styles.replaceAll('color: var(--accent-strong); background: var(--accent-soft); font-size: var(--type-metadata);', 'color: #5d83c9; background: var(--accent-soft); font-size: var(--type-metadata);') }],
    ['undersized eyebrow label', { ...fixture, styles: fixture.styles.replaceAll('.eyebrow, .page-eyebrow, .eyebrow-label { display: inline-block; color: var(--text); font-size: var(--type-metadata); }', '.eyebrow, .page-eyebrow, .eyebrow-label { display: inline-block; color: var(--text); font-size: 9px; }') }],
    ['undersized Provider empty-state copy', { ...fixture, styles: fixture.styles.replaceAll('.provider-empty-state { min-height: 105px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; border: 1px dashed var(--border-strong); border-radius: 10px; color: var(--text-faint); font-size: var(--type-metadata); }', '.provider-empty-state { min-height: 105px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; border: 1px dashed var(--border-strong); border-radius: 10px; color: var(--text-faint); font-size: 9px; }') }],
    ['undersized Extensions empty-state description', { ...fixture, styles: fixture.styles.replaceAll('.extension-empty-state p { max-width: 440px; margin: 0 0 4px; color: var(--text-muted); font-size: var(--type-metadata); line-height: 1.6; }', '.extension-empty-state p { max-width: 440px; margin: 0 0 4px; color: var(--text-muted); font-size: 9px; line-height: 1.6; }') }],
    ['undersized MCP consent metadata', { ...fixture, styles: fixture.styles.replaceAll('.mcp-launch-metadata > span { display: flex; flex-direction: column; gap: 4px; min-width: 0; color: var(--text-muted); font-size: var(--type-metadata); line-height: 1.5; overflow-wrap: anywhere; }', '.mcp-launch-metadata > span { display: flex; flex-direction: column; gap: 4px; min-width: 0; color: var(--text-muted); font-size: 9px; line-height: 1.5; overflow-wrap: anywhere; }') }],

    ['undersized Task title typography', { ...fixture, styles: fixture.styles.replaceAll('.task-create-title strong, .task-approval-copy strong, .task-step-copy strong { color: var(--text-strong); font-size: var(--type-label); }', '.task-create-title strong, .task-approval-copy strong, .task-step-copy strong { color: var(--text-strong); font-size: 10px; }') }],
    ['hard-coded Sidebar metadata typography', { ...fixture, styles: fixture.styles.replaceAll('.sidebar-project { height: 33px; font-size: var(--type-metadata); }', '.sidebar-project { height: 33px; font-size: 10px; }') }],
    ['hard-coded Chat body typography', { ...fixture, styles: fixture.styles.replaceAll('.message-text { color: var(--text); font-size: var(--type-label); line-height: 1.75; white-space: pre-wrap; overflow-wrap: anywhere; }', '.message-text { color: var(--text); font-size: 11px; line-height: 1.75; white-space: pre-wrap; overflow-wrap: anywhere; }') }],
    ['hard-coded title-bar brand typography', { ...fixture, styles: fixture.styles.replaceAll(".titlebar-brand { gap: 8px; color: var(--text-strong); font-family: 'Segoe UI Variable', 'Segoe UI', sans-serif; font-size: var(--type-control); font-weight: 800; letter-spacing: -.3px; }", ".titlebar-brand { gap: 8px; color: var(--text-strong); font-family: 'Segoe UI Variable', 'Segoe UI', sans-serif; font-size: 13px; font-weight: 800; letter-spacing: -.3px; }") }],
    ['hard-coded MCP consent heading typography', { ...fixture, styles: fixture.styles.replaceAll('.mcp-launch-dialog-heading strong { color: var(--text-strong); font-size: var(--type-control); }', '.mcp-launch-dialog-heading strong { color: var(--text-strong); font-size: 12px; }') }],

    ['undersized Computer Control approval preview', { ...fixture, styles: fixture.styles.replaceAll('font: 500 var(--type-metadata)/1.55 var(--font-family-sans);', 'font: 500 10px/1.55 var(--font-family-sans);') }],
    ['undersized Computer Control discard target', { ...fixture, styles: fixture.styles.replaceAll('.computer-approval-top button { display: inline-flex; min-width: 24px; min-height: 24px; align-items: center; justify-content: center; }', '.computer-approval-top button { display: inline-flex; min-width: 18px; min-height: 18px; align-items: center; justify-content: center; }') }],
    ['unnamed Computer Control discard action', { ...fixture, computerControl: fixture.computerControl.replaceAll('aria-label="Discard prepared action"', '') }],
    ['Computer Control state is not announced', { ...fixture, computerControl: fixture.computerControl.replaceAll('className="computer-control-state" role="status" aria-live="polite" aria-atomic="true"', 'className="computer-control-state" aria-live="off"') }],
    ['Computer Control action payload is loosely typed', { ...fixture, computerControl: fixture.computerControl.replaceAll('const action: ComputerActionInput = { kind };', 'const action: Record<string, unknown> = { kind };') }],
    ['workspace tool catalog is unstructured', { ...fixture, tauriCommands: fixture.tauriCommands.replaceAll('get_workspace_tool_catalog: { args: { projectId: string }; result: WorkspaceToolCatalogEntry[] }', 'get_workspace_tool_catalog: { args: { projectId: string }; result: unknown[] }') }],
    ['prepared action approval region is unnamed', { ...fixture, computerControl: fixture.computerControl.replaceAll('role="region" aria-labelledby="computer-approval-heading"', 'role="region"') }],
    ['one-time approval is not announced', { ...fixture, computerControl: fixture.computerControl.replaceAll('id="computer-approval-heading" role="status" aria-live="polite" aria-atomic="true"', 'id="computer-approval-heading"') }],
    ['dispatched action result is not announced', { ...fixture, computerControl: fixture.computerControl.replaceAll('className="computer-result" role="status" aria-live="polite" aria-atomic="true"', 'className="computer-result"') }],
    ['hard-coded form focus shadow', { ...fixture, styles: fixture.styles.replaceAll('box-shadow: var(--focus-shadow)', 'box-shadow: 0 0 0 3px rgba(80,121,207,.08)') }],
    ['missing forced-colors focus fallback', { ...fixture, styles: fixture.styles.replaceAll('--focus-shadow: none;', '--focus-shadow: 0 0 0 3px rgba(80,121,207,.08);') }],
    ['hard-coded extension status color', { ...fixture, styles: fixture.styles.replaceAll('.extension-state-dot.enabled { background: var(--status-success); }', '.extension-state-dot.enabled { background: #3fa77b; }') }],
    ['extension tabs lack keyboard navigation', { ...fixture, pluginsPanel: fixture.pluginsPanel.replaceAll('ArrowLeft', 'ArrowDown') }],
    ['Plan mode not routed to Tasks', { ...fixture, workModeMenu: fixture.workModeMenu.replace('name: "Plan"', 'name: "Unavailable"') }],
    ['Agent mode copy no longer promises Chat integration', { ...fixture, workModeMenu: fixture.workModeMenu.replace('Agent execution is being moved into Chat with inline tool activity.', 'Run a bounded task') }],
    ['Agent mode regains a separate Tasks destination', { ...fixture, workModeMenu: fixture.workModeMenu.replace('description: "Agent execution is being moved into Chat with inline tool activity.", available: false', 'description: "Agent execution is being moved into Chat with inline tool activity.", available: false, actionPage: "tasks"') }],
    ['Chat composer plus loses its Codex-style Add to chat label', { ...fixture, chatWorkspace: fixture.chatWorkspace.replace('aria-label="Add to chat"', 'aria-label="Workspace actions"') }],
    ['Standalone Terminal item reappears in the composer plus menu', { ...fixture, chatWorkspace: fixture.chatWorkspace + '<strong>Terminal</strong>' }],
    ['Standalone Computer Control item reappears in the composer plus menu', { ...fixture, chatWorkspace: fixture.chatWorkspace + '<strong>Computer Control</strong>' }],
    ['component test loader allows source paths outside its allowlist', { ...fixture, componentTestRuntime: fixture.componentTestRuntime.replaceAll('relativePath.includes("..")', 'false') }],
    ['component test helper copy allows arbitrary repository files', { ...fixture, componentTestRuntime: fixture.componentTestRuntime.replaceAll('relativePath.startsWith("src/lib/")', 'true') }],
    ['component test loader no longer rejects path traversal', { ...fixture, componentTestRuntime: fixture.componentTestRuntime.replaceAll('relativePath.includes("..")', 'false') }],
    ['component test loader allows files outside component and library roots', { ...fixture, componentTestRuntime: fixture.componentTestRuntime.replaceAll('relativePath.startsWith("src/lib/")', 'true') }],
    ['component suite drops Computer Control safe-default coverage', { ...fixture, componentTests: fixture.componentTests.replaceAll('test(\"Computer Control remains disabled until the native runtime is ready\")', '') }],
    ['Provider Hub shows an empty account state before the list has loaded', { ...fixture, providerHubPanel: fixture.providerHubPanel.replaceAll('accountsLoading ? (', 'false ? (') }],
    ['Provider account list accepts a stale refresh after a newer request', { ...fixture, providerAccountsHook: fixture.providerAccountsHook.replaceAll('if (generation !== providerAccountsGenerationRef.current) return accounts;', 'if (false) return accounts;') }],
    ['Provider account list old request clears the newer loading state', { ...fixture, providerAccountsHook: fixture.providerAccountsHook.replaceAll('if (generation === providerAccountsGenerationRef.current) setProviderAccountsLoading(false);', 'setProviderAccountsLoading(false);') }],
    ['Provider Hub does not expose account-list loading', { ...fixture, providerHubPanel: fixture.providerHubPanel.replaceAll('aria-busy={accountsLoading}', '') }],
    ['Provider Hub account-list failure has no retry path', { ...fixture, providerHubPanel: fixture.providerHubPanel.replaceAll('onRetryAccounts().catch(() => undefined)', 'Promise.resolve([])') }],
    ['Provider account refresh does not settle error state', { ...fixture, providerAccountsHook: fixture.providerAccountsHook.replaceAll('setProviderAccountsError(errorText(error));', '') }],
    ['Workspace retry omits conversation hydration', { ...fixture, app: fixture.app.replaceAll('refreshConversations(),', '') }],
    ['Skills E2E counts only one skill card', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('const initialSkillCards = await $$("#extension-panel-skills .skill-card")', () => 'const initialSkillCards = await $("#extension-panel-skills .skill-card")') }],
    ['Extensions journey redeclares its MCP tab variable', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('    await mcpTab.click();', () => '    const mcpTab = await $("#extension-tab-mcp");' + String.fromCharCode(10) + '    await mcpTab.click();') }],

    ['MCP E2E only selects a single server element instead of a collection', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('const serverCards = await $("#extension-panel-mcp .mcp-server-card")', 'const serverCards = await $("#extension-panel-mcp .mcp-server-card")') }],

    ['component suite drops Provider Hub masked-credential coverage', { ...fixture, componentTests: fixture.componentTests.replaceAll('test(\"Provider Hub keeps API keys masked and cannot submit an empty key\")', '') }],
    ['component suite drops Settings disabled-native-action coverage', { ...fixture, componentTests: fixture.componentTests.replaceAll('test(\\"Settings disables native database and updater actions without a ready runtime\\")', '') }],
    ['Projects loading state appears as an empty project catalog', { ...fixture, projectsPage: fixture.projectsPage.replaceAll('loadStatus === "loading" ? (', 'false ? (').replaceAll('Loading saved projects…', '') }],
    ['Projects remain creatable before local data is ready', { ...fixture, projectsPage: fixture.projectsPage.replaceAll('disabled={!runtimeReady || loadStatus !== "ready"}', '') }],
    ['Library loading state appears as an empty file-reference list', { ...fixture, libraryPage: fixture.libraryPage.replaceAll('loadStatus === "loading" ? (', 'false ? (').replaceAll('Loading local Library metadata…', '') }],
    ['Library allows imports before local data is ready', { ...fixture, libraryPage: fixture.libraryPage.replaceAll('disabled={libraryBusy || loadStatus !== "ready"}', '') }],
    ['Workspace load failure is not exposed to feature pages', { ...fixture, nativeRuntimeHook: fixture.nativeRuntimeHook.replaceAll('setWorkspaceLoadStatus("error")', '') }],
    ['Projects form disclosure loses expanded state', { ...fixture, projectsPage: fixture.projectsPage.replaceAll('aria-expanded={projectFormOpen}', '') }],
    ['Library component test drops metadata-only coverage', { ...fixture, componentTests: fixture.componentTests.replaceAll('test(\"Library keeps file references metadata-only\")', '') }],
    ['project permissions can enable controls before native state loads', { ...fixture, projectPermissionPanel: fixture.projectPermissionPanel.replaceAll('disabled={!runtimeReady || !permissions || busy}', '') }],
    ['Tauri E2E workflow begins running on push', { ...fixture, wdioE2eWorkflow: fixture.wdioE2eWorkflow.replaceAll('workflow_dispatch:', 'push:') }],
    ['Tauri E2E allows WDIO to auto-download a different EdgeDriver', { ...fixture, wdioE2eConfig: fixture.wdioE2eConfig.replaceAll('autoDownloadEdgeDriver: false', 'autoDownloadEdgeDriver: true') }],
    ['Tauri E2E does not prepend the verified driver to PATH', { ...fixture, wdioE2eWorkflow: fixture.wdioE2eWorkflow.replaceAll('Add-Content -Path $env:GITHUB_PATH -Value $driver.DirectoryName', 'Write-Host $driver.DirectoryName') }],
    ['Tauri E2E does not verify the exact downloaded driver version', { ...fixture, wdioE2eWorkflow: fixture.wdioE2eWorkflow.replaceAll('$versionOutput -notmatch [regex]::Escape($driverVersion)', 'Write-Host $versionOutput') }],
    ['Tauri E2E uses a non-Microsoft driver download endpoint', { ...fixture, wdioE2eWorkflow: fixture.wdioE2eWorkflow.replaceAll('https://msedgedriver.microsoft.com/', 'https://example.invalid/') }],
    ['Tauri E2E uses an unsupported Node version for WebdriverIO', { ...fixture, wdioE2eWorkflow: fixture.wdioE2eWorkflow.replaceAll('node-version: "22.23.4"', 'node-version-file: .nvmrc') }],
    ['Tauri E2E uses the removed official provider alias', { ...fixture, wdioE2eConfig: fixture.wdioE2eConfig.replaceAll('driverProvider: "external"', 'driverProvider: "official"') }],
    ['Tauri E2E switches to the embedded provider', { ...fixture, wdioE2eConfig: fixture.wdioE2eConfig.replaceAll('driverProvider: "external"', 'driverProvider: "embedded"') }],
    ['Tauri E2E drops Plan/Agent Work mode navigation and keyboard coverage', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('routes Plan and Agent through the Work mode menu into Tasks without changing chat mode', '') }],
    ['Tauri E2E drops profile deep-link focus assertions', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('document.activeElement?.id === "settings-diagnostics"', '') }],
    ['Tauri E2E drops profile Diagnostics/About/Quit navigation coverage', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('opens profile Diagnostics and About shortcuts and exposes native Quit safely', '') }],
    ['Tauri E2E loses first-run expanded sidebar preference coverage', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('defaults new workspaces to expanded navigation and preserves explicit saved preference', '') }],
    ['Tauri E2E loses Search Palette coverage', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('Search Xyloraq', 'Missing dialog') }],
    ['Tauri E2E dependency installation may rewrite the lockfile', { ...fixture, e2eInstallCommand: fixture.e2eInstallCommand.replaceAll('--no-save --package-lock=false', '') }],
    ['Tauri E2E removes the pinned axe accessibility engine', { ...fixture, e2eInstallCommand: fixture.e2eInstallCommand.replaceAll('axe-core@4.14.1', 'axe-core') }],
    ['Tauri E2E no longer executes axe in the WebView', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('window.axe.run', 'window.axe.disabled') }],
    ['Tauri E2E drops initial Search Palette focus assertion', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('focusedLabel', '') }],
    ['Tauri E2E drops Search Palette focus restoration assertion', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('returnedFocusLabel', '') }],
    ['Tauri E2E drops Theme preference coverage', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('select[aria-label="Theme preference"]', '') }],
    ['Tauri E2E loses Ctrl+K Motion command coverage', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('changes Motion through Ctrl+K commands and restores the original preference', '') }],
    ['Tauri E2E stops restoring Motion preference after Ctrl+K', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('const originalLabel = actions.find((item) => item.value === originalMotion)?.label', '') }],
    ['Tauri E2E no longer restores original appearance preferences', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('finally { restorePreferences(); }', '') }],
    ['Tauri E2E verifies Motion preference state but not computed CSS timing', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('window.getComputedStyle(target).transitionDuration', 'target.style.transitionDuration') }],
    ['Tauri E2E no longer checks initial API-key masking', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('apiKey.type === "password"', '') }],
    ['Tauri E2E no longer prevents empty provider-key submission', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('submit.isEnabled() === false', '') }],
    ['Tauri E2E stops saving visual review screenshots', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('browser.saveScreenshot', '') }],
    ['Tauri E2E no longer audits Settings contrast in both themes and sizes', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('expectNoAxeViolations(".settings-layout",', 'skipAxeAudit("settings",') }],
    ['Tauri E2E loses idle Chat workspace accessibility coverage', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('expectNoAxeViolations(".chat-workspace", "Idle Chat workspace");', '') }],
    ['Tauri E2E loses idle Terminal workspace accessibility coverage', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('expectNoAxeViolations(".terminal-workspace", "Idle Terminal workspace");', '') }],
    ['Terminal interactive host loses its named region role', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replaceAll('role="region" aria-label="Interactive terminal"', 'aria-label="Interactive terminal"') }],
    ['Tauri E2E loses Tasks page accessibility coverage', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('expectNoAxeViolations(".secondary-page", "Tasks page");', '') }],
    ['Tasks E2E no longer verifies the create form stays closed', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('createTask.getAttribute("aria-expanded"), "false"', 'createTask.getAttribute("aria-expanded"), "true"') }],
    ['Computer Control E2E loses its safe-default axe audit', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('expectNoAxeViolations(".computer-page", "Computer Control default state");', '') }],
    ['Computer observation E2E no longer validates emergency stop', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('computer_emergency_stop', 'computer_enable') }],
    ['Tauri E2E removes Extensions tab and Skills filter coverage', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('keeps Extensions tabs keyboard-operable and Skills search local', '') }],
    ['Skills loading state is presented as a completed empty catalog', { ...fixture, skillsPanel: fixture.skillsPanel.replaceAll('busy && skills.length === 0', 'false') }],
    ['Skills filtered-empty state cannot be recovered', { ...fixture, skillsPanel: fixture.skillsPanel.replaceAll('onClick={() => setSkillSearch("")}', '') }],
    ['Skills catalog loading is not announced', { ...fixture, skillsPanel: fixture.skillsPanel.replaceAll('role="status" aria-live="polite" aria-atomic="true"', 'role="note" aria-live="off"') }],

    ['MCP browser preview still permits local server setup', { ...fixture, pluginsPanel: fixture.pluginsPanel.replaceAll('disabled={!runtimeReady || busy}><Plus size={15} /> Add server</button>', 'disabled={busy}><Plus size={15} /> Add server</button>') }],
    ['MCP browser preview is represented as an empty server catalog', { ...fixture, pluginsPanel: fixture.pluginsPanel.replaceAll('MCP requires the desktop app', 'No MCP servers configured') }],
    ['Skills browser preview incorrectly shows an empty catalog', { ...fixture, skillsPanel: fixture.skillsPanel.replaceAll('if (!runtimeReady) return "Skills require the desktop app";', '') }],
    ['Skills load failure has no retry action', { ...fixture, skillsPanel: fixture.skillsPanel.replaceAll('onClick={() => void onRetryLoad().catch(() => undefined)}', 'onClick={() => undefined') }],
    ['Skills stale refresh can overwrite a newer catalog', { ...fixture, skillsCatalog: fixture.skillsCatalog.replaceAll('if (generation !== refreshGenerationRef.current) return next;', 'if (false) return next;') }],
    ['Skills stale refresh can clear a newer loading state', { ...fixture, skillsCatalog: fixture.skillsCatalog.replaceAll('if (generation === refreshGenerationRef.current) setLoading(false);', 'setLoading(false);') }],
    ['Skills refresh hides its loading state', { ...fixture, skillsCatalog: fixture.skillsCatalog.replaceAll('setLoading(true);', '') }],
    ['Skills refresh failure is silently converted to an empty catalog', { ...fixture, skillsCatalog: fixture.skillsCatalog.replaceAll('setLoadError(errorText(error));', '') }],

    ['Skills catalog incorrectly uses global Extensions busy state', { ...fixture, skillsPanel: fixture.skillsPanel.replaceAll('loading && skills.length === 0', 'busy && skills.length === 0') }],
    ['Skills panel busy state incorrectly follows MCP activity', { ...fixture, pluginsPanel: fixture.pluginsPanel.replaceAll('loading={skillsBusy}', 'loading={mcpBusy}') }],

    ['MCP filtered-empty state cannot be recovered', { ...fixture, pluginsPanel: fixture.pluginsPanel.replaceAll('onClick={() => setToolQuery("")}', '') }],
    ['MCP tool loading state is not exposed', { ...fixture, pluginsPanel: fixture.pluginsPanel.replaceAll('aria-busy={detailsBusy}', '') }],
    ['MCP stale detail response can replace the selected server', { ...fixture, pluginsPanel: fixture.pluginsPanel.replaceAll('generation !== detailsGenerationRef.current', 'false') }],
    ['MCP detail request cleanup does not invalidate stale generations', { ...fixture, pluginsPanel: fixture.pluginsPanel.replaceAll('detailsGenerationRef.current += 1;', 'detailsGenerationRef.current = detailsGenerationRef.current;') }],

    ['MCP filtered-empty state is shown as disconnected guidance', { ...fixture, pluginsPanel: fixture.pluginsPanel.replaceAll('No matching tools', 'Connect the server to discover tools') }],
    ['Tauri E2E removes MCP tool-filter recovery coverage', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('button=Clear tool filter', '') }],
    ['MCP consent E2E no longer cancels before process launch', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('await browser.keys("Escape");', '') }],
    ['MCP consent E2E no longer verifies the disconnected process state', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('disconnectedServerCard.getText(), /Disconnected/', 'disconnectedServerCard.getText(), /Connected/') }],
    ['MCP native echo journey is removed', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('runs a disposable MCP echo process through consent, trust, approval and shutdown', '') }],
    ['MCP echo fixture no longer handles tool execution', { ...fixture, mcpE2eFixture: fixture.mcpE2eFixture.replaceAll('case "tools/call"', 'case "tools/invoke"') }],
    ['MCP echo fixture can access the network', { ...fixture, mcpE2eFixture: fixture.mcpE2eFixture + ' fetch("https://example.invalid");' }],
    ['MCP echo fixture can spawn an extra process', { ...fixture, mcpE2eFixture: fixture.mcpE2eFixture + ' spawn("cmd.exe");' }],
    ['MCP echo fixture loses its bounded input', { ...fixture, mcpE2eFixture: fixture.mcpE2eFixture.replaceAll('value.length > 256', 'false') }],
    ['Terminal native E2E skips the real PTY stop path', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('invokeNativeCommand("stop_terminal_session")', '') }],
    ['Terminal replay cache is no longer bounded', { ...fixture, nativeTerminal: fixture.nativeTerminal.replace('MAX_REPLAY_OUTPUT_BYTES: usize = 512 * 1024', 'MAX_REPLAY_OUTPUT_BYTES: usize = 2 * 1024 * 1024') }],
    ['Terminal replay may truncate a PTY read chunk', { ...fixture, nativeTerminal: fixture.nativeTerminal.replace('while self.retained_bytes > MAX_REPLAY_OUTPUT_BYTES', 'while false') }],
    ['Terminal live output can be written twice after replay', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replace('if (endOffset <= currentOffset) return;', 'if (false) return;') }],
    ['Terminal output sequence deduplication helper is removed', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replace('const appendSequencedOutput = useCallback(', 'const removedAppendSequencedOutput = useCallback(') }],
    ['Terminal reconnect attaches before replay is merged', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replace('sessionIdRef.current = existing.sessionId;', 'sessionIdRef.current = null;') }],
    ['Terminal start cannot create an additional live session', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replace('if (!selectedProjectId || sessionBusy || sessionRestoreBusy || !runtimeReady) return;', 'if (!selectedProjectId || sessionBusy || sessionRestoreBusy || sessionRunning || !runtimeReady) return;') }],
    ['Terminal background session exits leave stale tab status', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replace('if (payload.eventType === "exit") {', 'if (false) {') }],
    ['Terminal project check ignores request generation', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replace('if (requestId === checksRequestRef.current) setChecks(list);', 'setChecks(list);') }],
    ['Terminal Stop can be requested repeatedly while already stopping', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replace('selectedStatus === "stopping"', 'false') }],
    ['Terminal session attaches without a native event listener', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replace('if (!listenerReady) throw new Error', 'if (false) throw new Error').replaceAll('await terminalEventListenerReadyRef.current', '') }],
    ['Terminal project restore retains tabs from the previous project on failure', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replaceAll('setTerminalSessions([]);', '/* stale session tabs */') }],
    ['Terminal input is sent when output subscription is unavailable', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replace('The native terminal event stream is unavailable; input was not sent.', 'input was not sent') }],
    ['Stopped terminal can be closed while a session transition is active', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replace('if (sessionBusy || sessionRestoreBusy) return;', 'if (false) return;') }],
    ['Terminal Close races with a concurrent session transition', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replace('setSessionBusy(true); try { await invokeTyped(invoke, "close_terminal_session"', 'try { await invokeTyped(invoke, "close_terminal_session"') }],
    ['Terminal native E2E loses temporary project cleanup', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('invokeNativeCommand("delete_project")', '') }],
    ['Terminal native shell accepts an unsupported executable', { ...fixture, nativeTerminal: fixture.nativeTerminal.replaceAll('"Unsupported shell. Choose PowerShell or Command Prompt."', '') }],
    ['MCP E2E treats server cards as one element', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('const cards = await $$("#extension-panel-mcp .mcp-server-card")', 'const cards = await $("#extension-panel-mcp .mcp-server-card")') }],



    ['Tauri E2E removes the Diagnostics preview privacy assertions', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('report.privacy.credentialsIncluded, false', '') }],
    ['Tauri E2E removes the Skills keyboard axe audit', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('expectNoAxeViolations("#extension-panel-skills", "Agent Skills tab panel");', '') }],
    ['Tauri E2E removes the no-export preview close step', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('await closeButton.click();', '') }],
    ['Tauri E2E visual captures are not uploaded as artifacts', { ...fixture, wdioE2eWorkflow: fixture.wdioE2eWorkflow.replaceAll('actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9', '') }],

    ['Agent E2E removes the one-shot approval and replay-rejection journey', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('denies and executes one-shot Agent file approvals without replaying completed actions', '') }],
    ['Agent recovery no longer preserves uncertain tool outcomes', { ...fixture, nativeAgent: fixture.nativeAgent.replaceAll("UPDATE tool_executions SET status = 'unknown'", '') }],
    ['Provider E2E no longer exercises the API timeout path', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('setModelMode("timeout")', '') }],
    ['Provider mock no longer exposes a delayed model endpoint', { ...fixture, providerE2eFixture: fixture.providerE2eFixture.replaceAll('45_000', '') }],
    ['Provider E2E mock loses its streaming endpoint', { ...fixture, providerE2eFixture: fixture.providerE2eFixture.replaceAll('/v1/chat/completions', '') }],
    ['Native developer check execution step is removed', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('invokeNativeCommand("run_prepared_project_check")', '') }],
    ['Terminal native project-check approval is no longer one-shot', { ...fixture, nativeDevtools: fixture.nativeDevtools.replaceAll('.remove(&proposal_id)', '') }],
    ['Computer observation and cancellation E2E is removed', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('captures and scans the desktop through the internal Computer service without dispatching user input', '') }],
    ['Database backup and staged restore E2E is removed', { ...fixture, wdioE2eSpec: fixture.wdioE2eSpec.replaceAll('backs up, verifies, stages and cancels a disposable SQLite restore and checks Preview diagnostics', '') }],
    ['Computer Control target no longer exercises foreground handoff', { ...fixture, computerTargetFixture: fixture.computerTargetFixture.replaceAll('SetForegroundWindow', '') }],
    ['Database restore source no longer stages a candidate', { ...fixture, nativeStorage: fixture.nativeStorage.replaceAll('apply_staged_restore', '') }],

  ];
  fixture.nativeAgent += ' analyze_agent_desktop_vision xyloraq-agent-control-focus does not inject mouse or keyboard input';
  fixture.nativeComputer += ' agent_capture_desktop_for_vision xyloraq-agent-screen-preview UIValuePattern set_ui_automation_value_impl';
  fixture.nativeProviders += ' complete_vision_text_for_account';
  fixture.nativeAgent += ' "controlType":{"type":"string","const":"Edit"}';
  fixture.nativeLib = 'cancel_agent_vision_requests';
  fixture.agentChatPanel = 'formatApprovalDetails terminalStreamsRef payload.sequenceStart < stream.sequence new TextDecoder() terminalLiveProcessesRef.current Run in persistent terminal Stop selected process terminal.write_input xyloraq-agent-terminal xyloraq-agent-screen-preview computer.analyze_screen computer.set_value xyloraq-agent-control-focus agent-chat-focus-overlay physical pointer unchanged Scan screen screenScanConsent invokeTyped(invoke, "computer_get_status", {}) invokeTyped(invoke, "computer_set_enabled", { sandbox_terminal_start sandbox_terminal_run sandbox_terminal_input sandbox_terminal_stop Start follow-up in Agent detail.approvals.some((approval) => approval.status === "pending") detail.steps.length === 0 && ["queued", "ready"].includes(detail.task.status) ["proposed", "awaiting_approval", "approved", "running", "unknown"]';
  fixture.chatWorkspace += ' onFollowUp={() => onModeChange("Agent")';
  fixture.agentChatPanel += ' detail.approvals.some((approval) => approval.status === "pending") detail.steps.length === 0 && ["queued", "ready"].includes(detail.task.status) ["proposed", "awaiting_approval", "approved", "running", "unknown"]';
  const validFixtureErrors = validateUiConsistency(fixture);
  if (validFixtureErrors.length) throw new Error(`Valid UI consistency fixture rejected: ${validFixtureErrors.join(' | ')}`);
  let rejectedFixtures = 0;
  let skippedFixtures = 0;
  for (const [label, candidate] of unsafe) {
    const changed = Object.keys(candidate).some((key) => candidate[key] !== fixture[key]);
    if (!changed) {
      skippedFixtures += 1;
      continue;
    }
    if (validateUiConsistency(candidate).length === 0) throw new Error(`Unsafe UI fixture accepted: ${label}`);
    rejectedFixtures += 1;
  }
  if (rejectedFixtures === 0) throw new Error("No active negative UI fixtures were exercised.");
  console.log(`UI consistency self-test passed (${rejectedFixtures} unsafe fixtures rejected; ${skippedFixtures} obsolete no-op fixtures skipped).`);
  process.exit(0);
}

const pkg = JSON.parse(read('package.json'));
const errors = validateUiConsistency({
  version: pkg.version,
  componentTestCommand: pkg.scripts["test:components"] ?? "",
  e2eInstallCommand: pkg.scripts["test:e2e:install"] ?? "",
  e2eRunCommand: pkg.scripts["test:e2e"] ?? "",
  wdioE2eConfig: read("wdio.tauri.conf.mjs"),
  wdioE2eSpec: read("tests/e2e/desktop-shell.e2e.mjs"),
  mcpE2eFixture: read("tests/fixtures/mcp-echo-server.mjs"),
  wdioE2eWorkflow: read(".github/workflows/tauri-e2e.yml"),
  componentTestRuntime: read('tests/helpers/tsxRuntime.mjs'),
  componentTests: read('tests/components/ui-components.test.mjs'),
  rustLib: read('src-tauri/src/lib.rs'),
  app: read('src/App.tsx'),
  appPageContent: read('src/components/AppPageContent.tsx'),
  focusManagement: read('src/lib/focusManagement.ts'),
  dialogKeyboard: read('src/lib/dialogKeyboard.ts'),
  searchPalette: read('src/components/SearchPalette.tsx'),
  searchPaletteActionsHook: read('src/lib/useSearchPaletteActions.ts'),
  searchPaletteModel: read('src/lib/searchPaletteModel.ts'),
  searchPaletteHook: read('src/lib/useSearchPalette.ts'),
  globalShortcutsHook: read('src/lib/useGlobalShortcuts.ts'),
  databaseMaintenanceHook: read('src/lib/useDatabaseMaintenance.ts'),
  windowActionsHook: read('src/lib/useWindowActions.ts'),
  appNavigationHook: read('src/lib/useAppNavigation.ts'),
  appPreferences: read('src/lib/useAppPreferences.ts'),
  toastHook: read('src/lib/useToast.ts'),
  providerAccountsHook: read('src/lib/useProviderAccounts.ts'),
  providerHubPanel: read('src/components/ProviderHubPanel.tsx'),
  workspaceCollections: read('src/lib/useWorkspaceCollections.ts'),
  projectActions: read('src/lib/useProjectActions.ts'),
  libraryActions: read('src/lib/useLibraryActions.ts'),
  chatStreaming: read('src/lib/useChatStreaming.ts'),
  chatHistory: read('src/lib/chatHistory.ts'),
  pageHeading: read('src/components/PageHeading.tsx'),
  nativeRuntimeHook: read('src/lib/useNativeRuntime.ts'),
  persistedMessageMapper: read('src/lib/mapPersistedMessages.ts'),
  conversationActions: read('src/lib/useConversationActions.ts'),
  tauriCommands: read('src/lib/tauriCommands.ts'),
  ipcTypes: read('src/lib/ipcTypes.ts'),
  agentTypes: read('src/lib/agentTypes.ts'),
  errorTextUtil: read('src/lib/errorText.ts'),
  workspacePersistence: read('src/lib/useWorkspacePersistence.ts'),
  paletteSearch: read('src/lib/paletteSearch.mjs'),
  terminalWorkspace: read('src/components/TerminalWorkspace.tsx'),
  nativeTerminal: read('src-tauri/src/terminal.rs'),
  nativeSandbox: read('src-tauri/src/sandbox.rs'),
  nativeAgent: read('src-tauri/src/agent.rs'),
  nativeProviders: [
    read('src-tauri/src/providers/mod.rs'),
    read('src-tauri/src/providers/common.rs'),
    read('src-tauri/src/providers/compatible.rs'),
  ].join("\\n"),
  nativeDevtools: read('src-tauri/src/devtools.rs'),
  providerE2eFixture: read('tests/fixtures/provider-http-server.mjs'),
  nativeComputer: read('src-tauri/src/computer.rs'),
  nativeLib: read('src-tauri/src/lib.rs'),
  nativeWorkspace: read('src-tauri/src/workspace.rs'),
  nativeStorage: read('src-tauri/src/storage/mod.rs'),
  computerTargetFixture: read('tests/fixtures/computer-control-target.ps1'),
  windowsFileDialogFixture: read('tests/fixtures/complete-windows-file-dialog.ps1'),
  agentTasksPage: read('src/components/AgentTasksPage.tsx'),
  agentChatPanel: read('src/components/AgentChatPanel.tsx'),
  agentJournal: read('src/lib/agentJournal.ts'),
  computerControl: read('src/components/ComputerControlPanel.tsx'),
  projectPermissionPanel: read('src/components/ProjectPermissionPanel.tsx'),
  secondaryPage: read('src/components/SecondaryPage.tsx'),
  settingsPage: read('src/components/SettingsPage.tsx'),
  projectsPage: read('src/components/ProjectsPage.tsx'),
  libraryPage: read('src/components/LibraryPage.tsx'),
  skillsCatalog: read('src/lib/useSkillsCatalog.ts'),
  skillsPanel: read('src/components/SkillsPanel.tsx'),
  titleBar: read('src/components/TitleBar.tsx'),
  sidebar: read('src/components/Sidebar.tsx'),
  chatWorkspace: read('src/components/ChatWorkspace.tsx'),
  workModeMenu: read('src/lib/workModeMenu.ts'),
  pluginsPanel: read('src/components/PluginsPanel.tsx'),
  styles: [
    'tokens-base.css',
    'shell-components.css',
    'feature-styles.css',
    'motion-accessibility.css',
  ].map((file) => read(`src/styles/${file}`)).join("\n"),
  stylesEntry: read('src/styles/index.css'),
  credentials: read('src-tauri/src/credentials.rs'),
  providers: read('src-tauri/src/providers/mod.rs'),
  readme: read('README.md'),
});
if (errors.length) {
  console.error('UI/source consistency check failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}
console.log(`UI/source consistency check passed for Xyloraq ${pkg.version}.`);
