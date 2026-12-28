import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  Folder,
  FolderPlus,
  FolderOpen,
  HardDrive,
  Plus,
} from "lucide-react";
import ProjectPermissionPanel from "./ProjectPermissionPanel";
import type { ProjectRecord, WorkspaceFolder } from "../lib/types";

export interface ProjectsPageProps {
  active: boolean;
  projects: ProjectRecord[];
  runtimeReady: boolean;
  onToast: (message: string) => void;
  onChooseProjectFolder: () => Promise<WorkspaceFolder | null>;
  onCreateProject: (name: string, rootPath: string, instructions: string) => Promise<ProjectRecord>;
  onSelectProject: (projectId: string) => Promise<void>;
}

export default function ProjectsPage({
  active,
  projects,
  runtimeReady,
  onToast,
  onChooseProjectFolder,
  onCreateProject,
  onSelectProject,
}: ProjectsPageProps) {
  const [projectFormOpen, setProjectFormOpen] = useState(false);
  const [projectName, setProjectName] = useState("");
  const [projectInstructions, setProjectInstructions] = useState("");
  const [selectedFolder, setSelectedFolder] = useState<WorkspaceFolder | null>(null);
  const [projectBusy, setProjectBusy] = useState(false);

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

  if (!active) return null;

  return (
    <>
      <div className="section-toolbar">
        <div className="toolbar-label">{projects.length} saved project{projects.length === 1 ? "" : "s"} · Local metadata</div>
        <button className="primary-button" type="button" onClick={() => setProjectFormOpen((open) => !open)} aria-expanded={projectFormOpen} aria-controls="project-create-form">
          <Plus size={16} /> New project
        </button>
      </div>

      <form id="project-create-form" className="project-form-card" aria-labelledby="project-create-title" aria-describedby="project-create-description" onSubmit={submitProject} hidden={!projectFormOpen}>
          <div className="project-form-heading"><FolderPlus size={17} /><div><strong id="project-create-title">Create a project</strong><small id="project-create-description">Register a folder on this computer. Project files will remain where they are.</small></div></div>
          <label htmlFor="project-name">Project name</label>
          <input id="project-name" value={projectName} maxLength={120} onChange={(event) => setProjectName(event.target.value)} placeholder="e.g. My application" required />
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
          <button className="secondary-button" type="button" onClick={() => setProjectFormOpen(true)} aria-expanded={projectFormOpen} aria-controls="project-create-form"><Plus size={15} /> Create your first project</button>
        </div>
      )}
      <div className="subtle-note"><HardDrive size={15} /> Project records are stored locally. Registering a folder does not grant an AI agent file access.</div>
    </>
  );
}
