import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { after, test } from "node:test";
import { createTsxRuntime } from "../helpers/tsxRuntime.mjs";

const runtime = await createTsxRuntime();
const terminalWorkspaceSource = await readFile(new URL("../../src/components/TerminalWorkspace.tsx", import.meta.url), "utf8");
const sidebarSource = await readFile(new URL("../../src/components/Sidebar.tsx", import.meta.url), "utf8");
const sidebarResizeSource = await readFile(new URL("../../src/lib/sidebarResize.ts", import.meta.url), "utf8");
const tauriE2eWorkflowSource = await readFile(new URL("../../.github/workflows/tauri-e2e.yml", import.meta.url), "utf8");
const tauriWdioConfigSource = await readFile(new URL("../../wdio.tauri.conf.mjs", import.meta.url), "utf8");
const pluginsPanelSource = await readFile(new URL("../../src/components/PluginsPanel.tsx", import.meta.url), "utf8");
const libraryPageSource = await readFile(new URL("../../src/components/LibraryPage.tsx", import.meta.url), "utf8");
const computerControlPanelSource = await readFile(new URL("../../src/components/ComputerControlPanel.tsx", import.meta.url), "utf8");
const providerHubPanelSource = await readFile(new URL("../../src/components/ProviderHubPanel.tsx", import.meta.url), "utf8");
const providerAccountPanelSource = await readFile(new URL("../../src/components/ProviderAccountPanel.tsx", import.meta.url), "utf8");
const searchPaletteSource = await readFile(new URL("../../src/components/SearchPalette.tsx", import.meta.url), "utf8");
const agentTasksPageSource = await readFile(new URL("../../src/components/AgentTasksPage.tsx", import.meta.url), "utf8");
const mainEntrySource = await readFile(new URL("../../src/main.tsx", import.meta.url), "utf8");
const desktopE2eSource = await readFile(new URL("../../tests/e2e/desktop-shell.e2e.mjs", import.meta.url), "utf8");
const motionStyles = await Promise.all([
  readFile(new URL("../../src/styles/tokens-base.css", import.meta.url), "utf8"),
  readFile(new URL("../../src/styles/shell-components.css", import.meta.url), "utf8"),
  readFile(new URL("../../src/styles/feature-styles.css", import.meta.url), "utf8"),
  readFile(new URL("../../src/styles/chat-markdown.css", import.meta.url), "utf8"),
  readFile(new URL("../../src/styles/motion-accessibility.css", import.meta.url), "utf8"),
]);
after(() => runtime.dispose());

await runtime.copy("src/lib/paletteSearch.mjs");
await runtime.load("src/lib/tauriCommands.ts");
await runtime.load("src/lib/errorText.ts");
const agentBudgets = await runtime.load("src/lib/agentBudgets.ts");
const { DEFAULT_AGENT_BUDGET, validateAndBuildAgentBudget } = agentBudgets;
const dialogKeyboard = await runtime.load("src/lib/dialogKeyboard.ts");
const chatHistory = await runtime.load("src/lib/chatHistory.ts");
const chatScroll = await runtime.load("src/lib/chatScroll.ts");
const composerSizing = await runtime.load("src/lib/composerSizing.ts");
const sidebarResize = await runtime.load("src/lib/sidebarResize.ts");
const { getNextSidebarWidth } = sidebarResize;
const workModeMenu = await runtime.load("src/lib/workModeMenu.ts");
const { getNextMenuFocusIndex, workModeMenuOptions } = workModeMenu;
const { getComposerTextareaLayout } = composerSizing;
const mcpServerSearch = await runtime.load("src/lib/mcpServerSearch.ts");
const promptAttachmentTools = await runtime.load("src/lib/promptAttachments.ts");
const { filterMcpServers } = mcpServerSearch;
const { addPromptAttachment, buildMessageWithPromptAttachments, stripPromptAttachmentMarkup } = promptAttachmentTools;
const { isAwayFromLatest } = chatScroll;
const { buildProviderHistory } = chatHistory;
const agentJournal = await runtime.load("src/lib/agentJournal.ts");
const { groupToolExecutionsByStep, describeToolExecution, formatToolExecutionElapsed, getAgentStepResultTone, buildWorkspaceTextDiff } = agentJournal;
await runtime.load("src/lib/data.ts");
const { default: PageEmptyState } = await runtime.load("src/components/PageEmptyState.tsx");
const { default: SkeletonBlock } = await runtime.load("src/components/SkeletonBlock.tsx");
const { default: Tooltip } = await runtime.load("src/components/Tooltip.tsx");
const syntaxHighlighter = await runtime.load("src/lib/syntaxHighlight.ts");
const { highlightCode } = syntaxHighlighter;
const { default: MarkdownContent } = await runtime.load("src/components/MarkdownContent.tsx");
await runtime.load("src/components/ChatBrowserSection.tsx");
await runtime.load("src/components/RemoteExtensionsSection.tsx");
await runtime.load("src/components/AutomationInboxPanel.tsx");
const { default: AgentChatPanel } = await runtime.load("src/components/AgentChatPanel.tsx");
const { default: ChatWorkspace } = await runtime.load("src/components/ChatWorkspace.tsx");
const { default: PageHeading } = await runtime.load("src/components/PageHeading.tsx");
const [{ default: TitleBar }, { default: Sidebar }, { default: SearchPalette }, { default: AgentTasksPage }, { default: SkillsPanel }, { default: ComputerControlPanel }, { default: ProviderHubPanel }, { default: SettingsPage }, { default: ProjectsPage }, { default: LibraryPage }, { default: ProjectPermissionPanel }, { buildSearchPaletteResults }, focusManagement] = await Promise.all([
  runtime.load("src/components/TitleBar.tsx"),
  runtime.load("src/components/Sidebar.tsx"),
  runtime.load("src/components/SearchPalette.tsx"),
  runtime.load("src/components/AgentTasksPage.tsx"),
  runtime.load("src/components/SkillsPanel.tsx"),
  runtime.load("src/components/ComputerControlPanel.tsx"),
  runtime.load("src/components/ProviderHubPanel.tsx"),
  runtime.load("src/components/SettingsPage.tsx"),
  runtime.load("src/components/ProjectsPage.tsx"),
  runtime.load("src/components/LibraryPage.tsx"),
  runtime.load("src/components/ProjectPermissionPanel.tsx"),
  runtime.load("src/lib/searchPaletteModel.ts"),
  runtime.load("src/lib/focusManagement.ts"),
]);
const { canReceiveFocus, restoreFocus } = focusManagement;
const { dismissDialogOnEscape, trapDialogTab } = dialogKeyboard;

test("MCP server search filters by name, executable and transport without inspecting environment values", () => {
  const servers = [
    { id: "fs", name: "Filesystem", command: "node.exe", transport: "stdio", envKeys: ["API_TOKEN"] },
    { id: "git", name: "GitHub bridge", command: "github-mcp.exe", transport: "stdio", envKeys: ["GITHUB_TOKEN"] },
    { id: "web", name: "Remote relay", command: "https://mcp.example.invalid", transport: "http", envKeys: [] },
  ];

  assert.deepEqual(filterMcpServers(servers, ""), servers);
  assert.deepEqual(filterMcpServers(servers, "  FILESYSTEM "), [servers[0]]);
  assert.deepEqual(filterMcpServers(servers, "github-mcp"), [servers[1]]);
  assert.deepEqual(filterMcpServers(servers, "HTTP"), [servers[2]]);
  assert.deepEqual(filterMcpServers(servers, "private-token-value"), []);
});

test("Manual Tauri E2E pins an exact WebView2-matched EdgeDriver on PATH", () => {
  assert.match(tauriE2eWorkflowSource, /workflow_dispatch:/);
  assert.match(tauriE2eWorkflowSource, /https:\/\/msedgedriver\.microsoft\.com\/\$driverVersion\/edgedriver_win64\.zip/);
  assert.match(tauriE2eWorkflowSource, /Add-Content -Path \$env:GITHUB_PATH -Value \$driver\.DirectoryName/);
  assert.match(tauriE2eWorkflowSource, /Get-Command "msedgedriver\.exe"/);
  assert.match(tauriE2eWorkflowSource, /versionOutput -notmatch \[regex\]::Escape\(\$expectedVersion\)/);
  assert.match(tauriWdioConfigSource, /autoDownloadEdgeDriver: false/);
  assert.doesNotMatch(tauriWdioConfigSource, /edgeDriverVersion:/);
});

test("Terminal project-check results expose native outcome, duration, truncation and output states", () => {
  assert.match(terminalWorkspaceSource, /developer-result-card developer-result-\$\{result\.success \? "succeeded" : result\.timedOut \? "timed-out" : "failed"\}/);
  assert.match(terminalWorkspaceSource, /aria-label="Project check result" aria-live="polite"/);
  assert.ok(terminalWorkspaceSource.includes('result.success ? "Completed successfully" : result.timedOut ? "Timed out" : '));
  assert.match(terminalWorkspaceSource, /Output was truncated at 1\.5 MB/);
  assert.match(terminalWorkspaceSource, /aria-label="Captured project check output"/);
  assert.match(terminalWorkspaceSource, /Copy output to terminal/);
  assert.match(terminalWorkspaceSource, /Refresh available project checks/);
  assert.match(terminalWorkspaceSource, /Dismiss result/);
});

test("Agent, Computer Control, provider keys and Search icon actions use Tooltips", () => {
  assert.ok(agentTasksPageSource.includes('Tooltip label="Mark step complete"'));
  assert.ok(agentTasksPageSource.includes('Tooltip label="Skip step"'));
  assert.ok(computerControlPanelSource.includes('Tooltip label="Discard prepared action"'));
  assert.ok(providerHubPanelSource.includes('Tooltip label={visible ? "Hide API key" : "Show API key"}'));
  assert.ok(providerAccountPanelSource.includes('Tooltip label={visible ? "Hide API key" : "Show API key"}'));
  assert.ok(searchPaletteSource.includes('Tooltip label="Close search"'));
});

test("MCP and Library icon-only actions use the shared Tooltip primitive", () => {
  assert.match(pluginsPanelSource, /Tooltip label="Refresh extensions"/);
  assert.match(pluginsPanelSource, /Tooltip label="Clear MCP server search"/);
  assert.match(pluginsPanelSource, /Tooltip label="Remove MCP server"/);
  assert.match(pluginsPanelSource, /Tooltip label="Cancel MCP launch"/);
  assert.match(libraryPageSource, /Tooltip label="Remove reference from Library"/);
});

test("Tooltip adds an accessible description and remains connected to its trigger", () => {
  const markup = renderToStaticMarkup(React.createElement(Tooltip, {
    label: "Show grid view",
    children: React.createElement("button", {
      type: "button",
      "aria-label": "Show grid view",
    }, "Grid"),
  }));
  const id = markup.match(/<span id="([^"]+)" class="ui-tooltip-content" role="tooltip">/)?.[1];
  assert.ok(id, "Tooltip must render a described tooltip node.");
  assert.match(markup, new RegExp('aria-describedby="' + id + '"'));
  assert.match(markup, /Show grid view/);
  assert.match(markup, /ui-tooltip-anchor/);

  const blockMarkup = renderToStaticMarkup(React.createElement(Tooltip, {
    label: "Open section",
    block: true,
    children: React.createElement("button", { type: "button" }, "Open"),
  }));
  assert.match(blockMarkup, /class="ui-tooltip-anchor ui-tooltip-anchor-block"/);

  const rightMarkup = renderToStaticMarkup(React.createElement(Tooltip, {
    label: "Open section",
    side: "right",
    children: React.createElement("button", { type: "button" }, "Open"),
  }));
  assert.match(rightMarkup, /class="ui-tooltip-content ui-tooltip-right"/);

  const disabledMarkup = renderToStaticMarkup(React.createElement(Tooltip, {
    label: "Hidden hint",
    enabled: false,
    children: React.createElement("button", { type: "button" }, "Open"),
  }));
  assert.doesNotMatch(disabledMarkup, /ui-tooltip-content/);
});

test("Shared UI variants cover actions, status, chips, cards and reusable empty/loading states", () => {
  const shell = motionStyles[1];
  const feature = motionStyles[2];
  assert.match(shell, /\.primary-button/);
  assert.match(shell, /\.secondary-button/);
  assert.match(shell, /\.danger-button/);
  assert.match(feature, /\.icon-button/);
  assert.match(feature, /\.icon-danger-button/);
  assert.match(shell, /\.status-chip/);
  assert.match(shell, /\.empty-page-card/);
  assert.match(feature, /\.composer-attachment-chip/);
  assert.match(feature, /\.library-file-card/);
  assert.match(feature, /\.ui-tooltip-anchor-block/);
  assert.match(feature, /\.ui-tooltip-right/);
  assert.match(feature, /\.mcp-server-card/);
  assert.match(feature, /\.skill-card/);
  assert.match(feature, /\.task-result-card/);
  assert.match(feature, /\.task-step-row > \.ui-tooltip-anchor/);

  const emptyMarkup = renderToStaticMarkup(React.createElement(PageEmptyState, {
    icon: React.createElement("span", null, "X"),
    title: "No local items",
    description: "Add an item to begin.",
  }));
  assert.match(emptyMarkup, /class="empty-page-card"/);
  assert.match(emptyMarkup, /No local items/);
  assert.match(emptyMarkup, /Add an item to begin/);

  const skeletonMarkup = renderToStaticMarkup(React.createElement(SkeletonBlock, {
    variant: "card",
  }));
  assert.match(skeletonMarkup, /ui-skeleton ui-skeleton-card/);
  assert.match(skeletonMarkup, /aria-hidden="true"/);
});

test("Typography tokens establish a readable application hierarchy", () => {
  const tokens = motionStyles[0];
  assert.match(tokens, /--type-body:\s*15px/);
  assert.match(tokens, /--type-control:\s*14px/);
  assert.match(tokens, /--type-label:\s*13px/);
  assert.match(tokens, /--type-metadata:\s*12px/);
  assert.match(tokens, /--type-caption:\s*11px/);
  assert.match(tokens, /--type-page-title:\s*clamp\(24px, 3vw, 32px\)/);
  assert.match(tokens, /--type-section-title:\s*20px/);
});

test("Composer surface uses clear focus hierarchy and reduced-motion-aware feedback", () => {
  const feature = motionStyles[2];
  const accessibility = motionStyles[4];
  assert.match(feature, /\.composer:focus-within \.composer-toolbar/);
  assert.match(feature, /\.composer:focus-within textarea/);
  assert.match(feature, /composer-context-in var\(--motion-message\) var\(--ease-enter\)/);
  assert.match(feature, /\.send-button:active:not\(:disabled\)/);
  assert.match(feature, /\.composer-icon-button:focus-visible/);
  assert.match(accessibility, /\.composer-icon-button[\s\S]*transition-property:[\s\S]*transform/);
  assert.match(accessibility, /data-motion-preference="reduced"[\s\S]*animation: none !important/);
});

test("Motion system uses shared CSS timings and honors System, Reduced and Full preferences", () => {
  const [tokens, shell, feature, chat, accessibility] = motionStyles;

  assert.match(tokens, /--motion-feedback:\s*120ms/);
  assert.match(tokens, /--motion-popover:\s*160ms/);
  assert.match(tokens, /--motion-message:\s*180ms/);
  assert.match(tokens, /--motion-layout:\s*220ms/);
  assert.match(tokens, /--ease-enter:\s*cubic-bezier/);
  assert.match(tokens, /--ease-exit:\s*cubic-bezier/);

  assert.match(shell, /animation: pop-in var\(--motion-popover\) var\(--ease-enter\)/);
  assert.match(shell, /animation: toast-in var\(--motion-message\) var\(--ease-enter\)/);
  assert.match(shell, /\.sidebar-label[\s\S]*transition:[\s\S]*var\(--motion-feedback\)/);
  assert.match(feature, /agent-progress-track > span[\s\S]*transition: transform var\(--motion-layout\)/);
  assert.match(feature, /\.task-result-card[\s\S]*transition:[\s\S]*var\(--motion-feedback\)/);
  assert.match(feature, /\.status-running \{ color: var\(--status-info-foreground\); background: var\(--status-info-background\); \}/);
  assert.match(feature, /\.agent-task-status\.status-running::before[\s\S]*animation: agent-status-pulse 1\.5s/);
  assert.match(feature, /@keyframes agent-status-pulse[\s\S]*opacity:[\s\S]*transform:/);
  assert.match(feature, /\.task-journal-groups,\s*\.task-approval-section[\s\S]*animation: pop-in var\(--motion-message\) var\(--ease-enter\)/);
  assert.match(chat, /\.message-row \.message-actions[\s\S]*opacity: 0[\s\S]*transition:[\s\S]*opacity var\(--motion-feedback\)[\s\S]*transform var\(--motion-feedback\)/);
  assert.match(chat, /\.message-row:hover \.message-actions,[\s\S]*pointer-events: auto/);
  assert.doesNotMatch(chat, /message-action-in/);
  assert.match(chat, /opacity var\(--motion-feedback\)[\s\S]*transform var\(--motion-feedback\)/);
  assert.match(shell, /\.message-actions \{[\s\S]*border: 1px solid var\(--border\)[\s\S]*background: var\(--surface-soft\)/);
  assert.match(shell, /\.message-action-button \{[\s\S]*min-height: 27px[\s\S]*transform var\(--motion-feedback\)/);

  assert.match(accessibility, /data-motion-preference="reduced"[\s\S]*animation: none !important/);
  assert.match(accessibility, /prefers-reduced-motion:\s*reduce/);
  assert.match(accessibility, /:root:not\(\[data-motion-preference="full"\]\)/);
  assert.match(accessibility, /transition-duration: 0\.01ms !important/);
  assert.doesNotMatch(accessibility, /:root\[data-motion-preference="full"\][\s\S]*animation:\s*none !important/);
});

test("Prompt attachment context validates limits, persists with messages and keeps file data untrusted", () => {
  const makeAttachment = (id, name, content = "small local note") => ({
    attachmentId: id,
    displayName: name,
    extension: "txt",
    sizeBytes: Buffer.byteLength(content, "utf8"),
    content,
  });

  const first = makeAttachment("attachment-one", "notes.txt", "Remember the release date.");
  const second = makeAttachment("attachment-two", "script.py", "print('hello')");
  const addedFirst = addPromptAttachment([], first);
  assert.equal(addedFirst.error, null);
  assert.equal(addedFirst.attachments.length, 1);

  const duplicate = addPromptAttachment(addedFirst.attachments, first);
  assert.equal(duplicate.error, null);
  assert.equal(duplicate.attachments.length, 1);

  const addedSecond = addPromptAttachment(addedFirst.attachments, second);
  assert.equal(addedSecond.error, null);
  assert.equal(addedSecond.attachments.length, 2);

  const invalid = addPromptAttachment([], { ...first, extension: "exe" });
  assert.match(invalid.error, /Only supported text and source files/);

  const mismatchedSize = addPromptAttachment([], { ...first, sizeBytes: 500000 });
  assert.match(mismatchedSize.error, /size did not match/);

  const oversizedContent = "x".repeat(128 * 1024 + 1);
  const oversized = addPromptAttachment([], {
    ...first,
    content: oversizedContent,
    sizeBytes: Buffer.byteLength(oversizedContent, "utf8"),
  });
  assert.match(oversized.error, /safe preview limit/);

  const tooMany = addPromptAttachment(
    [first, second, makeAttachment("attachment-three", "third.md")],
    makeAttachment("attachment-four", "fourth.txt"),
  );
  assert.match(tooMany.error, /up to 3 local text files/);

  const message = buildMessageWithPromptAttachments("Summarize these notes.", [first, second]);
  assert.match(message, /Summarize these notes\./);
  assert.match(message, /untrusted reference data/);
  assert.match(message, /:::xyloraq-attachment attachment-one notes\.txt txt/);
  assert.match(message, /Remember the release date\./);

  const copied = stripPromptAttachmentMarkup(message);
  assert.match(copied, /Attached local file: notes\.txt/);
  assert.match(copied, /Attached local file: script\.py/);
  assert.doesNotMatch(copied, /:::xyloraq-/);
  assert.doesNotMatch(copied, /Remember the release date/);
});

test("MarkdownContent renders attached prompt files as collapsed escaped reference blocks", () => {
  const attachment = {
    attachmentId: "attachment-markdown",
    displayName: "unsafe <notes>.txt",
    extension: "txt",
    sizeBytes: 14,
    content: "<script>alert(1)</script>",
  };
  const prompt = buildMessageWithPromptAttachments("Review this file.", [attachment]);
  const markup = renderToStaticMarkup(React.createElement(MarkdownContent, {
    content: prompt,
    onToast: () => {},
  }));

  assert.match(markup, /<details class="markdown-attachment-block">/);
  assert.match(markup, /unsafe &lt;notes&gt;\.txt/);
  assert.match(markup, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(markup, /<script>alert\(1\)<\/script>/);
});

function collectElements(node, output = []) {
  if (Array.isArray(node)) {
    for (const child of node) collectElements(child, output);
    return output;
  }
  if (!React.isValidElement(node)) return output;
  output.push(node);
  collectElements(node.props.children, output);
  return output;
}

function findElement(tree, predicate, description) {
  const element = collectElements(tree).find(predicate);
  assert.ok(element, `Expected to find ${description}`);
  return element;
}

function findButton(tree, accessibleName) {
  return findElement(
    tree,
    (element) => element.type === "button" && element.props["aria-label"] === accessibleName,
    `button named "${accessibleName}"`,
  );
}

test("TitleBar exposes named window controls and dispatches their callbacks", () => {
  const calls = { sidebar: 0, search: 0, notifications: 0, window: [] };
  const props = {
    sidebarCollapsed: true,
    versionLabel: "1.0.0",
    onToggleSidebar: () => { calls.sidebar += 1; },
    onSearch: () => { calls.search += 1; },
    onNotify: () => { calls.notifications += 1; },
    onWindowAction: (action) => { calls.window.push(action); },
  };
  const tree = TitleBar(props);
  const sidebarToggle = findButton(tree, "Expand sidebar");

  assert.equal(sidebarToggle.props["aria-expanded"], false);
  assert.equal(sidebarToggle.props["aria-controls"], "main-sidebar");
  sidebarToggle.props.onClick();
  findButton(tree, "Search").props.onClick();
  findButton(tree, "Notifications").props.onClick();
  findButton(tree, "Minimize").props.onClick();
  findButton(tree, "Maximize or restore").props.onClick();
  findButton(tree, "Close").props.onClick();

  assert.deepEqual(calls, {
    sidebar: 1,
    search: 1,
    notifications: 1,
    window: ["minimize", "maximize", "close"],
  });
  assert.match(renderToStaticMarkup(React.createElement(TitleBar, props)), /aria-label="Expand sidebar"/);
});

test("Sidebar keeps collapsed navigation names and selection state accessible and exposes the local profile menu", () => {
  const props = {
    activePage: "accounts",
    collapsed: true,
    expandedWidth: 256,
    onExpandedWidthChange: () => {},
    activeConversationId: "conversation-1",
    activeProjectId: "project-1",
    conversations: [
      {
        id: "conversation-1",
        title: "Release review",
        projectId: "project-1",
        createdAt: 1,
        updatedAt: 2,
        messageCount: 1,
        preview: "Release notes",
        pinnedAt: 3,
        archivedAt: null,
        lockedAt: null,
      },
      {
        id: "conversation-2",
        title: "Recent work",
        projectId: null,
        createdAt: 1,
        updatedAt: 1,
        messageCount: 0,
        preview: null,
        pinnedAt: null,
        archivedAt: null,
        lockedAt: null,
      },
    ],
    archivedConversations: [
      {
        id: "conversation-3",
        title: "Old experiment",
        projectId: null,
        createdAt: 1,
        updatedAt: 1,
        messageCount: 2,
        preview: "Archived note",
        pinnedAt: null,
        archivedAt: 4,
        lockedAt: null,
      },
    ],
    onRenameConversation: () => {},
    onTogglePinConversation: () => {},
    onArchiveConversation: () => {},
    onToggleConversationLock: () => {},
    onMoveConversation: () => {},
    onShareConversation: () => {},
    onDeleteConversation: () => {},
    projects: [{ id: "project-1", name: "Xyloraq", rootPath: "C:\\Work\\Xyloraq" }],
    profileMenuOpen: false,
    profileMenuAnchorRef: { current: null },
    profileTriggerRef: { current: null },
    runtimeReady: true,
    configuredProviderAccountCount: 2,
    availableModelCount: 17,
    onToggleProfileMenu: () => {},
    onCloseProfileMenu: () => {},
    onOpenSettingsSection: () => {},
    onQuit: () => {},
    onNavigate: () => {},
    onNewChat: () => {},
    onSelectConversation: () => {},
    onSelectProject: () => {},
    onClearProject: () => {},
  };

  const collapsedMarkup = renderToStaticMarkup(React.createElement(Sidebar, props));
  assert.ok((collapsedMarkup.match(/ui-tooltip-content/g) || []).length >= 11);
  assert.doesNotMatch(collapsedMarkup, /Computer Control|Terminal/);
  assert.match(collapsedMarkup, /aria-label="Open project Xyloraq"/);
  assert.match(collapsedMarkup, /aria-label="Open conversation Release review"/);
  assert.match(collapsedMarkup, /aria-current="page"/);
  assert.match(collapsedMarkup, /aria-pressed="true"/);
  assert.doesNotMatch(collapsedMarkup, /C:.*Xyloraq/);
  assert.match(collapsedMarkup, /role="separator"/);
  assert.match(collapsedMarkup, /aria-controls="main-sidebar"/);
  assert.match(collapsedMarkup, /aria-valuemin="224"/);
  assert.match(collapsedMarkup, /aria-valuemax="360"/);
  assert.match(collapsedMarkup, /aria-valuenow="256"/);
  assert.match(collapsedMarkup, /tabindex="-1"/);
  assert.match(collapsedMarkup, /aria-label="Pinned conversations"/);
  assert.match(collapsedMarkup, /aria-label="Recent conversations"/);
  assert.match(collapsedMarkup, /aria-label="Archived conversations"/);

  const expandedMarkup = renderToStaticMarkup(React.createElement(Sidebar, { ...props, collapsed: false }));
  assert.equal((expandedMarkup.match(/ui-tooltip-content/g) || []).length, 2);
  assert.match(expandedMarkup, /aria-valuenow="256"/);
  assert.match(expandedMarkup, /tabindex="0"/);
  assert.match(expandedMarkup, /Conversation actions for Release review/);
  assert.match(expandedMarkup, /aria-haspopup="menu"/);
  assert.match(expandedMarkup, /Pinned/);
  assert.match(expandedMarkup, /Recents/);
  assert.match(expandedMarkup, /Archived \(1\)/);

  const profileMarkup = renderToStaticMarkup(React.createElement(Sidebar, { ...props, profileMenuOpen: true }));
  assert.match(profileMarkup, /role="menu"/);
  assert.match(profileMarkup, /Local workspace menu/);
  assert.match(profileMarkup, /Desktop runtime ready/);
  assert.match(profileMarkup, /Configured accounts/);
  assert.match(profileMarkup, /Available models/);
  assert.match(profileMarkup, /Personal Xyloraq workspace/);
  assert.match(profileMarkup, /Local history · Requests go to the selected AI provider when sent/);
  assert.match(profileMarkup, /Diagnostics/);
  assert.match(profileMarkup, /About Xyloraq/);
  assert.match(profileMarkup, /Quit Xyloraq/);

  const previewMarkup = renderToStaticMarkup(React.createElement(Sidebar, {
    ...props,
    profileMenuOpen: true,
    runtimeReady: false,
  }));
  assert.match(previewMarkup, /Quit Xyloraq/);
  const calculatedWidths = [
    getNextSidebarWidth(256, "ArrowRight", false),
    getNextSidebarWidth(256, "ArrowLeft", true),
    getNextSidebarWidth(256, "Home", false),
    getNextSidebarWidth(256, "End", false),
  ];
  assert.deepEqual(calculatedWidths, [264, 232, 224, 360]);
  assert.equal(getNextSidebarWidth(224, "ArrowLeft", false), 224);
  assert.equal(getNextSidebarWidth(360, "ArrowRight", false), 360);
  assert.equal(getNextSidebarWidth(256, "Escape", false), null);
  assert.match(sidebarSource, /handleResizeKeyDown/);
  assert.match(sidebarResizeSource, /ArrowRight/);
  assert.match(sidebarResizeSource, /ArrowLeft/);
  assert.match(sidebarSource, /onExpandedWidthChange\(/);
  assert.match(sidebarSource, /onCloseProfileMenu\(\)/);
  assert.match(sidebarSource, /profileTriggerRef\.current\?\.focus\(\)/);
  assert.ok(sidebarSource.includes('onRenameConversation(conversationDialog.conversation.id, title)'));
  assert.match(sidebarSource, /onTogglePinConversation\(conversation\.id, !pinned\)/);
  assert.match(sidebarSource, /onArchiveConversation\(conversation\.id, !archived\)/);
  assert.match(sidebarSource, /onToggleConversationLock\(conversation\.id, !locked\)/);
  assert.match(sidebarSource, /onMoveConversation\(conversation\.id/);
  assert.match(sidebarSource, /onShareConversation\(conversation\.id\)/);
  assert.ok(sidebarSource.includes('onDeleteConversation(conversationDialog.conversation.id)'));
});

const searchProps = {
  open: true,
  query: "xyl",
  announcement: "4 results for xyl.",
  hasQuery: true,
  dialogRef: { current: null },
  inputRef: { current: null },
  actions: [{ id: "settings", label: "Open settings", detail: "Go to settings" }],
  pages: [["accounts", "Accounts"]],
  projects: [{ id: "project-1", name: "Xyloraq", rootPath: "C:\\Work\\Xyloraq" }],
  conversations: [{ id: "conversation-1", title: "Xyloraq review", preview: "Project notes", messageCount: 2, projectId: "project-1" }],
  onQueryChange: (query) => { searchProps.queryChanges.push(query); },
  onClose: () => { searchProps.closed += 1; },
  onRunAction: (id) => { searchProps.actionsRun.push(id); },
  onNavigate: (page) => { searchProps.pagesOpened.push(page); },
  onOpenProject: (id) => { searchProps.projectsOpened.push(id); },
  onOpenConversation: (id) => { searchProps.conversationsOpened.push(id); },
  queryChanges: [],
  closed: 0,
  actionsRun: [],
  pagesOpened: [],
  projectsOpened: [],
  conversationsOpened: [],
};

test("Search Palette labels its dialog, input, results and groups and routes selections", () => {
  const tree = SearchPalette(searchProps);
  const elements = collectElements(tree);
  const dialog = findElement(tree, (element) => element.props.role === "dialog", "Search Palette dialog");
  const input = findElement(tree, (element) => element.type === "input", "Search Palette input");
  const status = findElement(tree, (element) => element.props.role === "status", "polite search result announcement");
  const results = elements.filter((element) => element.type === "button" && element.props["data-search-result"] === "true");

  assert.equal(dialog.props["aria-modal"], "true");
  assert.match(dialog.props["aria-describedby"], /search-result-announcement/);
  assert.equal(input.props["aria-label"], "Search pages, projects, conversations and actions");
  assert.match(input.props["aria-describedby"], /search-keyboard-help/);
  assert.equal(status.props["aria-live"], "polite");
  assert.equal(results.length, 4);
  assert.equal(elements.filter((element) => element.props.role === "group").length, 4);

  input.props.onChange({ target: { value: "project" } });
  results[0].props.onClick();
  results[1].props.onClick();
  results[2].props.onClick();
  results[3].props.onClick();

  const backdrop = findElement(tree, (element) => element.type === "div" && element.props.className === "modal-backdrop", "Search Palette backdrop");
  const insideTarget = {};
  backdrop.props.onMouseDown({ target: insideTarget, currentTarget: {} });
  const backdropTarget = {};
  backdrop.props.onMouseDown({ target: backdropTarget, currentTarget: backdropTarget });

  assert.deepEqual(searchProps.queryChanges, ["project"]);
  assert.deepEqual(searchProps.actionsRun, ["settings"]);
  assert.deepEqual(searchProps.pagesOpened, ["accounts"]);
  assert.deepEqual(searchProps.projectsOpened, ["project-1"]);
  assert.deepEqual(searchProps.conversationsOpened, ["conversation-1"]);
  assert.equal(searchProps.closed, 1);
  assert.match(renderToStaticMarkup(React.createElement(SearchPalette, searchProps)), /role="dialog"/);
});

test("Search Palette handles closed and no-result states", () => {
  assert.equal(SearchPalette({ ...searchProps, open: false }), null);
  const tree = SearchPalette({
    ...searchProps,
    actions: [],
    pages: [],
    projects: [],
    conversations: [],
    hasQuery: true,
    announcement: "No results for missing.",
  });
  const note = findElement(tree, (element) => element.props.role === "note", "no-result note");
  assert.equal(note.props.children, "No matching pages, projects, conversations or actions.");
  assert.match(renderToStaticMarkup(React.createElement(SearchPalette, {
    ...searchProps,
    actions: [],
    pages: [],
    projects: [],
    conversations: [],
    hasQuery: true,
    announcement: "No results for missing.",
  })), /No matching pages, projects, conversations or actions\./);
});


test("Shared PageHeading provides a semantic heading and supports a trailing status slot", () => {
  const markup = renderToStaticMarkup(React.createElement(PageHeading, {
    eyebrow: "DEVELOPER ENVIRONMENT",
    title: "Terminal",
    description: "A bounded Windows shell.",
    className: "terminal-page-header",
    contentClassName: "terminal-page-heading",
    eyebrowClassName: "page-eyebrow",
    children: React.createElement("div", { className: "terminal-page-status" }, "Native runtime ready"),
  }));

  assert.match(markup, /<header class="terminal-page-header">/);
  assert.match(markup, /<h1>Terminal<\/h1>/);
  assert.match(markup, /<p>A bounded Windows shell\.<\/p>/);
  assert.match(markup, /terminal-page-status/);
});

test("Chat scroll-to-latest threshold avoids flicker and rejects invalid metrics", () => {
  assert.equal(isAwayFromLatest(1200, 880, 300), false);
  assert.equal(isAwayFromLatest(1200, 850, 300), false);
  assert.equal(isAwayFromLatest(1200, 740, 300), false);
  assert.equal(isAwayFromLatest(1200, 739, 300), true);
  assert.equal(isAwayFromLatest(1200, 200, 300), true);
  assert.equal(isAwayFromLatest(1200, 850, 300, 100), false);
  assert.equal(isAwayFromLatest(1200, 850, 300, 0), true);
  assert.equal(isAwayFromLatest(1200, 850, 300, -1), false);
  assert.equal(isAwayFromLatest(Number.NaN, 0, 0), false);
  assert.equal(isAwayFromLatest(1200, Number.POSITIVE_INFINITY, 300), false);
});

test("Work mode menu enables Agent in Chat without navigating to a separate Tasks page", () => {
  assert.deepEqual(
    workModeMenuOptions.map(({ name, available, actionPage }) => ({ name, available, actionPage })),
    [
      { name: "Ask", available: true, actionPage: undefined },
      { name: "Plan", available: false, actionPage: undefined },
      { name: "Agent", available: true, actionPage: undefined },
      { name: "Goal", available: false, actionPage: undefined },
    ],
  );
});

test("Work mode and workspace menus navigate enabled items with arrows, Home and End", () => {
  assert.equal(getNextMenuFocusIndex(0, -1, "ArrowDown"), null);
  assert.equal(getNextMenuFocusIndex(3, -1, "ArrowDown"), 0);
  assert.equal(getNextMenuFocusIndex(3, 0, "ArrowDown"), 1);
  assert.equal(getNextMenuFocusIndex(3, 2, "ArrowDown"), 0);
  assert.equal(getNextMenuFocusIndex(3, -1, "ArrowUp"), 2);
  assert.equal(getNextMenuFocusIndex(3, 0, "ArrowUp"), 2);
  assert.equal(getNextMenuFocusIndex(3, 1, "ArrowUp"), 0);
  assert.equal(getNextMenuFocusIndex(3, 2, "Home"), 0);
  assert.equal(getNextMenuFocusIndex(3, 0, "End"), 2);
  assert.equal(getNextMenuFocusIndex(3, 8, "ArrowDown"), 0);
  assert.equal(getNextMenuFocusIndex(3, -1, "Enter"), null);
});

test("Composer textarea grows to its content and caps internal scrolling", () => {
  assert.deepEqual(getComposerTextareaLayout(22), { height: 43, overflowY: "hidden" });
  assert.deepEqual(getComposerTextareaLayout(78), { height: 78, overflowY: "hidden" });
  assert.deepEqual(getComposerTextareaLayout(220), { height: 220, overflowY: "hidden" });
  assert.deepEqual(getComposerTextareaLayout(221), { height: 220, overflowY: "auto" });
  assert.deepEqual(getComposerTextareaLayout(Number.NaN), { height: 43, overflowY: "hidden" });
  assert.deepEqual(getComposerTextareaLayout(500, 180, 44), { height: 180, overflowY: "auto" });
});

test("Markdown list roots have stable keys and emit no missing-key React warnings", () => {
  const source = [
    "- First item",
    "  - Nested item",
    "    - Deeply nested item",
    "- Second item",
    "",
    "1. First ordered item",
    "2. Second ordered item",
  ].join("\n");
  const warnings = [];
  const originalConsoleError = console.error;
  let markup = "";
  try {
    console.error = (...args) => warnings.push(args.map(String).join(" "));
    markup = renderToStaticMarkup(React.createElement(MarkdownContent, {
      content: source,
      onToast: () => {},
    }));
  } finally {
    console.error = originalConsoleError;
  }

  assert.match(markup, /<ul><li>First item/);
  assert.match(markup, /<ol><li>First ordered item/);
  assert.deepEqual(
    warnings.filter((message) => /Each child in a list should have a unique "key" prop/.test(message)),
    [],
  );
});

test("Markdown keeps loose list continuations and nested blockquotes inside their list items", () => {
  const source = [
    "- First paragraph",
    "",
    "  Continued paragraph with [guide][docs].",
    "",
    "  > A nested quote.",
    "",
    "- Second item",
    "",
    "Outside paragraph.",
    "",
    "[docs]: https://example.com/guide",
  ].join("\n");
  const markup = renderToStaticMarkup(React.createElement(MarkdownContent, {
    content: source,
    onToast: () => {},
  }));

  assert.match(
    markup,
    /<li>First paragraph<p>Continued paragraph with <a href="https:\/\/example\.com\/guide"/,
  );
  assert.match(markup, /<blockquote><p>A nested quote\.<\/p><\/blockquote><\/li>/);
  assert.match(markup, /<li>Second item<\/li>/);
  assert.match(markup, /<p>Outside paragraph\.<\/p>/);
});

test("Markdown blockquotes keep lazy continuations and multiple paragraphs together", () => {
  const source = [
    "> First paragraph",
    "lazy continuation line",
    ">",
    "> Second paragraph",
    "",
    "Outside paragraph.",
  ].join("\n");
  const markup = renderToStaticMarkup(React.createElement(MarkdownContent, {
    content: source,
    onToast: () => {},
  }));

  assert.ok(markup.includes("<blockquote><p>First paragraph lazy continuation line</p><p>Second paragraph</p></blockquote><p>Outside paragraph.</p>"));
});

test("Markdown blockquotes stop lazy continuation after headings, lists and fenced code", () => {
  const source = [
    "> # Heading",
    "Heading continuation stays outside.",
    "",
    "> - List item",
    "List continuation stays outside.",
    "",
    "> \x60\x60\x60text",
    "> code line",
    "> \x60\x60\x60",
    "Fence continuation stays outside.",
    "",
    "> An open paragraph",
    "and its lazy continuation",
    "",
    "Outside after the quoted paragraph.",
  ].join("\n");
  const markup = renderToStaticMarkup(React.createElement(MarkdownContent, {
    content: source,
    onToast: () => {},
  }));

  assert.match(markup, /<blockquote><h1>Heading<\/h1><\/blockquote><p>Heading continuation stays outside\.<\/p>/);
  assert.match(markup, /<blockquote><ul><li>List item<\/li><\/ul><\/blockquote><p>List continuation stays outside\.<\/p>/);
  assert.match(markup, /<blockquote><section class="markdown-code-card"/);
  assert.match(markup, /<\/section><\/blockquote><p>Fence continuation stays outside\.<\/p>/);
  assert.ok(markup.includes("<blockquote><p>An open paragraph and its lazy continuation</p></blockquote>"));
  assert.match(markup, /<p>Outside after the quoted paragraph\.<\/p>/);
});

test("Markdown paragraphs render soft breaks as spaces and preserve explicit hard breaks", () => {
  const source = [
    "A soft line",
    "continues in the same paragraph.",
    "",
    "A two-space hard break  ",
    "starts a new visual line.",
    "",
    "A backslash hard break" + String.fromCharCode(92),
    "also starts a new visual line.",
    "",
    "An escaped trailing backslash remains literal " + String.fromCharCode(92, 92),
    "and this is still a soft break.",
  ].join("\n");
  const markup = renderToStaticMarkup(React.createElement(MarkdownContent, {
    content: source,
    onToast: () => {},
  }));

  assert.match(markup, /<p>A soft line continues in the same paragraph\.<\/p>/);
  assert.match(markup, /<p>A two-space hard break<br\/>starts a new visual line\.<\/p>/);
  assert.match(markup, /<p>A backslash hard break<br\/>also starts a new visual line\.<\/p>/);
  assert.ok(markup.includes("An escaped trailing backslash remains literal " + String.fromCharCode(92) + " and this is still a soft break."));
});

test("Syntax highlighting preserves source text and classifies common language tokens", () => {
  const source = 'const answer: number = 42;\n// keep this comment\nconst label = "ready";';
  const tokens = highlightCode(source, "typescript");
  assert.equal(tokens.map((token) => token.text).join(""), source);
  assert.ok(tokens.some((token) => token.kind === "keyword" && token.text === "const"));
  assert.ok(tokens.some((token) => token.kind === "type" && token.text === "number"));
  assert.ok(tokens.some((token) => token.kind === "number" && token.text === "42"));
  assert.ok(tokens.some((token) => token.kind === "comment" && token.text === "// keep this comment"));
  assert.ok(tokens.some((token) => token.kind === "string" && token.text === '"ready"'));

  const python = highlightCode('def greet(name):\n    return "hello"', "py");
  assert.ok(python.some((token) => token.kind === "keyword" && token.text === "def"));
  assert.ok(python.some((token) => token.kind === "function" && token.text === "greet"));

  const unknown = highlightCode("plain <tag> text", "custom-language");
  assert.deepEqual(unknown, [{ kind: "plain", text: "plain <tag> text" }]);
});

test("Markdown backslash escapes preserve punctuation instead of activating syntax", () => {
  const source = [
    "\\*literal stars\\*, \\#not-a-heading, and \\\\ path",
    "\\>not a quote",
  ].join("\n");
  const markup = renderToStaticMarkup(React.createElement(MarkdownContent, {
    content: source,
    onToast: () => {},
  }));

  assert.ok(markup.includes("*literal stars*, #not-a-heading, and \\ path"));
  assert.ok(markup.includes("&gt;not a quote"));
  assert.ok(!markup.includes("<em>literal stars</em>"));
  assert.ok(!markup.includes("<blockquote>"));
});
test("Markdown renders common document blocks and keeps unsafe HTML and link schemes inert", () => {
  const source = [
    "# Release overview",
    "",
    "This is **important**, with *emphasis*, ~~removed text~~ and `inline code`.",
    "",
    "- First item",
    "  - Nested child",
    "  - Second nested child",
    "- Last top-level item",
    "- [x] Completed item",
    "- [ ] Open item",
    "",
    "1. First step",
    "2. Second step",
    "",
    "> A quoted note.",
    "",
    "| Name | State |",
    "| :--- | ---: |",
    "| Chat | Ready |",
    "",
    "[Official site](https://example.com) and [unsafe](javascript:alert(1)).",
    "",
    "Reference [guide][docs], collapsed [same][] and shortcut [docs].",
    "[docs]: https://example.com/reference \"Reference title\"",
    "[same]: <https://example.com/collapsed>",
    "",
    "Autolinks <https://example.com/autolink> and <support@example.com>; bare https://example.com/bare.",
    "",
    "Setext main heading",
    "===",
    "",
    "Setext section heading",
    "---",
    "",
    "    const indented = 7;",
    "    // remains a literal code comment",
    "",
    "After indented code.",

    "",
    "Malformed [broken][missing] and <javascript:alert(1)> stay as text.",
    "",
    "```typescript",
    "const answer: number = 42;",
    "```",
    "",
    "<img src=x onerror=alert(1)>",
  ].join("\n");
  const markup = renderToStaticMarkup(React.createElement(MarkdownContent, {
    content: source,
    onToast: () => {},
  }));

  assert.match(markup, /<h1>Release overview<\/h1>/);
  assert.match(markup, /<h1>Setext main heading<\/h1>/);
  assert.match(markup, /<h2>Setext section heading<\/h2>/);
  assert.match(markup, /markdown-indented-code/);
  assert.match(markup, /const indented = 7;/);
  assert.match(markup, /After indented code\.<\/p>/);

  assert.match(markup, /<strong>important<\/strong>/);
  assert.match(markup, /<em>emphasis<\/em>/);
  assert.match(markup, /<del>removed text<\/del>/);
  assert.match(markup, /<code class="markdown-inline-code">inline code<\/code>/);
  assert.match(markup, /<ul>/);
  assert.match(markup, /<li>First item<ul><li>Nested child/);
  assert.match(markup, /Second nested child/);
  assert.match(markup, /<ol>/);
  assert.match(markup, /<blockquote>/);
  assert.match(markup, /<table>/);
  assert.match(markup, /href="https:\/\/example.com"/);
  assert.match(markup, /target="_blank" rel="noreferrer noopener"/);
  assert.doesNotMatch(markup, /href="javascript:/);
  assert.match(markup, /href="https:\/\/example\.com\/reference" title="Reference title"/);
  assert.match(markup, /href="https:\/\/example\.com\/collapsed"/);
  assert.match(markup, /href="https:\/\/example\.com\/autolink"/);
  assert.match(markup, /href="mailto:support@example\.com"/);
  assert.match(markup, /href="https:\/\/example\.com\/bare"/);
  assert.match(markup, /Malformed \[broken\]\[missing\] and &lt;javascript:alert\(1\)&gt; stay as text\./);

  assert.match(markup, /language-typescript/);
  assert.match(markup, /code-token-keyword/);
  assert.match(markup, /code-token-type/);
  assert.match(markup, /code-token-number/);
  assert.match(markup, /Copy code/);
  assert.match(markup, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(markup, /<img src=/i);
});

test("Chat exposes copy actions and a retry action for the latest failed response", () => {
  const markup = renderToStaticMarkup(React.createElement(ChatWorkspace, {
    messages: [
      { id: "user-1", role: "user", content: "Earlier question", createdAt: 1, status: "complete" },
      { id: "assistant-1", role: "assistant", content: "Earlier answer", createdAt: 2, status: "complete" },
      { id: "user-2", role: "user", content: "Retry this request", createdAt: 3, status: "complete" },
      { id: "assistant-2", role: "assistant", content: "Partial response", createdAt: 4, status: "error", errorMessage: "Provider unavailable" },
    ],
    conversationTitle: "Chat review",
    conversationReadOnly: false,
    readOnlyReason: null,
    projectName: null,
    agent: { projectId: null, conversationId: null, runtimeReady: true, disabled: false },
    onAgentSend: async () => null,
    mode: "Ask",
    motionPreference: "reduced",
    onModeChange: () => {},
    onSend: () => {},
    onRetry: async () => {},
    onAttach: async () => {},
    isImportingAttachments: false,
    libraryAttachments: [],
    onAddLibraryFileToPrompt: async () => {},
    onNavigate: () => {},
    onToast: () => {},
    runtimeReady: true,
    models: [],
    selectedModel: "openai:account:model",
    onModelChange: () => {},
    isStreaming: false,
    promptAttachments: [{
      attachmentId: "attachment-chat-test",
      displayName: "project-notes.md",
      extension: "md",
      sizeBytes: 64,
      content: "Local file context for testing.",
    }],
    onRemovePromptAttachment: () => {},
    onStop: () => {},
  }));

  assert.match(markup, /aria-label="Copy your message"/);
  assert.match(markup, /project-notes\.md/);
  assert.match(markup, /Files added to prompt/);
  assert.match(markup, /title="Add files, Library context or connected apps"/);
  assert.match(markup, /Selected contents will be sent to the selected AI provider only when you send this message/);
  assert.match(markup, /aria-label="Retry response"/);
  assert.match(markup, /message-actions/);
  assert.match(markup, /role="group" aria-label="Your message actions"/);
  assert.match(markup, /role="group" aria-label="Response actions"/);
  assert.match(markup, /aria-label="Add to chat"/);
  assert.match(markup, /class="selector-button project-context-button"/);
  assert.doesNotMatch(markup, /Computer Control|Terminal/);
  assert.match(markup, /class="chat-scroll-region"/);
  assert.match(markup, /aria-haspopup="menu"/);
  assert.match(markup, /title="Add files, Library context or connected apps"/);
  assert.doesNotMatch(markup, /aria-label="Open Library and add files"/);
});

test("Chat disables the file picker action while prompt files are being imported", () => {
  const markup = renderToStaticMarkup(React.createElement(ChatWorkspace, {
    messages: [],
    conversationTitle: "New conversation",
    conversationReadOnly: false,
    readOnlyReason: null,
    projectName: null,
    agent: { projectId: null, conversationId: null, runtimeReady: true, disabled: false },
    onAgentSend: async () => null,
    mode: "Ask",
    motionPreference: "reduced",
    onModeChange: () => {},
    onSend: async () => true,
    onRetry: async () => false,
    onAttach: async () => {},
    isImportingAttachments: true,
    libraryAttachments: [],
    onAddLibraryFileToPrompt: async () => {},
    onNavigate: () => {},
    onToast: () => {},
    runtimeReady: true,
    models: [],
    selectedModel: "",
    onModelChange: () => {},
    isStreaming: false,
    promptAttachments: [],
    onRemovePromptAttachment: () => {},
    onStop: () => {},
  }));
  assert.match(markup, /title="Adding files to prompt…"/);
  assert.match(markup, /disabled=""/);
});

test("Provider retry history replaces the failed turn without duplicating its prompt", () => {
  const messages = [
    { id: "user-1", role: "user", content: "Earlier question", createdAt: 1, status: "complete" },
    { id: "assistant-1", role: "assistant", content: "Earlier answer", createdAt: 2, status: "complete" },
    { id: "user-2", role: "user", content: "Retry this request", createdAt: 3, status: "complete" },
    { id: "assistant-2", role: "assistant", content: "Partial response", createdAt: 4, status: "error" },
  ];
  const history = buildProviderHistory(messages, "Retry this request", "assistant-2");

  assert.deepEqual(history, [
    { role: "user", content: "Earlier question" },
    { role: "assistant", content: "Earlier answer" },
    { role: "user", content: "Retry this request" },
  ]);
  assert.equal(history?.filter((message) => message.role === "user" && message.content === "Retry this request").length, 1);
  assert.equal(buildProviderHistory(messages, "Retry this request", "missing-assistant"), null);
  assert.equal(buildProviderHistory(messages, "A different prompt", "assistant-2"), null);
  assert.equal(buildProviderHistory(messages, "Retry this request", "assistant-1"), null);
  const completedMessages = messages.map((message) => message.id === "assistant-2"
    ? { ...message, status: "complete" }
    : message);
  assert.equal(buildProviderHistory(completedMessages, "Retry this request", "assistant-2"), null);
  const laterUserMessage = [
    ...messages,
    { id: "user-3", role: "user", content: "A newer request", createdAt: 5, status: "complete" },
  ];
  assert.equal(buildProviderHistory(laterUserMessage, "Retry this request", "assistant-2"), null);
});

test("Agent approval E2E test uses Mocha's function context for per-test timeout", () => {
  assert.match(desktopE2eSource, /denies and executes one-shot Agent file approvals without replaying completed actions", async function \(\) \{\s*this\.timeout\(120_000\)/);
});

test("Desktop E2E exercises an approved hash-guarded existing-file update", () => {
  assert.match(desktopE2eSource, /import \{ createHash \} from "node:crypto"/);
  assert.match(desktopE2eSource, /toolName: "workspace\.read_file"/);
  assert.match(desktopE2eSource, /execute_project_tool/);
  assert.match(desktopE2eSource, /readExecution\.result\.sha256/);
  assert.match(desktopE2eSource, /toolName: "workspace\.update_file"/);
  assert.match(desktopE2eSource, /expectedSha256/);
  assert.match(desktopE2eSource, /Preview current and proposed file contents/);
  assert.match(desktopE2eSource, /Bounded text diff/);
  assert.match(desktopE2eSource, /existing-file update did not replace the original contents/);
  assert.match(desktopE2eSource, /updateResult\.previousSha256/);
  assert.match(desktopE2eSource, /updateResult\.sha256/);
  assert.match(desktopE2eSource, /externalReplacement/);
  assert.match(desktopE2eSource, /stale-hash update approval/);
  assert.match(desktopE2eSource, /stale Agent proposal must not overwrite/);
});

test("WDIO frontend bridge finishes initialization before the desktop shell mounts", () => {
  assert.match(mainEntrySource, /VITE_XYLORAQ_WDIO === "true"/);
  assert.match(mainEntrySource, /await import\("@wdio\/tauri-plugin"\)/);
  assert.match(mainEntrySource, /typeof wdioPlugin\.waitForInit !== "function"/);
  assert.match(mainEntrySource, /await wdioPlugin\.waitForInit\(\)/);
});

test("Agent execution result cards summarize native file/search outputs and preserve unknown outcomes", () => {
  const base = {
    id: "execution-1",
    taskId: "task-1",
    stepId: "step-1",
    toolName: "workspace.create_file",
    status: "succeeded",
    resultJson: JSON.stringify({
      created: true,
      relativePath: "docs/plan.md",
      bytes: 1536,
      overwroteExistingFile: false,
    }),
    errorMessage: null,
    createdAt: 1767000000000,
    updatedAt: 1767000001000,
    startedAt: 1767000000000,
    finishedAt: 1767000001000,
  };

  const created = describeToolExecution(base);
  assert.equal(created.kind, "file");
  assert.equal(created.statusKey, "succeeded");
  assert.equal(created.title, "Create file");
  assert.match(created.summary, /Created new file/);
  assert.match(created.summary, /docs\/plan\.md/);
  assert.match(created.summary, /1\.5 KB/);
  assert.equal(created.unknownOutcome, false);

  const updated = describeToolExecution({
    ...base,
    toolName: "workspace.update_file",
    resultJson: JSON.stringify({
      updated: true,
      relativePath: "docs/plan.md",
      bytes: 2048,
      deltaBytes: 512,
      previousSha256: "a".repeat(64),
      sha256: "b".repeat(64),
    }),
  });
  assert.equal(updated.kind, "file");
  assert.equal(updated.title, "Update file");
  assert.match(updated.summary, /Updated existing file/);
  assert.match(updated.summary, /docs\/plan\.md/);
  assert.match(updated.summary, /\+512 bytes/);

  const createdDirectory = describeToolExecution({
    ...base,
    toolName: "workspace.create_directory",
    resultJson: JSON.stringify({
      created: true,
      relativePath: "docs/generated",
      kind: "directory",
      replacedExistingEntry: false,
    }),
  });
  assert.equal(createdDirectory.kind, "directory");
  assert.equal(createdDirectory.title, "Create directory");
  assert.match(createdDirectory.summary, /Created new directory/);
  assert.match(createdDirectory.summary, /docs\/generated/);

  const trashed = describeToolExecution({
    ...base,
    toolName: "workspace.delete_entry",
    resultJson: JSON.stringify({
      deleted: true,
      recoverable: true,
      trashId: "8f14e45f-ea4d-4d6f-a2b1-8f1f4c6b1e11",
      originalPath: "docs/old.md",
      kind: "file",
    }),
  });
  assert.equal(trashed.kind, "recovery");
  assert.equal(trashed.title, "Move to recovery bin");
  assert.match(trashed.summary, /Moved file to recovery bin/);
  const restored = describeToolExecution({
    ...base,
    toolName: "workspace.restore_entry",
    resultJson: JSON.stringify({ restored: true, relativePath: "docs/old.md", kind: "file", replacedExistingEntry: false }),
  });
  assert.equal(restored.kind, "recovery");
  assert.equal(restored.title, "Restore recovery item");
  assert.equal(restored.summary, "Restored file · docs/old.md");

  const moved = describeToolExecution({
    ...base,
    toolName: "workspace.move_entry",
    resultJson: JSON.stringify({
      moved: true,
      sourcePath: "src/old.ts",
      destinationPath: "src/new.ts",
      kind: "file",
      replacedExistingEntry: false,
    }),
  });
  assert.equal(moved.kind, "directory");
  assert.equal(moved.title, "Move file or directory");
  assert.equal(moved.summary, "Moved file · src/old.ts → src/new.ts");

  const recoveryList = describeToolExecution({
    ...base,
    toolName: "workspace.list_trash",
    resultJson: JSON.stringify({ entries: [{
      trashId: "8f14e45f-ea4d-4d6f-a2b1-8f1f4c6b1e11",
      originalPath: "docs/old.md",
      kind: "file",
      deletedAt: 1767000000000,
    }] }),
  });
  assert.equal(recoveryList.summary, "1 recoverable item available.");
  const failedRecoveryList = describeToolExecution({
    ...base,
    toolName: "workspace.list_trash",
    status: "failed",
    resultJson: JSON.stringify({ entries: [] }),
  });
  assert.match(failedRecoveryList.summary, /listing was recorded/);
  assert.doesNotMatch(failedRecoveryList.summary, /recoverable items? available/);
  const searched = describeToolExecution({
    ...base,
    toolName: "workspace.search_text",
    resultJson: JSON.stringify({
      matches: [{ relativePath: "src/App.tsx", lineNumber: 10, preview: "hidden source text" }],
      filesScanned: 7,
      truncated: true,
    }),
  });
  assert.equal(searched.kind, "search");
  assert.match(searched.summary, /1 matches across 7 files/);
  assert.match(searched.summary, /results capped/);
  assert.doesNotMatch(searched.summary, /hidden source text/);

  const uncertain = describeToolExecution({
    ...base,
    toolName: "workspace.create_file",
    status: "unknown",
    resultJson: null,
    errorMessage: "Worker stopped; a partial file may remain.",
  });
  assert.equal(uncertain.statusKey, "unknown");
  assert.equal(uncertain.statusLabel, "Unknown outcome");
  assert.equal(uncertain.unknownOutcome, true);
  assert.match(uncertain.summary, /Verify the project state before retrying/);

  const awaitingApproval = describeToolExecution({
    ...base,
    status: "awaiting_approval",
    resultJson: null,
  });
  assert.equal(awaitingApproval.statusKey, "awaiting_approval");
  assert.equal(awaitingApproval.statusLabel, "Awaiting approval");
  assert.match(awaitingApproval.summary, /waiting for your approval/);
});

test("Recovery-bin results render a bounded, human-readable item list", () => {
  assert.match(agentTasksPageSource, /getWorkspaceTrashEntries/);
  assert.match(agentTasksPageSource, /aria-label="Recoverable project entries"/);
  assert.match(agentTasksPageSource, /The recovery bin is empty/);
  assert.match(agentTasksPageSource, /ask the Agent to restore its recovery ID/);
  assert.match(agentTasksPageSource, /new Date\(entry\.deletedAt\)\.toLocaleString\(\)/);
});

test("Agent create-file approval previews the exact path and bounded proposed contents", () => {
  assert.match(agentTasksPageSource, /getWorkspaceCreateFilePreview/);
  assert.match(agentTasksPageSource, /New file creation impact/);
  assert.match(agentTasksPageSource, /Target file: <code>\{preview\.path\}<\/code>/);
  assert.match(agentTasksPageSource, /Existing entries are never replaced/);
  assert.match(agentTasksPageSource, /boundedFilePreview\(preview\.content\)/);
});

test("Recovery list exposes capacity and a copyable recovery ID", () => {
  assert.match(agentTasksPageSource, /Recoverable items · \{entries\.length\} shown/);
  assert.match(agentTasksPageSource, /entries\.length >= 100/);
  assert.match(agentTasksPageSource, /navigator\.clipboard\?\.writeText/);
  assert.match(agentTasksPageSource, /Recovery ID copied\./);
  assert.match(agentTasksPageSource, /ask the Agent to restore its recovery ID/);
});

test("Restore approval shows the recorded original path when the recovery list is available", () => {
  assert.match(agentTasksPageSource, /getWorkspaceRestoreOriginalPath/);
  assert.match(agentTasksPageSource, /Recorded original path: <code>\{originalPath\}<\/code>/);
  assert.match(agentTasksPageSource, /execution\.toolName !== "workspace\.list_trash"/);
});

test("Agent delete and restore approvals explain recoverability and no-overwrite restore", () => {
  assert.match(agentTasksPageSource, /Recoverable deletion impact/);
  assert.match(agentTasksPageSource, /private recovery bin/);
  assert.match(agentTasksPageSource, /restored to its original path/);
  assert.match(agentTasksPageSource, /Recovery restore impact/);
  assert.match(agentTasksPageSource, /nothing is overwritten and the recovery item remains available/);
});

test("Agent move approval shows exact source and destination without overwrite", () => {
  assert.match(agentTasksPageSource, /approval\.toolName !== "workspace\.move_entry"/);
  assert.match(agentTasksPageSource, /Source: <code>\{preview\.sourcePath\}<\/code>/);
  assert.match(agentTasksPageSource, /Destination: <code>\{preview\.destinationPath\}<\/code>/);
  assert.match(agentTasksPageSource, /Existing destinations are never replaced or merged/);
});

test("Agent directory creation approval clearly describes its bounded filesystem impact", () => {
  assert.match(agentTasksPageSource, /getWorkspaceCreateDirectoryPath/);
  assert.match(agentTasksPageSource, /approval\.toolName !== "workspace\.create_directory"/);
  assert.match(agentTasksPageSource, /typeof args\.path !== "string" \|\| !args\.path\.trim\(\)/);
  assert.match(agentTasksPageSource, /Directory creation impact/);
  assert.match(agentTasksPageSource, /Target directory: <code>\{path\}<\/code>/);
  assert.match(agentTasksPageSource, /creates exactly one new directory level/);
  assert.match(agentTasksPageSource, /parent must already exist inside the registered project/);
  assert.match(agentTasksPageSource, /not merged, replaced, or overwritten/);
  assert.match(agentTasksPageSource, /If the target already exists, the operation fails/);
});

test("Agent file update approval previews the matched before and proposed contents within a bound", () => {
  assert.match(agentTasksPageSource, /getWorkspaceUpdatePreview/);
  assert.match(agentTasksPageSource, /expectedSha256/);
  assert.match(agentTasksPageSource, /result\.sha256\.toLowerCase\(\) === expectedSha256/);
  assert.match(agentTasksPageSource, /beforeContent/);
  assert.match(agentTasksPageSource, /Preview current and proposed file contents/);
  assert.match(agentTasksPageSource, /buildWorkspaceTextDiff\(preview\.path/);
  assert.match(agentTasksPageSource, /Bounded text diff/);
  assert.match(agentTasksPageSource, /MAX_FILE_APPROVAL_PREVIEW_CHARS = 12_000/);
  assert.match(agentTasksPageSource, /Proposed size: \{preview\.proposedBytes\.toLocaleString\(\)\} bytes/);
  assert.match(agentTasksPageSource, /preview\.proposedBytes - preview\.beforeBytes/);
  assert.match(agentTasksPageSource, /boundedFilePreview\(preview\.proposedContent\)/);
});

test("Agent file replacement diff is unified, bounded and reports truncated inputs", () => {
  const diff = buildWorkspaceTextDiff("src/example.ts", "first\nold value\nlast", "first\nnew value\nlast");
  assert.ok(diff.startsWith("--- a/src/example.ts\n"));
  assert.ok(diff.includes("\n+++ b/src/example.ts\n"));
  assert.ok(diff.includes("\n-old value\n+new value"));
  assert.ok(diff.includes("@@ -1,3 +1,3 @@"));
  assert.equal(buildWorkspaceTextDiff("same.txt", "same", "same"), "No text changes are proposed.");
  const deletion = buildWorkspaceTextDiff("empty.txt", "line", "");
  assert.ok(deletion.includes("\n-line"));
  const insertion = buildWorkspaceTextDiff("empty.txt", "", "line");
  assert.ok(insertion.includes("\n+line"));
  const bounded = buildWorkspaceTextDiff("large.txt", "a\n".repeat(9000), "b\n".repeat(9000), 256);
  assert.match(bounded, /Current file preview truncated after 256 characters/);
  assert.match(bounded, /Proposed file preview truncated after 256 characters/);
});

test("Agent step result summaries use a semantic tone from the persisted state", () => {
  assert.equal(getAgentStepResultTone("completed"), "success");
  assert.equal(getAgentStepResultTone("failed"), "danger");
  assert.equal(getAgentStepResultTone("interrupted"), "warning");
  assert.equal(getAgentStepResultTone("awaiting_approval"), "warning");
  assert.equal(getAgentStepResultTone("running"), "info");
  assert.equal(getAgentStepResultTone("pending"), "muted");
  assert.equal(getAgentStepResultTone("skipped"), "muted");
  assert.equal(getAgentStepResultTone("unexpected"), "muted");
  assert.match(agentTasksPageSource, /task-step-result-\" \+ getAgentStepResultTone\(step\.status\)/);
  assert.match(agentTasksPageSource, /task-step-result-marker/);
});

test("Agent result cards show recorded execution time without guessing missing or unknown durations", () => {
  const base = {
    id: "execution-1",
    taskId: "task-1",
    stepId: "step-1",
    toolName: "workspace.create_file",
    status: "succeeded",
    resultJson: null,
    errorMessage: null,
    createdAt: 1000,
    updatedAt: 1345,
    startedAt: 1000,
    finishedAt: 1345,
  };

  assert.equal(formatToolExecutionElapsed(base), "345 ms");
  assert.equal(formatToolExecutionElapsed({ ...base, finishedAt: 2500 }), "1.5 s");
  assert.equal(formatToolExecutionElapsed({ ...base, finishedAt: 91_000 }), "1m 30s");
  assert.equal(formatToolExecutionElapsed({ ...base, finishedAt: 3_721_000 }), "1h 2m");
  assert.equal(formatToolExecutionElapsed({ ...base, startedAt: null }), null);
  assert.equal(formatToolExecutionElapsed({ ...base, finishedAt: null, status: "running" }), null);
  assert.equal(formatToolExecutionElapsed({ ...base, finishedAt: 999 }), null);
  assert.equal(formatToolExecutionElapsed({ ...base, finishedAt: Number.NaN }), null);

  const unknown = formatToolExecutionElapsed({ ...base, status: "unknown", finishedAt: 1350 });
  assert.equal(unknown, "350 ms");
  assert.match(agentTasksPageSource, /formatToolExecutionElapsed\(tool\)/);
  assert.match(agentTasksPageSource, /task-result-elapsed/);
});

test("Agent execution journal groups actions by plan step and retains unlinked history", () => {
  const steps = [
    { id: "step-1", taskId: "task-1", position: 1, title: "Inspect project", description: "", status: "completed", resultSummary: null, createdAt: 1, updatedAt: 1 },
    { id: "step-2", taskId: "task-1", position: 2, title: "Review files", description: "", status: "running", resultSummary: null, createdAt: 2, updatedAt: 2 },
    { id: "step-empty", taskId: "task-1", position: 3, title: "No actions yet", description: "", status: "pending", resultSummary: null, createdAt: 3, updatedAt: 3 },
  ];
  const makeExecution = (id, stepId, createdAt) => ({
    id,
    taskId: "task-1",
    stepId,
    toolName: "workspace.read",
    status: "succeeded",
    resultJson: null,
    errorMessage: null,
    createdAt,
    updatedAt: createdAt,
    startedAt: createdAt,
    finishedAt: createdAt + 1,
  });
  const groups = groupToolExecutionsByStep(steps, [
    makeExecution("later-step-1", "step-1", 8),
    makeExecution("first-step-1", "step-1", 4),
    makeExecution("step-2-action", "step-2", 6),
    makeExecution("unknown-step", "deleted-step", 9),
    makeExecution("unassigned", null, 10),
  ]);

  assert.deepEqual(groups.map((group) => group.title), ["Inspect project", "Review files", "Unlinked actions"]);
  assert.deepEqual(groups[0]?.executions.map((execution) => execution.id), ["first-step-1", "later-step-1"]);
  assert.deepEqual(groups[1]?.executions.map((execution) => execution.id), ["step-2-action"]);
  assert.deepEqual(groups[2]?.executions.map((execution) => execution.id), ["unknown-step", "unassigned"]);
});

test("Search result model ranks all domains, applies result caps and announces empty states", () => {
  const projects = Array.from({ length: 8 }, (_, index) => ({
    id: "project-" + index,
    name: "Task workspace " + index,
    rootPath: "C:\\Work\\Task-" + index,
  }));
  const conversations = Array.from({ length: 10 }, (_, index) => ({
    id: "conversation-" + index,
    title: "Task conversation " + index,
    preview: "Task review",
    messageCount: 1,
    projectId: projects[index % projects.length].id,
  }));
  const actions = Array.from({ length: 15 }, (_, index) => ({
    id: "action-" + index,
    label: "Task action " + index,
    detail: "Open task workspace",
    keywords: "task planner",
  }));
  const result = buildSearchPaletteResults({
    query: "task",
    pageEntries: [["tasks", "Tasks"], ["accounts", "Accounts"]],
    projects,
    conversations,
    actions,
  });

  assert.equal(result.normalizedSearchQuery, "task");
  assert.deepEqual(result.filteredSearchPages.map(([, label]) => label), ["Tasks"]);
  assert.equal(result.filteredSearchProjects.length, 6);
  assert.equal(result.filteredSearchConversations.length, 8);
  assert.equal(result.filteredSearchActions.length, 12);
  assert.equal(result.searchResultCount, 27);
  assert.equal(result.searchResultAnnouncement, "27 results for task.");

  const motionActions = [
    { id: "motion-reduced", label: "Reduce motion", detail: "Disable decorative transitions", keywords: "motion reduced accessibility" },
    { id: "motion-full", label: "Use full motion", detail: "Enable interface transitions", keywords: "motion full" },
    { id: "motion-system", label: "Follow system motion preference", detail: "Respect Windows motion settings", keywords: "motion system" },
  ];
  const motionResult = buildSearchPaletteResults({
    query: "reduced motion",
    pageEntries: [],
    projects: [],
    conversations: [],
    actions: motionActions,
  });
  assert.equal(motionResult.filteredSearchActions[0]?.id, "motion-reduced");

  const accentResult = buildSearchPaletteResults({
    query: "DANG",
    pageEntries: [],
    projects: [{ id: "accent", name: "Đặng Tools", rootPath: "C:\\Work\\Dang" }],
    conversations: [],
    actions: [],
  });
  assert.deepEqual(accentResult.filteredSearchProjects.map((project) => project.id), ["accent"]);

  const emptyQuery = buildSearchPaletteResults({
    query: "  ",
    pageEntries: [["tasks", "Tasks"], ["accounts", "Accounts"]],
    projects,
    conversations,
    actions,
  });
  assert.equal(emptyQuery.searchResultCount, 2);
  assert.equal(emptyQuery.searchResultAnnouncement, "Search ready. 2 pages available. Type to search projects, conversations and actions.");

  const noResults = buildSearchPaletteResults({
    query: "missing",
    pageEntries: [["tasks", "Tasks"]],
    projects: [],
    conversations: [],
    actions: [],
  });
  assert.equal(noResults.searchResultCount, 0);
  assert.equal(noResults.searchResultAnnouncement, "No results for missing.");
});

test("Focus restoration rejects invalid targets and uses a valid fallback", () => {
  function makeTarget({ connected = true, disabled = false, hidden = false } = {}) {
    return {
      isConnected: connected,
      focusCount: 0,
      matches(selector) {
        assert.equal(selector, ":disabled");
        return disabled;
      },
      closest(selector) {
        assert.equal(selector, '[hidden], [inert], [aria-hidden="true"]');
        return hidden ? {} : null;
      },
      focus() {
        this.focusCount += 1;
      },
    };
  }

  const active = makeTarget();
  assert.equal(canReceiveFocus(active), true);
  restoreFocus(active);
  assert.equal(active.focusCount, 1);

  for (const invalid of [
    makeTarget({ connected: false }),
    makeTarget({ disabled: true }),
    makeTarget({ hidden: true }),
  ]) {
    assert.equal(canReceiveFocus(invalid), false);
    const fallback = makeTarget();
    restoreFocus(invalid, fallback);
    assert.equal(invalid.focusCount, 0);
    assert.equal(fallback.focusCount, 1);
  }

  const disabledFallback = makeTarget({ disabled: true });
  restoreFocus(makeTarget({ connected: false }), disabledFallback);
  assert.equal(disabledFallback.focusCount, 0);
  assert.equal(canReceiveFocus(null), false);
});


test("Agent Tasks requires native runtime before exposing task controls", () => {
  const markup = renderToStaticMarkup(React.createElement(AgentTasksPage, {
    projects: [],
    models: [],
    selectedModel: "",
    runtimeReady: false,
    onToast: () => {},
  }));

  assert.match(markup, /Native runtime required/);
  assert.match(markup, /Open Xyloraq as a Windows desktop app/);
  assert.doesNotMatch(markup, /agent-task-create-form|aria-expanded=/);
});

test("Skills renders inactive, empty, warning and trust/preview states", () => {
  const baseProps = {
    active: true,
    runtimeReady: true,
    skills: [],
    busy: true,
    loading: true,
    loadError: null,
    scanWarnings: Array.from({ length: 10 }, (_, index) => "Scan warning " + index),
    preview: null,
    onScan: async () => {},
    onRetryLoad: async () => [],
    onPreview: async () => {},
    onSetPermissions: async () => {},
    onRemove: async () => {},
    onClosePreview: () => {},
  };

  assert.equal(renderToStaticMarkup(React.createElement(SkillsPanel, { ...baseProps, active: false })), "");
  const emptyMarkup = renderToStaticMarkup(React.createElement(SkillsPanel, baseProps));
  assert.match(emptyMarkup, /Loading Skills catalog/);
  assert.match(emptyMarkup, /role="status" aria-live="polite"/);
  assert.doesNotMatch(emptyMarkup, /No skills discovered/);
  assert.match(emptyMarkup, /And 2 more warning\(s\)\./);
  assert.match(emptyMarkup, /aria-label="Search skills"/);
  assert.match(emptyMarkup, /aria-busy="true"/);
  assert.doesNotMatch(emptyMarkup, /Scan skill folders/);

  const completedEmptyMarkup = renderToStaticMarkup(React.createElement(SkillsPanel, {
    ...baseProps,
    busy: false,
    loading: false,
    loadError: null,
    scanWarnings: [],
  }));
  assert.match(completedEmptyMarkup, /No skills discovered/);
  assert.match(completedEmptyMarkup, /Scan skill folders/);

  const unavailableMarkup = renderToStaticMarkup(React.createElement(SkillsPanel, {
    ...baseProps,
    runtimeReady: false,
    busy: false,
    loading: false,
  }));
  assert.match(unavailableMarkup, /Skills require the desktop app/);
  assert.match(unavailableMarkup, /<button type="button" class="primary-button" disabled="">/);
  assert.match(unavailableMarkup, /Scan folders<\/button>/);
  assert.match(unavailableMarkup, /aria-label="Search skills" disabled=""/);

  const loadErrorMarkup = renderToStaticMarkup(React.createElement(SkillsPanel, {
    ...baseProps,
    busy: false,
    loading: false,
    loadError: "Skill directory could not be read",
  }));
  assert.match(loadErrorMarkup, /Skills catalog unavailable/);
  assert.match(loadErrorMarkup, /Skill directory could not be read/);
  assert.match(loadErrorMarkup, /Retry loading Skills/);

  const untrustedSkill = {
    id: "skill-untrusted",
    name: "Review checklist",
    description: "Checks project changes",
    scope: "user",
    compatibility: null,
    trusted: false,
    enabled: false,
  };
  const enabledSkill = {
    id: "skill-enabled",
    name: "Release notes",
    description: "Drafts release notes",
    scope: "project",
    compatibility: null,
    trusted: true,
    enabled: true,
  };
  const skillMarkup = renderToStaticMarkup(React.createElement(SkillsPanel, {
    ...baseProps,
    busy: false,
    loading: false,
    loadError: null,
    scanWarnings: [],
    skills: [untrustedSkill, enabledSkill],
    preview: { skill: untrustedSkill, content: "Review the changes before release." },
  }));
  assert.match(skillMarkup, /Untrusted/);
  assert.match(skillMarkup, /Enabled/);
  assert.match(skillMarkup, /Trust/);
  assert.match(skillMarkup, /Disable/);
  assert.match(skillMarkup, /Untrusted preview/);
  assert.match(skillMarkup, /aria-label="Remove Review checklist from catalog"/);
  assert.match(skillMarkup, /aria-label="Close skill preview"/);
  assert.match(skillMarkup, /Remove skill from catalog/);
  assert.match(skillMarkup, /ui-tooltip-content/);
});


test("Dialog keyboard helpers dismiss Escape and trap Tab at focus boundaries", () => {
  function makeEvent(key, shiftKey = false) {
    return {
      key,
      shiftKey,
      defaultPrevented: false,
      propagationStopped: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() { this.propagationStopped = true; },
    };
  }

  let dismissed = 0;
  const enter = makeEvent("Enter");
  assert.equal(dismissDialogOnEscape(enter, () => { dismissed += 1; }, true), false);
  assert.equal(enter.defaultPrevented, false);
  assert.equal(dismissed, 0);

  const escape = makeEvent("Escape");
  assert.equal(dismissDialogOnEscape(escape, () => { dismissed += 1; }, true), true);
  assert.equal(escape.defaultPrevented, true);
  assert.equal(escape.propagationStopped, true);
  assert.equal(dismissed, 1);

  const escapeWithoutStop = makeEvent("Escape");
  assert.equal(dismissDialogOnEscape(escapeWithoutStop, () => { dismissed += 1; }), true);
  assert.equal(escapeWithoutStop.defaultPrevented, true);
  assert.equal(escapeWithoutStop.propagationStopped, false);
  assert.equal(dismissed, 2);

  function makeFocusable(name, ariaHidden = null) {
    return {
      name,
      focusCount: 0,
      getAttribute(attribute) {
        assert.equal(attribute, "aria-hidden");
        return ariaHidden;
      },
      focus() { this.focusCount += 1; },
    };
  }

  const first = makeFocusable("first");
  const middle = makeFocusable("middle");
  const last = makeFocusable("last");
  const ignored = makeFocusable("ignored", "true");
  const members = [first, middle, last, ignored];
  const dialog = {
    focusCount: 0,
    focus() { this.focusCount += 1; },
    querySelectorAll(selector) {
      assert.match(selector, /button:not\(\[disabled\]\)/);
      return members;
    },
    contains(element) { return members.includes(element); },
  };

  const forwardFromLast = makeEvent("Tab");
  assert.equal(trapDialogTab(forwardFromLast, dialog, last), true);
  assert.equal(forwardFromLast.defaultPrevented, true);
  assert.equal(first.focusCount, 1);
  assert.equal(ignored.focusCount, 0);

  const backwardFromFirst = makeEvent("Tab", true);
  assert.equal(trapDialogTab(backwardFromFirst, dialog, first), true);
  assert.equal(last.focusCount, 1);

  const backwardFromDialog = makeEvent("Tab", true);
  assert.equal(trapDialogTab(backwardFromDialog, dialog, dialog), true);
  assert.equal(last.focusCount, 2);

  const forwardFromOutside = makeEvent("Tab");
  assert.equal(trapDialogTab(forwardFromOutside, dialog, null), true);
  assert.equal(first.focusCount, 2);

  const forwardFromMiddle = makeEvent("Tab");
  assert.equal(trapDialogTab(forwardFromMiddle, dialog, middle), false);
  assert.equal(forwardFromMiddle.defaultPrevented, false);

  const noItemsDialog = {
    focusCount: 0,
    focus() { this.focusCount += 1; },
    querySelectorAll() { return []; },
    contains() { return false; },
  };
  const emptyTab = makeEvent("Tab");
  assert.equal(trapDialogTab(emptyTab, noItemsDialog, null), true);
  assert.equal(noItemsDialog.focusCount, 1);

  const nonTab = makeEvent("ArrowDown");
  assert.equal(trapDialogTab(nonTab, dialog, middle), false);
  assert.equal(nonTab.defaultPrevented, false);
});


test("Component test runtime rejects unapproved paths and traversal", async () => {
  const isolatedRuntime = await createTsxRuntime();
  try {
    await assert.rejects(
      isolatedRuntime.load("../package.json"),
      /Only application component TSX modules can be loaded/,
    );
    await assert.rejects(
      isolatedRuntime.load("src/lib/../errorText.ts"),
      /Only application component TSX modules can be loaded/,
    );
    await assert.rejects(
      isolatedRuntime.copy("package.json"),
      /Only local library ESM helpers can be copied/,
    );
    await assert.rejects(
      isolatedRuntime.copy("src/lib/../paletteSearch.mjs"),
      /Only local library ESM helpers can be copied/,
    );
  } finally {
    await isolatedRuntime.dispose();
    await isolatedRuntime.dispose();
  }
});


test("Computer Control remains disabled until the native runtime is ready", () => {
  const markup = renderToStaticMarkup(React.createElement(ComputerControlPanel, {
    runtimeReady: false,
    onToast: () => {},
  }));

  assert.match(markup, /WINDOWS DESKTOP · USER-OPERATED/);
  assert.match(markup, /Native desktop runtime required/);
  assert.match(markup, /Control disabled/);
  assert.match(markup, /disabled by default on startup/);
  for (const label of ["Enable control", "Stop now", "Capture", "Prepare for approval", "Inspect UI"]) {
    assert.match(markup, new RegExp('<button[^>]*disabled=""[^>]*>[\\s\\S]*?' + label + '[\\s\\S]*?<\\/button>'));
  }
  assert.match(markup, /No desktop capture yet/);
  assert.match(markup, /No input is sent until approval/);
});

test("Provider Hub keeps API keys masked and cannot submit an empty key", () => {
  const markup = renderToStaticMarkup(React.createElement(ProviderHubPanel, {
    runtimeReady: true,
    accounts: [],
    accountsLoading: false,
    accountsError: null,
    onRetryAccounts: async () => [],
    models: [],
    loadingByAccount: {},
    errorsByAccount: {},
    onSave: async () => { throw new Error("Unexpected render-time save"); },
    onRefresh: async () => 0,
    onRemove: async () => {},
    onSetDefault: async () => {},
  }));

  const loadingMarkup = renderToStaticMarkup(React.createElement(ProviderHubPanel, {
    runtimeReady: true,
    accounts: [],
    accountsLoading: true,
    accountsError: null,
    onRetryAccounts: async () => [],
    models: [],
    loadingByAccount: {},
    errorsByAccount: {},
    onSave: async () => { throw new Error("Unexpected render-time save"); },
    onRefresh: async () => 0,
    onRemove: async () => {},
    onSetDefault: async () => {},
  }));
  assert.match(loadingMarkup, /Loading saved provider accounts/);
  assert.doesNotMatch(loadingMarkup, /No provider accounts yet/);
  assert.match(loadingMarkup, /aria-busy="true"/);

  const errorMarkup = renderToStaticMarkup(React.createElement(ProviderHubPanel, {
    runtimeReady: true,
    accounts: [],
    accountsLoading: false,
    accountsError: "Credential store unavailable",
    onRetryAccounts: async () => [],
    models: [],
    loadingByAccount: {},
    errorsByAccount: {},
    onSave: async () => { throw new Error("Unexpected render-time save"); },
    onRefresh: async () => 0,
    onRemove: async () => {},
    onSetDefault: async () => {},
  }));
  assert.match(errorMarkup, /Saved account list unavailable/);
  assert.match(errorMarkup, /Credential store unavailable/);
  assert.match(errorMarkup, /Retry account list/);

  assert.match(markup, /id="provider-api-key"[^>]*type="password"/);
  assert.match(markup, /aria-label="Show API key"/);
  assert.match(markup, /<button[^>]*disabled=""[^>]*>[\s\S]*?Add provider account[\s\S]*?<\/button>/);
  assert.match(markup, /Keys are stored by Rust in the Windows credential store/);
  assert.match(markup, /API keys are never returned to the UI after saving/);
  assert.doesNotMatch(markup, /id="provider-api-key"[^>]*type="text"/);
});


test("Settings disables native database and updater actions without a ready runtime", () => {
  const props = {
    active: true,
    dark: false,
    runtimeReady: false,
    updaterConfigured: false,
    appVersion: "1.0.0",
    themePreference: "system",
    onThemePreferenceChange: () => {},
    motionPreference: "system",
    onMotionPreferenceChange: () => {},
    providerStatus: null,
    storageStatus: null,
    onToast: () => {},
    onBackupDatabase: async () => "backup",
    onCheckDatabaseIntegrity: async () => "checked",
    onVerifyDatabaseBackup: async () => "verified",
    onStageDatabaseRestore: async () => "staged",
    onCancelDatabaseRestore: async () => "cancelled",
  };
  const markup = renderToStaticMarkup(React.createElement(SettingsPage, props));

  assert.match(markup, /aria-label="Theme preference"/);
  assert.match(markup, /aria-label="Motion preference"/);
  assert.match(markup, /Following Windows appearance/);
  assert.match(markup, /Following Windows reduced-motion settings/);
  for (const label of ["Create backup", "Check integrity", "Verify backup", "Restore backup", "Cancel staged restore", "Check for updates", "Install update"]) {
    assert.match(markup, new RegExp('<button[^>]*disabled=""[^>]*>[\\s\\S]*?' + label + '[\\s\\S]*?<\\/button>'));
  }
  assert.match(markup, /Not configured/);
  assert.match(markup, /Not connected/);
  assert.match(markup, /Not detected/);
  assert.match(markup, /v1\.0\.0/);
  assert.equal(renderToStaticMarkup(React.createElement(SettingsPage, { ...props, active: false })), "");
});


test("Projects keeps its creation disclosure target mounted and linked to its heading", () => {
  const props = {
    active: true,
    projects: [],
    loadStatus: "ready",
    loadError: null,
    onRetryLoad: async () => {},
    runtimeReady: true,
    onToast: () => {},
    onChooseProjectFolder: async () => null,
    onCreateProject: async () => { throw new Error("Unexpected render-time project creation"); },
    onSelectProject: async () => {},
  };
  const markup = renderToStaticMarkup(React.createElement(ProjectsPage, props));

  assert.match(markup, /No projects yet/);
  assert.match(markup, /Registering a folder does not grant an AI agent file access/);

  const loadingMarkup = renderToStaticMarkup(React.createElement(ProjectsPage, { ...props, loadStatus: "loading" }));
  assert.match(loadingMarkup, /Loading saved projects/);
  assert.doesNotMatch(loadingMarkup, /No projects yet/);
  assert.match(loadingMarkup, /role="status" aria-live="polite"/);

  const errorMarkup = renderToStaticMarkup(React.createElement(ProjectsPage, {
    ...props,
    loadStatus: "error",
    loadError: "Project database unavailable",
  }));
  assert.match(errorMarkup, /Projects couldn&#x27;t be loaded/);
  assert.match(errorMarkup, /Project database unavailable/);
  assert.match(errorMarkup, /Retry loading projects/);

  const bootstrapErrorMarkup = renderToStaticMarkup(React.createElement(ProjectsPage, {
    ...props,
    runtimeReady: false,
    loadStatus: "error",
    loadError: "Runtime metadata request failed",
  }));
  assert.match(bootstrapErrorMarkup, /Runtime metadata request failed/);
  assert.match(bootstrapErrorMarkup, /Retry loading projects/);

  const unavailableMarkup = renderToStaticMarkup(React.createElement(ProjectsPage, {
    ...props,
    runtimeReady: false,
    loadStatus: "unavailable",
  }));
  assert.match(unavailableMarkup, /Projects require the desktop app/);
  assert.match(markup, /aria-expanded="false"[^>]*aria-controls="project-create-form"/);
  assert.match(markup, /id="project-create-form"[^>]*aria-labelledby="project-create-title"[^>]*hidden=""/);
  assert.match(markup, /id="project-create-title"/);
  assert.equal(renderToStaticMarkup(React.createElement(ProjectsPage, { ...props, active: false })), "");
});

test("Library keeps file references metadata-only in empty and populated states, and adds searchable grid/list views", () => {
  const props = {
    active: true,
    attachments: [],
    loadStatus: "ready",
    loadError: null,
    onRetryLoad: async () => {},
    runtimeReady: true,
    onAddToPrompt: async () => {},
    onOpenAttachment: async () => {},
    onRevealAttachment: async () => {},
    onPreviewAttachment: async () => ({
      attachmentId: "attachment-1",
      displayName: "notes.txt",
      extension: "txt",
      sizeBytes: 12,
      content: "Local preview",
    }),
    onToast: () => {},
    onImportFiles: async () => {},
    onRemoveAttachment: async () => {},
  };
  const emptyMarkup = renderToStaticMarkup(React.createElement(LibraryPage, props));
  assert.match(emptyMarkup, /Metadata only/);
  assert.match(emptyMarkup, /files are not copied, indexed or uploaded to an AI provider/);

  const loadingMarkup = renderToStaticMarkup(React.createElement(LibraryPage, { ...props, loadStatus: "loading" }));
  assert.match(loadingMarkup, /Loading local Library metadata/);
  assert.doesNotMatch(loadingMarkup, /Your library starts here/);
  assert.match(loadingMarkup, /role="status" aria-live="polite"/);
  assert.match(loadingMarkup, /library-skeleton-grid/);
  assert.equal((loadingMarkup.match(/ui-skeleton-card/g) || []).length, 3);

  const errorMarkup = renderToStaticMarkup(React.createElement(LibraryPage, {
    ...props,
    loadStatus: "error",
    loadError: "Library database unavailable",
  }));
  assert.match(errorMarkup, /Library couldn&#x27;t be loaded/);
  assert.match(errorMarkup, /Library database unavailable/);
  assert.match(errorMarkup, /Retry loading Library/);

  const unavailableMarkup = renderToStaticMarkup(React.createElement(LibraryPage, { ...props, loadStatus: "unavailable" }));
  assert.match(unavailableMarkup, /Library requires the desktop app/);
  assert.match(emptyMarkup, /Original files stay in place/);
  assert.match(emptyMarkup, /Local metadata/);
  assert.equal(renderToStaticMarkup(React.createElement(LibraryPage, { ...props, active: false })), "");

  const populatedMarkup = renderToStaticMarkup(React.createElement(LibraryPage, {
    ...props,
    attachments: [{
      id: "attachment-1",
      displayName: "notes.txt",
      filePath: "C:\\Work\\notes.txt",
      extension: "txt",
      sizeBytes: 1536,
      addedAt: 1767000000000,
      projectId: null,
      conversationId: null,
      mimeType: "text/plain",
    }, {
      id: "attachment-2",
      displayName: "main.tsx",
      filePath: "C:\\Work\\src\\main.tsx",
      extension: "tsx",
      sizeBytes: 4096,
      addedAt: 1767000000000,
      projectId: null,
      conversationId: null,
      mimeType: "text/typescript",
    }],
  }));
  assert.match(populatedMarkup, /ui-tooltip-content/);
  assert.match(populatedMarkup, /library-grid/);
  assert.match(populatedMarkup, /notes\.txt/);
  assert.match(populatedMarkup, /main\.tsx/);
  assert.match(populatedMarkup, /1\.5 KB/);
  assert.match(populatedMarkup, /Documents/);
  assert.match(populatedMarkup, /Filter files by type/);
  assert.match(populatedMarkup, /Sort Library files/);
  assert.match(populatedMarkup, /Show list view/);
  assert.match(populatedMarkup, /Preview notes\.txt locally/);
  assert.match(populatedMarkup, /Add notes\.txt to prompt/);
  assert.match(populatedMarkup, /Open notes\.txt in its default app/);
  assert.match(populatedMarkup, /Reveal notes\.txt in File Explorer/);
  assert.match(populatedMarkup, /Preview main\.tsx locally/);
  assert.match(populatedMarkup, /Show grid view/);
  assert.match(populatedMarkup, /Show file location for notes\.txt/);
  assert.doesNotMatch(populatedMarkup, /C:\\Work\\notes\.txt/);
  assert.match(populatedMarkup, /aria-label="Remove notes\.txt from Library"/);
});

test("Project permissions stay unchecked and disabled until native permissions load", () => {
  const markup = renderToStaticMarkup(React.createElement(ProjectPermissionPanel, {
    projectId: "project-1",
    runtimeReady: false,
    onToast: () => {},
  }));

  assert.match(markup, /Native runtime required/);
  assert.match(markup, /Allow agent to read project files/);
  assert.match(markup, /Allow agent to propose creating new project files/);
  const checkboxes = Array.from(markup.matchAll(/<input[^>]*type="checkbox"[^>]*>/g), ([element]) => element);
  assert.equal(checkboxes.length, 2);
  assert.ok(checkboxes.every((element) => element.includes('disabled=""')));
  assert.ok(checkboxes.every((element) => !element.includes("checked")));
  assert.match(markup, /File contents read by an agent may later be sent to the selected AI provider/);
});
