import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { fileURLToPath } from "node:url";
import { loadTsxComponent } from "../helpers/load-tsx-component.mjs";

const componentPath = (name) => fileURLToPath(new URL(`../../src/components/${name}`, import.meta.url));
const noop = () => {};

test("Search Palette exposes a described dialog and named result groups", async () => {
  const { default: SearchPalette } = await loadTsxComponent(componentPath("SearchPalette.tsx"));
  const markup = renderToStaticMarkup(createElement(SearchPalette, {
    open: true,
    query: "workspace",
    announcement: "4 results for workspace.",
    hasQuery: true,
    dialogRef: { current: null },
    inputRef: { current: null },
    actions: [{ id: "new-chat", label: "New conversation", detail: "Start a conversation" }],
    pages: [["chat", "Chat"]],
    projects: [{ id: "project-1", name: "Workspace", rootPath: "C:\\Projects\\Workspace" }],
    conversations: [{ id: "conversation-1", title: "Recent thread", preview: "Latest message", messageCount: 2 }],
    onQueryChange: noop,
    onClose: noop,
    onRunAction: noop,
    onNavigate: noop,
    onOpenProject: noop,
    onOpenConversation: noop,
  }));

  assert.match(markup, /role="dialog"/);
  assert.match(markup, /aria-describedby="search-result-announcement search-keyboard-help"/);
  assert.match(markup, /aria-controls="search-modal-result-list"/);
  for (const group of ["actions", "pages", "projects", "conversations"]) {
    assert.match(markup, new RegExp(`role="group" aria-labelledby="search-${group}-heading"`));
  }
});

test("Search Palette gives the empty state a non-live note role", async () => {
  const { default: SearchPalette } = await loadTsxComponent(componentPath("SearchPalette.tsx"));
  const markup = renderToStaticMarkup(createElement(SearchPalette, {
    open: true,
    query: "no-match",
    announcement: "No results for no-match.",
    hasQuery: true,
    dialogRef: { current: null },
    inputRef: { current: null },
    actions: [],
    pages: [],
    projects: [],
    conversations: [],
    onQueryChange: noop,
    onClose: noop,
    onRunAction: noop,
    onNavigate: noop,
    onOpenProject: noop,
    onOpenConversation: noop,
  }));

  assert.match(markup, /class="search-no-results" role="note"/);
  assert.match(markup, /class="search-result-announcement" role="status" aria-live="polite"/);
});

test("TitleBar exposes named window and search controls", async () => {
  const { default: TitleBar } = await loadTsxComponent(componentPath("TitleBar.tsx"));
  const markup = renderToStaticMarkup(createElement(TitleBar, {
    sidebarCollapsed: true,
    versionLabel: "1.0.0",
    onToggleSidebar: noop,
    onSearch: noop,
    onNotify: noop,
    onWindowAction: noop,
  }));

  assert.match(markup, /id="titlebar-search-button"[^>]*aria-label="Search"/);
  assert.match(markup, /aria-label="Expand sidebar"/);
  assert.match(markup, /aria-label="Notifications"/);
  assert.match(markup, /aria-label="Minimize"/);
  assert.match(markup, /aria-label="Maximize or restore"/);
  assert.match(markup, /aria-label="Close"/);
});

test("collapsed Sidebar keeps project, conversation and navigation controls named", async () => {
  const { default: Sidebar } = await loadTsxComponent(componentPath("Sidebar.tsx"));
  const markup = renderToStaticMarkup(createElement(Sidebar, {
    activePage: "accounts",
    collapsed: true,
    onNavigate: noop,
    onNewChat: noop,
    onSelectConversation: noop,
    onSelectProject: noop,
    onClearProject: noop,
    activeConversationId: "conversation-1",
    activeProjectId: "project-1",
    conversations: [{ id: "conversation-1", title: "Recent thread", preview: "Latest message", messageCount: 2 }],
    projects: [{ id: "project-1", name: "Workspace", rootPath: "C:\\Projects\\Workspace" }],
  }));

  assert.match(markup, /aria-label="Application sidebar"/);
  assert.match(markup, /aria-label="Main navigation"/);
  assert.match(markup, /aria-label="New chat"/);
  assert.match(markup, /aria-label="Accounts"/);
  assert.match(markup, /aria-label="Open project Workspace"/);
  assert.match(markup, /aria-label="Open conversation Recent thread"/);
  assert.match(markup, /aria-label="Local profile and settings"/);
});
