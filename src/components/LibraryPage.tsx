import { useState } from "react";
import { BookOpen, Database, FileText, Layers, Plus, Trash2 } from "lucide-react";
import type { AttachmentRecord } from "../lib/types";
import PageEmptyState from "./PageEmptyState";

export interface LibraryPageProps {
  active: boolean;
  attachments: AttachmentRecord[];
  onToast: (message: string) => void;
  onImportFiles: () => Promise<void>;
  onRemoveAttachment: (attachmentId: string) => Promise<void>;
}

export default function LibraryPage({
  active,
  attachments,
  onToast,
  onImportFiles,
  onRemoveAttachment,
}: LibraryPageProps) {
  const [libraryBusy, setLibraryBusy] = useState(false);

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

  function formatBytes(bytes: number): string {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + " MB";
    return (bytes / (1024 * 1024 * 1024)).toFixed(1) + " GB";
  }

  if (!active) return null;

  return (
    <>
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
              <button className="icon-danger-button" type="button" aria-label={"Remove " + file.displayName + " from Library"} title="Remove from Library" onClick={() => void onRemoveAttachment(file.id)}><Trash2 size={14} /></button>
            </article>
          ))}
        </div>
      ) : (
        <PageEmptyState
          icon={<BookOpen size={23} />}
          title="Your library starts here"
          description="Add documents and source files. This version stores local file references and metadata only; files are not copied, indexed or uploaded to an AI provider."
        >
          <button className="secondary-button" type="button" onClick={() => void importFiles()} disabled={libraryBusy}><Plus size={15} /> Add files</button>
        </PageEmptyState>
      )}
      <div className="feature-strip">
        <div><FileText size={17} /><strong>File references</strong><small>Original files stay in place</small></div>
        <div><Database size={17} /><strong>Local metadata</strong><small>Name, path, type and size</small></div>
        <div><Layers size={17} /><strong>Collections</strong><small>Project grouping foundation</small></div>
      </div>
    </>
  );
}
