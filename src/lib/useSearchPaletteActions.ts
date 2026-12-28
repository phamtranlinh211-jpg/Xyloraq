import { useCallback } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { Page, SearchPaletteAction, ThemePreference } from "./types";
import { errorText } from "./errorText";

interface UseSearchPaletteActionsOptions {
  activeRequestId: string | null;
  activeProjectId: string | null;
  sidebarCollapsed: boolean;
  startNewChat: () => Promise<void>;
  setSidebarCollapsed: Dispatch<SetStateAction<boolean>>;
  stopMessage: () => Promise<void>;
  openProject: (projectId: string) => Promise<void>;
  setActivePage: Dispatch<SetStateAction<Page>>;
  returnToPersonalWorkspace: () => void;
  navigate: (page: Page) => void;
  importLibraryFiles: () => Promise<void>;
  setThemePreference: Dispatch<SetStateAction<ThemePreference>>;
  closeSearch: () => void;
  onToast: (message: string) => void;
}

export function useSearchPaletteActions({
  activeRequestId,
  activeProjectId,
  sidebarCollapsed,
  startNewChat,
  setSidebarCollapsed,
  stopMessage,
  openProject,
  setActivePage,
  returnToPersonalWorkspace,
  navigate,
  importLibraryFiles,
  setThemePreference,
  closeSearch,
  onToast,
}: UseSearchPaletteActionsOptions) {
  const searchActions: SearchPaletteAction[] = [
    {
      id: "new-conversation",
      label: "Start new conversation",
      detail: "Create a fresh chat in the current workspace",
      keywords: "new chat fresh conversation",
    },
    {
      id: "toggle-sidebar",
      label: sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar",
      detail: "Show or hide the workspace navigation",
      keywords: "toggle sidebar navigation",
    },
    ...(activeRequestId ? [{
      id: "stop-response",
      label: "Stop current response",
      detail: "Cancel the response currently being generated",
      keywords: "stop cancel response generation",
    }] : []),
    ...(activeProjectId ? [
      {
        id: "open-project-terminal",
        label: "Open current project in Terminal",
        detail: "Open the selected project in the Terminal workspace",
        keywords: "terminal shell command line",
      },
      {
        id: "return-personal-workspace",
        label: "Return to personal workspace",
        detail: "Clear the current project and conversation context",
        keywords: "personal workspace clear project",
      },
    ] : []),
    {
      id: "import-library-files",
      label: "Import files to Library",
      detail: "Add local file references without copying file contents",
      keywords: "import attach add files library",
    },
    {
      id: "theme-light",
      label: "Use Light appearance",
      detail: "Switch Xyloraq to the Light theme",
      keywords: "theme light appearance bright",
    },
    {
      id: "theme-dark",
      label: "Use Dark appearance",
      detail: "Switch Xyloraq to the Dark theme",
      keywords: "theme dark appearance night",
    },
    {
      id: "theme-system",
      label: "Follow system appearance",
      detail: "Use the Windows light or dark preference",
      keywords: "theme system automatic windows appearance",
    },
  ];

  const runSearchAction = useCallback((actionId: string) => {
    closeSearch();
    if (actionId === "new-conversation") {
      void startNewChat().catch((error) => onToast(`Could not start a new conversation: ${errorText(error)}`));
    } else if (actionId === "toggle-sidebar") {
      setSidebarCollapsed((current) => !current);
    } else if (actionId === "stop-response") {
      void stopMessage();
    } else if (actionId === "open-project-terminal" && activeProjectId) {
      void openProject(activeProjectId)
        .then(() => setActivePage("terminal"))
        .catch((error) => onToast(`Could not open the current project in Terminal: ${errorText(error)}`));
    } else if (actionId === "return-personal-workspace") {
      returnToPersonalWorkspace();
    } else if (actionId === "import-library-files") {
      navigate("library");
      void importLibraryFiles().catch((error) => onToast(`Could not import files to Library: ${errorText(error)}`));
    } else if (actionId === "theme-light") {
      setThemePreference("light");
    } else if (actionId === "theme-dark") {
      setThemePreference("dark");
    } else if (actionId === "theme-system") {
      setThemePreference("system");
    }
  }, [
    closeSearch,
    startNewChat,
    setSidebarCollapsed,
    stopMessage,
    activeProjectId,
    openProject,
    setActivePage,
    returnToPersonalWorkspace,
    navigate,
    importLibraryFiles,
    setThemePreference,
    onToast,
  ]);

  return { searchActions, runSearchAction };
}
