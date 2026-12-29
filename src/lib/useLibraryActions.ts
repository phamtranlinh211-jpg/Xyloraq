import { useCallback } from "react";
import type { AttachmentRecord } from "./types";
import { invokeTyped } from "./tauriCommands";

interface UseLibraryActionsOptions {
  refreshAttachments: () => Promise<AttachmentRecord[]>;
  onToast: (message: string) => void;
}

export function useLibraryActions({ refreshAttachments, onToast }: UseLibraryActionsOptions) {
  const importLibraryFiles = useCallback(async (options: { showToast?: boolean } = {}) => {
    const { invoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) throw new Error("Library import requires the native desktop app.");
    const imported = await invokeTyped(invoke, "import_library_files", { projectId: null });
    await refreshAttachments();
    if (imported.length && options.showToast !== false) {
      onToast(`${imported.length} file reference${imported.length === 1 ? "" : "s"} added to Library. File contents were not copied or uploaded.`);
    }
    return imported;
  }, [onToast, refreshAttachments]);

  const removeLibraryAttachment = useCallback(async (attachmentId: string) => {
    const { invoke } = await import("@tauri-apps/api/core");
    await invokeTyped(invoke, "remove_attachment", { attachmentId });
    await refreshAttachments();
  }, [refreshAttachments]);

  return { importLibraryFiles, removeLibraryAttachment };
}
