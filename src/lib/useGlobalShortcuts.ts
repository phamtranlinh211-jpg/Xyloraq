import { useEffect } from "react";
import { invokeTyped } from "./tauriCommands";
import { errorText } from "./errorText";

interface UseGlobalShortcutsOptions {
  openSearch: () => void;
  startNewChat: () => Promise<void>;
  nativeRuntimeReady: boolean;
  onToast: (message: string) => void;
}

export function useGlobalShortcuts({
  openSearch,
  startNewChat,
  nativeRuntimeReady,
  onToast,
}: UseGlobalShortcutsOptions): void {
  useEffect(() => {
    function handleShortcuts(event: KeyboardEvent) {
      const isMac = navigator.platform.toLowerCase().includes("mac");
      const modifier = isMac ? event.metaKey : event.ctrlKey;
      const target = event.target;
      const isEditableTarget = target instanceof HTMLElement && (
        target.isContentEditable || target.matches("input, textarea, select, [contenteditable='true']")
      );
      if (!isEditableTarget && modifier && event.key.toLowerCase() === "k") {
        event.preventDefault();
        openSearch();
      }
      if (!isEditableTarget && modifier && event.shiftKey && event.key.toLowerCase() === "n") {
        event.preventDefault();
        void startNewChat();
      }
      if (event.key === "F12" && !event.repeat && nativeRuntimeReady) {
        event.preventDefault();
        void (async () => {
          try {
            const { invoke, isTauri } = await import("@tauri-apps/api/core");
            if (isTauri()) {
              await invokeTyped(invoke, "computer_emergency_stop", {});
              window.dispatchEvent(new Event("xyloraq-computer-stop"));
              onToast("Emergency stop active. Pending computer actions were discarded.");
            }
          } catch (error) {
            onToast(`Emergency stop failed: ${errorText(error)}`);
          }
        })();
      }
    }
    window.addEventListener("keydown", handleShortcuts);
    return () => window.removeEventListener("keydown", handleShortcuts);
  }, [openSearch, startNewChat, onToast, nativeRuntimeReady]);
}
