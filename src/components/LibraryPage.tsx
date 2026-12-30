import { useMemo, useState } from "react";
import {
  BookOpen,
  Database,
  File,
  FileCode2,
  FileImage,
  FileText,
  Grid2X2,
  List,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import type { AttachmentPreview, AttachmentRecord } from "../lib/types";
import PageEmptyState from "./PageEmptyState";
import Tooltip from "./Tooltip";
import SkeletonBlock from "./SkeletonBlock";

export interface LibraryPageProps {
  active: boolean;
  attachments: AttachmentRecord[];
  runtimeReady: boolean;
  onPreviewAttachment: (attachmentId: string) => Promise<AttachmentPreview>;
  onOpenAttachment: (attachmentId: string) => Promise<void>;
  onRevealAttachment: (attachmentId: string) => Promise<void>;
  onAddToPrompt: (attachmentId: string) => Promise<void>;
  loadStatus: "loading" | "ready" | "unavailable" | "error";
  loadError: string | null;
  onRetryLoad: () => Promise<void>;
  onToast: (message: string) => void;
  onImportFiles: () => Promise<void>;
  onRemoveAttachment: (attachmentId: string) => Promise<void>;
}

type LibraryFilter = "all" | "document" | "code" | "image" | "other";
type LibraryView = "grid" | "list";
type LibrarySort = "name" | "largest" | "smallest";
type LibraryFileKind = Exclude<LibraryFilter, "all">;

const documentExtensions = new Set(["pdf", "doc", "docx", "odt", "rtf", "txt", "md", "markdown"]);
const codeExtensions = new Set(["js", "jsx", "ts", "tsx", "mjs", "cjs", "html", "css", "scss", "json", "xml", "yaml", "yml", "toml", "py", "rs", "go", "java", "kt", "c", "h", "cpp", "hpp", "sh", "ps1", "sql"]);
const previewableTextExtensions = new Set([
  "txt", "md", "markdown", "rs", "py", "js", "jsx", "ts", "tsx", "mjs", "cjs",
  "json", "toml", "yaml", "yml", "log", "csv", "html", "htm", "css", "scss",
  "sql", "sh", "ps1", "xml", "svg", "go", "java", "kt", "c", "h", "cpp", "hpp",
]);

const imageExtensions = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif", "heic"]);

function getExtension(file: AttachmentRecord): string {
  const savedExtension = (file.extension || "").trim().replace(/^\./, "");
  if (savedExtension) return savedExtension.toLowerCase();
  const hasExtension = file.displayName.lastIndexOf(".") > 0;
  return hasExtension ? file.displayName.slice(file.displayName.lastIndexOf(".") + 1).toLowerCase() : "";
}

function getFileKind(file: AttachmentRecord): LibraryFileKind {
  const extension = getExtension(file);
  if (documentExtensions.has(extension)) return "document";
  if (codeExtensions.has(extension)) return "code";
  if (imageExtensions.has(extension)) return "image";
  return "other";
}

function getKindLabel(kind: LibraryFileKind): string {
  if (kind === "document") return "Document";
  if (kind === "code") return "Code";
  if (kind === "image") return "Image";
  return "Other";
}

function getFileIcon(kind: LibraryFileKind) {
  if (kind === "code") return <FileCode2 size={19} aria-hidden="true" />;
  if (kind === "image") return <FileImage size={19} aria-hidden="true" />;
  if (kind === "document") return <FileText size={19} aria-hidden="true" />;
  return <File size={19} aria-hidden="true" />;
}

function formatBytes(bytes: number): string {
  const safeBytes = Number.isFinite(bytes) ? Math.max(0, bytes) : 0;
  if (safeBytes < 1024) return safeBytes + " B";
  if (safeBytes < 1024 * 1024) return (safeBytes / 1024).toFixed(1) + " KB";
  if (safeBytes < 1024 * 1024 * 1024) return (safeBytes / (1024 * 1024)).toFixed(1) + " MB";
  return (safeBytes / (1024 * 1024 * 1024)).toFixed(1) + " GB";
}

export default function LibraryPage({
  active,
  attachments,
  runtimeReady,
  onPreviewAttachment,
  onOpenAttachment,
  onRevealAttachment,
  onAddToPrompt,
  loadStatus,
  loadError,
  onRetryLoad,
  onToast,
  onImportFiles,
  onRemoveAttachment,
}: LibraryPageProps) {
  const [libraryBusy, setLibraryBusy] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<LibraryFilter>("all");
  const [sortBy, setSortBy] = useState<LibrarySort>("name");
  const [viewMode, setViewMode] = useState<LibraryView>("grid");
  const [visiblePaths, setVisiblePaths] = useState<Record<string, boolean>>({});
  const [removingIds, setRemovingIds] = useState<string[]>([]);
  const [preview, setPreview] = useState<AttachmentPreview | null>(null);
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [addingPromptId, setAddingPromptId] = useState<string | null>(null);
  const [activeFileAction, setActiveFileAction] = useState<{ id: string; action: "open" | "reveal" } | null>(null);

  const visibleAttachments = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase();
    const filtered = attachments.filter((file) => {
      const kindMatches = typeFilter === "all" || getFileKind(file) === typeFilter;
      const searchableText = [file.displayName, getExtension(file), file.filePath].join(" ").toLocaleLowerCase();
      return kindMatches && (!query || searchableText.includes(query));
    });

    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
    return filtered.sort((left, right) => {
      if (sortBy === "largest") return right.sizeBytes - left.sizeBytes;
      if (sortBy === "smallest") return left.sizeBytes - right.sizeBytes;
      return collator.compare(left.displayName, right.displayName);
    });
  }, [attachments, searchQuery, sortBy, typeFilter]);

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

  async function removeFile(file: AttachmentRecord) {
    if (removingIds.includes(file.id)) return;
    setRemovingIds((current) => [...current, file.id]);
    try {
      await onRemoveAttachment(file.id);
    } catch (error) {
      onToast(error instanceof Error ? error.message : "Could not remove this file reference from Library.");
    } finally {
      setRemovingIds((current) => current.filter((id) => id !== file.id));
    }
  }

  async function previewFile(file: AttachmentRecord) {
    if (!runtimeReady || previewingId) return;
    setPreviewingId(file.id);
    try {
      const result = await onPreviewAttachment(file.id);
      setPreview(result);
    } catch (error) {
      onToast(error instanceof Error ? error.message : "Could not preview this local text file.");
    } finally {
      setPreviewingId(null);
    }
  }

  async function runFileAction(file: AttachmentRecord, action: "open" | "reveal") {
    if (!runtimeReady || activeFileAction) return;
    setActiveFileAction({ id: file.id, action });
    try {
      if (action === "open") {
        await onOpenAttachment(file.id);
        onToast("Opened " + file.displayName + " with its default application.");
      } else {
        await onRevealAttachment(file.id);
        onToast("Revealed " + file.displayName + " in File Explorer.");
      }
    } catch (error) {
      onToast(error instanceof Error ? error.message : "Windows could not complete this file action.");
    } finally {
      setActiveFileAction(null);
    }
  }

  async function addFileToPrompt(file: AttachmentRecord) {
    if (!runtimeReady || addingPromptId) return;
    setAddingPromptId(file.id);
    try {
      await onAddToPrompt(file.id);
    } catch (error) {
      onToast(error instanceof Error ? error.message : "Could not add this file to the prompt.");
    } finally {
      setAddingPromptId(null);
    }
  }

  function clearFilters() {
    setSearchQuery("");
    setTypeFilter("all");
    setSortBy("name");
  }

  if (!active) return null;

  return (
    <div className="library-page-content" aria-busy={loadStatus === "loading"}>
      <div className="library-toolbar">
        <div className="library-count-group">
          <div className="toolbar-label" aria-live="polite">
            {loadStatus === "loading"
              ? "Loading library metadata…"
              : loadStatus === "error"
                ? "Library unavailable"
                : attachments.length + " saved reference" + (attachments.length === 1 ? "" : "s") + " · Metadata only"}
          </div>
          {loadStatus === "ready" && attachments.length > 0 && <span className="library-metadata-pill">Local references</span>}
        </div>
        <button className="secondary-button" type="button" onClick={() => void importFiles()} disabled={libraryBusy || loadStatus !== "ready"}>
          <Plus size={15} aria-hidden="true" /> {libraryBusy ? "Opening..." : "Add files"}
        </button>
      </div>

      {loadStatus === "loading" ? (
        <>
          <div className="inline-loading-status" role="status" aria-live="polite" aria-atomic="true">
            <BookOpen size={15} aria-hidden="true" /> Loading local Library metadata…
          </div>
          <div className="library-skeleton-grid" aria-hidden="true">
            <SkeletonBlock variant="card" />
            <SkeletonBlock variant="card" />
            <SkeletonBlock variant="card" />
          </div>
        </>
      ) : loadStatus === "unavailable" ? (
        <PageEmptyState
          icon={<BookOpen size={23} />}
          title="Library requires the desktop app"
          description="Local file references are available in the installed Xyloraq desktop application."
        />
      ) : loadStatus === "error" ? (
        <PageEmptyState
          icon={<BookOpen size={23} />}
          title="Library couldn't be loaded"
          description={loadError || "Xyloraq could not read the saved file references. Original files have not been changed."}
        >
          <button className="secondary-button" type="button" onClick={() => void onRetryLoad()}>Retry loading Library</button>
        </PageEmptyState>
      ) : attachments.length === 0 ? (
        <PageEmptyState
          icon={<BookOpen size={23} />}
          title="Your library starts here"
          description="Add documents and source files. This version stores local file references and metadata only; files are not copied, indexed or uploaded to an AI provider."
        >
          <button className="secondary-button" type="button" onClick={() => void importFiles()} disabled={libraryBusy || loadStatus !== "ready"}>
            <Plus size={15} aria-hidden="true" /> Add files
          </button>
        </PageEmptyState>
      ) : (
        <>
          <div className="library-controls">
            <label className="library-search-control">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search file names or extensions…"
                aria-label="Search Library"
              />
            </label>
            <label className="library-select-control">
              <SlidersHorizontal size={15} aria-hidden="true" />
              <span className="library-control-caption">Type</span>
              <select aria-label="Filter files by type" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value as LibraryFilter)}>
                <option value="all">All files</option>
                <option value="document">Documents</option>
                <option value="code">Code</option>
                <option value="image">Images</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label className="library-select-control library-sort-control">
              <span className="library-control-caption">Sort</span>
              <select aria-label="Sort Library files" value={sortBy} onChange={(event) => setSortBy(event.target.value as LibrarySort)}>
                <option value="name">Name A–Z</option>
                <option value="largest">Largest first</option>
                <option value="smallest">Smallest first</option>
              </select>
            </label>
            <div className="library-view-toggle" role="group" aria-label="Library view">
              <Tooltip label="Show grid view">
                <button type="button" className={viewMode === "grid" ? "active" : ""} aria-label="Show grid view" aria-pressed={viewMode === "grid"} onClick={() => setViewMode("grid")}>
                  <Grid2X2 size={16} aria-hidden="true" />
                </button>
              </Tooltip>
              <Tooltip label="Show list view">
                <button type="button" className={viewMode === "list" ? "active" : ""} aria-label="Show list view" aria-pressed={viewMode === "list"} onClick={() => setViewMode("list")}>
                  <List size={17} aria-hidden="true" />
                </button>
              </Tooltip>
            </div>
          </div>

          {preview && (
            <section className="library-preview-panel" aria-label="Local text preview">
              <div className="library-preview-header">
                <div>
                  <span className="library-preview-eyebrow">LOCAL TEXT PREVIEW</span>
                  <strong>{preview.displayName}</strong>
                  <small>{formatBytes(preview.sizeBytes)} · Read locally · Not sent to an AI provider</small>
                </div>
                <button type="button" className="library-preview-close" onClick={() => setPreview(null)} aria-label="Close text preview">Close</button>
              </div>
              <pre className="library-preview-content"><code>{preview.content}</code></pre>
            </section>
          )}

          <div className="library-result-summary" aria-live="polite">
            <span>{visibleAttachments.length} of {attachments.length} file references</span>
            {searchQuery || typeFilter !== "all" || sortBy !== "name" ? (
              <button type="button" className="library-clear-filters" onClick={clearFilters}>Clear filters</button>
            ) : null}
          </div>

          {visibleAttachments.length ? (
            <div className={viewMode === "grid" ? "library-grid" : "library-list"} aria-label="Library file references">
              {visibleAttachments.map((file) => {
                const kind = getFileKind(file);
                const extension = getExtension(file);
                const showingPath = visiblePaths[file.id] === true;
                const isRemoving = removingIds.includes(file.id);
                return (
                  <article className="library-file-card" key={file.id}>
                    <div className="library-file-card-top">
                      <span className={"library-file-icon library-file-icon-" + kind}>{getFileIcon(kind)}</span>
                      <span className="library-file-kind">{getKindLabel(kind)}</span>
                    </div>
                    <strong className="library-file-name" title={file.displayName}>{file.displayName}</strong>
                    <div className="library-file-meta">
                      <span>{extension ? extension.toUpperCase() : "FILE"}</span>
                      <span>{formatBytes(file.sizeBytes)}</span>
                    </div>
                    {showingPath && (
                      <code className="library-file-path" title="Saved file location">{file.filePath || "Location unavailable"}</code>
                    )}
                    <div className="library-file-card-actions">
                      <button
                        type="button"
                        className="library-open-button"
                        aria-label={"Open " + file.displayName + " in its default app"}
                        disabled={!runtimeReady || activeFileAction !== null}
                        onClick={() => void runFileAction(file, "open")}
                      >
                        {activeFileAction?.id === file.id && activeFileAction.action === "open" ? "Opening…" : "Open"}
                      </button>
                      <button
                        type="button"
                        className="library-reveal-button"
                        aria-label={"Reveal " + file.displayName + " in File Explorer"}
                        disabled={!runtimeReady || activeFileAction !== null}
                        onClick={() => void runFileAction(file, "reveal")}
                      >
                        {activeFileAction?.id === file.id && activeFileAction.action === "reveal" ? "Revealing…" : "Reveal"}
                      </button>
                      {previewableTextExtensions.has(extension) && (
                        <>
                          <button
                            type="button"
                            className="library-add-prompt-button"
                            aria-label={"Add " + file.displayName + " to prompt"}
                            disabled={!runtimeReady || addingPromptId !== null}
                            onClick={() => void addFileToPrompt(file)}
                          >
                            {addingPromptId === file.id ? "Adding…" : "Add to prompt"}
                          </button>
                          <button
                            type="button"
                            className="library-preview-button"
                          aria-label={"Preview " + file.displayName + " locally"}
                          disabled={!runtimeReady || previewingId !== null}
                          onClick={() => void previewFile(file)}
                        >
                            {previewingId === file.id ? "Loading…" : "Preview"}
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className="library-path-button"
                        aria-label={(showingPath ? "Hide" : "Show") + " file location for " + file.displayName}
                        aria-expanded={showingPath}
                        onClick={() => setVisiblePaths((current) => ({ ...current, [file.id]: !showingPath }))}
                      >
                        {showingPath ? "Hide location" : "Show location"}
                      </button>
                      <Tooltip label="Remove reference from Library">
<button
                        className="icon-danger-button"
                        type="button"
                        aria-label={"Remove " + file.displayName + " from Library"}
                        disabled={isRemoving}
                        onClick={() => void removeFile(file)}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                      </Tooltip>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="library-filter-empty" role="status">
              <Search size={20} aria-hidden="true" />
              <strong>No matching files</strong>
              <span>Try another name or file type.</span>
              <button type="button" className="library-clear-filters" onClick={clearFilters}>Clear filters</button>
            </div>
          )}
        </>
      )}

      <div className="feature-strip library-feature-strip">
        <div><FileText size={17} aria-hidden="true" /><strong>File references</strong><small>Original files stay in place</small></div>
        <div><Database size={17} aria-hidden="true" /><strong>Local metadata</strong><small>Name, type and size</small></div>
        <div><BookOpen size={17} aria-hidden="true" /><strong>Bounded text preview</strong><small>Read locally · 128 KB limit</small></div>
      </div>
    </div>
  );
}
