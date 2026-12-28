import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { check, type Update } from "@tauri-apps/plugin-updater";
import {
  Bot,
  CheckCircle2,
  CircleHelp,
  Database,
  Download,
  HardDrive,
  RefreshCw,
  Settings2,
  ShieldCheck,
} from "lucide-react";
import { invokeTyped } from "../lib/tauriCommands";
import type { MotionPreference, ProviderStatus, StorageStatus, ThemePreference } from "../lib/types";

export interface SettingsPageProps {
  active: boolean;
  dark: boolean;
  runtimeReady: boolean;
  updaterConfigured: boolean;
  appVersion: string;
  themePreference: ThemePreference;
  onThemePreferenceChange: (preference: ThemePreference) => void;
  motionPreference: MotionPreference;
  onMotionPreferenceChange: (preference: MotionPreference) => void;
  providerStatus: ProviderStatus | null;
  storageStatus: StorageStatus | null;
  onToast: (message: string) => void;
  onBackupDatabase: () => Promise<string>;
  onCheckDatabaseIntegrity: () => Promise<string>;
  onVerifyDatabaseBackup: () => Promise<string>;
  onStageDatabaseRestore: () => Promise<string>;
  onCancelDatabaseRestore: () => Promise<string>;
}

export default function SettingsPage({
  active,
  dark,
  runtimeReady,
  updaterConfigured,
  appVersion,
  themePreference,
  onThemePreferenceChange,
  motionPreference,
  onMotionPreferenceChange,
  providerStatus,
  storageStatus,
  onToast,
  onBackupDatabase,
  onCheckDatabaseIntegrity,
  onVerifyDatabaseBackup,
  onStageDatabaseRestore,
  onCancelDatabaseRestore,
}: SettingsPageProps) {
  const [databaseBusy, setDatabaseBusy] = useState<"backup" | "check" | "verify" | "restore" | "cancel" | null>(null);
  const [updateBusy, setUpdateBusy] = useState<"check" | "install" | null>(null);
  const [availableUpdate, setAvailableUpdate] = useState<Update | null>(null);
  const [updateProgress, setUpdateProgress] = useState<number | null>(null);
  const credentialStoreAvailable = providerStatus?.credentialStoreAvailable === true;

  async function runDatabaseAction(action: "backup" | "check" | "verify" | "restore" | "cancel") {
    if (databaseBusy) return;
    setDatabaseBusy(action);
    try {
      const result = action === "backup"
        ? await onBackupDatabase()
        : action === "check"
          ? await onCheckDatabaseIntegrity()
          : action === "verify"
            ? await onVerifyDatabaseBackup()
            : action === "restore"
              ? await onStageDatabaseRestore()
              : await onCancelDatabaseRestore();
      onToast(result);
    } catch (error) {
      onToast(error instanceof Error ? error.message : String(error));
    } finally {
      setDatabaseBusy(null);
    }
  }

  async function checkForUpdates() {
    if (!runtimeReady || !updaterConfigured || updateBusy) return;
    setUpdateBusy("check");
    setAvailableUpdate(null);
    setUpdateProgress(null);
    try {
      const update = await check();
      setAvailableUpdate(update);
      onToast(update ? `Xyloraq ${update.version} is available.` : "Xyloraq is up to date.");
    } catch (error) {
      onToast(`Update check failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setUpdateBusy(null);
    }
  }

  async function installAvailableUpdate() {
    if (!availableUpdate || updateBusy) return;
    const accepted = window.confirm(
      `Install Xyloraq ${availableUpdate.version}? Xyloraq will close while the Windows installer applies the update. Save your work first.`,
    );
    if (!accepted) return;

    setUpdateBusy("install");
    setUpdateProgress(0);
    let downloadedBytes = 0;
    let contentLength: number | null = null;
    let unlisten: (() => void) | null = null;
    try {
      unlisten = await listen<{
        event: "Progress" | "Finished";
        chunkLength?: number;
        contentLength?: number | null;
      }>("xyloraq-update-progress", (event) => {
        if (event.payload.event === "Finished") {
          setUpdateProgress(100);
          return;
        }
        downloadedBytes += event.payload.chunkLength ?? 0;
        contentLength = event.payload.contentLength ?? contentLength;
        setUpdateProgress(contentLength && contentLength > 0
          ? Math.min(99, Math.round((downloadedBytes / contentLength) * 100))
          : null);
      });
      await invokeTyped(invoke, "install_signed_update", { expectedVersion: availableUpdate.version });
      onToast("The signed update installer has been launched.");
    } catch (error) {
      onToast(`Update installation failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      unlisten?.();
      setUpdateBusy(null);
    }
  }

  if (!active) return null;

  return (
          <div className="settings-layout">
            <section className="settings-section">
              <div className="settings-section-title"><Settings2 size={17} /><div><h3>Appearance</h3><p>Choose how Xyloraq looks on this device.</p></div></div>
              <div className="setting-row">
                <div className="setting-row-label">
                  <strong>Theme</strong>
                  <small>{themePreference === "system" ? `Following Windows appearance · currently ${dark ? "dark" : "light"}.` : `Using the ${themePreference} theme.`}</small>
                </div>
                <select
                  className="theme-select"
                  aria-label="Theme preference"
                  value={themePreference}
                  onChange={(event) => onThemePreferenceChange(event.target.value as ThemePreference)}
                >
                  <option value="system">Follow system</option>
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </select>
              </div>
              <div className="setting-row">
                <div className="setting-row-label">
                  <strong>Motion</strong>
                  <small>{motionPreference === "system" ? "Following Windows reduced-motion settings." : motionPreference === "reduced" ? "Animations and transitions are minimized." : "Full motion overrides the Windows reduced-motion preference."}</small>
                </div>
                <select
                  className="theme-select"
                  aria-label="Motion preference"
                  value={motionPreference}
                  onChange={(event) => onMotionPreferenceChange(event.target.value as MotionPreference)}
                >
                  <option value="system">Follow system</option>
                  <option value="reduced">Reduced</option>
                  <option value="full">Full</option>
                </select>
              </div>
            </section>

            <section className="settings-section">
              <div className="settings-section-title"><ShieldCheck size={17} /><div><h3>Privacy & security</h3><p>Local-first defaults for the desktop application.</p></div></div>
              <div className="setting-row"><div className="setting-row-label"><strong>Credential storage</strong><small>{credentialStoreAvailable ? "Windows Credential Manager" : providerStatus?.credentialError || "Credential store status has not been verified."}</small></div><span className={`status-chip ${credentialStoreAvailable ? "ready" : "pending"}`}>{credentialStoreAvailable ? <><CheckCircle2 size={13} /> Available</> : "Unavailable"}</span></div>
              <div className="setting-row"><div className="setting-row-label"><strong>Agent permissions</strong><small>Project-scoped read access and approval-required new-file creation are managed from each Project card.</small></div><span className="status-chip ready">Scoped controls</span></div>
              <div className="setting-row"><div className="setting-row-label"><strong>Local database</strong><small>{storageStatus?.databasePath || "Database path is available in the native desktop app."}</small></div><span className={`status-chip ${storageStatus?.ready ? "ready" : "pending"}`}>{storageStatus?.ready ? `SQLite · schema ${storageStatus.schemaVersion}` : "Not connected"}</span></div>
              <div className="setting-row database-actions-row" aria-busy={databaseBusy !== null}>
                <div className="setting-row-label"><strong>Backup & recovery</strong><small>Create a consistent SQLite snapshot, verify a backup, or stage a restore for the next restart. Restore replaces the data with the selected snapshot; later changes are in a retained safety copy. Backups are unencrypted.</small></div>
                <div className="database-actions">
                  <button className="secondary-button" type="button" onClick={() => void runDatabaseAction("backup")} disabled={!runtimeReady || databaseBusy !== null}><HardDrive size={13} /> {databaseBusy === "backup" ? "Creating…" : "Create backup"}</button>
                  <button className="secondary-button" type="button" onClick={() => void runDatabaseAction("check")} disabled={!runtimeReady || databaseBusy !== null}><ShieldCheck size={13} /> {databaseBusy === "check" ? "Checking…" : "Check integrity"}</button>
                  <button className="secondary-button" type="button" onClick={() => void runDatabaseAction("verify")} disabled={!runtimeReady || databaseBusy !== null}><CheckCircle2 size={13} /> {databaseBusy === "verify" ? "Verifying…" : "Verify backup"}</button>
                  <button className="secondary-button" type="button" onClick={() => void runDatabaseAction("restore")} disabled={!runtimeReady || databaseBusy !== null}><Database size={13} /> {databaseBusy === "restore" ? "Staging…" : "Restore backup"}</button>
                  <button className="secondary-button" type="button" onClick={() => void runDatabaseAction("cancel")} disabled={!runtimeReady || databaseBusy !== null}>{databaseBusy === "cancel" ? "Cancelling…" : "Cancel staged restore"}</button>
                </div>
              </div>
              {databaseBusy && (
                <div className="settings-operation-status" role="status" aria-live="polite" aria-atomic="true">
                  {databaseBusy === "backup" ? "Creating database backup…" : databaseBusy === "check" ? "Checking database integrity…" : databaseBusy === "verify" ? "Verifying database backup…" : databaseBusy === "restore" ? "Staging database restore…" : "Cancelling staged restore…"}
                </div>
              )}
            </section>

            <section className="settings-section">
              <div className="settings-section-title"><RefreshCw size={17} /><div><h3>Software updates</h3><p>Check and install cryptographically signed Xyloraq updates.</p></div></div>
              <div className="setting-row">
                <div className="setting-row-label"><strong>Signed update channel</strong><small>{updaterConfigured ? `HTTPS update feed configured for this ${appVersion} build. Update signatures are verified before installation.` : "This build has no updater public key and HTTPS feed configured. Automatic updates are disabled."}</small></div>
                <span className={`status-chip ${updaterConfigured ? "ready" : "pending"}`}>{updaterConfigured ? <><CheckCircle2 size={13} /> Configured</> : "Not configured"}</span>
              </div>
              <div className="setting-row database-actions-row" aria-busy={updateBusy !== null}>
                <div className="setting-row-label"><strong>Update availability</strong><small>{availableUpdate ? `${availableUpdate.version}${availableUpdate.date ? ` · ${new Date(availableUpdate.date).toLocaleDateString()}` : ""}` : "Updates are checked only when you request a check."}</small></div>
                <div className="database-actions">
                  <button className="secondary-button" type="button" onClick={() => void checkForUpdates()} disabled={!runtimeReady || !updaterConfigured || updateBusy !== null}>
                    <RefreshCw size={13} /> {updateBusy === "check" ? "Checking…" : "Check for updates"}
                  </button>
                  <button className="secondary-button" type="button" onClick={() => void installAvailableUpdate()} disabled={!availableUpdate || updateBusy !== null}>
                    <Download size={13} /> {updateBusy === "install" ? "Installing…" : availableUpdate ? `Install ${availableUpdate.version}` : "Install update"}
                  </button>
                </div>
              </div>
              {updateBusy === "check" && <div className="settings-operation-status" role="status" aria-live="polite" aria-atomic="true">Checking for updates…</div>}
              {availableUpdate?.body && <div className="update-release-notes"><strong>Release notes</strong><p>{availableUpdate.body}</p></div>}
              {updateBusy === "install" && (
                <div className="update-progress-row" aria-busy="true">
                  <span role="status" aria-live="polite" aria-atomic="true">{updateProgress === null ? "Downloading update…" : updateProgress >= 100 ? "Download complete. Starting installer…" : "Downloading update…"}</span>
                  {updateProgress !== null && <><progress aria-label="Update download progress" max={100} value={updateProgress} /><span aria-hidden="true">{updateProgress}%</span></>}
                </div>
              )}
              <p className="settings-inline-note">Windows closes Xyloraq to apply an update. Save active work before installing. Normal development builds do not have an update channel configured.</p>
            </section>

            <section className="settings-section about-section">
              <div className="settings-section-title"><Bot size={17} /><div><h3>About Xyloraq</h3><p>Application and runtime information.</p></div></div>
              <div className="about-app-row"><span className="brand-mark">X</span><div><strong>Xyloraq</strong><small>AI desktop workspace</small></div><span className="version-pill">v{appVersion}</span></div>
              <div className="setting-row"><div className="setting-row-label"><strong>Frontend</strong><small>React + TypeScript</small></div><span className="status-chip ready"><CheckCircle2 size={13} /> Ready</span></div>
              <div className="setting-row"><div className="setting-row-label"><strong>Native core</strong><small>Rust + Tauri 2</small></div><span className={`status-chip ${runtimeReady ? "ready" : "pending"}`}>{runtimeReady && <CheckCircle2 size={13} />}{runtimeReady ? "Connected" : "Not detected"}</span></div>
              <div className="setting-row"><div className="setting-row-label"><strong>Provider runtime</strong><small>OpenAI, Gemini, Claude, Groq, OpenRouter and compatible endpoints</small></div><span className="status-chip ready"><CheckCircle2 size={13} /> Provider Hub</span></div>
            </section>

            <div className="settings-help"><CircleHelp size={16} /> Persistence & workspace foundation. Library entries store file references only; no file content is uploaded.</div>
          </div>
  );
}
