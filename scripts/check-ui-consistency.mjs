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

export function validateUiConsistency({ version, app, appPreferences, toastHook, providerHubHook, workspaceHook, nativeBridge, styleEntry, paletteSearch, terminalWorkspace, agentTasksPage, computerControl, secondaryPage, titleBar, sidebar, chatWorkspace, pluginsPanel, providerHubPanel, projectPermissionPanel, terminalTypes, computerTypes, agentTypes, pluginTypes, styles, credentials, providers, readme, pageHeading, pageStateNotice }) {
  const errors = [];
  const requireCheck = (condition, message) => { if (!condition) errors.push(message); };

  requireCheck(styleEntry.trim() === [
    '@import "./tokens-base.css";',
    '@import "./shell-layout.css";',
    '@import "./feature-styles.css";',
    '@import "./shared-components.css";',
  ].join('\n'),
    'The stylesheet entry point must import the four consolidated layers in original cascade order.');
  requireCheck(app.includes('import { useAppPreferences } from "./hooks/useAppPreferences";')
    && /} = useAppPreferences\(\);/.test(app)
    && !app.includes('function readThemePreference()')
    && !app.includes('function readMotionPreference()')
    && !app.includes('function readSidebarCollapsed()')
    && !app.includes('const [motionPreference, setMotionPreference]')
    && appPreferences.includes('function readThemePreference(): ThemePreference')
    && appPreferences.includes('function readMotionPreference(): MotionPreference')
    && appPreferences.includes('function readSidebarCollapsed(): boolean')
    && appPreferences.includes('function readSidebarWidth(): number | null')
    && appPreferences.includes('window.matchMedia("(prefers-color-scheme: dark)")')
    && appPreferences.includes('window.addEventListener("resize", updateViewportWidth, { passive: true })')
    && appPreferences.includes('window.localStorage.setItem(MOTION_PREFERENCE_STORAGE_KEY, motionPreference)')
    && appPreferences.includes('document.documentElement.dataset.motionPreference = motionPreference')
    && appPreferences.includes('window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, String(sidebarCollapsed))')
    && appPreferences.includes('resetSidebarPreferredWidth'),
    'App must delegate theme, motion and sidebar preference state/persistence to the focused preferences hook.');
  requireCheck(app.includes('import { useToast } from "./hooks/useToast";')
    && app.includes('const { toast, showToast, dismissToast } = useToast();')
    && !app.includes('setToast(')
    && !app.includes('interface ToastMessage')
    && toastHook.includes('export function useToast()')
    && toastHook.includes('const [toast, setToast] = useState<ToastMessage | null>(null)')
    && toastHook.includes('const showToast = useCallback((text: string)')
    && toastHook.includes('const dismissToast = useCallback(() =>')
    && toastHook.includes('window.setTimeout(() => setToast(null), 4200)')
    && toastHook.includes('return { toast, showToast, dismissToast };'),
    'App must delegate notification state, dismissal and auto-expiry to the focused toast hook.');
  requireCheck((app.match(/versionLabel=\{runtimeInfo\?\.appVersion \?\? "([^"]+)"\}/g) ?? []).length === 1
    && app.includes(`versionLabel={runtimeInfo?.appVersion ?? "${version}"}`),
  'The title-bar version fallback must match package.json.');
  requireCheck(app.includes(`appVersion={runtimeInfo?.appVersion ?? "${version}"}`),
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
  requireCheck(app.includes('function readMotionPreference(): MotionPreference')
    && app.includes('stored === "system" || stored === "reduced" || stored === "full" ? stored : "system"')
    && app.includes('useState<MotionPreference>(readMotionPreference)')
    && app.includes('document.documentElement.dataset.motionPreference = motionPreference')
    && app.includes('window.localStorage.setItem(MOTION_PREFERENCE_STORAGE_KEY, motionPreference)')
    && secondaryPage.includes('<strong>Motion</strong>')
    && secondaryPage.includes('aria-label="Motion preference"')
    && secondaryPage.includes('<option value="system">Follow system</option>')
    && secondaryPage.includes('<option value="reduced">Reduced</option>')
    && secondaryPage.includes('<option value="full">Full</option>')
    && secondaryPage.includes('Full motion overrides the Windows reduced-motion preference.'),
    'Motion preference must offer validated Follow system/Reduced/Full choices, persist safely and explain the Full override.');
  requireCheck(styles.includes(':root[data-motion-preference="reduced"]')
    && styles.includes(':root:not([data-motion-preference="full"])')
    && styles.includes('@media (prefers-reduced-motion: reduce)')
    && styles.includes('animation: none !important;')
    && styles.includes('transition-duration: 0.01ms !important;'),
    'Explicit Reduced and OS Follow system must reduce motion while explicit Full may override the OS request.');
  requireCheck(app.includes('function readThemePreference(): ThemePreference')
    && app.includes('stored === "system" || stored === "light" || stored === "dark" ? stored : "light"')
    && app.includes('function readSidebarCollapsed(): boolean')
    && app.includes('window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === "true"')
    && app.includes('useState<boolean>(readSidebarCollapsed)')
    && app.includes('useState<ThemePreference>(readThemePreference)')
    && app.includes('window.localStorage.setItem(THEME_PREFERENCE_STORAGE_KEY, themePreference)')
    && app.includes('window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, String(sidebarCollapsed))'),
    'Theme preference and collapsed-sidebar state must be restored/validated and persisted using safe local preferences.');
  requireCheck(app.includes('function readSidebarWidth(): number | null')
    && app.includes('stored.trim() === ""')
    && app.includes('Number.isSafeInteger(width) && width >= 224 && width <= 360')
    && app.includes('function getSidebarWidthBounds(viewportWidth: number)')
    && app.includes('useState<number | null>(readSidebarWidth)')
    && app.includes('function persistSidebarPreferredWidth()')
    && app.includes('window.localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(width))')
    && app.includes('persistSidebarPreferredWidth();')
    && app.includes('role="separator"')
    && app.includes('aria-valuemin={sidebarCanResize ? sidebarWidthBounds.min : sidebarWidth}')
    && app.includes('aria-valuemax={sidebarCanResize ? sidebarWidthBounds.max : sidebarWidth}')
    && app.includes('aria-keyshortcuts="ArrowLeft ArrowRight Shift+ArrowLeft Shift+ArrowRight Home End"')
    && app.includes('event.currentTarget.setPointerCapture(event.pointerId)')
    && app.includes('event.key === "ArrowLeft"')
    && app.includes('event.key === "ArrowRight"')
    && sidebar.includes('style={{ "--sidebar-width": `${width}px` } as CSSProperties}')
    && !/\.sidebar\s*\{[^}]*transition\s*:[^}]*\b(?:width|min-width)\b/.test(styles)
    && styles.includes('.sidebar-resize-handle:focus-visible::after'),
    'Sidebar collapse and resizing must not animate width/min-width layout properties without measured justification.');
  requireCheck(app.includes('function readLastWorkspaceIdentifier(storageKey: string): string | null')
    && app.includes('const preferredConversationId = readLastWorkspaceIdentifier(LAST_CONVERSATION_STORAGE_KEY)')
    && app.includes('const preferredProjectId = readLastWorkspaceIdentifier(LAST_PROJECT_STORAGE_KEY)')
    && app.includes('conversationList.find((conversation) => conversation.id === preferredConversationId)')
    && app.includes('conversationList.find((conversation) => conversation.projectId === preferredProjectId)')
    && app.includes('savedConversation ?? savedProjectConversation ?? conversationList[0]')
    && app.includes('projectList.find((project) => project.id === preferredProjectId)')
    && app.includes('if (!active) return;\n        completeWorkspaceRestore();')
    && app.includes('if (!workspaceRestoreComplete) return;')
    && app.includes('window.localStorage.setItem(LAST_PROJECT_STORAGE_KEY, activeProjectId)')
    && app.includes('window.localStorage.setItem(LAST_CONVERSATION_STORAGE_KEY, activeConversationId)'),
    'Last workspace restore must validate saved IDs against live project/conversation records and delay writes until startup restoration finishes.');
  requireCheck(app.includes('const activeDialog: HTMLElement = dialog;')
    && app.includes('activeDialog.querySelectorAll') && app.includes('activeDialog.addEventListener("keydown", keepFocusInside)'),
    'The search dialog focus trap must capture a non-null HTMLElement before registering its keyboard callback.');
  requireCheck(app.includes('button[data-search-result="true"]:not([disabled])')
    && app.includes('event.key === "ArrowDown"')
    && app.includes('event.key === "ArrowUp"')
    && app.includes('event.key === "Home"')
    && app.includes('event.key === "End"')
    && app.includes('results[nextIndex].focus()')
    && app.includes('event.key === "Enter" && document.activeElement === searchInputRef.current')
    && /const firstResult = activeDialog\.querySelector<HTMLButtonElement>\(\s*'button\[data-search-result="true"\]:not\(\[disabled\]\)'\s*,?\s*\)/s.test(app)
    && app.includes('firstResult.click()')
    && app.includes('if (event.isComposing || event.keyCode === 229) return;')
    && app.includes('data-search-result="true" onClick={() => navigate(page)}')
    && app.includes('↑ ↓ Move · Home/End Jump · Enter Open / Run · Esc Close'),
    'The Ctrl+K page search must support ArrowUp/Down, Home/End, native Enter activation and visible keyboard help.');
  requireCheck(app.includes('import { normalizePaletteText, rankPaletteItems } from "./lib/paletteSearch.mjs";')
    && paletteSearch.includes('export function normalizePaletteText(value)')
    && paletteSearch.includes('.replace(/[đĐ]/g, "d")')
    && paletteSearch.includes('export function scorePaletteMatch(query, values)')
    && paletteSearch.includes('token.length >= 3')
    && paletteSearch.includes('export function rankPaletteItems(')
    && paletteSearch.includes('.sort((left, right) => right.score - left.score || left.index - right.index)')
    && app.includes('const normalizedSearchQuery = normalizePaletteText(searchQuery);')
    && app.includes('rankPaletteItems(pageEntries')
    && app.includes('rankPaletteItems(projects')
    && app.includes('rankPaletteItems(conversations')
    && app.includes('rankPaletteItems(searchActions')
    && /const filteredSearchProjects = normalizedSearchQuery\s*\?/.test(app)
    && app.includes('(project) => [project.name, project.rootPath]')
    && /const filteredSearchConversations = normalizedSearchQuery\s*\?/.test(app)
    && app.includes('conversation.preview ?? ""')
    && app.includes('void openProject(project.id).catch')
    && app.includes('void openConversation(conversation.id).catch')
    && app.includes('PROJECTS') && app.includes('CONVERSATIONS')
    && app.includes('No matching pages, projects, conversations or actions.'),
    'The Ctrl+K palette must import the behavior-tested matcher and use it for Vietnamese-aware page/project/conversation/action ranking.');
  requireCheck(app.includes('const searchResultCount = filteredSearchActions.length + filteredSearchPages.length + filteredSearchProjects.length + filteredSearchConversations.length;')
    && app.includes('No results for " + searchQuery + ".')
    && app.includes('"Search ready. " + filteredSearchPages.length + " pages available.')
    && app.includes('className="search-result-announcement" role="status" aria-live="polite" aria-atomic="true">{searchResultAnnouncement}')
    && styles.includes('.search-result-announcement { position: absolute; width: 1px; height: 1px;')
    && styles.includes('clip: rect(0, 0, 0, 0);'),
    'The Ctrl+K palette must announce result counts, empty results and initial page availability through a visually-hidden polite live region.');
  requireCheck(app.includes('id: "new-conversation"')
    && app.includes('id: "toggle-sidebar"')
    && app.includes('...(activeRequestId ? [{')
    && app.includes('id: "stop-response"')
    && app.includes('id: "open-project-terminal"')
    && app.includes('id: "return-personal-workspace"')
    && app.includes('id: "import-library-files"')
    && app.includes('id: "theme-light"')
    && app.includes('id: "theme-dark"')
    && app.includes('id: "theme-system"')
    && app.includes('...(activePage === "projects" ? [{')
    && app.includes('id: "create-project"')
    && app.includes('...(activePage === "tasks" ? [{')
    && app.includes('id: "create-task"')
    && app.includes('setOpenProjectCreateRequested(true)')
    && app.includes('setCreateTaskRequested(true)')
    && app.includes('onProjectCreateRequestHandled={acknowledgeProjectCreateRequest}')
    && app.includes('onCreateTaskRequestHandled={acknowledgeTaskCreateRequest}')
    && secondaryPage.includes('openProjectCreateRequested')
    && secondaryPage.includes('projectNameInputRef.current?.focus()')
    && secondaryPage.includes('ref={projectNameInputRef}')
    && agentTasksPage.includes('createTaskRequested')
    && agentTasksPage.includes('onCreateTaskRequestHandled()')
    && agentTasksPage.includes('taskProjectSelectRef.current?.focus()')
    && agentTasksPage.includes('ref={taskProjectSelectRef}')
    && app.includes('void startNewChat().catch')
    && app.includes('setSidebarCollapsed((current) => !current)')
    && app.includes('void stopMessage()')
    && app.includes('void openProject(activeProjectId)')
    && app.includes('then(() => setActivePage("terminal"))')
    && app.includes('returnToPersonalWorkspace()')
    && app.includes('navigate("library")')
    && app.includes('void importLibraryFiles().catch')
    && app.includes('setThemePreference("light")')
    && app.includes('setThemePreference("dark")')
    && app.includes('setThemePreference("system")')
    && app.includes(').slice(0, 9)')
    && app.includes('onClick={() => runSearchAction(action.id)}')
    && app.includes('ACTIONS'),
    'The Ctrl+K palette must expose global actions plus page-contextual project/task creation that opens and focuses the existing forms.');
  requireCheck(terminalWorkspace.includes('const activeDialog: HTMLDivElement = dialog;')
    && terminalWorkspace.includes('activeDialog.querySelectorAll') && terminalWorkspace.includes('activeDialog.addEventListener("keydown", keepApprovalFocusInside)'),
    'The Terminal approval focus trap must capture a non-null HTMLDivElement before registering its keyboard callback.');
  requireCheck(terminalWorkspace.includes('function readTerminalPanelHeight(): number | null')
    && terminalWorkspace.includes('Number.isSafeInteger(height) && height >= MIN_TERMINAL_PANEL_HEIGHT && height <= MAX_TERMINAL_PANEL_HEIGHT')
    && terminalWorkspace.includes('function persistTerminalPanelHeight()')
    && terminalWorkspace.includes('window.localStorage.setItem(TERMINAL_PANEL_HEIGHT_STORAGE_KEY, String(height))')
    && terminalWorkspace.includes('id="terminal-session-panel"')
    && terminalWorkspace.includes('className="terminal-resize-handle"')
    && terminalWorkspace.includes('aria-orientation="horizontal"')
    && terminalWorkspace.includes('aria-keyshortcuts="ArrowUp ArrowDown Shift+ArrowUp Shift+ArrowDown Home End"')
    && terminalWorkspace.includes('event.key === "ArrowUp"')
    && terminalWorkspace.includes('event.key === "ArrowDown"')
    && terminalWorkspace.includes('onDoubleClick={resetTerminalPanelHeight}')
    && terminalWorkspace.includes('const displayedProjectId = session?.projectId ?? selectedProjectId')
    && terminalWorkspace.includes('const selectedProjectName = projects.find((project) => project.id === displayedProjectId)?.name')
    && terminalWorkspace.includes('const sessionStatusLabel = session?.status ?? "Idle"')
    && terminalWorkspace.includes('className="terminal-card-project"')
    && terminalWorkspace.includes('aria-hidden="true"')
    && styles.includes('.terminal-resize-handle:focus-visible::after')
    && styles.includes('.terminal-xterm-host {')
    && styles.includes('flex: 1 1 auto;')
    && styles.includes('height: 0;')
    && styles.includes('.terminal-session-state-running { color: var(--status-success-foreground); }')
    && styles.includes('.terminal-session-state-error { color: var(--status-danger-foreground); }')
    && styles.includes('.terminal-session-indicator.error { background: var(--status-danger); }'),
    'Terminal panel height must be safely persisted and adjustable by pointer/keyboard, with xterm flex sizing and a visible focus affordance.');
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
  requireCheck(agentTasksPage.includes('<h2>Plan and execution timeline</h2>')
    && agentTasksPage.includes('tool.stepId === step.id')
    && agentTasksPage.includes('className="task-step-activity-list" role="group"')
    && agentTasksPage.includes('className="task-step-activity"')
    && agentTasksPage.includes('className="task-unassigned-executions" role="group"')
    && styles.includes('.task-step-activity-list')
    && styles.includes('.task-step-activity {')
    && styles.includes('.task-unassigned-executions {'),
    'Task detail must group each recorded tool action under its linked plan step and retain unlinked execution records in a separate group.');
  requireCheck(terminalWorkspace.includes('aria-label="Refresh project checks"'),
    'The Terminal project-check refresh icon must expose an accessible name.');
  requireCheck(agentTasksPage.includes('const [loading, setLoading] = useState(true)')
    && agentTasksPage.includes('role="status" aria-live="polite" aria-atomic="true"')
    && agentTasksPage.includes('aria-busy={loading}')
    && agentTasksPage.includes('Loading saved tasks…')
    && agentTasksPage.includes('Refreshing saved tasks…')
    && agentTasksPage.includes(': loading ? null : ('),
    'Agent Tasks loading must be announced, mark the list busy, and not show an empty state before the initial load completes.');
  requireCheck(computerControl.includes('const statusPending = runtimeReady && !status && !statusError;')
    && computerControl.includes(') : statusPending ? (')
    && computerControl.includes('statusPending ? "Loading status…"')
    && computerControl.includes('onRetry={() => void refreshStatus()}'),
    'Computer Control must distinguish its initial unknown status from disabled state and expose retry when loading fails.');
  requireCheck(terminalWorkspace.includes('<section className="developer-tool-card" aria-busy={checksBusy}>')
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
  requireCheck(narrowDesktopRules.includes('.sidebar:not(.sidebar-collapsed) { width: var(--sidebar-width, 224px); min-width: var(--sidebar-width, 224px); }')
    && narrowDesktopRules.includes('.secondary-page { padding-left: 28px; padding-right: 28px; }')
    && narrowDesktopRules.includes('.context-left { flex: 1; min-width: 0; overflow: hidden; }')
    && narrowDesktopRules.includes('.context-title, .context-muted { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }')
    && narrowDesktopRules.includes('.context-right { flex: 0 0 auto; }')
    && narrowDesktopRules.includes('.project-card-title h3 { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }')
    && narrowDesktopRules.includes('.project-card-meta { align-items: flex-start; flex-wrap: wrap; gap: 6px 10px; }')
    && narrowDesktopRules.includes('.feature-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }')
    && secondaryPage.includes('<h3 title={project.name}>{project.name}</h3>'),
    'The 980–1050 px desktop layout must prevent long context/project labels and card metadata from overflowing.');
  const mediumDesktopRules = readMediaQueryBlock(styles, "@media (min-width: 1051px) and (max-width: 1280px)");
  requireCheck(mediumDesktopRules.includes('.sidebar:not(.sidebar-collapsed) { width: var(--sidebar-width, 242px); min-width: var(--sidebar-width, 242px); }')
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
  requireCheck(app.includes('import { useProviderHub } from "./hooks/useProviderHub";')
    && app.includes('} = useProviderHub({ showToast, selectedModel, setSelectedModel });')
    && !app.includes('const [providerAccounts, setProviderAccounts]')
    && !app.includes('const [models, setModels]')
    && !app.includes('const refreshProviderModels = useCallback')
    && app.includes('onRetryProviderAccounts={retryProviderAccounts}')
    && secondaryPage.includes('accountsLoading={providerAccountsLoading}')
    && secondaryPage.includes('accountsError={providerAccountsError}')
    && secondaryPage.includes('onRetryAccounts={onRetryProviderAccounts}')
    && providerHubPanel.includes('runtimeReady && accountsLoading')
    && providerHubPanel.includes('runtimeReady && accountsError')
    && providerHubPanel.includes('runtimeReady && !accountsLoading && !accountsError && accounts.length === 0')
    && providerHubPanel.includes('onRetry={onRetryAccounts}')
    && providerHubPanel.includes('!runtimeReady ? "Available in the native desktop app."'),
    'App must delegate Provider Hub account/catalog state to its hook while preserving loading, error and empty UI states.');
  requireCheck(providerHubHook.includes('export function useProviderHub({')
    && providerHubHook.includes('const [providerAccounts, setProviderAccounts] = useState<ProviderAccount[]>([])')
    && providerHubHook.includes('const [models, setModels] = useState<AiModel[]>([])')
    && providerHubHook.includes('const providerCatalogGenerationRef = useRef<Map<string, number>>(new Map())')
    && providerHubHook.includes('if (providerCatalogGenerationRef.current.get(account.id) !== generation) return catalog.length;')
    && providerHubHook.includes('if (providerCatalogGenerationRef.current.get(result.accountId) !== result.generation) continue;')
    && providerHubHook.includes('for (const accountId of providerCatalogGenerationRef.current.keys()) nextProviderCatalogGeneration(accountId)')
    && providerHubHook.includes('const configured = accounts.filter((account) => account.credentialConfigured)')
    && providerHubHook.includes('nextProviderCatalogGeneration(account.id);\n    await invoke<void>("remove_provider_account"')
    && providerHubHook.includes('if (selectedModel.startsWith(account.provider + ":" + account.id + ":")) setSelectedModel("");')
    && /return\s*\{\s*providerAccounts,\s*providerAccountsLoading/.test(providerHubHook),
    'Provider Hub hook must preserve per-account catalog generations, credential filtering, removal invalidation and selected-model cleanup.');
  requireCheck(app.includes('import { useWorkspaceRecords } from "./hooks/useWorkspaceRecords";')
    && app.includes('} = useWorkspaceRecords({ showToast });')
    && !app.includes('const [projects, setProjects]')
    && !app.includes('const [conversations, setConversations]')
    && !app.includes('const refreshProjects = useCallback')
    && app.includes('replaceWorkspaceRecords(projectList, conversationList, attachmentList)')
    && app.includes('completeWorkspaceRestore();')
    && app.includes('reportWorkspaceLoadError(errorText(error));'),
    'App must delegate workspace record ownership, refresh and restore status to the focused workspace hook.');
  requireCheck(workspaceHook.includes('const [projects, setProjects] = useState<ProjectRecord[]>([])')
    && workspaceHook.includes('const [conversations, setConversations] = useState<ConversationSummary[]>([])')
    && workspaceHook.includes('const [attachments, setAttachments] = useState<AttachmentRecord[]>([])')
    && workspaceHook.includes('const [workspaceRestoreComplete, setWorkspaceRestoreComplete] = useState(false)')
    && workspaceHook.includes('const [workspaceLoadError, setWorkspaceLoadError] = useState<string | null>(null)')
    && workspaceHook.includes('const refreshConversations = useCallback(async () =>')
    && workspaceHook.includes('const refreshProjects = useCallback(async () =>')
    && workspaceHook.includes('const refreshAttachments = useCallback(async () =>')
    && workspaceHook.includes('Promise.all([refreshProjects(), refreshConversations(), refreshAttachments()])')
    && workspaceHook.includes('const replaceWorkspaceRecords = useCallback(')
    && workspaceHook.includes('const completeWorkspaceRestore = useCallback(() => {')
    && workspaceHook.includes('setWorkspaceRestoreComplete(true)')
    && workspaceHook.includes('const reportWorkspaceLoadError = useCallback((message: string)'),
    'Workspace hook must own all three record collections, individual refreshes, retry and startup restore/error lifecycle.');
  requireCheck(app.includes('import { loadNativeBridge, type DatabaseMaintenanceCommand, type NativeInvoke } from "./lib/nativeBridge";')
    && app.includes('await loadNativeBridge()')
    && app.includes('let invoke: NativeInvoke;')
    && app.includes('command: DatabaseMaintenanceCommand')
    && !app.includes('import("@tauri-apps/api/core")')
    && !app.includes('typeof import("@tauri-apps/api/core").invoke')
    && providerHubHook.includes('import { loadNativeBridge } from "../lib/nativeBridge";')
    && workspaceHook.includes('import { loadNativeBridge } from "../lib/nativeBridge";')
    && !providerHubHook.includes('import("@tauri-apps/api/core")')
    && !workspaceHook.includes('import("@tauri-apps/api/core")'),
    'App and workspace/provider hooks must load the centralized typed native bridge instead of importing Tauri core independently.');
  requireCheck(nativeBridge.includes('export interface NativeCommandMap')
    && nativeBridge.includes('export type NativeCommandName = keyof NativeCommandMap;')
    && nativeBridge.includes('export type NativeInvoke = <K extends NativeCommandName>')
    && nativeBridge.includes('export type DatabaseMaintenanceCommand =')
    && nativeBridge.includes('send_provider_message: NativeCommandContract<{ request: NativeProviderMessageInput }, void>;')
    && nativeBridge.includes('cancel_provider_request: NativeCommandContract<{ requestId: string }, boolean>;')
    && nativeBridge.includes('update_message: NativeCommandContract<{')
    && nativeBridge.includes('get_project_permissions: NativeCommandContract<{ projectId: string }, ProjectPermissions>;')
    && nativeBridge.includes('set_project_permissions: NativeCommandContract<{ projectId: string; readAccess: boolean; writeAccess: boolean }, ProjectPermissions>;')
    && nativeBridge.includes('install_signed_update: NativeCommandContract<{ expectedVersion: string }, void>;')
    && nativeBridge.includes('write_terminal_input: NativeCommandContract<{ sessionId: string; data: string }, void>;')
    && nativeBridge.includes('resize_terminal_session: NativeCommandContract<{ sessionId: string; cols: number; rows: number }, void>;')
    && nativeBridge.includes('list_available_project_checks: NativeCommandContract<{ projectId: string }, AvailableProjectCheck[]>;')
    && nativeBridge.includes('create_terminal_session: NativeCommandContract<{ request: CreateTerminalRequest }, TerminalSessionInfo>;')
    && nativeBridge.includes('inspect_project_git: NativeCommandContract<{ projectId: string; operation: "status" | "diff" | "log" }, DeveloperCommandResult>;')
    && nativeBridge.includes('prepare_project_check: NativeCommandContract<{ projectId: string; action: string }, ProjectCheckProposal>;')
    && nativeBridge.includes('run_prepared_project_check: NativeCommandContract<{ proposalId: string }, DeveloperCommandResult>;')
    && nativeBridge.includes('computer_get_status: NativeCommandContract<undefined, ComputerStatus>;')
    && nativeBridge.includes('computer_set_enabled: NativeCommandContract<{ enabled: boolean; expectedGeneration: number }, ComputerStatus>;')
    && nativeBridge.includes('computer_emergency_stop: NativeCommandContract<undefined, ComputerStatus>;')
    && nativeBridge.includes('computer_discard_action: NativeCommandContract<{ actionId: string }, ComputerStatus>;')
    && nativeBridge.includes('computer_capture_screen: NativeCommandContract<{ expectedGeneration: number }, ScreenCapture>;')
    && nativeBridge.includes('computer_inspect_ui_tree: NativeCommandContract<{ expectedGeneration: number }, UiTreeSnapshot>;')
    && nativeBridge.includes('computer_prepare_action: NativeCommandContract<{ action: ComputerAction; expectedGeneration: number }, PreparedComputerAction>;')
    && nativeBridge.includes('computer_approve_action: NativeCommandContract<{ actionId: string }, ComputerActionResult>;')
    && nativeBridge.includes('list_agent_tasks: NativeCommandContract<undefined, AgentTaskSummary[]>;')
    && nativeBridge.includes('list_pending_tool_approvals: NativeCommandContract<undefined, ToolApprovalRecord[]>;')
    && nativeBridge.includes('load_agent_task: NativeCommandContract<{ taskId: string }, AgentTaskDetail>;')
    && nativeBridge.includes('create_agent_task: NativeCommandContract<{ projectId: string; conversationId: string | null; title: string; goal: string; mode: "plan" | "agent" | "goal" }, AgentTaskRecord>;')
    && nativeBridge.includes('load_latest_agent_run: NativeCommandContract<{ taskId: string }, AgentRunSnapshot | null>;')
    && nativeBridge.includes('update_agent_task_action: NativeCommandContract<{ taskId: string; action: "pause" | "resume" | "complete" | "cancel" }, AgentTaskRecord>;')
    && nativeBridge.includes('generate_agent_plan: NativeCommandContract<{ taskId: string; provider: string; accountId: string; model: string }, AgentTaskDetail>;')
    && nativeBridge.includes('start_agent_run: NativeCommandContract<{ taskId: string; provider: string; accountId: string; model: string }, AgentRunStartResult>;')
    && nativeBridge.includes('resume_agent_run: NativeCommandContract<{ runId: string }, AgentRunStartResult>;')
    && nativeBridge.includes('add_agent_step: NativeCommandContract<{ taskId: string; title: string; description?: string | null }, AgentStepRecord>;')
    && nativeBridge.includes('update_agent_step_status: NativeCommandContract<{ stepId: string; status: "running" | "completed" | "failed" | "skipped"; resultSummary?: string | null }, AgentStepRecord>;')
    && nativeBridge.includes('decide_tool_approval: NativeCommandContract<{ approvalId: string; approved: boolean }, ToolApprovalRecord>;')
    && nativeBridge.includes('execute_project_tool: NativeCommandContract<{ executionId: string }, ToolExecutionResult>;')
    && nativeBridge.includes('export async function loadNativeBridge(): Promise<NativeBridge>')
    && nativeBridge.includes('save_mcp_server: NativeCommandContract<{ input: SaveMcpServerInput }, McpServerRecord>;')
    && nativeBridge.includes('list_mcp_servers: NativeCommandContract<undefined, McpServerRecord[]>;')
    && nativeBridge.includes('connect_mcp_server: NativeCommandContract<{ serverId: string }, McpToolRecord[]>;')
    && nativeBridge.includes('disconnect_mcp_server: NativeCommandContract<{ serverId: string }, void>;')
    && nativeBridge.includes('refresh_mcp_tools: NativeCommandContract<{ serverId: string }, McpToolRecord[]>;')
    && nativeBridge.includes('list_mcp_tools: NativeCommandContract<{ serverId: string }, McpToolRecord[]>;')
    && nativeBridge.includes('set_mcp_server_trust: NativeCommandContract<{ serverId: string; trusted: boolean }, void>;')
    && nativeBridge.includes('set_mcp_server_enabled: NativeCommandContract<{ serverId: string; enabled: boolean }, void>;')
    && nativeBridge.includes('remove_mcp_server: NativeCommandContract<{ serverId: string }, void>;')
    && nativeBridge.includes('prepare_mcp_tool_call: NativeCommandContract<{ input: PrepareMcpToolCallInput }, McpApprovalRecord>;')
    && nativeBridge.includes('decide_mcp_tool_approval: NativeCommandContract<{ approvalId: string; approved: boolean }, void>;')
    && nativeBridge.includes('execute_approved_mcp_tool: NativeCommandContract<{ approvalId: string }, McpApprovalRecord>;')
    && nativeBridge.includes('list_mcp_approval_history: NativeCommandContract<{ serverId: string }, McpApprovalRecord[]>;')
    && nativeBridge.includes('scan_skills: NativeCommandContract<{ projectId: string | null }, string[]>;')
    && nativeBridge.includes('list_skills: NativeCommandContract<{ projectId: string | null }, SkillRecord[]>;')
    && nativeBridge.includes('set_skill_state: NativeCommandContract<{ skillId: string; trusted: boolean; enabled: boolean }, SkillRecord>;')
    && nativeBridge.includes('preview_skill_content: NativeCommandContract<{ skillId: string }, SkillContent>;')
    && nativeBridge.includes('read_skill_content: NativeCommandContract<{ skillId: string }, SkillContent>;')
    && nativeBridge.includes('remove_skill: NativeCommandContract<{ skillId: string }, void>;')
    && nativeBridge.includes('const core = await import("@tauri-apps/api/core");'),
    'Native bridge must bind command names, argument/result contracts and the lazy Tauri core loader in one typed map.');
  requireCheck(projectPermissionPanel.includes('import { loadNativeBridge } from "../lib/nativeBridge";')
    && projectPermissionPanel.includes('invoke("get_project_permissions", { projectId })')
    && projectPermissionPanel.includes('invoke("set_project_permissions", {')
    && !projectPermissionPanel.includes('import("@tauri-apps/api/core")')
    && secondaryPage.includes('import { loadNativeBridge } from "../lib/nativeBridge";')
    && secondaryPage.includes('invoke("install_signed_update", { expectedVersion: availableUpdate.version })')
    && !secondaryPage.includes('import { invoke } from "@tauri-apps/api/core";'),
    'Project permissions and signed-update installation must use the typed native bridge.');
  requireCheck(pluginsPanel.includes('import { invokeNative, loadNativeBridge } from "../lib/nativeBridge";')
    && pluginsPanel.includes('from "../lib/pluginTypes"')
    && pluginsPanel.includes('invokeNative("list_mcp_servers")')
    && pluginsPanel.includes('invokeNative("list_skills", { projectId: activeProjectId })')
    && pluginsPanel.includes('invokeNative("list_mcp_tools", { serverId')
    && pluginsPanel.includes('invokeNative("list_mcp_approval_history", { serverId')
    && pluginsPanel.includes('invokeNative("save_mcp_server", {')
    && pluginsPanel.includes('invokeNative("connect_mcp_server", { serverId: server.id })')
    && pluginsPanel.includes('invokeNative("disconnect_mcp_server", { serverId: server.id })')
    && pluginsPanel.includes('invokeNative("set_mcp_server_trust", { serverId: server.id, trusted })')
    && pluginsPanel.includes('invokeNative("set_mcp_server_enabled", { serverId: server.id, enabled })')
    && pluginsPanel.includes('invokeNative("remove_mcp_server", { serverId: server.id })')
    && pluginsPanel.includes('invokeNative("refresh_mcp_tools", { serverId: server.id })')
    && pluginsPanel.includes('invokeNative("prepare_mcp_tool_call", {')
    && pluginsPanel.includes('invokeNative("decide_mcp_tool_approval", { approvalId: pendingApproval.id, approved })')
    && pluginsPanel.includes('invokeNative("execute_approved_mcp_tool", { approvalId: pendingApproval.id })')
    && pluginsPanel.includes('invokeNative("scan_skills", { projectId: activeProjectId })')
    && pluginsPanel.includes('invokeNative("preview_skill_content", { skillId: skill.id })')
    && pluginsPanel.includes('invokeNative("set_skill_state", { skillId: skill.id, trusted, enabled })')
    && pluginsPanel.includes('invokeNative("remove_skill", { skillId: skill.id })')
    && pluginsPanel.includes('!(await loadNativeBridge()).isTauri()')
    && pluginsPanel.includes('if (!runtimeReady) {')
    && !pluginsPanel.includes('@tauri-apps/api/core')
    && !pluginsPanel.includes('invoke<'),
    'PluginsPanel must use typed MCP/Skills commands and retain native-only operation guards.');
  requireCheck(pluginTypes.includes('export interface McpServerRecord')
    && pluginTypes.includes('export interface McpToolRecord')
    && pluginTypes.includes('export interface McpApprovalRecord')
    && pluginTypes.includes('export interface SaveMcpServerInput')
    && pluginTypes.includes('export interface PrepareMcpToolCallInput')
    && pluginTypes.includes('export interface SkillRecord')
    && pluginTypes.includes('export interface SkillContent'),
    'MCP server/tool/approval and Skills records and inputs must live in a shared plugin DTO module.');
  requireCheck(terminalWorkspace.includes('import { invokeNative } from "../lib/nativeBridge";')
    && terminalWorkspace.includes('from "../lib/terminalTypes"')
    && terminalWorkspace.includes('invokeNative("write_terminal_input"')
    && terminalWorkspace.includes('invokeNative("resize_terminal_session"')
    && terminalWorkspace.includes('invokeNative("list_available_project_checks"')
    && terminalWorkspace.includes('invokeNative("create_terminal_session"')
    && terminalWorkspace.includes('invokeNative("inspect_project_git"')
    && terminalWorkspace.includes('invokeNative("prepare_project_check"')
    && terminalWorkspace.includes('invokeNative("run_prepared_project_check"')
    && !terminalWorkspace.includes('@tauri-apps/api/core'),
    'TerminalWorkspace must use typed native bridge commands and shared Terminal DTOs.');
  requireCheck(terminalTypes.includes('export interface CreateTerminalRequest')
    && terminalTypes.includes('export interface TerminalSessionInfo')
    && terminalTypes.includes('export interface DeveloperCommandResult')
    && terminalTypes.includes('export interface AvailableProjectCheck')
    && terminalTypes.includes('export interface ProjectCheckProposal')
    && terminalTypes.includes('export interface TerminalEvent'),
    'Terminal IPC request/response/event DTOs must be defined once in the shared terminal types module.');
  requireCheck(computerControl.includes('import { loadNativeBridge, type NativeCommandName, type NativeCommandResult, type NativeInvokeArgs } from "../lib/nativeBridge";')
    && computerControl.includes('from "../lib/computerTypes"')
    && computerControl.includes('type ComputerControlCommand = Extract<NativeCommandName,')
    && computerControl.includes('if (!bridge.isTauri()) throw new Error("This action is available only in the native Windows desktop app.")')
    && computerControl.includes('return bridge.invoke(command, ...args);')
    && computerControl.includes('const action: ComputerAction =')
    && computerControl.includes('invoke("computer_emergency_stop")')
    && computerControl.includes('invoke("computer_prepare_action", { action, expectedGeneration })')
    && computerControl.includes('invoke("computer_approve_action", { actionId: prepared.id })')
    && computerControl.includes('invoke("computer_discard_action", { actionId: prepared.id })')
    && computerControl.includes('controlEpochRef.current += 1')
    && computerControl.includes('statusRequestRef.current += 1')
    && computerControl.includes('preparedRef.current = null')
    && !computerControl.includes('@tauri-apps/api/core')
    && !computerControl.includes('invoke<'),
    'Computer Control must use command-scoped typed IPC while preserving its generation guards, one-time approval and emergency-stop invalidation.');
  requireCheck(agentTasksPage.includes('import { invokeNative } from "../lib/nativeBridge";')
    && agentTasksPage.includes('invokeNative("list_agent_tasks")')
    && agentTasksPage.includes('invokeNative("list_pending_tool_approvals")')
    && agentTasksPage.includes('invokeNative("load_agent_task", { taskId')
    && agentTasksPage.includes('invokeNative("create_agent_task", {')
    && agentTasksPage.includes('invokeNative("load_latest_agent_run", { taskId')
    && agentTasksPage.includes('invokeNative("update_agent_task_action", {')
    && agentTasksPage.includes('invokeNative("generate_agent_plan", {')
    && agentTasksPage.includes('invokeNative("start_agent_run", {')
    && agentTasksPage.includes('invokeNative("resume_agent_run", {')
    && agentTasksPage.includes('invokeNative("add_agent_step", {')
    && agentTasksPage.includes('invokeNative("update_agent_step_status", {')
    && agentTasksPage.includes('invokeNative("decide_tool_approval", {')
    && agentTasksPage.includes('invokeNative("execute_project_tool", {')
    && agentTasksPage.includes('import("@tauri-apps/api/event")')
    && agentTasksPage.includes('listen<AgentRunEvent>("xyloraq-agent-run"')
    && !agentTasksPage.includes('@tauri-apps/api/core')
    && !agentTasksPage.includes('invoke<'),
    'Agent Tasks must use mapped command contracts while preserving the dedicated run-event listener.');
  requireCheck(agentTypes.includes('export interface AgentRunStartResult')
    && agentTypes.includes('export interface AgentRunEvent')
    && agentTypes.includes('export interface AgentRunSnapshot')
    && agentTypes.includes('export interface AgentTaskDetail')
    && agentTypes.includes('export interface ToolApprovalRecord')
    && agentTypes.includes('export interface ToolExecutionResult'),
    'Agent Tasks IPC must reuse shared Rust-aligned records and the explicit run-start result type.');
  requireCheck(computerTypes.includes('export interface ComputerStatus')
    && computerTypes.includes('export interface ScreenCapture')
    && computerTypes.includes('export interface UiElementSummary')
    && computerTypes.includes('export interface UiTreeSnapshot')
    && computerTypes.includes('export interface PreparedComputerAction')
    && computerTypes.includes('export interface ComputerActionResult')
    && computerTypes.includes('export type ComputerAction =')
    && computerTypes.includes('export type ComputerActionKind = ComputerAction["kind"];')
    && computerTypes.includes('{ kind: "click"; x: number; y: number; button: string }')
    && computerTypes.includes('{ kind: "typeText"; text: string }')
    && computerTypes.includes('{ kind: "pressKey"; key: string }')
    && computerTypes.includes('{ kind: "scroll"; x: number; y: number; delta: number }'),
    'Computer Control DTOs and input variants must be explicitly typed in one shared module.');
  requireCheck(/role="tablist"[^>]*onKeyDown=\{handleExtensionTabKeyDown\}/.test(pluginsPanel)
    && pluginsPanel.includes('ArrowRight') && pluginsPanel.includes('ArrowLeft')
    && pluginsPanel.includes('Home') && pluginsPanel.includes('End')
    && pluginsPanel.includes('tabIndex={tab === "mcp" ? 0 : -1}')
    && pluginsPanel.includes('aria-controls="extension-panel-mcp"')
    && pluginsPanel.includes('role="tabpanel" aria-labelledby="extension-tab-mcp"'),
    'The Extensions tablist must expose arrow/Home/End navigation, roving focus and linked tab panels.');
  requireCheck(pluginsPanel.includes('className="extension-panel"')
    && styles.includes('.extension-panel { min-width: 0; display: flex; flex-direction: column; gap: 13px; animation: xyloraq-tab-enter var(--motion-fast) var(--ease-standard) both; }')
    && (styles.match(/@keyframes xyloraq-tab-enter/g) ?? []).length === 1
    && styles.includes('translateY(var(--motion-distance-sm))'),
    'MCP and Skills tab content must use one short, tokenized opacity/transform entry animation.');
  requireCheck(pluginsPanel.includes('const [serverLoadError, setServerLoadError] = useState<string | null>(null)')
    && pluginsPanel.includes('const [skillsLoadError, setSkillsLoadError] = useState<string | null>(null)')
    && pluginsPanel.includes('Promise.allSettled([refreshServers(), refreshSkills()])')
    && pluginsPanel.includes('description={serverLoadError}')
    && pluginsPanel.includes('description={skillsLoadError}')
    && pluginsPanel.includes('!initialLoading && !serverLoadError && !busy')
    && pluginsPanel.includes('!initialLoading && !skillsLoadError && !busy'),
    'MCP and Skills must keep separate load failures and gate each empty state on its own query.');
  requireCheck(pluginsPanel.includes('<small>Configured · {server.connected ? "Connected" : "Disconnected"}</small>')
    && pluginsPanel.includes('<small>{server.trusted ? "Trusted" : "Not trusted"} · Tools {server.enabled ? "enabled" : "disabled"}</small>')
    && pluginsPanel.includes('aria-hidden="true"')
    && pluginsPanel.includes('<span className="status-chip pending">Pending</span>')
    && pluginsPanel.includes('{entry.status}'),
    'MCP configured, connected, trusted, tools-enabled and per-call approval states must remain explicitly distinct.');
  requireCheck(pageHeading.includes('className={`page-heading ${className}`.trim()}')
    && pageHeading.includes('<h1>{title}</h1>')
    && pageHeading.includes('page-heading-context')
    && pageStateNotice.includes('role={kind === "error" ? "alert" : "status"}')
    && pageStateNotice.includes('aria-live={kind === "error" ? "assertive" : "polite"}')
    && styles.includes('.page-heading {')
    && styles.includes('.page-state-notice {')
    && styles.includes('var(--dialog-width-search)')
    && styles.includes('var(--dialog-width-wide)')
    && styles.includes('var(--dialog-width-approval)'),
    'Shared page headings, accessible loading/error states and dialog sizing tokens must remain available.');
  requireCheck(app.includes('id: "focus-provider-setup"')
    && app.includes('id: "open-mcp-server-form"')
    && app.includes('id: "scan-skills"')
    && app.includes('id: "start-terminal-session"')
    && app.includes('id: "capture-desktop"')
    && app.includes('id: "stop-computer"')
    && secondaryPage.includes('focusSetupRequested={focusProviderSetupRequested}')
    && secondaryPage.includes('openServerFormRequested={openMcpServerRequested}')
    && secondaryPage.includes('context={page === "library" || page === "plugins" ? activeProjectName : null}')
    && agentTasksPage.includes('context={activeProjectName}')
    && terminalWorkspace.includes('contextLabel="WORKSPACE"')
    && secondaryPage.includes('scanSkillsRequested={scanSkillsRequested}')
    && pluginsPanel.includes('scanSkillsRequested: boolean;')
    && app.includes('startSessionRequested={startTerminalRequested}')
    && terminalWorkspace.includes('startSessionRequested: boolean;')
    && app.includes('captureRequested={captureComputerRequested}')
    && computerControl.includes('captureRequested: boolean;'),
    'Page-scoped command palette actions must route through existing Accounts, Plugins, Terminal and Computer Control handlers.');
  requireCheck(agentTasksPage.includes('loadError && (')
    && agentTasksPage.includes('retryLabel="Retry refresh"')
    && pluginsPanel.includes('initialLoading || (busy && !servers.length)')
    && pluginsPanel.includes('onRetry={() => void refreshAll()}')
    && computerControl.includes('statusLoading && !status')
    && computerControl.includes('onRetry={() => void refreshStatus()}')
    && secondaryPage.includes('workspaceLoadError ?? "Restoring local project records')
    && app.includes('setWorkspaceLoadError(errorText(error))'),
    'Native data pages must distinguish loading, unavailable and failed loads, with safe retry paths.');
  requireCheck(terminalWorkspace.includes('startSessionRequestConsumedRef.current = true')
    && computerControl.includes('captureRequestConsumedRef.current = true')
    && app.includes('await invoke("computer_emergency_stop")')
    && app.includes('window.dispatchEvent(new Event("xyloraq-computer-stop"))'),
    'Terminal and capture requests must be one-shot; Emergency Stop must use the native stop command and notify the existing control panel.');
  requireCheck(hasReadableThemeTokens(styles),
    'Light and dark primary, muted, faint and accent-strong text tokens must achieve at least 4.5:1 against all six configured application surfaces.');
  requireCheck(styles.includes('var(--focus-ring)') && styles.includes(':focus-visible'),
    'Shared controls must retain the semantic keyboard focus ring.');
  requireCheck(styles.includes('.version-pill') && styles.includes('font: 600 var(--type-metadata) var(--font-family-sans);')
    && styles.includes('.eyebrow, .page-eyebrow, .eyebrow-label { display: inline-block; color: var(--text); font-size: var(--type-metadata);')
    && styles.includes('.computer-approval-preview') && styles.includes('font: 500 var(--type-metadata)/1.55 var(--font-family-sans);'),
    'Visible version, eyebrow and Computer Control approval text must use the shared readable metadata type token.');
  requireCheck(styles.includes('.eyebrow, .page-eyebrow, .eyebrow-label { display: inline-block; color: var(--text);')
    && styles.includes('.local-tag { padding: 3px 5px; border-radius: 4px; color: var(--accent-strong); background: var(--accent-soft);'),
    'Small visible eyebrow and local-status labels must use theme-aware high-contrast text tokens.');
  requireCheck(styles.includes('.computer-approval-top button { display: inline-flex; min-width: 24px; min-height: 24px;')
    && styles.includes('align-items: center; justify-content: center;')
    && computerControl.includes('aria-label="Discard prepared action"'),
    'The Computer Control discard action must retain an accessible name and a 24-by-24-pixel minimum hit target.');
  requireCheck(computerControl.includes('className="computer-control-state" role="status" aria-live="polite" aria-atomic="true"')
    && computerControl.includes('className="computer-approval-card" role="region" aria-labelledby="computer-approval-heading"')
    && computerControl.includes('id="computer-approval-heading" role="status" aria-live="polite" aria-atomic="true"')
    && computerControl.includes('className="computer-result" role="status" aria-live="polite" aria-atomic="true"')
    && computerControl.includes('aria-hidden="true"'),
    'Computer Control state changes, prepared approval and dispatched result must be announced while decorative dots/icons stay hidden.');
  requireCheck(styles.includes('--focus-border: var(--accent-strong);')
    && styles.includes('--focus-shadow: 0 0 0 3px color-mix(in srgb, var(--accent-strong) 10%, transparent);')
    && styles.includes('border-color: var(--focus-border)')
    && styles.includes('box-shadow: var(--focus-shadow)')
    && styles.includes('.provider-field > input:focus, .provider-field > select:focus { border-color: var(--focus-border); box-shadow: var(--focus-shadow); }'),
    'Form focus states must use shared theme-aware border and shadow tokens.');
  requireCheck(styles.includes('--focus-border: Highlight;') && styles.includes('--focus-shadow: none;'),
    'Windows forced-colors must replace decorative focus shadows with system-color focus borders.');
  const explicitDarkThemeStart = styles.indexOf(":root[data-theme=");
  const explicitDarkThemeOpen = styles.indexOf("{", explicitDarkThemeStart);
  const explicitDarkThemeEnd = styles.indexOf("}", explicitDarkThemeOpen);
  const explicitDarkComposerPalette = explicitDarkThemeStart >= 0 && explicitDarkThemeOpen >= 0 && explicitDarkThemeEnd > explicitDarkThemeOpen
    ? styles.slice(explicitDarkThemeOpen + 1, explicitDarkThemeEnd)
    : "";
  const systemDarkComposerPalette = readMediaQueryBlock(styles, "@media (prefers-color-scheme: dark)");
  const forcedComposerPalette = readMediaQueryBlock(styles, "@media (forced-colors: active)");
  requireCheck(styles.includes('--elevation-composer: 0 7px 25px rgba(36, 50, 78, .075), 0 1px 2px rgba(36, 50, 78, .035);')
    && explicitDarkComposerPalette.includes('--elevation-composer: 0 7px 25px rgba(0, 0, 0, .24), 0 1px 2px rgba(0, 0, 0, .16);')
    && systemDarkComposerPalette.includes('--elevation-composer: 0 7px 25px rgba(0, 0, 0, .24), 0 1px 2px rgba(0, 0, 0, .16);')
    && forcedComposerPalette.includes('--elevation-composer: none;')
    && styles.includes('box-shadow: var(--elevation-composer);')
    && styles.includes('.composer:focus-within { border-color: var(--focus-border); box-shadow: var(--focus-shadow); }')
    && styles.includes('.composer textarea::placeholder { color: var(--color-text-tertiary); }'),
    'The Chat composer must use theme-specific elevation, semantic focus/placeholder colors, and no decorative shadow in forced-colors mode.');
  const accentIconSelectors = [
    '.context-icon',
    '.starter-card-icon',
    '.model-symbol',
    '.option-icon, .mode-option-icon',
    '.popover-empty svg',
    '.empty-page-icon',
    '.plugin-intro-icon',
    '.feature-list-icon',
    '.skills-location-card > svg',
    '.skill-card-icon',
  ];
  requireCheck(accentIconSelectors.every((selector) => {
    const start = styles.indexOf(`${selector} {`);
    const open = start >= 0 ? styles.indexOf('{', start) : -1;
    const end = open >= 0 ? styles.indexOf('}', open) : -1;
    return end > open && styles.slice(open + 1, end).includes('color: var(--accent-strong);');
  }), 'Decorative icons across Chat, Projects, Plugins and Skills must use the shared semantic accent token.');
  requireCheck(styles.includes('.status-dot.active { background: var(--status-success);')
    && styles.includes('.extension-state-dot.enabled { background: var(--status-success);')
    && styles.includes('.extension-state-dot.trusted { background: var(--status-warning);')
    && styles.includes('.computer-state-dot.active { background: var(--status-success);')
    && styles.includes('.developer-approval-icon')
    && styles.includes('color: var(--status-warning-foreground);'),
    'Status indicators and approval warnings must use semantic theme tokens.');
  requireCheck(styles.includes('.welcome-copy h1, .secondary-page-heading h1, .terminal-page-header h1 {')
    && styles.includes('font-family: var(--font-family-sans);')
    && styles.includes('font-size: var(--type-page-title);')
    && styles.includes('.secondary-page-heading h1, .terminal-page-header h1 { margin-top: 8px; }')
    && styles.includes('.terminal-page-header h1 { margin: 8px 0; }')
    && styles.includes('.secondary-page-heading p, .terminal-page-header p { max-width: 650px;')
    && styles.includes('font-size: var(--type-label);')
    && styles.includes('line-height: 1.7;')
    && terminalWorkspace.includes('<span className="page-eyebrow">')
    && computerControl.includes('className="eyebrow-label"')
    && agentTasksPage.includes('className="eyebrow"'),
    'Terminal, Computer Control, Tasks and Secondary pages must use one shared title/description scale and eyebrow styles.');
  requireCheck(styles.includes('@media (forced-colors: active)'),
    'The shared UI styles must retain Windows forced-colors support.');
  requireCheck(chatWorkspace.includes('className="send-button stop-send-button"')
    && chatWorkspace.includes('aria-label="Stop response"')
    && styles.includes('.send-button.stop-send-button { background: var(--action-stop-bg); color: var(--action-stop-text);')
    && styles.includes('transition: none;')
    && styles.includes('.send-button.stop-send-button:hover:not(:disabled) { background: var(--action-stop-hover); transform: none; }'),
    'Emergency Stop must remain immediate and must not inherit animated send-button hover movement.');
  requireCheck(chatWorkspace.includes('const distanceFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight;')
    && chatWorkspace.includes('const isAwayFromLatest = distanceFromBottom > 64;')
    && chatWorkspace.includes('shouldAutoScrollRef.current = !isAwayFromLatest;')
    && chatWorkspace.includes('if (!shouldAutoScrollRef.current)')
    && chatWorkspace.includes('className="chat-jump-to-latest"')
    && chatWorkspace.includes('function scrollToLatest()')
    && chatWorkspace.includes('onClick={scrollToLatest}')
    && styles.includes('.chat-jump-to-latest:focus-visible')
    && styles.includes('.chat-jump-to-latest:hover'),
    'Chat streaming must preserve reader position outside the 64 px bottom threshold and expose an accessible Jump to latest action.');
  const normalizedChatApp = app.replace(/\s+/g, " ");
  requireCheck(chatWorkspace.includes('async function copyMessage(content: string)')
    && chatWorkspace.includes('navigator.clipboard.writeText(content)')
    && chatWorkspace.includes('aria-label="Copy message"')
    && chatWorkspace.includes('onRetry(message, previousMessage)')
    && chatWorkspace.includes('aria-label="Retry response"')
    && app.includes('model: message.model ?? undefined')
    && app.includes('retryContext?: { assistantMessageId: string; userMessageId: string }')
    && app.includes('retryAssistantIndex !== messages.length - 1')
    && app.includes('retryAssistantIndex !== retryUserIndex + 1')
    && normalizedChatApp.includes('await invoke<void>("update_message", { messageId: assistantId, content: "", status: "streaming", errorMessage: null, });')
    && app.includes('if (!retryUser) history.push({ role: "user", content });')
    && styles.includes('.message-action-button:focus-visible'),
    'Chat must preserve model identity and provide accessible Copy plus safe same-record Retry actions.');
  requireCheck(chatWorkspace.includes('libraryItemCount: number;')
    && chatWorkspace.includes('onImportLibraryFiles: () => Promise<void>;')
    && chatWorkspace.includes('async function importLibraryReferences()')
    && chatWorkspace.includes('aria-label="Add local files to Library"')
    && chatWorkspace.includes('aria-busy={libraryImportBusy}')
    && chatWorkspace.includes('Not attached to this message')
    && app.includes('libraryItemCount={attachments.length}')
    && app.includes('onImportLibraryFiles={importLibraryFiles}')
    && app.includes('projectId: activeProjectId')
    && styles.includes('.composer-library-status')
    && styles.includes('.composer-icon-button:disabled'),
    'Chat Library import must stay in the composer, use the active project and disclose that references are not attached to the prompt.');
  const hardCodedMotionTimings = styles.match(/(?:transition(?:-duration)?|animation(?:-duration)?)\s*:[^;}]*\b\d+(?:\.\d+)?m?s\b/g) ?? [];
  requireCheck(hardCodedMotionTimings.every((timing) => timing.includes('0.01ms')),
    'Motion durations must use shared tokens; only the explicit reduced-motion near-zero override may use a literal duration.');
  requireCheck(styles.includes('--motion-fast: 120ms;')
    && styles.includes('--motion-normal: 160ms;')
    && styles.includes('--motion-slow: 220ms;')
    && styles.includes('--motion-distance-sm: 5px;')
    && styles.includes('--motion-distance-md: 8px;')
    && styles.includes('--motion-status-spin: 900ms;')
    && styles.includes('--ease-standard: cubic-bezier(.2, 0, 0, 1);')
    && styles.includes('transition: background var(--motion-fast) var(--ease-standard), color var(--motion-fast) var(--ease-standard);')
    && styles.includes('transition: border-color var(--motion-normal) var(--ease-standard), transform var(--motion-normal) var(--ease-standard), background var(--motion-normal) var(--ease-standard);')
    && styles.includes('transition: border-color var(--motion-fast) var(--ease-standard), transform var(--motion-fast) var(--ease-standard), box-shadow var(--motion-fast) var(--ease-standard);')
    && styles.includes('transition: transform var(--motion-slow) var(--ease-standard);')
    && styles.includes('transform-origin: left center;')
    && styles.includes('animation: pop-in var(--motion-fast) var(--ease-standard);')
    && styles.includes('animation: toast-in var(--motion-normal) var(--ease-standard);')
    && styles.includes('translateY(var(--motion-distance-sm))')
    && styles.includes('translateY(var(--motion-distance-md))'),
    'Interactive navigation, cards, composer, task progress, dialogs and toast must use shared motion duration/easing/distance tokens.');
  requireCheck(agentTasksPage.includes('style={{ transform: `scaleX(${progress / 100})` }}')
    && styles.includes('width: 100%; height: 100%;')
    && styles.includes('transition: transform var(--motion-slow) var(--ease-standard);'),
    'Task progress must animate a composited transform instead of changing layout width.');
  requireCheck(styles.includes('.message-streaming-label svg, .spin, .spinning { animation: xyloraq-spin var(--motion-status-spin) linear infinite; }')
    && (styles.match(/@keyframes xyloraq-spin/g) ?? []).length === 1
    && !styles.includes('animation: computer-spin')
    && !styles.includes('animation: extension-spin'),
    'Streaming, extension and Computer Control status spinners must share one tokenized keyframe and duration.');
  requireCheck(styles.includes('.new-chat-button:active:not(:disabled) { transform: scale(.985); }')
    && styles.includes('.sidebar-nav-item:active, .sidebar-project:active { transform: scale(.985); }')
    && styles.includes('transition: background var(--motion-fast) var(--ease-standard), border-color var(--motion-fast) var(--ease-standard), transform var(--motion-fast) var(--ease-standard);')
    && styles.includes('transition: background var(--motion-fast) var(--ease-standard), color var(--motion-fast) var(--ease-standard), transform var(--motion-fast) var(--ease-standard);'),
    'Sidebar navigation and New chat controls must provide subtle tokenized pressed feedback.');
  requireCheck(styles.includes('@media (prefers-reduced-motion: reduce)')
    && styles.includes(':root[data-motion-preference="reduced"]')
    && styles.includes(':root:not([data-motion-preference="full"])')
    && styles.includes('animation: none !important;')
    && styles.includes('transition-duration: 0.01ms !important;'),
    'Follow system and explicit Reduced must suppress motion; explicit Full must be the only OS reduced-motion opt-out.');
  requireCheck(styles.includes('.main-page-layer > * {')
    && styles.includes('animation: xyloraq-page-enter var(--motion-normal) var(--ease-standard) both;')
    && (styles.match(/@keyframes xyloraq-page-enter/g) ?? []).length === 1
    && styles.includes('translateY(var(--motion-distance-sm))'),
    'Page navigation must use one short, tokenized transform/opacity entry animation.');
  requireCheck(terminalWorkspace.includes('className="developer-approval-card"')
    && terminalWorkspace.includes('className="developer-approval-copy"')
    && agentTasksPage.includes('className="task-approval-card"')
    && computerControl.includes('className="computer-approval-card"')
    && pluginsPanel.includes('className="mcp-approval-card"')
    && styles.includes('animation: xyloraq-backdrop-enter var(--motion-fast) var(--ease-standard) both;')
    && styles.includes('animation: pop-in var(--motion-fast) var(--ease-standard) both;')
    && (styles.match(/@keyframes xyloraq-backdrop-enter/g) ?? []).length === 1,
    'Developer, Agent Tasks, MCP and Computer Control approval surfaces must use a short shared-token entry motion.');
  requireCheck(/<SecondaryPage\\s+key=\\{activePage\\}\\s+page=\\{activePage\\}/.test(app),
    'Secondary pages must remount by route key so the page-entry animation plays when moving between secondary routes.');
  requireCheck(styles.includes('input:not([type="checkbox"]):not([type="radio"]):disabled')
    && styles.includes('textarea:disabled') && styles.includes('select:disabled'),
    'Editable disabled form controls must use shared disabled-state styling without replacing native checkbox/radio rendering.');
  const planMode = chatWorkspace.match(/\{[^{}]*name:\s*"Plan"[^{}]*\}/)?.[0] ?? "";
  const agentMode = chatWorkspace.match(/\{[^{}]*name:\s*"Agent"[^{}]*\}/)?.[0] ?? "";
  requireCheck(planMode.includes('actionPage: "tasks"'),
    'The Plan Work mode must navigate to the implemented Tasks planner.');
  requireCheck(agentMode.includes('actionPage: "tasks"'),
    'The Agent Work mode must navigate to the bounded Agent Tasks runtime.');
  requireCheck(!/Task planning runtime is not implemented yet|Agent execution is not implemented yet/i.test(chatWorkspace),
    'Chat Work mode copy must not describe the implemented Tasks features as unavailable.');
  return errors;
}

if (process.argv.includes('--self-test')) {
  const fixture = {
    version: '1.0.0',
    paletteSearch: `export function normalizePaletteText(value) { return value.normalize("NFD").replace(/[đĐ]/g, "d").replace(/[\\u0300-\\u036f]/g, "").toLowerCase().trim(); }
export function scorePaletteMatch(query, values) { const token = query; const field = values[0] ?? ""; if (field === token) return 100; if (field.startsWith(token)) return 88; if (token.length >= 3) return 20; return 0; }
export function rankPaletteItems(items, getSearchFields, query) { const normalizedQuery = normalizePaletteText(query); if (!normalizedQuery) return items; return items.map((item, index) => ({ item, index, score: scorePaletteMatch(normalizedQuery, getSearchFields(item)) })).filter((entry) => entry.score > 0).sort((left, right) => right.score - left.score || left.index - right.index).map((entry) => entry.item); }`,
    computerControl: '<div className="eyebrow-label">WINDOWS DESKTOP · USER-OPERATED</div><div className="computer-control-state" role="status" aria-live="polite" aria-atomic="true"><span className="computer-state-dot" aria-hidden="true"></span>Control disabled</div><div className="computer-approval-card" role="region" aria-labelledby="computer-approval-heading"><span id="computer-approval-heading" role="status" aria-live="polite" aria-atomic="true">One-time approval</span></div><div className="computer-result" role="status" aria-live="polite" aria-atomic="true">Input dispatched</div><button type="button" aria-label="Discard prepared action"><XCircle /></button>',
    agentTasksPage: 'const createTaskRequested = true; onCreateTaskRequestHandled(); taskProjectSelectRef.current?.focus(); <select ref={taskProjectSelectRef}></select><button className="icon-action-button" aria-label="Mark step complete"><Check /></button><button className="icon-action-button" aria-label="Skip step"><X /></button><button className="secondary-button danger-outline">Cancel</button><div className="task-toolbar-actions"></div><span className="eyebrow">AGENT RUNTIME</span><div className="inline-loading-status" role="status" aria-live="polite" aria-atomic="true">Loading saved tasks…</div><div>Refreshing saved tasks…</div><div className="agent-task-list" aria-busy={loading}></div><div className="task-recovery-warning" role="alert">Uncertain action outcome</div><div className="task-recovery-warning" role="alert">Manual recovery required</div><h2>Plan and execution timeline</h2> tool.stepId === step.id <div className="task-step-activity-list" role="group"><div className="task-step-activity"></div></div><div className="task-unassigned-executions" role="group"></div><article className="task-journal-row"><span className={`journal-status journal-${tool.status}`} aria-hidden="true"></span><small><span className={`journal-status-label journal-label-${tool.status}`}>Awaiting approval</span></small><small className={`task-journal-message journal-label-${tool.status}`}>{tool.errorMessage}</small></article>{selectedTask.toolExecutions.some((tool) => tool.status === "unknown") && (<div>Uncertain action outcome</div>)}{selectedTask.task.status === "interrupted" && !selectedTask.toolExecutions.some((tool) => tool.status === "unknown") && <div className="task-recovery-warning" role="alert">Manual recovery required</div>}The Agent run stopped when Xyloraq closed.: loading ? null : (',
    app: `import { normalizePaletteText, rankPaletteItems } from "./lib/paletteSearch.mjs";\nconst pageLabels = { accounts: "Accounts" };\n<TitleBar versionLabel={runtimeInfo?.appVersion ?? "1.0.0"} />\n<SecondaryPage key={activePage} page={activePage} appVersion={runtimeInfo?.appVersion ?? "1.0.0"} openProjectCreateRequested={openProjectCreateRequested} onProjectCreateRequestHandled={acknowledgeProjectCreateRequest} />\n<AgentTasksPage createTaskRequested={createTaskRequested} onCreateTaskRequestHandled={acknowledgeTaskCreateRequest} />\nonNotify={() => showToast("Notifications are not available in this release.")}\nconst THEME_PREFERENCE_STORAGE_KEY = "xyloraq.theme-preference";\nconst SIDEBAR_COLLAPSED_STORAGE_KEY = "xyloraq.sidebar-collapsed";\nconst SIDEBAR_WIDTH_STORAGE_KEY = "xyloraq.sidebar-width";\nfunction readSidebarWidth(): number | null { const stored = window.localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY); if (stored === null || stored.trim() === "") return null; const width = Number(stored); return Number.isSafeInteger(width) && width >= 224 && width <= 360 ? width : null; }\nfunction getSidebarWidthBounds(viewportWidth: number) { return viewportWidth <= 1050 ? { min: 224, max: 256 } : { min: 224, max: 360 }; }\nuseState<number | null>(readSidebarWidth);\nfunction persistSidebarPreferredWidth() { const width = sidebarPreferredWidthRef.current; if (width === null) return; window.localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(width)); }\npersistSidebarPreferredWidth();\nrole="separator" aria-valuemin={sidebarCanResize ? sidebarWidthBounds.min : sidebarWidth} aria-valuemax={sidebarCanResize ? sidebarWidthBounds.max : sidebarWidth} aria-valuenow={sidebarWidth} aria-keyshortcuts="ArrowLeft ArrowRight Shift+ArrowLeft Shift+ArrowRight Home End";\nevent.currentTarget.setPointerCapture(event.pointerId);\nevent.key === "ArrowLeft"; event.key === "ArrowRight";\nfunction readMotionPreference(): MotionPreference { try { const stored = window.localStorage.getItem(MOTION_PREFERENCE_STORAGE_KEY); return stored === "system" || stored === "reduced" || stored === "full" ? stored : "system"; } catch { return "system"; } }
const motionPreference = useState<MotionPreference>(readMotionPreference);
document.documentElement.dataset.motionPreference = motionPreference;
window.localStorage.setItem(MOTION_PREFERENCE_STORAGE_KEY, motionPreference);
function readThemePreference(): ThemePreference { try { const stored = window.localStorage.getItem(THEME_PREFERENCE_STORAGE_KEY); return stored === "system" || stored === "light" || stored === "dark" ? stored : "light"; } catch { return "light"; } }\nfunction readSidebarCollapsed(): boolean { try { return window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === "true"; } catch { return false; } }\nuseState<boolean>(readSidebarCollapsed); useState<ThemePreference>(readThemePreference);\nwindow.localStorage.setItem(THEME_PREFERENCE_STORAGE_KEY, themePreference);\nwindow.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, String(sidebarCollapsed));
function readLastWorkspaceIdentifier(storageKey: string): string | null { try { const stored = window.localStorage.getItem(storageKey); return stored?.trim() ? stored : null; } catch { return null; } }
const preferredConversationId = readLastWorkspaceIdentifier(LAST_CONVERSATION_STORAGE_KEY);
const preferredProjectId = readLastWorkspaceIdentifier(LAST_PROJECT_STORAGE_KEY);
const savedConversation = preferredConversationId ? conversationList.find((conversation) => conversation.id === preferredConversationId) : undefined;
const savedProjectConversation = !savedConversation && preferredProjectId ? conversationList.find((conversation) => conversation.projectId === preferredProjectId) : undefined;
const initialConversation = savedConversation ?? savedProjectConversation ?? conversationList[0];
const savedProject = preferredProjectId ? projectList.find((project) => project.id === preferredProjectId) : undefined;
if (!active) return;
        setWorkspaceRestoreComplete(true);
if (!workspaceRestoreComplete) return;
window.localStorage.setItem(LAST_PROJECT_STORAGE_KEY, activeProjectId);
window.localStorage.setItem(LAST_CONVERSATION_STORAGE_KEY, activeConversationId);\nconst activeDialog: HTMLElement = dialog;\nactiveDialog.querySelectorAll;\nactiveDialog.addEventListener("keydown", keepFocusInside); if (event.isComposing || event.keyCode === 229) return;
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
const searchActions = [{id: "new-conversation"}, {id: "toggle-sidebar"}, ...(activeRequestId ? [{id: "stop-response"}] : []), ...(activeProjectId ? [{id: "open-project-terminal"}, {id: "return-personal-workspace"}] : []), ...(activePage === "projects" ? [{id: "create-project"}] : []), ...(activePage === "tasks" ? [{id: "create-task"}] : []), {id: "import-library-files"}, {id: "theme-light"}, {id: "theme-dark"}, {id: "theme-system"}];
const filteredSearchActions = normalizedSearchQuery ? rankPaletteItems(searchActions, (action) => [action.label, action.detail, action.keywords], normalizedSearchQuery).slice(0, 9) : [];
const searchResultCount = filteredSearchActions.length + filteredSearchPages.length + filteredSearchProjects.length + filteredSearchConversations.length;
const searchResultAnnouncement = normalizedSearchQuery ? (searchResultCount === 0 ? "No results for " + searchQuery + "." : searchResultCount + (searchResultCount === 1 ? " result for " : " results for ") + searchQuery + ".") : "Search ready. " + filteredSearchPages.length + " pages available. Type to search projects, conversations and actions.";
<div className="search-result-announcement" role="status" aria-live="polite" aria-atomic="true">{searchResultAnnouncement}</div>
function runSearchAction(actionId) { if (actionId === "new-conversation") void startNewChat().catch((error) => showToast(errorText(error))); else if (actionId === "toggle-sidebar") setSidebarCollapsed((current) => !current); else if (actionId === "stop-response") void stopMessage(); else if (actionId === "open-project-terminal" && activeProjectId) void openProject(activeProjectId).then(() => setActivePage("terminal")); else if (actionId === "return-personal-workspace") returnToPersonalWorkspace(); else if (actionId === "create-project") { setActivePage("projects"); setOpenProjectCreateRequested(true); } else if (actionId === "create-task") { setActivePage("tasks"); setCreateTaskRequested(true); } else if (actionId === "import-library-files") { navigate("library"); void importLibraryFiles().catch((error) => showToast(errorText(error))); } else if (actionId === "theme-light") setThemePreference("light"); else if (actionId === "theme-dark") setThemePreference("dark"); else if (actionId === "theme-system") setThemePreference("system"); }
<button data-search-result="true" onClick={() => runSearchAction(action.id)} />
function mapPersistedMessages(data) { return data.messages.map((message) => ({ model: message.model ?? undefined })); }
const sendMessage = useCallback(async (content, modelKey, retryContext?: { assistantMessageId: string; userMessageId: string }) => {});
if (retryAssistantIndex !== messages.length - 1 || retryAssistantIndex !== retryUserIndex + 1) return;
await invoke<void>("update_message", { messageId: assistantId, content: "", status: "streaming", errorMessage: null, });
if (!retryUser) history.push({ role: "user", content });
setMessages((current) => current.map((message) => message.id === assistantId ? assistantMessage : message));
const imported = await invoke("import_library_files", { projectId: activeProjectId });
<ChatWorkspace libraryItemCount={attachments.length} onImportLibraryFiles={importLibraryFiles} />;`,
    terminalWorkspace: `const TERMINAL_PANEL_HEIGHT_STORAGE_KEY = "xyloraq.terminal-panel-height"; const MIN_TERMINAL_PANEL_HEIGHT = 320; const MAX_TERMINAL_PANEL_HEIGHT = 640; function readTerminalPanelHeight(): number | null { const stored = window.localStorage.getItem(TERMINAL_PANEL_HEIGHT_STORAGE_KEY); if (stored === null || stored.trim() === "") return null; const height = Number(stored); return Number.isSafeInteger(height) && height >= MIN_TERMINAL_PANEL_HEIGHT && height <= MAX_TERMINAL_PANEL_HEIGHT ? height : null; } function persistTerminalPanelHeight() { window.localStorage.setItem(TERMINAL_PANEL_HEIGHT_STORAGE_KEY, String(height)); } <div id="terminal-session-panel" className="terminal-card"></div><div className="terminal-resize-handle" role="separator" aria-orientation="horizontal" aria-keyshortcuts="ArrowUp ArrowDown Shift+ArrowUp Shift+ArrowDown Home End"></div> if (event.key === "ArrowUp") nextHeight -= 16; else if (event.key === "ArrowDown") nextHeight += 16; onDoubleClick={resetTerminalPanelHeight}; const displayedProjectId = session?.projectId ?? selectedProjectId; const selectedProjectName = projects.find((project) => project.id === displayedProjectId)?.name; const sessionStatusLabel = session?.status ?? "Idle"; <span className="terminal-card-project">{selectedProjectName}</span><span className="terminal-session-state">{sessionStatusLabel}</span><span className="terminal-session-indicator" aria-hidden="true" />;\\nconst activeDialog: HTMLDivElement = dialog;\nactiveDialog.querySelectorAll;\nactiveDialog.addEventListener("keydown", keepApprovalFocusInside);\\n<button aria-label="Refresh project checks"><RefreshCw /></button>\\n<button className="danger-button">Approve and run</button><div className="terminal-toolbar"></div><span className="page-eyebrow">DEVELOPER ENVIRONMENT</span><section className="developer-tool-card" aria-busy={checksBusy}><div className="developer-empty" role="status" aria-live="polite" aria-atomic="true">Inspecting project...</div><div className="developer-empty" role="status" aria-live="polite" aria-atomic="true">No supported test/build script was detected for this project.</div></section>`, 
    secondaryPage: `const openProjectCreateRequested = true; onProjectCreateRequestHandled(); projectNameInputRef.current?.focus(); <input ref={projectNameInputRef} /> accounts: { title: "Accounts", description: "Connect AI provider accounts, manage credentials and refresh the models available to each account." }
<div className="section-toolbar"></div>
<strong>Motion</strong><small>Full motion overrides the Windows reduced-motion preference.</small>
<select aria-label="Motion preference" value={motionPreference}><option value="system">Follow system</option><option value="reduced">Reduced</option><option value="full">Full</option></select>
<div className="project-card-title"><h3 title={project.name}>{project.name}</h3><span className="local-tag">LOCAL</span></div>`,
    titleBar: '<button aria-expanded={!sidebarCollapsed} aria-controls="main-sidebar" aria-label="Expand sidebar"><PanelLeftOpen /></button><button aria-label="Notifications"><Bell /></button><button className="titlebar-icon-button" aria-label="Search" title="Search (Ctrl+K / ⌘K)"><Search /></button>',
    sidebar: '<aside id="main-sidebar" style={{ "--sidebar-width": `${width}px` } as CSSProperties}><button aria-current={activePage === page ? "page" : undefined} aria-pressed={activeProjectId === project.id} aria-pressed={activeConversationId === conversation.id}>Accounts</button></aside>',
    chatWorkspace: `const distanceFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight; const isAwayFromLatest = distanceFromBottom > 64; shouldAutoScrollRef.current = !isAwayFromLatest; if (!shouldAutoScrollRef.current) return; function scrollToLatest() { container.scrollTo({ top: container.scrollHeight, behavior: "auto" }); } <button className="chat-jump-to-latest" onClick={scrollToLatest}>Jump to latest</button> Connect an account in Accounts.
      { name: "Plan", description: "Create a task and plan", available: false, actionPage: "tasks" },
      { name: "Agent", description: "Run a bounded task", available: false, actionPage: "tasks" },
      async function copyMessage(content: string) { await navigator.clipboard.writeText(content); }
      <button aria-label="Copy message" onClick={() => void copyMessage(message.content)}>Copy</button>
      <button aria-label="Retry response" onClick={() => onRetry(message, previousMessage)}>Retry</button>
      libraryItemCount: number; onImportLibraryFiles: () => Promise<void>;
      const libraryImportBusy = false; async function importLibraryReferences() { await onImportLibraryFiles(); }
      <button aria-label="Add local files to Library" aria-busy={libraryImportBusy} onClick={() => void importLibraryReferences()} />
      <div className="composer-library-status" role="status" aria-live="polite" aria-atomic="true">Library · {libraryItemCount.toLocaleString()} local references · Not attached to this message</div>
      <button className="send-button stop-send-button" aria-label="Stop response" />`,
    pluginsPanel: `<div role="tablist" onKeyDown={handleExtensionTabKeyDown}><button role="tab" tabIndex={tab === "mcp" ? 0 : -1} aria-controls="extension-panel-mcp" /></div>
      const tabs = ["mcp", "skills"]; ["ArrowRight", "ArrowLeft", "Home", "End"]
      <div id="extension-panel-mcp" role="tabpanel" aria-labelledby="extension-tab-mcp" />
      <small>Configured · {server.connected ? "Connected" : "Disconnected"}</small>
      <small>{server.trusted ? "Trusted" : "Not trusted"} · Tools {server.enabled ? "enabled" : "disabled"}</small>
      <span className="extension-state-dot" aria-hidden="true" />
      <span className="status-chip pending">Pending</span>{entry.status}<div className="extension-panel-heading"></div><div className="extension-subsection-heading"></div>`,
    providerHubPanel: "",
    styles: ':root { --app-bg: #f3f5f9; --surface: #ffffff; --surface-soft: #f8f9fc; --surface-hover: #f1f3f8; --surface-active: #eaf0fb; --sidebar-bg: #fbfcfe; --text: #202735; --text-strong: #151c29; --text-muted: #596679; --text-faint: #5f6d80; --accent-strong: #3568d0; --elevation-composer: 0 7px 25px rgba(36, 50, 78, .075), 0 1px 2px rgba(36, 50, 78, .035); --focus-border: var(--accent-strong); --focus-shadow: 0 0 0 3px color-mix(in srgb, var(--accent-strong) 10%, transparent); --motion-fast: 120ms; --motion-normal: 160ms; --motion-slow: 220ms; --motion-distance-sm: 5px; --motion-distance-md: 8px; --motion-status-spin: 900ms; --ease-standard: cubic-bezier(.2, 0, 0, 1); }\\n:root[data-theme="dark"] { --app-bg: #111720; --surface: #19222e; --surface-soft: #1d2835; --surface-hover: #273343; --surface-active: #263a58; --sidebar-bg: #151d28; --text: #d9e0e9; --text-strong: #f4f6fa; --text-muted: #a3b0c2; --text-faint: #9aaabe; --accent-strong: #8bb0fa; --elevation-composer: 0 7px 25px rgba(0, 0, 0, .24), 0 1px 2px rgba(0, 0, 0, .16); }\n.icon-action-button { min-width: 24px; min-height: 24px; display: inline-flex; align-items: center; justify-content: center; }\\n.icon-action-button:hover:not(:disabled) {}\\n:is(.titlebar-icon-button, .subtle-icon-button, .composer-icon-button, .window-control, .icon-danger-button, .extension-refresh, .icon-action-button):disabled {} .composer-icon-button:disabled { opacity: .55; cursor: wait; }\\n.inline-loading-status, .developer-empty { display: flex; align-items: center; gap: 7px; min-height: 43px; color: var(--text-muted); font-size: var(--type-metadata); }.journal-proposed, .journal-awaiting_approval { background: var(--status-warning); }\n.journal-approved, .journal-running { background: var(--status-info); }\n.journal-succeeded { background: var(--status-success); }\n.journal-failed { background: var(--status-danger); }\n.journal-denied, .journal-cancelled { background: var(--text-faint); }\n.journal-unknown { background: var(--status-warning); }\n.journal-status-label { font-weight: 700; }\n.task-journal-message { font-size: var(--type-metadata); line-height: 1.5; overflow-wrap: anywhere; }\n.journal-label-proposed, .journal-label-awaiting_approval, .journal-label-unknown { color: var(--status-warning-foreground); }\n.journal-label-approved, .journal-label-running { color: var(--status-info-foreground); }\n.journal-label-succeeded { color: var(--status-success-foreground); }\n.journal-label-failed { color: var(--status-danger-foreground); }\n.journal-label-denied, .journal-label-cancelled { color: var(--text-muted); }\n\\n.danger-button { border: 1px solid var(--action-stop-bg); background: var(--action-stop-bg); color: var(--action-stop-text); }\n.secondary-button.danger-outline { border-color: var(--action-danger-border); background: transparent; color: var(--action-danger-text); }\n\n.section-toolbar { min-height: 42px; min-width: 0; display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 13px; flex-wrap: wrap; }\n.task-toolbar-actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; min-width: 0; flex-wrap: wrap; }\n.extension-panel-heading { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 15px; min-width: 0; }\n.extension-subsection-heading { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 9px; padding-top: 3px; min-width: 0; }\n.terminal-toolbar { flex-wrap: wrap; }\n\n@media (min-width: 1051px) and (max-width: 1280px) { .sidebar:not(.sidebar-collapsed) { width: var(--sidebar-width, 242px); min-width: var(--sidebar-width, 242px); } .secondary-page { padding-left: 36px; padding-right: 36px; } .chat-context-bar { padding-left: 22px; padding-right: 22px; } .chat-scroll { padding-left: 24px; padding-right: 24px; } .composer-zone { padding-left: 20px; padding-right: 20px; } .context-left { flex: 1; min-width: 0; overflow: hidden; } .context-title, .context-muted { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .context-right { flex: 0 0 auto; } .section-toolbar { flex-wrap: wrap; } .project-card-title { min-width: 0; } .project-card-title h3 { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .project-card-meta { align-items: flex-start; flex-wrap: wrap; gap: 6px 10px; } .terminal-workspace { padding-left: 20px; padding-right: 20px; } .terminal-page-header { flex-wrap: wrap; } }\n@media (max-width: 1050px) { .sidebar:not(.sidebar-collapsed) { width: var(--sidebar-width, 224px); min-width: var(--sidebar-width, 224px); } .secondary-page { padding-left: 28px; padding-right: 28px; } .context-left { flex: 1; min-width: 0; overflow: hidden; } .context-title, .context-muted { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .context-right { flex: 0 0 auto; } .section-toolbar { flex-wrap: wrap; } .project-card-title h3 { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .project-card-meta { align-items: flex-start; flex-wrap: wrap; gap: 6px 10px; } .feature-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); } }\n.search-result-announcement { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }\n.composer-library-status { display: flex; }\n.composer-icon-button:disabled { opacity: .55; cursor: wait; }\n.provider-field > input:focus, .provider-field > select:focus { border-color: var(--focus-border); box-shadow: var(--focus-shadow); }\\n@media (prefers-color-scheme: dark) { :root:not([data-theme]) { --elevation-composer: 0 7px 25px rgba(0, 0, 0, .24), 0 1px 2px rgba(0, 0, 0, .16); } }\\n.status-dot.active { background: var(--status-success); }\\n.extension-state-dot.enabled { background: var(--status-success); }\\n.extension-state-dot.trusted { background: var(--status-warning); }\\n.computer-state-dot.active { background: var(--status-success); }\\n.developer-approval-icon { background: var(--status-warning-background); color: var(--status-warning-foreground); }\\n.version-pill { font: 600 var(--type-metadata) var(--font-family-sans); }\\n.eyebrow, .page-eyebrow, .eyebrow-label { display: inline-block; color: var(--text); font-size: var(--type-metadata); }\\n.welcome-copy h1, .secondary-page-heading h1, .terminal-page-header h1 { margin: 9px 0 8px; color: var(--text-strong); font-family: var(--font-family-sans); font-size: var(--type-page-title); letter-spacing: -1.2px; line-height: 1.2; font-weight: 800; }\\n.secondary-page-heading h1, .terminal-page-header h1 { margin-top: 8px; }\\n.terminal-page-header h1 { margin: 8px 0; }\\n.secondary-page-heading p, .terminal-page-header p { max-width: 650px; margin: 0; color: var(--text-muted); font-size: var(--type-label); line-height: 1.7; }\\n.local-tag { padding: 3px 5px; border-radius: 4px; color: var(--accent-strong); background: var(--accent-soft); font-size: var(--type-metadata); }\\n.computer-approval-preview { font: 500 var(--type-metadata)/1.55 var(--font-family-sans); }\\n.computer-approval-top button { display: inline-flex; min-width: 24px; min-height: 24px; align-items: center; justify-content: center; }\\nbutton:focus-visible { outline: var(--focus-ring); }\\n@media (forced-colors: active) { :root { --focus-border: Highlight; --focus-shadow: none; --elevation-composer: none; } }\\n:root[data-motion-preference="reduced"] * { animation: none !important; scroll-behavior: auto !important; transition-duration: 0.01ms !important; transition-delay: 0ms !important; }\\n@media (prefers-reduced-motion: reduce) { :root:not([data-motion-preference="full"]) * { animation: none !important; scroll-behavior: auto !important; transition-duration: 0.01ms !important; transition-delay: 0ms !important; } }\\n\\n.titlebar-icon-button, .window-control { transition: background var(--motion-fast) var(--ease-standard), color var(--motion-fast) var(--ease-standard); }\\n.starter-card { transition: border-color var(--motion-normal) var(--ease-standard), transform var(--motion-normal) var(--ease-standard), background var(--motion-normal) var(--ease-standard); }\\n.composer { transition: border-color var(--motion-normal) var(--ease-standard), box-shadow var(--motion-normal) var(--ease-standard); }\\n.agent-task-card { transition: border-color var(--motion-fast) var(--ease-standard), transform var(--motion-fast) var(--ease-standard), box-shadow var(--motion-fast) var(--ease-standard); }\\n.agent-progress-track > span { width: 100%; height: 100%; transform-origin: left center; transition: transform var(--motion-slow) var(--ease-standard); }\\n.search-modal { animation: pop-in var(--motion-fast) var(--ease-standard); }\\n.toast-message { animation: toast-in var(--motion-normal) var(--ease-standard); }\\n.mcp-server-card { transition: border-color var(--motion-normal) var(--ease-standard), background var(--motion-normal) var(--ease-standard); }\\n@keyframes pop-in { from { opacity: 0; transform: translateY(var(--motion-distance-sm)) scale(.99); } to { opacity: 1; transform: translateY(0) scale(1); } }\\n@keyframes toast-in { from { opacity: 0; transform: translateY(var(--motion-distance-md)); } to { opacity: 1; transform: translateY(0); } }\\n\\n.send-button.stop-send-button { background: var(--action-stop-bg); color: var(--action-stop-text); transition: none; }\\n.send-button.stop-send-button:hover:not(:disabled) { background: var(--action-stop-hover); transform: none; }input:not([type="checkbox"]):not([type="radio"]):disabled, textarea:disabled, select:disabled {} .composer { box-shadow: var(--elevation-composer); } .composer:focus-within { border-color: var(--focus-border); box-shadow: var(--focus-shadow); } .composer textarea::placeholder { color: var(--color-text-tertiary); }\\n.context-icon { color: var(--accent-strong); }\\n.starter-card-icon { color: var(--accent-strong); }\\n.model-symbol { color: var(--accent-strong); }\\n.option-icon, .mode-option-icon { color: var(--accent-strong); }\\n.popover-empty svg { color: var(--accent-strong); }\\n.empty-page-icon { color: var(--accent-strong); }\\n.plugin-intro-icon { color: var(--accent-strong); }\\n.feature-list-icon { color: var(--accent-strong); }\\n.skills-location-card > svg { color: var(--accent-strong); }\\n.skill-card-icon { color: var(--accent-strong); } .chat-jump-to-latest:hover { border-color: var(--accent); } .chat-jump-to-latest:focus-visible { outline: var(--focus-ring); } .message-action-button:focus-visible { outline: var(--focus-ring); } .sidebar-resize-handle { flex: 0 0 12px; width: 12px; margin-left: -12px; cursor: col-resize; touch-action: none; } .sidebar-resize-handle:focus-visible::after { background: var(--accent-strong); } .terminal-xterm-host { width: 100%; flex: 1 1 auto; height: 0; min-height: 0; } .terminal-resize-handle:focus-visible::after { background: var(--accent-strong); } .terminal-card-project { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .terminal-session-state-running { color: var(--status-success-foreground); } .terminal-session-state-error { color: var(--status-danger-foreground); } .terminal-session-indicator.error { background: var(--status-danger); } .task-step-activity-list { display: flex; } .task-step-activity { display: grid; } .task-unassigned-executions { display: flex; }',
    credentials: 'Add one in Accounts.',
    providers: 'Refresh Accounts and try again.',
    readme: 'Open Accounts.',
  };
  fixture.appPreferences = 'function readThemePreference(): ThemePreference; function readMotionPreference(): MotionPreference; function readSidebarCollapsed(): boolean; function readSidebarWidth(): number | null; window.matchMedia("(prefers-color-scheme: dark)"); window.addEventListener("resize", updateViewportWidth, { passive: true }); window.localStorage.setItem(MOTION_PREFERENCE_STORAGE_KEY, motionPreference); document.documentElement.dataset.motionPreference = motionPreference; window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, String(sidebarCollapsed)); resetSidebarPreferredWidth';
  fixture.app += 'import { useAppPreferences } from "./hooks/useAppPreferences"; const { dark, themePreference, setThemePreference, motionPreference, setMotionPreference } = useAppPreferences();';
  fixture.styleEntry = '@import "./tokens-base.css";\n@import "./shell-layout.css";\n@import "./feature-styles.css";\n@import "./shared-components.css";';
  fixture.toastHook = 'export function useToast() { const [toast, setToast] = useState<ToastMessage | null>(null); const showToast = useCallback((text: string) => setToast({ id: Date.now(), text }), []); const dismissToast = useCallback(() => setToast(null), []); window.setTimeout(() => setToast(null), 4200); return { toast, showToast, dismissToast }; }';
  fixture.app += 'import { useToast } from "./hooks/useToast"; const { toast, showToast, dismissToast } = useToast();';
  fixture.app += 'import { useProviderHub } from "./hooks/useProviderHub"; const { providerAccounts, providerAccountsLoading, providerAccountsError, models, modelsLoadingByAccount, modelErrorsByAccount, refreshProviderModels, refreshProviderAccounts, retryProviderAccounts, saveProviderAccount, removeProviderAccount, setDefaultProviderAccount } = useProviderHub({ showToast, selectedModel, setSelectedModel }); onRetryProviderAccounts={retryProviderAccounts};';
  fixture.providerHubHook = 'export function useProviderHub({ showToast, selectedModel, setSelectedModel }: UseProviderHubOptions) { const [providerAccounts, setProviderAccounts] = useState<ProviderAccount[]>([]); const [models, setModels] = useState<AiModel[]>([]); const providerCatalogGenerationRef = useRef<Map<string, number>>(new Map()); if (providerCatalogGenerationRef.current.get(account.id) !== generation) return catalog.length; if (providerCatalogGenerationRef.current.get(result.accountId) !== result.generation) continue; for (const accountId of providerCatalogGenerationRef.current.keys()) nextProviderCatalogGeneration(accountId); const configured = accounts.filter((account) => account.credentialConfigured); nextProviderCatalogGeneration(account.id);\n    await invoke<void>("remove_provider_account", { provider: account.provider, accountId: account.id }); if (selectedModel.startsWith(account.provider + ":" + account.id + ":")) setSelectedModel(""); return { providerAccounts, providerAccountsLoading, providerAccountsError, models, modelsLoadingByAccount, modelErrorsByAccount, refreshProviderModels, refreshProviderAccounts, retryProviderAccounts, saveProviderAccount, removeProviderAccount, setDefaultProviderAccount }; }';
  fixture.app = fixture.app.replace('setWorkspaceRestoreComplete(true)', 'completeWorkspaceRestore()');
  fixture.app += 'import { useWorkspaceRecords } from "./hooks/useWorkspaceRecords"; const { projects, conversations, attachments, workspaceRestoreComplete, workspaceLoadError, refreshConversations, refreshProjects, refreshAttachments, retryWorkspaceLoad, replaceWorkspaceRecords, completeWorkspaceRestore, reportWorkspaceLoadError } = useWorkspaceRecords({ showToast }); replaceWorkspaceRecords(projectList, conversationList, attachmentList); completeWorkspaceRestore(); reportWorkspaceLoadError(errorText(error));';
  fixture.workspaceHook = 'export function useWorkspaceRecords({ showToast }) { const [projects, setProjects] = useState<ProjectRecord[]>([]); const [conversations, setConversations] = useState<ConversationSummary[]>([]); const [attachments, setAttachments] = useState<AttachmentRecord[]>([]); const [workspaceRestoreComplete, setWorkspaceRestoreComplete] = useState(false); const [workspaceLoadError, setWorkspaceLoadError] = useState<string | null>(null); const refreshConversations = useCallback(async () => {}); const refreshProjects = useCallback(async () => {}); const refreshAttachments = useCallback(async () => {}); const retryWorkspaceLoad = useCallback(() => { void Promise.all([refreshProjects(), refreshConversations(), refreshAttachments()]).then(() => { completeWorkspaceRestore(); }).catch((error) => { setWorkspaceLoadError(message); }); }); const replaceWorkspaceRecords = useCallback(() => {}); const completeWorkspaceRestore = useCallback(() => { setWorkspaceLoadError(null); setWorkspaceRestoreComplete(true); }); const reportWorkspaceLoadError = useCallback((message: string) => { setWorkspaceLoadError(message); }); }';
  fixture.app += 'import { loadNativeBridge, type DatabaseMaintenanceCommand, type NativeInvoke } from "./lib/nativeBridge"; let invoke: NativeInvoke; const nativeCore = await loadNativeBridge(); const invokeDatabaseAction = async (command: DatabaseMaintenanceCommand) => nativeCore.invoke(command);';
  fixture.providerHubHook += 'import { loadNativeBridge } from "../lib/nativeBridge"; const bridge = await loadNativeBridge();';
  fixture.workspaceHook += 'import { loadNativeBridge } from "../lib/nativeBridge"; const bridge = await loadNativeBridge();';
  fixture.nativeBridge = 'export interface NativeCommandMap { send_provider_message: NativeCommandContract<{ request: NativeProviderMessageInput }, void>; cancel_provider_request: NativeCommandContract<{ requestId: string }, boolean>; update_message: NativeCommandContract<{ messageId: string; content: string; status: "streaming" | "complete" | "error" | "cancelled" }, void>; get_project_permissions: NativeCommandContract<{ projectId: string }, ProjectPermissions>; set_project_permissions: NativeCommandContract<{ projectId: string; readAccess: boolean; writeAccess: boolean }, ProjectPermissions>; install_signed_update: NativeCommandContract<{ expectedVersion: string }, void>; write_terminal_input: NativeCommandContract<{ sessionId: string; data: string }, void>; resize_terminal_session: NativeCommandContract<{ sessionId: string; cols: number; rows: number }, void>; list_available_project_checks: NativeCommandContract<{ projectId: string }, AvailableProjectCheck[]>; create_terminal_session: NativeCommandContract<{ request: CreateTerminalRequest }, TerminalSessionInfo>; inspect_project_git: NativeCommandContract<{ projectId: string; operation: "status" | "diff" | "log" }, DeveloperCommandResult>; prepare_project_check: NativeCommandContract<{ projectId: string; action: string }, ProjectCheckProposal>; run_prepared_project_check: NativeCommandContract<{ proposalId: string }, DeveloperCommandResult>; computer_get_status: NativeCommandContract<undefined, ComputerStatus>; computer_set_enabled: NativeCommandContract<{ enabled: boolean; expectedGeneration: number }, ComputerStatus>; computer_emergency_stop: NativeCommandContract<undefined, ComputerStatus>; computer_discard_action: NativeCommandContract<{ actionId: string }, ComputerStatus>; computer_capture_screen: NativeCommandContract<{ expectedGeneration: number }, ScreenCapture>; computer_inspect_ui_tree: NativeCommandContract<{ expectedGeneration: number }, UiTreeSnapshot>; computer_prepare_action: NativeCommandContract<{ action: ComputerAction; expectedGeneration: number }, PreparedComputerAction>; computer_approve_action: NativeCommandContract<{ actionId: string }, ComputerActionResult>; list_agent_tasks: NativeCommandContract<undefined, AgentTaskSummary[]>; list_pending_tool_approvals: NativeCommandContract<undefined, ToolApprovalRecord[]>; load_agent_task: NativeCommandContract<{ taskId: string }, AgentTaskDetail>; create_agent_task: NativeCommandContract<{ projectId: string; conversationId: string | null; title: string; goal: string; mode: "plan" | "agent" | "goal" }, AgentTaskRecord>; load_latest_agent_run: NativeCommandContract<{ taskId: string }, AgentRunSnapshot | null>; update_agent_task_action: NativeCommandContract<{ taskId: string; action: "pause" | "resume" | "complete" | "cancel" }, AgentTaskRecord>; generate_agent_plan: NativeCommandContract<{ taskId: string; provider: string; accountId: string; model: string }, AgentTaskDetail>; start_agent_run: NativeCommandContract<{ taskId: string; provider: string; accountId: string; model: string }, AgentRunStartResult>; resume_agent_run: NativeCommandContract<{ runId: string }, AgentRunStartResult>; add_agent_step: NativeCommandContract<{ taskId: string; title: string; description?: string | null }, AgentStepRecord>; update_agent_step_status: NativeCommandContract<{ stepId: string; status: "running" | "completed" | "failed" | "skipped"; resultSummary?: string | null }, AgentStepRecord>; decide_tool_approval: NativeCommandContract<{ approvalId: string; approved: boolean }, ToolApprovalRecord>; execute_project_tool: NativeCommandContract<{ executionId: string }, ToolExecutionResult>; save_mcp_server: NativeCommandContract<{ input: SaveMcpServerInput }, McpServerRecord>; list_mcp_servers: NativeCommandContract<undefined, McpServerRecord[]>; connect_mcp_server: NativeCommandContract<{ serverId: string }, McpToolRecord[]>; disconnect_mcp_server: NativeCommandContract<{ serverId: string }, void>; refresh_mcp_tools: NativeCommandContract<{ serverId: string }, McpToolRecord[]>; list_mcp_tools: NativeCommandContract<{ serverId: string }, McpToolRecord[]>; set_mcp_server_trust: NativeCommandContract<{ serverId: string; trusted: boolean }, void>; set_mcp_server_enabled: NativeCommandContract<{ serverId: string; enabled: boolean }, void>; remove_mcp_server: NativeCommandContract<{ serverId: string }, void>; prepare_mcp_tool_call: NativeCommandContract<{ input: PrepareMcpToolCallInput }, McpApprovalRecord>; decide_mcp_tool_approval: NativeCommandContract<{ approvalId: string; approved: boolean }, void>; execute_approved_mcp_tool: NativeCommandContract<{ approvalId: string }, McpApprovalRecord>; list_mcp_approval_history: NativeCommandContract<{ serverId: string }, McpApprovalRecord[]>; scan_skills: NativeCommandContract<{ projectId: string | null }, string[]>; list_skills: NativeCommandContract<{ projectId: string | null }, SkillRecord[]>; set_skill_state: NativeCommandContract<{ skillId: string; trusted: boolean; enabled: boolean }, SkillRecord>; preview_skill_content: NativeCommandContract<{ skillId: string }, SkillContent>; read_skill_content: NativeCommandContract<{ skillId: string }, SkillContent>; remove_skill: NativeCommandContract<{ skillId: string }, void>; } export type NativeCommandName = keyof NativeCommandMap; export type NativeInvoke = <K extends NativeCommandName>(command: K) => Promise<NativeCommandMap[K]["result"]>; export type DatabaseMaintenanceCommand = "backup_database" | "check_database_integrity" | "verify_database_backup" | "stage_database_restore" | "cancel_staged_database_restore"; export async function loadNativeBridge(): Promise<NativeBridge> { const core = await import("@tauri-apps/api/core"); }';
  fixture.terminalWorkspace += 'import { invokeNative } from "../lib/nativeBridge"; import type { TerminalSessionInfo, DeveloperCommandResult } from "../lib/terminalTypes"; await invokeNative("write_terminal_input", { sessionId, data }); await invokeNative("resize_terminal_session", { sessionId, cols, rows }); await invokeNative("list_available_project_checks", { projectId }); await invokeNative("create_terminal_session", { request }); await invokeNative("inspect_project_git", { projectId, operation }); await invokeNative("prepare_project_check", { projectId, action }); await invokeNative("run_prepared_project_check", { proposalId });';
  fixture.agentTypes = 'export interface AgentRunStartResult { runId: string; taskId: string; maxActions: number; status: string; } export interface AgentRunEvent {} export interface AgentRunSnapshot {} export interface AgentTaskDetail {} export interface ToolApprovalRecord {} export interface ToolExecutionResult {}';
  fixture.agentTasksPage += 'import { invokeNative } from "../lib/nativeBridge"; import("@tauri-apps/api/event").then(({ listen }) => listen<AgentRunEvent>("xyloraq-agent-run", async ({ payload }) => {})); await invokeNative("list_agent_tasks"); await invokeNative("list_pending_tool_approvals"); await invokeNative("load_agent_task", { taskId }); await invokeNative("create_agent_task", { projectId, conversationId: null, title, goal, mode: "plan" }); await invokeNative("load_latest_agent_run", { taskId }); await invokeNative("update_agent_task_action", { taskId, action: "pause" }); await invokeNative("generate_agent_plan", { taskId, provider, accountId, model }); await invokeNative("start_agent_run", { taskId, provider, accountId, model }); await invokeNative("resume_agent_run", { runId }); await invokeNative("add_agent_step", { taskId, title, description: "" }); await invokeNative("update_agent_step_status", { stepId, status: "completed", resultSummary: "" }); await invokeNative("decide_tool_approval", { approvalId, approved }); await invokeNative("execute_project_tool", { executionId });';
  fixture.computerTypes = 'export interface ComputerStatus {} export interface ScreenCapture {} export interface UiElementSummary {} export interface UiTreeSnapshot {} export interface PreparedComputerAction {} export interface ComputerActionResult {} export type ComputerAction = { kind: "click"; x: number; y: number; button: string } | { kind: "typeText"; text: string } | { kind: "pressKey"; key: string } | { kind: "scroll"; x: number; y: number; delta: number };';
  fixture.computerControl += 'import { loadNativeBridge, type NativeCommandName, type NativeCommandResult, type NativeInvokeArgs } from "../lib/nativeBridge"; import type { ComputerAction } from "../lib/computerTypes"; type ComputerControlCommand = Extract<NativeCommandName, "computer_get_status" | "computer_emergency_stop">; const invoke = async <K extends ComputerControlCommand>(command: K, ...args: NativeInvokeArgs<K>): Promise<NativeCommandResult<K>> => { const bridge = await loadNativeBridge(); if (!bridge.isTauri()) throw new Error("This action is available only in the native Windows desktop app."); return bridge.invoke(command, ...args); }; const action: ComputerAction = { kind: "click", x: 0, y: 0, button: "left" }; await invoke("computer_emergency_stop"); await invoke("computer_prepare_action", { action, expectedGeneration }); await invoke("computer_approve_action", { actionId: prepared.id }); await invoke("computer_discard_action", { actionId: prepared.id }); controlEpochRef.current += 1; statusRequestRef.current += 1; preparedRef.current = null;';
  fixture.projectPermissionPanel = 'import { loadNativeBridge } from "../lib/nativeBridge"; const { invoke } = await loadNativeBridge(); const result = await invoke("get_project_permissions", { projectId }); await invoke("set_project_permissions", { projectId, readAccess, writeAccess });';
  fixture.secondaryPage += 'import { loadNativeBridge } from "../lib/nativeBridge"; await invoke("install_signed_update", { expectedVersion: availableUpdate.version });';
  fixture.pageHeading = 'className={`page-heading ${className}`.trim()} <h1>{title}</h1> page-heading-context';
  fixture.pageStateNotice = 'role={kind === "error" ? "alert" : "status"} aria-live={kind === "error" ? "assertive" : "polite"}';
  fixture.providerHubPanel = 'runtimeReady && accountsLoading; runtimeReady && accountsError; runtimeReady && !accountsLoading && !accountsError && accounts.length === 0; onRetry={onRetryAccounts}; !runtimeReady ? "Available in the native desktop app."';

  fixture.secondaryPage += 'accountsLoading={providerAccountsLoading} accountsError={providerAccountsError} onRetryAccounts={onRetryProviderAccounts} !runtimeReady ? "Native desktop runtime required"';
  fixture.agentTasksPage += 'const [loading, setLoading] = useState(true);';
  fixture.agentTasksPage += 'style={{ transform: `scaleX(${progress / 100})` }}';
  fixture.computerControl += 'const statusPending = runtimeReady && !status && !statusError; statusPending && !status onRetry={() => void refreshStatus()}';
  fixture.pluginsPanel += 'const [serverLoadError, setServerLoadError] = useState<string | null>(null); const [skillsLoadError, setSkillsLoadError] = useState<string | null>(null); Promise.allSettled([refreshServers(), refreshSkills()]); description={serverLoadError} description={skillsLoadError} !initialLoading && !serverLoadError && !busy !initialLoading && !skillsLoadError && !busy';
  fixture.styles += '.message-streaming-label svg, .spin, .spinning { animation: xyloraq-spin var(--motion-status-spin) linear infinite; } @keyframes xyloraq-spin { to { transform: rotate(360deg); } } .page-heading { display: flex; }   fixture.styles += '.developer-approval-card { animation: xyloraq-backdrop-enter var(--motion-fast) var(--ease-standard) both; } .developer-approval-copy { animation: pop-in var(--motion-fast) var(--ease-standard) both; } .task-approval-card, .computer-approval-card, .mcp-approval-card { animation: pop-in var(--motion-fast) var(--ease-standard) both; } @keyframes xyloraq-backdrop-enter { from { opacity: 0; } to { opacity: 1; } }';
  fixture.styles += '.sidebar { width: var(--sidebar-width, 258px); min-width: var(--sidebar-width, 258px); }';
  fixture.styles += '.extension-panel { min-width: 0; display: flex; flex-direction: column; gap: 13px; animation: xyloraq-tab-enter var(--motion-fast) var(--ease-standard) both; } @keyframes xyloraq-tab-enter { from { opacity: 0; transform: translateY(var(--motion-distance-sm)); } to { opacity: 1; transform: translateY(0); } } .main-page-layer > * { animation: xyloraq-page-enter var(--motion-normal) var(--ease-standard) both; } @keyframes xyloraq-page-enter { from { opacity: 0; transform: translateY(var(--motion-distance-sm)); } to { opacity: 1; transform: translateY(0); } } @media (prefers-reduced-motion: reduce) { :root:not([data-motion-preference="full"]) * { animation: none !important; transition-duration: 0.01ms !important; } } :root[data-motion-preference="reduced"] * { animation: none !important; transition-duration: 0.01ms !important; }';\n.new-chat-button:active:not(:disabled) { transform: scale(.985); } .sidebar-nav-item, .sidebar-project { transition: background var(--motion-fast) var(--ease-standard), color var(--motion-fast) var(--ease-standard), transform var(--motion-fast) var(--ease-standard); } .sidebar-nav-item:active, .sidebar-project:active { transform: scale(.985); } .page-state-notice { display: flex; } :root { --dialog-width-search: 560px; --dialog-width-wide: 720px; --dialog-width-approval: 470px; } .search-modal { width: min(var(--dialog-width-search), calc(100vw - 34px)); } .mcp-launch-dialog { width: min(var(--dialog-width-wide), calc(100vw - 32px)); } .developer-approval-copy { width: min(var(--dialog-width-approval), 100%); }';
  fixture.app += ' id: "focus-provider-setup" id: "open-mcp-server-form" id: "scan-skills" id: "start-terminal-session" id: "capture-desktop" id: "stop-computer" setWorkspaceLoadError(errorText(error)) await invoke("computer_emergency_stop") window.dispatchEvent(new Event("xyloraq-computer-stop")) startSessionRequested={startTerminalRequested} captureRequested={captureComputerRequested}';
  fixture.secondaryPage += ' focusSetupRequested={focusProviderSetupRequested} openServerFormRequested={openMcpServerRequested} scanSkillsRequested={scanSkillsRequested} context={page === "library" || page === "plugins" ? activeProjectName : null} workspaceLoadError ?? "Restoring local project records';
  fixture.pluginsPanel += ' scanSkillsRequested: boolean; initialLoading || (busy && !servers.length) onRetry={() => void refreshAll()}';
  fixture.pluginsPanel += 'className="extension-panel"';
  fixture.pluginTypes = 'export interface McpServerRecord {} export interface McpToolRecord {} export interface McpApprovalRecord {} export interface SaveMcpServerInput {} export interface PrepareMcpToolCallInput {} export interface SkillRecord {} export interface SkillContent {}';
  fixture.pluginsPanel += 'import { invokeNative, loadNativeBridge } from "../lib/nativeBridge"; import type { McpApprovalRecord, McpServerRecord, McpToolRecord, SkillContent, SkillRecord } from "../lib/pluginTypes"; if (!runtimeReady || !(await loadNativeBridge()).isTauri()) { } if (!runtimeReady) { } await invokeNative("list_mcp_servers"); await invokeNative("list_skills", { projectId: activeProjectId }); await invokeNative("list_mcp_tools", { serverId }); await invokeNative("list_mcp_approval_history", { serverId }); await invokeNative("save_mcp_server", { input }); await invokeNative("connect_mcp_server", { serverId: server.id }); await invokeNative("disconnect_mcp_server", { serverId: server.id }); await invokeNative("set_mcp_server_trust", { serverId: server.id, trusted }); await invokeNative("set_mcp_server_enabled", { serverId: server.id, enabled }); await invokeNative("remove_mcp_server", { serverId: server.id }); await invokeNative("refresh_mcp_tools", { serverId: server.id }); await invokeNative("prepare_mcp_tool_call", { input }); await invokeNative("decide_mcp_tool_approval", { approvalId: pendingApproval.id, approved }); await invokeNative("execute_approved_mcp_tool", { approvalId: pendingApproval.id }); await invokeNative("scan_skills", { projectId: activeProjectId }); await invokeNative("preview_skill_content", { skillId: skill.id }); await invokeNative("set_skill_state", { skillId: skill.id, trusted, enabled }); await invokeNative("remove_skill", { skillId: skill.id });';
  fixture.terminalWorkspace += ' startSessionRequested={startSessionRequested} startSessionRequestConsumedRef.current = true contextLabel="WORKSPACE"';
  fixture.computerControl += ' captureRequested={captureRequested} captureRequestConsumedRef.current = true statusLoading && !status onRetry={() => void refreshStatus()}';
  fixture.agentTasksPage += ' loadError && ( retryLabel="Retry refresh" context={activeProjectName}';
  const unsafe = [
    ['PluginsPanel bypasses typed native bridge', { ...fixture, pluginsPanel: fixture.pluginsPanel.replace('import { invokeNative, loadNativeBridge } from "../lib/nativeBridge";', 'import { invoke } from "@tauri-apps/api/core";') }],
    ['MCP tool approval execution command contract missing', { ...fixture, nativeBridge: fixture.nativeBridge.replace('execute_approved_mcp_tool: NativeCommandContract<{ approvalId: string }, McpApprovalRecord>;', '') }],
    ['Skills permission command missing from native command map', { ...fixture, nativeBridge: fixture.nativeBridge.replace('set_skill_state: NativeCommandContract<{ skillId: string; trusted: boolean; enabled: boolean }, SkillRecord>;', '') }],
    ['PluginsPanel no longer checks native runtime before MCP operation', { ...fixture, pluginsPanel: fixture.pluginsPanel.replace('!(await loadNativeBridge()).isTauri()', 'true') }],

    ['Agent Tasks bypasses the typed native bridge', { ...fixture, agentTasksPage: fixture.agentTasksPage.replace('import { invokeNative } from "../lib/nativeBridge";', '') }],
    ['Agent run start contract loses the native run-start DTO', { ...fixture, nativeBridge: fixture.nativeBridge.replace('start_agent_run: NativeCommandContract<{ taskId: string; provider: string; accountId: string; model: string }, AgentRunStartResult>;', 'start_agent_run: NativeCommandContract<{ taskId: string; provider: string; accountId: string; model: string }, void>;') }],
    ['Agent approval execution command missing', { ...fixture, nativeBridge: fixture.nativeBridge.replace('execute_project_tool: NativeCommandContract<{ executionId: string }, ToolExecutionResult>;', '') }],
    ['Computer Control bypasses the typed native bridge', { ...fixture, computerControl: fixture.computerControl.replace('import { loadNativeBridge, type NativeCommandName, type NativeCommandResult, type NativeInvokeArgs } from "../lib/nativeBridge";', '') }],
    ['Computer Control loses its Windows runtime guard', { ...fixture, computerControl: fixture.computerControl.replace('if (!bridge.isTauri()) throw new Error("This action is available only in the native Windows desktop app.");', '') }],
    ['Computer emergency stop response is incorrectly typed void', { ...fixture, nativeBridge: fixture.nativeBridge.replace('computer_emergency_stop: NativeCommandContract<undefined, ComputerStatus>;', 'computer_emergency_stop: NativeCommandContract<undefined, void>;') }],
    ['Computer action preparation loses the generation token', { ...fixture, nativeBridge: fixture.nativeBridge.replace('computer_prepare_action: NativeCommandContract<{ action: ComputerAction; expectedGeneration: number }, PreparedComputerAction>;', 'computer_prepare_action: NativeCommandContract<{ action: ComputerAction }, PreparedComputerAction>;') }],
    ['Computer Control approval no longer performs one-time action approval', { ...fixture, computerControl: fixture.computerControl.replace('invoke("computer_approve_action", { actionId: prepared.id })', 'invoke("computer_prepare_action", { actionId: prepared.id })') }],

    ['App no longer delegates preferences to the focused hook', { ...fixture, app: fixture.app.replace('} = useAppPreferences();', '} = useLegacyPreferences();') }],
    ['App stores notification state outside the toast hook', { ...fixture, app: fixture.app.replace('const { toast, showToast, dismissToast } = useToast();', 'const [toast, setToast] = useState(null);') }],
    ['toast hook no longer auto-dismisses notifications', { ...fixture, toastHook: fixture.toastHook.replace('window.setTimeout(() => setToast(null), 4200);', '') }],
    ['App bypasses the Provider Hub state hook', { ...fixture, app: fixture.app.replace('import { useProviderHub } from "./hooks/useProviderHub";', '') }],
    ['App bypasses the workspace records hook', { ...fixture, app: fixture.app.replace('import { useWorkspaceRecords } from "./hooks/useWorkspaceRecords";', '') }],
    ['terminal workspace bypasses typed native bridge', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replace('import { invokeNative } from "../lib/nativeBridge";', 'import { invoke } from "@tauri-apps/api/core";') }],
    ['native command map omits terminal session creation contract', { ...fixture, nativeBridge: fixture.nativeBridge.replace('create_terminal_session: NativeCommandContract<{ request: CreateTerminalRequest }, TerminalSessionInfo>;', '') }],
    ['project permission panel bypasses typed native bridge', { ...fixture, projectPermissionPanel: fixture.projectPermissionPanel.replace('import { loadNativeBridge } from "../lib/nativeBridge";', 'const core = await import("@tauri-apps/api/core");') }],
    ['signed updater bypasses typed native bridge', { ...fixture, secondaryPage: fixture.secondaryPage.replace('import { loadNativeBridge } from "../lib/nativeBridge";', 'import { invoke } from "@tauri-apps/api/core";') }],
    ['native command map omits project permission setter', { ...fixture, nativeBridge: fixture.nativeBridge.replace('set_project_permissions: NativeCommandContract<{ projectId: string; readAccess: boolean; writeAccess: boolean }, ProjectPermissions>;', '') }],
    ['App bypasses the typed native bridge', { ...fixture, app: fixture.app.replace('import { loadNativeBridge, type DatabaseMaintenanceCommand, type NativeInvoke } from "./lib/nativeBridge";', '') }],
    ['Provider hook imports Tauri core outside the native bridge', { ...fixture, providerHubHook: fixture.providerHubHook.replace('import { loadNativeBridge } from "../lib/nativeBridge";', 'const core = await import("@tauri-apps/api/core");') }],
    ['Workspace hook imports Tauri core outside the native bridge', { ...fixture, workspaceHook: fixture.workspaceHook.replace('import { loadNativeBridge } from "../lib/nativeBridge";', 'const core = await import("@tauri-apps/api/core");') }],
    ['native command map omits provider message contract', { ...fixture, nativeBridge: fixture.nativeBridge.replace('send_provider_message: NativeCommandContract<{ request: NativeProviderMessageInput }, void>;', '') }],
    ['workspace retry omits attachment refresh', { ...fixture, workspaceHook: fixture.workspaceHook.replace('refreshAttachments()])', 'refreshConversations()])') }],
    ['workspace restore completion no longer clears loading gate', { ...fixture, workspaceHook: fixture.workspaceHook.replace('setWorkspaceRestoreComplete(true)', 'setWorkspaceRestoreComplete(false)') }],
    ['Provider model refresh no longer rejects stale catalog responses', { ...fixture, providerHubHook: fixture.providerHubHook.replace('if (providerCatalogGenerationRef.current.get(account.id) !== generation) return catalog.length;', '') }],
    ['removed provider account no longer invalidates its catalog request', { ...fixture, providerHubHook: fixture.providerHubHook.replace('nextProviderCatalogGeneration(account.id);\n    await invoke<void>("remove_provider_account"', 'await invoke<void>("remove_provider_account"') }],
    ['removed selected provider account leaves a stale model selection', { ...fixture, providerHubHook: fixture.providerHubHook.replace('if (selectedModel.startsWith(account.provider + ":" + account.id + ":")) setSelectedModel("");', '') }],
    ['stylesheet imports layers in a different cascade order', { ...fixture, styleEntry: fixture.styleEntry.replace('@import "./feature-styles.css";\n@import "./shared-components.css";', '@import "./shared-components.css";\n@import "./feature-styles.css";') }],
    ['motion preference persistence removed from preferences hook', { ...fixture, appPreferences: fixture.appPreferences.replace('window.localStorage.setItem(MOTION_PREFERENCE_STORAGE_KEY, motionPreference)', 'window.localStorage.setItem("motion", motionPreference)') }],
    ['stale title-bar version', { ...fixture, app: fixture.app.replace('"1.0.0"', '"0.9.7"') }],
    ['stale global page name', { ...fixture, app: fixture.app.replace('accounts: "Accounts"', 'accounts: "List Account"') }],
    ['stale sidebar name', { ...fixture, sidebar: 'List Account' }],
    ['stale provider sub-version', { ...fixture, secondaryPage: fixture.secondaryPage.replace('title: "Accounts"', 'title: "Accounts", label: "Provider Hub · 0.7.0"') }],
    ['false unread indicator', { ...fixture, titleBar: `${fixture.titleBar}<span className="notification-dot" />` }],
    ['section toolbar forces one row', { ...fixture, styles: fixture.styles.replace('.section-toolbar { min-height: 42px; min-width: 0; display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 13px; flex-wrap: wrap; }', '.section-toolbar { min-height: 42px; min-width: 0; display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 13px; flex-wrap: nowrap; }') }],
    ['task toolbar actions force one row', { ...fixture, styles: fixture.styles.replace('.task-toolbar-actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; min-width: 0; flex-wrap: wrap; }', '.task-toolbar-actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; min-width: 0; flex-wrap: nowrap; }') }],
    ['extension panel heading cannot wrap', { ...fixture, styles: fixture.styles.replace('.extension-panel-heading { display: flex; flex-wrap: wrap;', '.extension-panel-heading { display: flex; flex-wrap: nowrap;') }],
    ['extension subsection heading cannot wrap', { ...fixture, styles: fixture.styles.replace('.extension-subsection-heading { display: flex; flex-wrap: wrap;', '.extension-subsection-heading { display: flex; flex-wrap: nowrap;') }],
    ['page eyebrow aliases are not unified', { ...fixture, styles: fixture.styles.replace('.eyebrow, .page-eyebrow, .eyebrow-label {', '.eyebrow {') }],
    ['page title returns to fixed 29px', { ...fixture, styles: fixture.styles.replace('font-size: var(--type-page-title);', 'font-size: 29px;') }],
    ['page description returns to fixed 12px', { ...fixture, styles: fixture.styles.replace('.secondary-page-heading p, .terminal-page-header p { max-width: 650px; margin: 0; color: var(--text-muted); font-size: var(--type-label); line-height: 1.7; }', '.secondary-page-heading p, .terminal-page-header p { max-width: 650px; margin: 0; color: var(--text-muted); font-size: 12px; line-height: 1.7; }') }],
    ['Terminal title leaves shared page-title selector', { ...fixture, styles: fixture.styles.replace('.welcome-copy h1, .secondary-page-heading h1, .terminal-page-header h1 {', '.welcome-copy h1, .secondary-page-heading h1 {') }],
    ['Terminal page title diverges from shared title token', { ...fixture, styles: fixture.styles.replace('.welcome-copy h1, .secondary-page-heading h1, .terminal-page-header h1 {', '.welcome-copy h1, .secondary-page-heading h1 {') }],
    ['Terminal page description is undersized', { ...fixture, styles: fixture.styles.replace('.secondary-page-heading p, .terminal-page-header p { max-width: 650px; margin: 0; color: var(--text-muted); font-size: var(--type-label); line-height: 1.7; }', '.secondary-page-heading p, .terminal-page-header p { max-width: 650px; margin: 0; color: var(--text-muted); font-size: 10px; line-height: 1.4; }') }],
    ['search ArrowDown navigation missing', { ...fixture, app: fixture.app.replace('event.key === "ArrowDown"', 'event.key === "ArrowRight"') }],
    ['Enter from input does not activate first result', { ...fixture, app: fixture.app.replace('firstResult.click()', 'firstResult.focus()') }],
    ['Enter from input does not select search result', { ...fixture, app: fixture.app.replace("const firstResult = activeDialog.querySelector<HTMLButtonElement>('button[data-search-result=\"true\"]:not([disabled])');", "const firstResult = activeDialog.querySelector<HTMLButtonElement>('button:not([disabled])');") }],
    ['search result selector missing', { ...fixture, app: fixture.app.replaceAll('button[data-search-result="true"]:not([disabled])', 'button:not([disabled])') }],
    ['search keyboard hint missing', { ...fixture, app: fixture.app.replace('↑ ↓ Move · Home/End Jump · Enter Open / Run · Esc Close', 'ESC to close') }],
    ['palette result count not announced', { ...fixture, app: fixture.app.replace('className="search-result-announcement" role="status" aria-live="polite" aria-atomic="true"', 'className="search-result-announcement"') }],
    ['palette result count omits conversations', { ...fixture, app: fixture.app.replace('filteredSearchProjects.length + filteredSearchConversations.length', 'filteredSearchProjects.length') }],
    ['palette empty result not announced', { ...fixture, app: fixture.app.replace('No results for " + searchQuery + ".', '"No matches."') }],
    ['search keyboard handling interrupts IME composition', { ...fixture, app: fixture.app.replace('if (event.isComposing || event.keyCode === 229) return;', '') }],
    ['new conversation command missing', { ...fixture, app: fixture.app.replace('id: "new-conversation"', 'id: "missing-new-conversation"') }],
    ['sidebar toggle command missing', { ...fixture, app: fixture.app.replace('id: "toggle-sidebar"', 'id: "missing-toggle-sidebar"') }],
    ['stop response command missing', { ...fixture, app: fixture.app.replace('id: "stop-response"', 'id: "missing-stop-response"') }],
    ['project Terminal command missing', { ...fixture, app: fixture.app.replace('id: "open-project-terminal"', 'id: "missing-open-project-terminal"') }],
    ['personal workspace command missing', { ...fixture, app: fixture.app.replace('id: "return-personal-workspace"', 'id: "missing-return-personal-workspace"') }],
    ['Library import command missing', { ...fixture, app: fixture.app.replace('id: "import-library-files"', 'id: "missing-import-library-files"') }],
    ['Light appearance command missing', { ...fixture, app: fixture.app.replace('id: "theme-light"', 'id: "missing-theme-light"') }],
    ['Dark appearance command missing', { ...fixture, app: fixture.app.replace('id: "theme-dark"', 'id: "missing-theme-dark"') }],
    ['system appearance command missing', { ...fixture, app: fixture.app.replace('id: "theme-system"', 'id: "missing-theme-system"') }],
    ['theme action does not persist preference', { ...fixture, app: fixture.app.replace('setThemePreference("dark")', 'setThemePreference("system")') }],
    ['project Terminal command cannot select Terminal', { ...fixture, app: fixture.app.replace('then(() => setActivePage("terminal"))', 'then(() => setActivePage("chat"))') }],
    ['Library import command cannot navigate to Library', { ...fixture, app: fixture.app.replace('navigate("library")', 'navigate("chat")') }],
    ['action result cannot run', { ...fixture, app: fixture.app.replace('onClick={() => runSearchAction(action.id)}', 'onClick={() => navigate("chat")}') }],
    ['Chat streaming forces reader to latest', { ...fixture, chatWorkspace: fixture.chatWorkspace.replace('shouldAutoScrollRef.current = !isAwayFromLatest;', 'shouldAutoScrollRef.current = true;') }],
    ['Chat has no jump-to-latest affordance', { ...fixture, chatWorkspace: fixture.chatWorkspace.replace('className="chat-jump-to-latest"', 'className="missing-scroll-action"') }],
    ['Chat jump-to-latest focus indicator missing', { ...fixture, styles: fixture.styles.replace('.chat-jump-to-latest:focus-visible', '.chat-jump-to-latest:focus') }],
    ['Chat message copy action missing', { ...fixture, chatWorkspace: fixture.chatWorkspace.replace('navigator.clipboard.writeText(content)', 'console.log(content)') }],
    ['Chat message retry action missing', { ...fixture, chatWorkspace: fixture.chatWorkspace.replace('onRetry(message, previousMessage)', 'onToast("Retry unavailable")') }],
    ['Chat retry no longer preserves the assistant record', { ...fixture, app: fixture.app.replace('messageId: assistantId, content: "", status: "streaming", errorMessage: null,', 'messageId: "new-assistant", content: "", status: "streaming", errorMessage: null,') }],
    ['Chat retry duplicates the user turn', { ...fixture, app: fixture.app.replace('if (!retryUser) history.push({ role: "user", content });', 'history.push({ role: "user", content });') }],
    ['Chat no longer restores saved model identity', { ...fixture, app: fixture.app.replace('model: message.model ?? undefined', 'model: undefined') }],
    ['Chat message action focus indicator missing', { ...fixture, styles: fixture.styles.replace('.message-action-button:focus-visible', '.message-action-button:focus') }],
    ['Chat Library status does not disclose non-attachment', { ...fixture, chatWorkspace: fixture.chatWorkspace.replace('Not attached to this message', 'Available to models') }],
    ['Chat Library import no longer uses the active project', { ...fixture, app: fixture.app.replace('projectId: activeProjectId', 'projectId: null') }],
    ['Chat Library count is not refreshed into the composer', { ...fixture, app: fixture.app.replace('libraryItemCount={attachments.length}', 'libraryItemCount={0}') }],
    ['Chat local import no longer uses a busy disabled state', { ...fixture, chatWorkspace: fixture.chatWorkspace.replace('aria-busy={libraryImportBusy}', '') }],
    ['page-specific task create action is not dispatched', { ...fixture, app: fixture.app.replace('setCreateTaskRequested(true)', 'setActivePage("tasks")') }],
    ['page-specific project create action is not dispatched', { ...fixture, app: fixture.app.replace('setOpenProjectCreateRequested(true)', 'setActivePage("projects")') }],
    ['task create request cannot focus its project field', { ...fixture, agentTasksPage: fixture.agentTasksPage.replace('taskProjectSelectRef.current?.focus()', 'document.body.focus()') }],
    ['project create request cannot focus its name field', { ...fixture, secondaryPage: fixture.secondaryPage.replace('projectNameInputRef.current?.focus()', 'document.body.focus()') }],
    ['search shortcut not disclosed', { ...fixture, titleBar: fixture.titleBar.replace('title="Search (Ctrl+K / ⌘K)"', 'title="Search"') }],
    ['theme preference not restored', { ...fixture, app: fixture.app.replace('function readThemePreference(): ThemePreference', 'function missingThemePreference(): ThemePreference') }],
    ['sidebar preference not restored', { ...fixture, app: fixture.app.replace('function readSidebarCollapsed(): boolean', 'function missingSidebarPreference(): boolean') }],
    ['sidebar width preference not restored', { ...fixture, app: fixture.app.replace('function readSidebarWidth(): number | null', 'function missingSidebarWidth(): number | null') }],
    ['sidebar width preference not persisted', { ...fixture, app: fixture.app.replace('window.localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(sidebarPreferredWidth))', 'window.localStorage.setItem("sidebar-width", String(sidebarPreferredWidth))') }],
    ['sidebar resize keyboard navigation missing', { ...fixture, app: fixture.app.replace('event.key === "ArrowLeft"', 'event.key === "Left"') }],
    ['sidebar resize focus affordance missing', { ...fixture, styles: fixture.styles.replace('.sidebar-resize-handle:focus-visible::after', '.sidebar-resize-handle:focus::after') }],
    ['sidebar collapse animates layout width', { ...fixture, styles: fixture.styles.replace('.sidebar { width: var(--sidebar-width, 258px); min-width: var(--sidebar-width, 258px); }', '.sidebar { width: var(--sidebar-width, 258px); min-width: var(--sidebar-width, 258px); transition: width var(--motion-normal) var(--ease-standard); }') }],
    ['unsafe unvalidated theme preference', { ...fixture, app: fixture.app.replace('stored === "system" || stored === "light" || stored === "dark" ? stored : "light"', 'stored as ThemePreference') }],
    ['theme preference not persisted', { ...fixture, app: fixture.app.replace('window.localStorage.setItem(THEME_PREFERENCE_STORAGE_KEY, themePreference)', 'window.localStorage.setItem("theme", themePreference)') }],
    ['sidebar state not persisted', { ...fixture, app: fixture.app.replace('window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, String(sidebarCollapsed))', 'window.localStorage.setItem("sidebar", String(sidebarCollapsed))') }],
    ['last conversation restore not validated', { ...fixture, app: fixture.app.replace('conversationList.find((conversation) => conversation.id === preferredConversationId)', 'conversationList[0]') }],
    ['last project restore not validated', { ...fixture, app: fixture.app.replace('projectList.find((project) => project.id === preferredProjectId)', 'projectList[0]') }],
    ['workspace IDs written before restore completes', { ...fixture, app: fixture.app.replace('if (!workspaceRestoreComplete) return;', 'if (false) return;') }],
    ['workspace restore updates state after unmount', { ...fixture, app: fixture.app.replace('if (!active) return;\n        setWorkspaceRestoreComplete(true);', 'setWorkspaceRestoreComplete(true);') }],
    ['context labels can overflow at 980-1050 px', { ...fixture, styles: fixture.styles.replaceAll('.context-title, .context-muted { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }', '.context-title, .context-muted { white-space: normal; }') }],
    ['project metadata cannot wrap at 980-1050 px', { ...fixture, styles: fixture.styles.replaceAll('.project-card-meta { align-items: flex-start; flex-wrap: wrap; gap: 6px 10px; }', '.project-card-meta { align-items: center; flex-wrap: nowrap; }') }],
    ['medium desktop sidebar is not compacted', { ...fixture, styles: fixture.styles.replace('.sidebar:not(.sidebar-collapsed) { width: var(--sidebar-width, 242px); min-width: var(--sidebar-width, 242px); }', '.sidebar:not(.sidebar-collapsed) { width: 258px; min-width: 258px; }') }],
    ['medium desktop uses oversized content gutters', { ...fixture, styles: fixture.styles.replace('.secondary-page { padding-left: 36px; padding-right: 36px; }', '.secondary-page { padding-left: 46px; padding-right: 46px; }') }],
    ['medium desktop composer keeps wide gutters', { ...fixture, styles: fixture.styles.replace('.composer-zone { padding-left: 20px; padding-right: 20px; }', '.composer-zone { padding-left: 24px; padding-right: 24px; }') }],
    ['library feature strip remains three columns at desktop narrow width', { ...fixture, styles: fixture.styles.replace('.feature-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }', '.feature-strip { grid-template-columns: repeat(3, 1fr); }') }],
    ['MCP server configured and connected states merged', { ...fixture, pluginsPanel: fixture.pluginsPanel.replace('Configured · {server.connected ? "Connected" : "Disconnected"}', 'Connected') }],
    ['MCP trust and enabled states merged', { ...fixture, pluginsPanel: fixture.pluginsPanel.replace('{server.trusted ? "Trusted" : "Not trusted"} · Tools {server.enabled ? "enabled" : "disabled"}', 'Ready') }],
    ['MCP approval state hidden', { ...fixture, pluginsPanel: fixture.pluginsPanel.replace('<span className="status-chip pending">Pending</span>', '') }],
    ['MCP history status hidden', { ...fixture, pluginsPanel: fixture.pluginsPanel.replace('{entry.status}', '"Recorded"') }],
    ['project name title tooltip missing at desktop narrow width', { ...fixture, secondaryPage: fixture.secondaryPage.replace('<h3 title={project.name}>{project.name}</h3>', '<h3>{project.name}</h3>') }],
    ['motion preference not validated', { ...fixture, app: fixture.app.replace('stored === "system" || stored === "reduced" || stored === "full" ? stored : "system"', 'stored as MotionPreference') }],
    ['motion preference not persisted', { ...fixture, app: fixture.app.replace('window.localStorage.setItem(MOTION_PREFERENCE_STORAGE_KEY, motionPreference)', 'window.localStorage.setItem("motion", motionPreference)') }],
    ['Motion settings control missing', { ...fixture, secondaryPage: fixture.secondaryPage.replace('aria-label="Motion preference"', 'aria-label="Animation preference"') }],
    ['Follow system no longer honors OS reduced motion', { ...fixture, styles: fixture.styles.replace(':root:not([data-motion-preference="full"])', ':root') }],
    ['explicit Reduced motion no longer applies', { ...fixture, styles: fixture.styles.replace(':root[data-motion-preference="reduced"]', ':root[data-motion-preference="system"]') }],
    ['titlebar motion uses a fixed duration', { ...fixture, styles: fixture.styles.replace('transition: background var(--motion-fast) var(--ease-standard), color var(--motion-fast) var(--ease-standard);', 'transition: background .14s ease, color .14s ease;') }],
    ['task card motion uses a fixed duration', { ...fixture, styles: fixture.styles.replace('transition: border-color var(--motion-fast) var(--ease-standard), transform var(--motion-fast) var(--ease-standard), box-shadow var(--motion-fast) var(--ease-standard);', 'transition: border-color .14s ease, transform .14s ease, box-shadow .14s ease;') }],
    ['toast motion uses a fixed duration', { ...fixture, styles: fixture.styles.replace('animation: toast-in var(--motion-normal) var(--ease-standard);', 'animation: toast-in .18s ease-out;') }],
    ['toast movement uses a fixed distance', { ...fixture, styles: fixture.styles.replace('translateY(var(--motion-distance-md))', 'translateY(8px)') }],
    ['Emergency Stop inherits send transition', { ...fixture, styles: fixture.styles.replace('transition: none;', 'transition: var(--motion-fast) var(--ease-standard);') }],
    ['Emergency Stop inherits hover lift', { ...fixture, styles: fixture.styles.replace('transform: none;', 'transform: translateY(-1px);') }],
    ['status spinners use divergent hard-coded durations', { ...fixture, styles: fixture.styles.replace('animation: xyloraq-spin var(--motion-status-spin) linear infinite;', 'animation: xyloraq-spin .8s linear infinite;') }],
    ['task progress animates layout width', { ...fixture, styles: fixture.styles.replace('transition: transform var(--motion-slow) var(--ease-standard);', 'transition: width var(--motion-slow) var(--ease-standard);') }],
    ['task progress JSX changes layout width', { ...fixture, agentTasksPage: fixture.agentTasksPage.replace('style={{ transform: `scaleX(${progress / 100})` }}', 'style={{ width: `${progress}%` }}') }],
    ['sidebar nav press feedback removed', { ...fixture, styles: fixture.styles.replace('.sidebar-nav-item:active, .sidebar-project:active { transform: scale(.985); }', '') }],
    ['new chat press feedback removed', { ...fixture, styles: fixture.styles.replace('.new-chat-button:active:not(:disabled) { transform: scale(.985); }', '') }],
    ['hard-coded animation duration reintroduced', { ...fixture, styles: fixture.styles + '.motion-regression { transition: opacity .2s ease; }' }],
    ['duplicate spinner keyframe reintroduced', { ...fixture, styles: fixture.styles + '@keyframes computer-spin { to { transform: rotate(360deg); } }' }],
    ['page entry animation removed', { ...fixture, styles: fixture.styles.replace('animation: xyloraq-page-enter var(--motion-normal) var(--ease-standard) both;', 'animation: none;') }],
    ['developer approval backdrop motion removed', { ...fixture, styles: fixture.styles.replace('animation: xyloraq-backdrop-enter var(--motion-fast) var(--ease-standard) both;', 'animation: none;') }],
    ['approval card entry motion removed', { ...fixture, styles: fixture.styles.replace('.task-approval-card, .computer-approval-card, .mcp-approval-card { animation: pop-in var(--motion-fast) var(--ease-standard) both; }', '') }],
    ['developer approval content motion removed', { ...fixture, styles: fixture.styles.replace('.developer-approval-copy { animation: pop-in var(--motion-fast) var(--ease-standard) both; }', '') }],
    ['secondary route remount key removed', { ...fixture, app: fixture.app.replace('<SecondaryPage key={activePage} page={activePage}', '<SecondaryPage page={activePage}') }],
    ['extension tab content animation removed', { ...fixture, styles: fixture.styles.replace('animation: xyloraq-tab-enter var(--motion-fast) var(--ease-standard) both;', 'animation: none;') }],
    ['extension tab content uses fixed distance', { ...fixture, styles: fixture.styles.replace('@keyframes xyloraq-tab-enter { from { opacity: 0; transform: translateY(var(--motion-distance-sm)); } to { opacity: 1; transform: translateY(0); } }', '@keyframes xyloraq-tab-enter { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: translateY(0); } }') }],
    ['page entry uses fixed distance', { ...fixture, styles: fixture.styles.replace('@keyframes xyloraq-page-enter { from { opacity: 0; transform: translateY(var(--motion-distance-sm)); } to { opacity: 1; transform: translateY(0); } }', '@keyframes xyloraq-page-enter { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: translateY(0); } }') }],
    ['explicit reduced-motion override removed', { ...fixture, styles: fixture.styles.replace(':root[data-motion-preference="reduced"] * { animation: none !important; transition-duration: 0.01ms !important; }', '') }],
    ['project search unavailable', { ...fixture, app: fixture.app.replace('const filteredSearchProjects =', 'const missingSearchProjects =') }],
    ['accent-insensitive search unavailable', { ...fixture, paletteSearch: fixture.paletteSearch.replace('.replace(/[đĐ]/g, "d")', '.replace(/[đĐ]/g, "")') }],
    ['fuzzy match fallback unavailable', { ...fixture, paletteSearch: fixture.paletteSearch.replace('token.length >= 3', 'token.length > 100') }],
    ['stable ranked ordering unavailable', { ...fixture, paletteSearch: fixture.paletteSearch.replace('.sort((left, right) => right.score - left.score || left.index - right.index)', '.sort((left, right) => left.index - right.index)') }],
    ['projects bypass ranked matcher', { ...fixture, app: fixture.app.replace('rankPaletteItems(projects,', 'projects.filter(') }],
    ['conversations bypass ranked matcher', { ...fixture, app: fixture.app.replace('rankPaletteItems(conversations,', 'conversations.filter(') }],
    ['conversation search unavailable', { ...fixture, app: fixture.app.replace('const filteredSearchConversations =', 'const missingSearchConversations =') }],
    ['project result cannot open project', { ...fixture, app: fixture.app.replace('void openProject(project.id).catch', 'void navigate("projects")') }],
    ['conversation result cannot open conversation', { ...fixture, app: fixture.app.replace('void openConversation(conversation.id).catch', 'void navigate("chat")') }],
    ['task timeline drops step-linked tool actions', { ...fixture, agentTasksPage: fixture.agentTasksPage.replace('tool.stepId === step.id', 'tool.stepId === null') }],
    ['task timeline drops unlinked execution records', { ...fixture, agentTasksPage: fixture.agentTasksPage.replace('className="task-unassigned-executions"', 'className="missing-unassigned-executions"') }],
    ['unnamed complete-step icon action', { ...fixture, agentTasksPage: fixture.agentTasksPage.replace('aria-label="Mark step complete"', 'title="Mark step complete"') }],
    ['unnamed skip-step icon action', { ...fixture, agentTasksPage: fixture.agentTasksPage.replace('aria-label="Skip step"', 'title="Skip step"') }],
    ['unnamed Terminal refresh icon action', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replace('aria-label="Refresh project checks"', '') }],
    ['Tasks loading status is not announced', { ...fixture, agentTasksPage: fixture.agentTasksPage.replace('aria-live="polite"', 'aria-live="off"') }],
    ['Provider account loading is not exposed', { ...fixture, providerHubPanel: fixture.providerHubPanel.replace('runtimeReady && accountsLoading', 'accountsLoading') }],
    ['Provider account empty state ignores request completion', { ...fixture, providerHubPanel: fixture.providerHubPanel.replace('runtimeReady && !accountsLoading && !accountsError && accounts.length === 0', 'runtimeReady && accounts.length === 0') }],
    ['Provider Hub preview reports a permanent account load', { ...fixture, secondaryPage: fixture.secondaryPage.replace('!runtimeReady ? "Native desktop runtime required"', 'providerAccountsLoading ? "Loading provider accounts…"') }],
    ['MCP and Skills share one load error again', { ...fixture, pluginsPanel: fixture.pluginsPanel.replace('const [skillsLoadError, setSkillsLoadError]', 'const [loadError, setLoadError]') }],
    ['Tasks have no initial loading state', { ...fixture, agentTasksPage: fixture.agentTasksPage.replace('const [loading, setLoading] = useState(true)', 'const [loading, setLoading] = useState(false)') }],
    ['Computer Control hides the unknown initial status', { ...fixture, computerControl: fixture.computerControl.replace('statusPending = runtimeReady && !status && !statusError', 'statusPending = false') }],
    ['Task recovery warnings are not assertive', { ...fixture, agentTasksPage: fixture.agentTasksPage.replaceAll('role="alert"', 'role="note"') }],
    ['journal running state loses info color', { ...fixture, styles: fixture.styles.replace('.journal-approved, .journal-running { background: var(--status-info); }', '.journal-approved, .journal-running { background: var(--text-faint); }') }],
    ['journal dot is exposed as status text', { ...fixture, agentTasksPage: fixture.agentTasksPage.replace('aria-hidden="true"></span><small><span className={`journal-status-label', 'aria-hidden="false"></span><small><span className={`journal-status-label') }],
    ['journal status label loses outcome semantics', { ...fixture, styles: fixture.styles.replace('.journal-label-failed { color: var(--status-danger-foreground); }', '.journal-label-failed { color: var(--text-muted); }') }],
    ['journal error reuses success-result styling', { ...fixture, agentTasksPage: fixture.agentTasksPage.replace('className={`task-journal-message journal-label-${tool.status}`}', 'className="task-step-result"') }],
    ['manual recovery alert duplicates unknown outcome', { ...fixture, agentTasksPage: fixture.agentTasksPage.replace('&& !selectedTask.toolExecutions.some((tool) => tool.status === "unknown") && <div className="task-recovery-warning" role="alert">Manual recovery required', '&& <div className="task-recovery-warning" role="alert">Manual recovery required') }],
    ['duplicate inline unknown recovery message restored', { ...fixture, agentTasksPage: fixture.agentTasksPage.replace('The Agent run stopped when Xyloraq closed.', 'Safe resume is blocked because at least one workspace action has an unknown outcome.') }],
    ['Tasks empty state appears while loading', { ...fixture, agentTasksPage: fixture.agentTasksPage.replace(': loading ? null : (', ': (') }],
    ['Terminal loading status is not announced', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replaceAll('aria-live="polite"', 'aria-live="off"') }],
    ['Terminal panel height preference not persisted', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replace('function persistTerminalPanelHeight()', 'function missingTerminalPanelHeightPersistence()') }],
    ['Terminal panel keyboard resize missing', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replace('event.key === "ArrowDown"', 'event.key === "Down"') }],
    ['Terminal panel separator semantics missing', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replace('aria-orientation="horizontal"', '') }],
    ['Terminal project identity missing', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replace('className="terminal-card-project"', 'className="missing-project-identity"') }],
    ['Terminal header follows selected project instead of session project', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replace('session?.projectId ?? selectedProjectId', 'selectedProjectId') }],
    ['Terminal session status is color-only', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replace('className="terminal-session-state"', 'className="terminal-session-indicator"') }],
    ['Terminal error state has no semantic color', { ...fixture, styles: fixture.styles.replace('.terminal-session-state-error { color: var(--status-danger-foreground); }', '.terminal-session-state-error { color: var(--text-muted); }') }],
    ['Terminal panel focus affordance missing', { ...fixture, styles: fixture.styles.replace('.terminal-resize-handle:focus-visible::after', '.terminal-resize-handle:focus::after') }],
    ['Terminal panel xterm host does not flex', { ...fixture, styles: fixture.styles.replace('.terminal-xterm-host { width: 100%; flex: 1 1 auto; height: 0; min-height: 0; }', '.terminal-xterm-host { height: 340px; }') }],
    ['Terminal checks omit busy state', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replace('aria-busy={checksBusy}', 'aria-busy={false}') }],
    ['inline loading status style missing', { ...fixture, styles: fixture.styles.replace('.inline-loading-status, .developer-empty { display: flex; align-items: center; gap: 7px; min-height: 43px; color: var(--text-muted); font-size: var(--type-metadata); }', '.developer-empty { display: flex; align-items: center; gap: 7px; min-height: 43px; color: var(--text-muted); font-size: var(--type-metadata); }') }],
    ['undersized Agent task icon target', { ...fixture, styles: fixture.styles.replace('.icon-action-button { min-width: 24px; min-height: 24px;', '.icon-action-button { min-width: 18px; min-height: 18px;') }],
    ['unstyled filled-danger action', { ...fixture, styles: fixture.styles.replace('.danger-button { border: 1px solid var(--action-stop-bg); background: var(--action-stop-bg); color: var(--action-stop-text); }', '.danger-button { border: 1px solid var(--border); background: var(--action-primary-bg); color: var(--action-primary-text); }') }],
    ['unstyled outlined-danger action', { ...fixture, styles: fixture.styles.replace('.secondary-button.danger-outline { border-color: var(--action-danger-border); background: transparent; color: var(--action-danger-text); }', '.secondary-button.danger-outline { border-color: var(--border); background: transparent; color: var(--text); }') }],
    ['nullable search-dialog capture', { ...fixture, app: fixture.app.replace('const activeDialog: HTMLElement = dialog;', 'const activeDialog = searchDialogRef.current;') }],
    ['nullable Terminal-dialog capture', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replace('const activeDialog: HTMLDivElement = dialog;', 'const activeDialog = approvalDialogRef.current;') }],
    ['sidebar toggle state missing', { ...fixture, titleBar: fixture.titleBar.replace('aria-expanded={!sidebarCollapsed}', '') }],
    ['current sidebar page unannounced', { ...fixture, sidebar: fixture.sidebar.replace('aria-current={activePage === page ? "page" : undefined}', '') }],
    ['missing shared disabled field state', { ...fixture, styles: fixture.styles.replace('textarea:disabled', '') }],
    ['undersized version badge', { ...fixture, styles: fixture.styles.replace('font: 600 var(--type-metadata) var(--font-family-sans);', 'font: 600 9px var(--font-family-sans);') }],
    ['hard-coded eyebrow contrast color', { ...fixture, styles: fixture.styles.replace('.eyebrow, .page-eyebrow, .eyebrow-label { display: inline-block; color: var(--text);', '.eyebrow, .page-eyebrow, .eyebrow-label { display: inline-block; color: #8190a8;') }],
    ['light theme text token below AA contrast', { ...fixture, styles: fixture.styles.replace('--text-faint: #5f6d80;', '--text-faint: #a4acb9;') }],
    ['dark theme text token below AA contrast', { ...fixture, styles: fixture.styles.replace('--text-muted: #a3b0c2;', '--text-muted: #728096;') }],
    ['hard-coded LOCAL badge contrast color', { ...fixture, styles: fixture.styles.replace('color: var(--accent-strong); background: var(--accent-soft); font-size: var(--type-metadata);', 'color: #5d83c9; background: var(--accent-soft); font-size: var(--type-metadata);') }],
    ['undersized eyebrow label', { ...fixture, styles: fixture.styles.replace('.eyebrow, .page-eyebrow, .eyebrow-label { display: inline-block; color: var(--text); font-size: var(--type-metadata); }', '.eyebrow, .page-eyebrow, .eyebrow-label { display: inline-block; color: var(--text); font-size: 9px; }') }],
    ['undersized Computer Control approval preview', { ...fixture, styles: fixture.styles.replace('font: 500 var(--type-metadata)/1.55 var(--font-family-sans);', 'font: 500 10px/1.55 var(--font-family-sans);') }],
    ['undersized Computer Control discard target', { ...fixture, styles: fixture.styles.replace('min-width: 24px; min-height: 24px;', 'min-width: 18px; min-height: 18px;') }],
    ['unnamed Computer Control discard action', { ...fixture, computerControl: fixture.computerControl.replace('aria-label="Discard prepared action"', '') }],
    ['Computer Control state is not announced', { ...fixture, computerControl: fixture.computerControl.replace('className="computer-control-state" role="status" aria-live="polite" aria-atomic="true"', 'className="computer-control-state" aria-live="off"') }],
    ['prepared action approval region is unnamed', { ...fixture, computerControl: fixture.computerControl.replace('role="region" aria-labelledby="computer-approval-heading"', 'role="region"') }],
    ['one-time approval is not announced', { ...fixture, computerControl: fixture.computerControl.replace('id="computer-approval-heading" role="status" aria-live="polite" aria-atomic="true"', 'id="computer-approval-heading"') }],
    ['dispatched action result is not announced', { ...fixture, computerControl: fixture.computerControl.replace('className="computer-result" role="status" aria-live="polite" aria-atomic="true"', 'className="computer-result"') }],
    ['hard-coded form focus shadow', { ...fixture, styles: fixture.styles.replace('.provider-field > input:focus, .provider-field > select:focus { border-color: var(--focus-border); box-shadow: var(--focus-shadow); }', '.provider-field > input:focus, .provider-field > select:focus { border-color: var(--focus-border); box-shadow: 0 0 0 3px rgba(80,121,207,.08); }') }],
    ['hard-coded Chat composer focus color', { ...fixture, styles: fixture.styles.replace('.composer:focus-within { border-color: var(--focus-border); box-shadow: var(--focus-shadow); }', '.composer:focus-within { border-color: #c0cfee; box-shadow: 0 0 0 3px rgba(80,121,207,.08); }') }],
    ['Chat composer base elevation bypasses theme token', { ...fixture, styles: fixture.styles.replace('box-shadow: var(--elevation-composer);', 'box-shadow: 0 7px 25px rgba(36,50,78,.075);') }],
    ['dark Chat composer elevation token missing', { ...fixture, styles: fixture.styles.replace('--accent-strong: #8bb0fa; --elevation-composer: 0 7px 25px rgba(0, 0, 0, .24), 0 1px 2px rgba(0, 0, 0, .16); }', '--accent-strong: #8bb0fa; }') }],
    ['system-dark Chat composer elevation token missing', { ...fixture, styles: fixture.styles.replace('@media (prefers-color-scheme: dark) { :root:not([data-theme]) { --elevation-composer: 0 7px 25px rgba(0, 0, 0, .24), 0 1px 2px rgba(0, 0, 0, .16); } }', '@media (prefers-color-scheme: dark) { :root:not([data-theme]) { } }') }],
    ['forced-colors Chat composer elevation remains decorative', { ...fixture, styles: fixture.styles.replace('--elevation-composer: none;', '--elevation-composer: 0 7px 25px rgba(0, 0, 0, .24);') }],
    ['Chat composer placeholder uses a fixed color', { ...fixture, styles: fixture.styles.replace('.composer textarea::placeholder { color: var(--color-text-tertiary); }', '.composer textarea::placeholder { color: #a0a9b8; }') }],
    ['Chat context icon uses a fixed accent color', { ...fixture, styles: fixture.styles.replace('.context-icon { color: var(--accent-strong); }', '.context-icon { color: #587dd0; }') }],
    ['Chat starter icon uses a fixed accent color', { ...fixture, styles: fixture.styles.replace('.starter-card-icon { color: var(--accent-strong); }', '.starter-card-icon { color: #5b7fc9; }') }],
    ['model symbol uses a fixed accent color', { ...fixture, styles: fixture.styles.replace('.model-symbol { color: var(--accent-strong); }', '.model-symbol { color: #6686d1; }') }],
    ['model and mode option icons use a fixed accent color', { ...fixture, styles: fixture.styles.replace('.option-icon, .mode-option-icon { color: var(--accent-strong); }', '.option-icon, .mode-option-icon { color: #6285ce; }') }],
    ['popover empty icon uses a fixed accent color', { ...fixture, styles: fixture.styles.replace('.popover-empty svg { color: var(--accent-strong); }', '.popover-empty svg { color: #8c9bc0; }') }],
    ['empty page icon uses a fixed accent color', { ...fixture, styles: fixture.styles.replace('.empty-page-icon { color: var(--accent-strong); }', '.empty-page-icon { color: #6889ce; }') }],
    ['plugin intro icon uses a fixed accent color', { ...fixture, styles: fixture.styles.replace('.plugin-intro-icon { color: var(--accent-strong); }', '.plugin-intro-icon { color: #6a82c3; }') }],
    ['feature list icon uses a fixed accent color', { ...fixture, styles: fixture.styles.replace('.feature-list-icon { color: var(--accent-strong); }', '.feature-list-icon { color: #6985c8; }') }],
    ['Skills location icon uses a fixed accent color', { ...fixture, styles: fixture.styles.replace('.skills-location-card > svg { color: var(--accent-strong); }', '.skills-location-card > svg { color: #7189c2; }') }],
    ['Skill card icon uses a fixed accent color', { ...fixture, styles: fixture.styles.replace('.skill-card-icon { color: var(--accent-strong); }', '.skill-card-icon { color: #6988ce; }') }],
    ['missing forced-colors focus fallback', { ...fixture, styles: fixture.styles.replace('--focus-shadow: none;', '--focus-shadow: 0 0 0 3px rgba(80,121,207,.08);') }],
    ['hard-coded extension status color', { ...fixture, styles: fixture.styles.replace('.extension-state-dot.enabled { background: var(--status-success); }', '.extension-state-dot.enabled { background: #3fa77b; }') }],
    ['extension tabs lack keyboard navigation', { ...fixture, pluginsPanel: fixture.pluginsPanel.replace('ArrowLeft', 'ArrowDown') }],
    ['shared page-state alert semantics missing', { ...fixture, pageStateNotice: fixture.pageStateNotice.replace('role={kind === "error" ? "alert" : "status"}', 'role="status"') }],
    ['contextual Computer Control capture action missing', { ...fixture, app: fixture.app.replace('id: "capture-desktop"', 'id: "missing-capture-desktop"') }],
    ['Terminal quick action is not one-shot', { ...fixture, terminalWorkspace: fixture.terminalWorkspace.replace('startSessionRequestConsumedRef.current = true', 'startSessionRequested && startSession()') }],
    ['Computer capture quick action is not one-shot', { ...fixture, computerControl: fixture.computerControl.replace('captureRequestConsumedRef.current = true', 'captureRequested && takeCapture()') }],
    ['Plan mode not routed to Tasks', { ...fixture, chatWorkspace: fixture.chatWorkspace.replace('actionPage: "tasks"', 'available: false') }],
    ['Agent mode stale unavailable copy', { ...fixture, chatWorkspace: fixture.chatWorkspace.replace('Run a bounded task', 'Agent execution is not implemented yet') }],
  ];
  const validFixtureErrors = validateUiConsistency(fixture);
  if (validFixtureErrors.length) throw new Error(`Valid UI consistency fixture rejected: ${validFixtureErrors.join(' | ')}`);
  for (const [label, candidate] of unsafe) {
    if (validateUiConsistency(candidate).length === 0) throw new Error(`Unsafe UI fixture accepted: ${label}`);
  }
  console.log(`UI consistency self-test passed (${unsafe.length} unsafe fixtures rejected).`);
  process.exit(0);
}

const pkg = JSON.parse(read('package.json'));
const errors = validateUiConsistency({
  version: pkg.version,
  app: read('src/App.tsx'),
  paletteSearch: read('src/lib/paletteSearch.mjs'),
  terminalWorkspace: read('src/components/TerminalWorkspace.tsx'),
  agentTasksPage: read('src/components/AgentTasksPage.tsx'),
  computerControl: read('src/components/ComputerControlPanel.tsx'),
  secondaryPage: read('src/components/SecondaryPage.tsx'),
  titleBar: read('src/components/TitleBar.tsx'),
  sidebar: read('src/components/Sidebar.tsx'),
  chatWorkspace: read('src/components/ChatWorkspace.tsx'),
  pluginsPanel: read('src/components/PluginsPanel.tsx'),
  providerHubPanel: read('src/components/ProviderHubPanel.tsx'),
  projectPermissionPanel: read('src/components/ProjectPermissionPanel.tsx'),
  terminalTypes: read('src/lib/terminalTypes.ts'),
  computerTypes: read('src/lib/computerTypes.ts'),
  agentTypes: read('src/lib/agentTypes.ts'),
  pluginTypes: read('src/lib/pluginTypes.ts'),
  appPreferences: read('src/hooks/useAppPreferences.ts'),
  toastHook: read('src/hooks/useToast.ts'),
  providerHubHook: read('src/hooks/useProviderHub.ts'),
  workspaceHook: read('src/hooks/useWorkspaceRecords.ts'),
  nativeBridge: read('src/lib/nativeBridge.ts'),
  styleEntry: read('src/styles/index.css'),
  styles: [
    'tokens-base.css',
    'shell-layout.css',
    'feature-styles.css',
    'shared-components.css',
  ].map((name) => read(`src/styles/${name}`)).join('\n'),
  credentials: read('src-tauri/src/credentials.rs'),
  providers: read('src-tauri/src/providers/mod.rs'),
  readme: read('README.md'),
  pageHeading: read('src/components/PageHeading.tsx'),
  pageStateNotice: read('src/components/PageStateNotice.tsx'),
});
if (errors.length) {
  console.error('UI/source consistency check failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}
console.log(`UI/source consistency check passed for Xyloraq ${pkg.version}.`);
