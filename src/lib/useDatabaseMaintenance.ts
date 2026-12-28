import { useCallback } from "react";
import { invokeTyped } from "./tauriCommands";
import type { DatabaseMaintenanceCommand } from "./ipcTypes";

export function useDatabaseMaintenance() {
  const invokeDatabaseAction = useCallback(async (command: DatabaseMaintenanceCommand): Promise<string> => {
    const { invoke, isTauri } = await import("@tauri-apps/api/core");
    if (!isTauri()) throw new Error("Database backup and recovery require the native Xyloraq desktop app.");
    return invokeTyped(invoke, command, {});
  }, []);

  const backupDatabase = useCallback(() => invokeDatabaseAction("backup_database"), [invokeDatabaseAction]);
  const checkDatabaseIntegrity = useCallback(() => invokeDatabaseAction("check_database_integrity"), [invokeDatabaseAction]);
  const verifyDatabaseBackup = useCallback(() => invokeDatabaseAction("verify_database_backup"), [invokeDatabaseAction]);
  const stageDatabaseRestore = useCallback(() => invokeDatabaseAction("stage_database_restore"), [invokeDatabaseAction]);
  const cancelDatabaseRestore = useCallback(() => invokeDatabaseAction("cancel_staged_database_restore"), [invokeDatabaseAction]);

  return {
    backupDatabase,
    checkDatabaseIntegrity,
    verifyDatabaseBackup,
    stageDatabaseRestore,
    cancelDatabaseRestore,
  };
}
