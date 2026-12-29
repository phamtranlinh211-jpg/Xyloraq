import { useCallback } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { MotionPreference, Page, SearchPaletteAction, ThemePreference } from "./types";
import { errorText } from "./errorText";

interface UseSearchPaletteActionsOptions {
  activeRequestId: string | null;
  activeProjectId: string | null;
  activeConversationId: string | null;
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
  activeConversationId,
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
        id: "view-current-project",
        label: "Open current project in Projects",
        detail: "View the active project in the Projects workspace",
        keywords: "project current workspace manage view",
      },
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
    ...(activeConversationId ? [{
      id: "open-current-conversation",
      label: "Open current conversation in Chat",
      detail: "Return to the active conversation in the Chat workspace",
      keywords: "chat current conversation messages return",
    }] : []),
    {
      id: "import-library-files",
      label: "Import files to Library",
      detail: "Add local file references without copying file contents",
      keywords: "import attach add files library",
    },
    {
      id: "open-agent-tasks",
      label: "Open Agent Tasks",
      detail: "Review task plans, approvals and execution history",
      keywords: "agent tasks plan run approvals journal",
    },
    {
      id: "open-terminal",
      label: "Open Terminal",
      detail: "Inspect project scripts and run explicitly approved checks",
      keywords: "terminal console shell project scripts checks",
    },
    {
      id: "open-computer-control",
      label: "Open Computer Control",
      detail: "Review desktop-control status and prepared actions",
      keywords: "computer desktop control screen capture input",
    },
    {
      id: "open-provider-accounts",
      label: "Manage provider accounts",
      detail: "Connect accounts and review available models",
      keywords: "provider accounts api key models connection",
    },
    {
      id: "open-extensions",
      label: "Manage MCP servers and Skills",
      detail: "Inspect local integrations, trust and enabled tools",
      keywords: "extensions mcp skills integrations trust tools",
    },
    {
      id: "open-settings",
      label: "Open Settings",
      detail: "Change appearance, motion, storage and diagnostics preferences",
      keywords: "settings preferences appearance theme motion diagnostics",
    },
    {
      id: "open-library",
      label: "Open Library",
      detail: "Browse local file references",
      keywords: "library files references documents",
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
    } else if (actionId === "view-current-project" && activeProjectId) {
      navigate("projects");
    } else if (actionId === "open-current-conversation" && activeConversationId) {
      navigate("chat");
    } else if (actionId === "open-project-terminal" && activeProjectId) {
      void openProjectInTerminal(activeProjectId)
        .catch((error) => onToast(`Could not open the current project in Terminal: ${errorText(error)}`));
    } else if (actionId === "return-personal-workspace") {
      returnToPersonalWorkspace();
    } else if (actionId === "import-library-files") {
      navigate("library");
      void importLibraryFiles().catch((error) => onToast(`Could not import files to Library: ${errorText(error)}`));
    } else if (actionId === "open-agent-tasks") {
      navigate("tasks");
    } else if (actionId === "open-terminal") {
      navigate("terminal");
    } else if (actionId === "open-computer-control") {
      navigate("computer");
    } else if (actionId === "open-provider-accounts") {
      navigate("accounts");
    } else if (actionId === "open-extensions") {
      navigate("extensions");
    } else if (actionId === "open-settings") {
      navigate("settings");
    } else if (actionId === "open-library") {
      navigate("library");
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
    activeConversationId,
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
