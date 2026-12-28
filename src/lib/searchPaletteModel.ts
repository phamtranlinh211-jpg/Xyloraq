import { normalizePaletteText, rankPaletteItems } from "./paletteSearch.mjs";
import type { ConversationSummary, Page, ProjectRecord, SearchPaletteAction } from "./types";

interface BuildSearchPaletteResultsOptions {
  query: string;
  pageEntries: Array<[Page, string]>;
  projects: ProjectRecord[];
  conversations: ConversationSummary[];
  actions: SearchPaletteAction[];
}

export function buildSearchPaletteResults({
  query,
  pageEntries,
  projects,
  conversations,
  actions,
}: BuildSearchPaletteResultsOptions) {
  const normalizedSearchQuery = normalizePaletteText(query);
  const filteredSearchPages = rankPaletteItems(
    pageEntries,
    ([, label]) => [label],
    normalizedSearchQuery,
  );
  const filteredSearchProjects = normalizedSearchQuery
    ? rankPaletteItems(
        projects,
        (project) => [project.name, project.rootPath],
        normalizedSearchQuery,
      ).slice(0, 6)
    : [];
  const filteredSearchConversations = normalizedSearchQuery
    ? rankPaletteItems(
        conversations,
        (conversation) => [
          conversation.title,
          conversation.preview ?? "",
          projects.find((project) => project.id === conversation.projectId)?.name ?? "",
        ],
        normalizedSearchQuery,
      ).slice(0, 8)
    : [];
  const filteredSearchActions = normalizedSearchQuery
    ? rankPaletteItems(
        actions,
        (action) => [action.label, action.detail, action.keywords],
        normalizedSearchQuery,
      ).slice(0, 12)
    : [];
  const searchResultCount = filteredSearchActions.length
    + filteredSearchPages.length
    + filteredSearchProjects.length
    + filteredSearchConversations.length;
  const searchResultAnnouncement = normalizedSearchQuery
    ? searchResultCount === 0
      ? "No results for " + query + "."
      : searchResultCount + (searchResultCount === 1 ? " result for " : " results for ") + query + "."
    : "Search ready. " + filteredSearchPages.length + " pages available. Type to search projects, conversations and actions.";

  return {
    normalizedSearchQuery,
    filteredSearchPages,
    filteredSearchProjects,
    filteredSearchConversations,
    filteredSearchActions,
    searchResultCount,
    searchResultAnnouncement,
  };
}
