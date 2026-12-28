import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { loadTsxComponent } from "../helpers/load-tsx-component.mjs";

test("Palette normalization removes Vietnamese diacritics and folds case", async () => {
  const sourcePath = fileURLToPath(new URL("../../src/lib/paletteSearch.mjs", import.meta.url));
  const { normalizePaletteText } = await loadTsxComponent(sourcePath);

  assert.equal(normalizePaletteText("  ĐĂNG ký học tập  "), "dang ky hoc tap");
  assert.equal(normalizePaletteText("CÀI ĐẶT"), "cai dat");
});

test("Palette ranking prefers exact and prefix matches over later word matches", async () => {
  const sourcePath = fileURLToPath(new URL("../../src/lib/paletteSearch.mjs", import.meta.url));
  const { rankPaletteItems } = await loadTsxComponent(sourcePath);
  const items = [
    { id: "later-word", label: "Open workspace settings" },
    { id: "prefix", label: "Workspace overview" },
    { id: "exact", label: "Workspace" },
  ];

  const ranked = rankPaletteItems(items, (item) => [item.label], "workspace");

  assert.deepEqual(ranked.map((item) => item.id), ["exact", "prefix", "later-word"]);
});

test("Palette ranking requires every query token to match", async () => {
  const sourcePath = fileURLToPath(new URL("../../src/lib/paletteSearch.mjs", import.meta.url));
  const { scorePaletteMatch } = await loadTsxComponent(sourcePath);

  assert.equal(scorePaletteMatch("chat missing", ["Chat workspace"]), 0);
  assert.ok(scorePaletteMatch("dkht", ["Đăng ký học tập"]) > 0);
});

test("Palette ranking preserves original order when scores tie", async () => {
  const sourcePath = fileURLToPath(new URL("../../src/lib/paletteSearch.mjs", import.meta.url));
  const { rankPaletteItems } = await loadTsxComponent(sourcePath);
  const items = [
    { id: "first", label: "Workspace overview" },
    { id: "second", label: "Workspace projects" },
    { id: "third", label: "Workspace actions" },
  ];

  const ranked = rankPaletteItems(items, () => ["Workspace"], "work");

  assert.deepEqual(ranked.map((item) => item.id), ["first", "second", "third"]);
});

test("Search result builder applies category limits and announces the combined count", async () => {
  const sourcePath = fileURLToPath(new URL("../../src/lib/searchPaletteModel.ts", import.meta.url));
  const dependencyPath = fileURLToPath(new URL("../../src/lib/paletteSearch.mjs", import.meta.url));
  const { buildSearchPaletteResults } = await loadTsxComponent(sourcePath, {
    "./paletteSearch.mjs": dependencyPath,
  });
  const projects = Array.from({ length: 10 }, (_, index) => ({
    id: `project-${index}`,
    name: `Workspace project ${index}`,
    rootPath: `C:/workspace/${index}`,
  }));
  const conversations = Array.from({ length: 10 }, (_, index) => ({
    id: `conversation-${index}`,
    title: `Workspace conversation ${index}`,
    preview: "Workspace notes",
    messageCount: 1,
    projectId: null,
  }));
  const actions = Array.from({ length: 10 }, (_, index) => ({
    id: `action-${index}`,
    label: `Workspace action ${index}`,
    detail: "Open a workspace tool",
    keywords: "workspace",
  }));

  const results = buildSearchPaletteResults({
    query: "workspace",
    pageEntries: [],
    projects,
    conversations,
    actions,
  });

  assert.equal(results.filteredSearchProjects.length, 6);
  assert.equal(results.filteredSearchConversations.length, 8);
  assert.equal(results.filteredSearchActions.length, 9);
  assert.equal(results.searchResultCount, 23);
  assert.equal(results.searchResultAnnouncement, "23 results for workspace.");
});

test("Search Palette announces no matches and idle page count accurately", async () => {
  const sourcePath = fileURLToPath(new URL("../../src/lib/searchPaletteModel.ts", import.meta.url));
  const dependencyPath = fileURLToPath(new URL("../../src/lib/paletteSearch.mjs", import.meta.url));
  const { buildSearchPaletteResults } = await loadTsxComponent(sourcePath, {
    "./paletteSearch.mjs": dependencyPath,
  });
  const noMatches = buildSearchPaletteResults({
    query: "missing",
    pageEntries: [],
    projects: [],
    conversations: [],
    actions: [],
  });
  const idle = buildSearchPaletteResults({
    query: "  ",
    pageEntries: [["chat", "Chat"], ["settings", "Settings"]],
    projects: [],
    conversations: [],
    actions: [],
  });

  assert.equal(noMatches.searchResultAnnouncement, "No results for missing.");
  assert.equal(idle.normalizedSearchQuery, "");
  assert.equal(idle.searchResultAnnouncement, "Search ready. 2 pages available. Type to search projects, conversations and actions.");
});
