import { useCallback } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { MotionPreference, Page, SearchPaletteAction, ThemePreference } from "./types";
import { errorText } from "./errorText";

interface UseSearchPaletteActionsOptions {
  activeRequestId: string | null;
  activeProjectId: string | null;
  sidebarCollapsed: boolean;
  startNewChat: () => Promise<void>;
  setSidebarCollapsed: Dispatch<SetStateAction<boolean>>;
  stopMessage: () => Promise<void>;
  openProjectInTerminal: (projectId: string) => Promise<void>;
  returnToPersonalWorkspace: () => void;
  navigate: (page: Page) => void;
  importLibraryFiles: () => Promise<void>;
  setThemePreference: Dispatch<SetStateAction<ThemePreference>>;
  setMotionPreference: Dispatch<SetStateAction<MotionPreference>>;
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
  openProjectInTerminal,
  returnToPersonalWorkspace,
  navigate,
  importLibraryFiles,
  setThemePreference,
  setMotionPreference,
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
    {
      id: "motion-reduced",
      label: "Reduce motion",
      detail: "Turn off decorative animations and transitions",
      keywords: "motion reduced accessibility animation less movement",
    },
    {
      id: "motion-full",
      label: "Use full motion",
      detail: "Use the full interface transition effects",
      keywords: "motion full animation transitions",
    },
    {
      id: "motion-system",
      label: "Follow system motion preference",
      detail: "Respect the Windows reduced-motion setting",
      keywords: "motion system windows accessibility automatic",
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
      void openProjectInTerminal(activeProjectId)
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
    } else if (actionId === "motion-reduced") {
      setMotionPreference("reduced");
    } else if (actionId === "motion-full") {
      setMotionPreference("full");
    } else if (actionId === "motion-system") {
      setMotionPreference("system");
    }
  }, [
    closeSearch,
    startNewChat,
    setSidebarCollapsed,
    stopMessage,
    activeProjectId,
    openProjectInTerminal,
    returnToPersonalWorkspace,
    navigate,
    importLibraryFiles,
    setThemePreference,
    setMotionPreference,
    onToast,
  ]);

  return { searchActions, runSearchAction };
}
