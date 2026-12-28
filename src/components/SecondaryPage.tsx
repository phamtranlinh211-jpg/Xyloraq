import { useEffect, useRef, useState, type FormEvent } from "react";
import { loadNativeBridge } from "../lib/nativeBridge";
import { listen } from "@tauri-apps/api/event";
import { check, type Update } from "@tauri-apps/plugin-updater";
import {
  ArrowRight,
  Bot,
  BookOpen,
  CheckCircle2,
  CircleHelp,
  Database,
  FileText,
  Folder,
  FolderPlus,
  HardDrive,
  FolderOpen,
  Trash2,
  Layers,
  Plus,
  RefreshCw,
  Download,
  Settings2,
  ShieldCheck,
} from "lucide-react";
import ProviderHubPanel from "./ProviderHubPanel";
import ProjectPermissionPanel from "./ProjectPermissionPanel";
import PluginsPanel from "./PluginsPanel";
import PageHeading from "./PageHeading";
import PageStateNotice from "./PageStateNotice";
import type { AiModel, AttachmentRecord, MotionPreference, Page, ProjectRecord, ProviderAccount, ProviderStatus, SaveProviderAccountInput, StorageStatus, ThemePreference, WorkspaceFolder } from "../lib/types";

interface SecondaryPageProps {
  page: Exclude<Page, "chat" | "tasks" | "terminal" | "computer">;
  dark: boolean;
  runtimeReady: boolean;
  updaterConfigured: boolean;
  appVersion: string;
  activeProjectId: string | null;
  activeProjectName: string | null;
  openProjectCreateRequested: boolean;
  onProjectCreateRequestHandled: () => void;
  workspaceReady: boolean;
  workspaceLoadError: string | null;
  onRetryWorkspace: () => void;
  focusProviderSetupRequested: boolean;
  onProviderSetupRequestHandled: () => void;
  openMcpServerRequested: boolean;
  onMcpServerRequestHandled: () => void;
  scanSkillsRequested: boolean;
  onScanSkillsRequestHandled: () => void;
  themePreference: ThemePreference;
  onThemePreferenceChange: (preference: ThemePreference) => void;
  motionPreference: MotionPreference;
  onMotionPreferenceChange: (preference: MotionPreference) => void;
  onToast: (message: string) => void;
  providerStatus: ProviderStatus | null;
  providerAccounts: ProviderAccount[];
  providerAccountsLoading: boolean;
  providerAccountsError: string | null;
  onRetryProviderAccounts: () => void;
  models: AiModel[];
  providerModelsLoading: Record<string, boolean>;
  providerCatalogErrors: Record<string, string>;
  onSaveProviderAccount: (input: SaveProviderAccountInput) => Promise<ProviderAccount>;
  onRefreshProviderAccount: (account: ProviderAccount) => Promise<number>;
  onRemoveProviderAccount: (account: ProviderAccount) => Promise<void>;
  onSetDefaultProviderAccount: (account: ProviderAccount) => Promise<void>;
  projects: ProjectRecord[];
  attachments: AttachmentRecord[];
  storageStatus: StorageStatus | null;
  onChooseProjectFolder: () => Promise<WorkspaceFolder | null>;
  onCreateProject: (name: string, rootPath: string, instructions: string) => Promise<ProjectRecord>;
  onSelectProject: (projectId: string) => Promise<void>;
  onImportFiles: () => Promise<void>;
  onRemoveAttachment: (attachmentId: string) => Promise<void>;
  onBackupDatabase: () => Promise<string>;
  onCheckDatabaseIntegrity: () => Promise<string>;
  onVerifyDatabaseBackup: () => Promise<string>;
  onStageDatabaseRestore: () => Promise<string>;
  onCancelDatabaseRestore: () => Promise<string>;
}

const pageMeta: Record<Exclude<Page, "chat" | "tasks" | "terminal" | "computer">, { eyebrow: string; title: string; description: string }> = {
  projects: {
    eyebrow: "WORKSPACES",
    title: "Projects",
    description: "Keep conversations, files, instructions and agent work organized by project.",
  },
  library: {
    eyebrow: "KNOWLEDGE",
    title: "Library",
    description: "A local home for your documents, notes, saved outputs and project knowledge.",
  },
  plugins: {
    eyebrow: "EXTENSIONS",
    title: "Plugins",
    description: "Extend Xyloraq with MCP servers, skills and trusted integrations.",
  },
  accounts: {
    eyebrow: "MODEL HUB",
    title: "Accounts",
    description: "Connect AI provider accounts, manage credentials and refresh the models available to each account.",
  },
  settings: {
    eyebrow: "PREFERENCES",
    title: "Settings",
    description: "Configure the desktop workspace and its local behavior.",
  },
};

export default function SecondaryPage({
  page,
  dark,
  runtimeReady,
  updaterConfigured,
  appVersion,
  activeProjectId,
  activeProjectName,
  openProjectCreateRequested,
  onProjectCreateRequestHandled,
  workspaceReady,
  workspaceLoadError,
  onRetryWorkspace,
  focusProviderSetupRequested,
  onProviderSetupRequestHandled,
  openMcpServerRequested,
  onMcpServerRequestHandled,
  scanSkillsRequested,
  onScanSkillsRequestHandled,
  themePreference,
  onThemePreferenceChange,
  motionPreference,
  onMotionPreferenceChange,
  onToast,
  providerStatus,
  providerAccounts,
  providerAccountsLoading,
  providerAccountsError,
  onRetryProviderAccounts,
  models,
  providerModelsLoading,
  providerCatalogErrors,
  onSaveProviderAccount,
  onRefreshProviderAccount,
  onRemoveProviderAccount,
  onSetDefaultProviderAccount,
  projects,
  attachments,
  storageStatus,
  onChooseProjectFolder,
  onCreateProject,
  onSelectProject,
  onImportFiles,
  onRemoveAttachment,
  onBackupDatabase,
  onCheckDatabaseIntegrity,
  onVerifyDatabaseBackup,
  onStageDatabaseRestore,
  onCancelDatabaseRestore,
}: SecondaryPageProps) {
  const meta = pageMeta[page];
  const [projectFormOpen, setProjectFormOpen] = useState(false);
  const projectNameInputRef = useRef<HTMLInputElement | null>(null);
  const [projectName, setProjectName] = useState("");
  const [projectInstructions, setProjectInstructions] = useState("");
  const [selectedFolder, setSelectedFolder] = useState<WorkspaceFolder | null>(null);
  const [projectBusy, setProjectBusy] = useState(false);
  const [libraryBusy, setLibraryBusy] = useState(false);
  const [databaseBusy, setDatabaseBusy] = useState<"backup" | "check" | "verify" | "restore" | "cancel" | null>(null);
  const [updateBusy, setUpdateBusy] = useState<"check" | "install" | null>(null);
  const [availableUpdate, setAvailableUpdate] = useState<Update | null>(null);
  const [updateProgress, setUpdateProgress] = useState<number | null>(null);
  const credentialStoreAvailable = providerStatus?.credentialStoreAvailable === true;

  useEffect(() => {
    if (page !== "projects" || !openProjectCreateRequested) return;
    setProjectFormOpen(true);
    onProjectCreateRequestHandled();
  }, [page, openProjectCreateRequested, onProjectCreateRequestHandled]);

  useEffect(() => {
    if (page === "projects" && projectFormOpen) projectNameInputRef.current?.focus();
  }, [page, projectFormOpen]);

  async function chooseFolder() {
    try {
      const folder = await onChooseProjectFolder();
      if (folder) {
        setSelectedFolder(folder);
        if (!projectName.trim()) setProjectName(folder.folderName);
      }
    } catch (error) {
      onToast(error instanceof Error ? error.message : String(error));
    }
  }

  async function submitProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedFolder || !projectName.trim() || projectBusy) return;
    setProjectBusy(true);
    try {
      const project = await onCreateProject(projectName.trim(), selectedFolder.path, projectInstructions.trim());
      setProjectFormOpen(false);
      setProjectName("");
      setProjectInstructions("");
      setSelectedFolder(null);
      await onSelectProject(project.id);
    } catch (error) {
      onToast(error instanceof Error ? error.message : String(error));
    } finally {
      setProjectBusy(false);
    }
  }

  async function importFiles() {
    setLibraryBusy(true);
    try {
      await onImportFiles();
    } catch (error) {
      onToast(error instanceof Error ? error.message : String(error));
    } finally {
      setLibraryBusy(false);
    }
  }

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
      const { invoke } = await loadNativeBridge();
      await invoke("install_signed_update", { expectedVersion: availableUpdate.version });
      onToast("The signed update installer has been launched.");
    } catch (error) {
      onToast(`Update installation failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      unlisten?.();
      setUpdateBusy(null);
    }
  }

  function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  }

  return (
    <div className="secondary-page">
      <div className="secondary-page-scroll">
        <PageHeading className="secondary-page-heading" eyebrow={meta.eyebrow} title={meta.title} description={meta.description} context={page === "library" || page === "plugins" ? activeProjectName : null} />

        {page === "accounts" && (
          <>
            <div className="section-toolbar">
              <div className="toolbar-label">
                <span className={`status-dot ${providerAccounts.some((account) => account.credentialConfigured) ? "active" : "muted"}`} />
                {!runtimeReady
                  ? "Native desktop runtime required"
                  : providerAccountsLoading
                    ? "Loading provider accounts…"
                    : providerAccountsError
                      ? "Provider account list unavailable"
                    : <>{providerAccounts.filter((account) => account.credentialConfigured).length} connected account{providerAccounts.filter((account) => account.credentialConfigured).length === 1 ? "" : "s"} · {models.length.toLocaleString()} models loaded</>}
              </div>
              <span className="accounts-version-label">Provider Hub</span>
            </div>
            <ProviderHubPanel
              runtimeReady={runtimeReady}
              focusSetupRequested={focusProviderSetupRequested}
              onFocusSetupRequestHandled={onProviderSetupRequestHandled}
              accounts={providerAccounts}
              accountsLoading={providerAccountsLoading}
              accountsError={providerAccountsError}
              onRetryAccounts={onRetryProviderAccounts}
              models={models}
              loadingByAccount={providerModelsLoading}
              errorsByAccount={providerCatalogErrors}
              onSave={onSaveProviderAccount}
              onRefresh={onRefreshProviderAccount}
              onRemove={onRemoveProviderAccount}
              onSetDefault={onSetDefaultProviderAccount}
            />
            <div className="info-banner">
              <ShieldCheck size={17} />
              <div><strong>Credentials stay local.</strong><span>Provider API keys are stored by the Rust backend in the operating-system credential store. Model catalogs are fetched from each provider and cached only in application memory.</span></div>
            </div>
          </>
        )}

        {page === "projects" && (!runtimeReady
          ? <PageStateNotice kind="unavailable" title="Native workspace required" description="Projects are stored in the local desktop database. Open the Windows desktop app to load and manage them." />
          : !workspaceReady
            ? <PageStateNotice kind={workspaceLoadError ? "error" : "loading"} title={workspaceLoadError ? "Projects could not be loaded" : "Loading projects"} description={workspaceLoadError ?? "Restoring local project records and workspace metadata."} onRetry={workspaceLoadError ? onRetryWorkspace : undefined} />
            : <>
            <div className="section-toolbar">
              <div className="toolbar-label">{projects.length} saved project{projects.length === 1 ? "" : "s"} · Local metadata</div>
              <button className="primary-button" type="button" onClick={() => setProjectFormOpen((open) => !open)}>
                <Plus size={16} /> New project
              </button>
            </div>

            {projectFormOpen && (
              <form className="project-form-card" onSubmit={submitProject}>
                <div className="project-form-heading"><FolderPlus size={17} /><div><strong>Create a project</strong><small>Register a folder on this computer. Project files will remain where they are.</small></div></div>
                <label htmlFor="project-name">Project name</label>
                <input ref={projectNameInputRef} id="project-name" value={projectName} maxLength={120} onChange={(event) => setProjectName(event.target.value)} placeholder="e.g. My application" required />
                <label htmlFor="project-instructions">Project notes</label>
                <textarea
                  className="project-instructions-input"
                  id="project-instructions"
                  value={projectInstructions}
                  maxLength={20000}
                  rows={3}
                  onChange={(event) => setProjectInstructions(event.target.value)}
                  placeholder="Optional notes about this project. They are saved locally but are not yet sent to the AI."
                />
                <div className="project-folder-picker">
                  <div><strong>{selectedFolder?.folderName || "No folder selected"}</strong><small>{selectedFolder?.path || "Choose an existing folder as the project workspace."}</small></div>
                  <button className="secondary-button" type="button" onClick={() => void chooseFolder()}><FolderOpen size={14} /> Browse</button>
                </div>
                <div className="project-form-actions">
                  <button className="secondary-button" type="button" onClick={() => { setProjectFormOpen(false); setSelectedFolder(null); setProjectName(""); setProjectInstructions(""); }}>Cancel</button>
                  <button className="primary-button" type="submit" disabled={projectBusy || !selectedFolder || !projectName.trim()}>{projectBusy ? "Saving..." : "Create project"}</button>
                </div>
              </form>
            )}

            {projects.length ? (
              <div className="project-grid">
                {projects.map((project) => (
                  <article className="project-card" key={project.id}>
                    <div className="project-card-art"><Folder size={28} /><span className="project-art-glow" /></div>
                    <div className="project-card-content">
                      <div className="project-card-title"><h3 title={project.name}>{project.name}</h3><span className="local-tag">LOCAL</span></div>
                      <p className="project-path-label" title={project.rootPath}>{project.rootPath}</p>
                      {project.instructions && <p className="project-instructions-preview" title={project.instructions}>{project.instructions}</p>}
                      <div className="project-card-meta"><span><HardDrive size={13} /> Workspace folder</span><span>Created {new Date(project.createdAt).toLocaleDateString()}</span></div>
                      <button className="secondary-button project-open-button" type="button" onClick={() => void onSelectProject(project.id).catch((error) => onToast(error instanceof Error ? error.message : String(error)))}>Open workspace <ArrowRight size={14} /></button>
                      <ProjectPermissionPanel projectId={project.id} runtimeReady={runtimeReady} onToast={onToast} />
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="empty-page-card">
                <div className="empty-page-icon"><Folder size={23} /></div>
                <h3>No projects yet</h3>
                <p>Create a project by selecting an existing folder. Xyloraq stores its metadata but does not copy or modify project files in this release.</p>
                <button className="secondary-button" type="button" onClick={() => setProjectFormOpen(true)}><Plus size={15} /> Create your first project</button>
              </div>
            )}
            <div className="subtle-note"><HardDrive size={15} /> Project records are stored locally. Registering a folder does not grant an AI agent file access.</div>
          </>
        )}

        {page === "library" && (!runtimeReady
          ? <PageStateNotice kind="unavailable" title="Native Library required" description="Library records are stored locally by the desktop app. Open Xyloraq on Windows to browse and import file references." />
          : !workspaceReady
            ? <PageStateNotice kind={workspaceLoadError ? "error" : "loading"} title={workspaceLoadError ? "Library could not be loaded" : "Loading Library"} description={workspaceLoadError ?? "Restoring local file-reference metadata."} onRetry={workspaceLoadError ? onRetryWorkspace : undefined} />
            : <>
            <div className="section-toolbar">
              <div className="toolbar-label">{attachments.length} library item{attachments.length === 1 ? "" : "s"} · Metadata only</div>
              <button className="secondary-button" type="button" onClick={() => void importFiles()} disabled={libraryBusy}><Plus size={15} /> {libraryBusy ? "Opening..." : "Add files"}</button>
            </div>
            {attachments.length ? (
              <div className="library-list">
                {attachments.map((file) => (
                  <article className="library-file-row" key={file.id}>
                    <span className="library-file-icon"><FileText size={17} /></span>
                    <div className="library-file-copy"><strong>{file.displayName}</strong><small title={file.filePath}>{file.filePath}</small></div>
                    <span className="library-file-size">{formatBytes(file.sizeBytes)}</span>
                    <button className="icon-danger-button" type="button" aria-label={`Remove ${file.displayName} from Library`} title="Remove from Library" onClick={() => void onRemoveAttachment(file.id)}><Trash2 size={14} /></button>
                  </article>
                ))}
              </div>
            ) : (
              <div className="empty-page-card">
                <div className="empty-page-icon"><BookOpen size={23} /></div>
                <h3>Your library starts here</h3>
                <p>Add documents and source files. This version stores local file references and metadata only; files are not copied, indexed or uploaded to an AI provider.</p>
                <button className="secondary-button" type="button" onClick={() => void importFiles()} disabled={libraryBusy}><Plus size={15} /> Add files</button>
              </div>
            )}
            <div className="feature-strip">
              <div><FileText size={17} /><strong>File references</strong><small>Original files stay in place</small></div>
              <div><Database size={17} /><strong>Local metadata</strong><small>Name, path, type and size</small></div>
              <div><Layers size={17} /><strong>Collections</strong><small>Project grouping foundation</small></div>
            </div>
          </>
        )}

        {page === "plugins" && (
          <PluginsPanel
            runtimeReady={runtimeReady}
            activeProjectId={activeProjectId}
            openServerFormRequested={openMcpServerRequested}
            onOpenServerFormRequestHandled={onMcpServerRequestHandled}
            scanSkillsRequested={scanSkillsRequested}
            onScanSkillsRequestHandled={onScanSkillsRequestHandled}
            onToast={onToast}
          />
        )}

        {page === "settings" && (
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
              <div className="setting-row database-actions-row">
                <div className="setting-row-label"><strong>Backup & recovery</strong><small>Create a consistent SQLite snapshot, verify a backup, or stage a restore for the next restart. Restore replaces the data with the selected snapshot; later changes are in a retained safety copy. Backups are unencrypted.</small></div>
                <div className="database-actions">
                  <button className="secondary-button" type="button" onClick={() => void runDatabaseAction("backup")} disabled={!runtimeReady || databaseBusy !== null}><HardDrive size={13} /> {databaseBusy === "backup" ? "Creating…" : "Create backup"}</button>
                  <button className="secondary-button" type="button" onClick={() => void runDatabaseAction("check")} disabled={!runtimeReady || databaseBusy !== null}><ShieldCheck size={13} /> {databaseBusy === "check" ? "Checking…" : "Check integrity"}</button>
                  <button className="secondary-button" type="button" onClick={() => void runDatabaseAction("verify")} disabled={!runtimeReady || databaseBusy !== null}><CheckCircle2 size={13} /> {databaseBusy === "verify" ? "Verifying…" : "Verify backup"}</button>
                  <button className="secondary-button" type="button" onClick={() => void runDatabaseAction("restore")} disabled={!runtimeReady || databaseBusy !== null}><Database size={13} /> {databaseBusy === "restore" ? "Staging…" : "Restore backup"}</button>
                  <button className="secondary-button" type="button" onClick={() => void runDatabaseAction("cancel")} disabled={!runtimeReady || databaseBusy !== null}>{databaseBusy === "cancel" ? "Cancelling…" : "Cancel staged restore"}</button>
                </div>
              </div>
            </section>

            <section className="settings-section">
              <div className="settings-section-title"><RefreshCw size={17} /><div><h3>Software updates</h3><p>Check and install cryptographically signed Xyloraq updates.</p></div></div>
              <div className="setting-row">
                <div className="setting-row-label"><strong>Signed update channel</strong><small>{updaterConfigured ? `HTTPS update feed configured for this ${appVersion} build. Update signatures are verified before installation.` : "This build has no updater public key and HTTPS feed configured. Automatic updates are disabled."}</small></div>
                <span className={`status-chip ${updaterConfigured ? "ready" : "pending"}`}>{updaterConfigured ? <><CheckCircle2 size={13} /> Configured</> : "Not configured"}</span>
              </div>
              <div className="setting-row database-actions-row">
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
              {availableUpdate?.body && <div className="update-release-notes"><strong>Release notes</strong><p>{availableUpdate.body}</p></div>}
              {updateBusy === "install" && <div className="update-progress-row"><span>{updateProgress === null ? "Downloading update…" : updateProgress >= 100 ? "Download complete. Starting installer…" : `Downloading update · ${updateProgress}%`}</span>{updateProgress !== null && <progress max={100} value={updateProgress} />}</div>}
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
        )}
      </div>
    </div>
  );
}
