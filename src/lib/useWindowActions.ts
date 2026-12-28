import { useCallback } from "react";

type WindowAction = "minimize" | "maximize" | "close";

interface UseWindowActionsOptions {
  onToast: (message: string) => void;
}

export function useWindowActions({ onToast }: UseWindowActionsOptions) {
  const handleWindowAction = useCallback(async (action: WindowAction) => {
    try {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      const appWindow = getCurrentWindow();
      if (action === "minimize") await appWindow.minimize();
      if (action === "maximize") await appWindow.toggleMaximize();
      if (action === "close") await appWindow.close();
    } catch {
      onToast("Window controls are available when Xyloraq runs as a native Tauri desktop app.");
    }
  }, [onToast]);

  return { handleWindowAction };
}
