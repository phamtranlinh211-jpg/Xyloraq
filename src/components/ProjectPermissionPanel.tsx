import { useEffect, useState } from "react";
import { AlertTriangle, Eye, FilePlus2, ShieldCheck } from "lucide-react";
import type { ProjectPermissions } from "../lib/agentTypes";
import { invokeTyped } from "../lib/tauriCommands";

interface ProjectPermissionPanelProps {
  projectId: string;
  runtimeReady: boolean;
  onToast: (message: string) => void;
}

export default function ProjectPermissionPanel({ projectId, runtimeReady, onToast }: ProjectPermissionPanelProps) {
  const [permissions, setPermissions] = useState<ProjectPermissions | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!runtimeReady) return;
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        const result = await invokeTyped(invoke, "get_project_permissions", { projectId });
        if (active) setPermissions(result);
      } catch (error) {
        if (active) onToast(error instanceof Error ? error.message : String(error));
      }
    }
    void load();
    return () => { active = false; };
  }, [projectId, runtimeReady, onToast]);

  async function save(readAccess: boolean, writeAccess: boolean) {
    if (!runtimeReady || busy) return;
    setBusy(true);
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const result = await invokeTyped(invoke, "set_project_permissions", {
        projectId,
        readAccess,
        writeAccess,
      });
      setPermissions(result);
      onToast("Project permissions updated.");
    } catch (error) {
      onToast(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="project-permission-panel">
      <div className="project-permission-heading"><ShieldCheck size={14} /><strong>Agent access</strong><span>{!runtimeReady ? "Native runtime required" : permissions ? "Explicit permission" : "Loading permissions"}</span></div>
      <label className="project-permission-row">
        <span className="project-permission-copy"><Eye size={14} /><span><strong>Read project files</strong><small>Allows bounded listing, search and text reads.</small></span></span>
        <input
          type="checkbox"
          checked={permissions?.readAccess ?? false}
          disabled={!runtimeReady || !permissions || busy}
          onChange={(event) => void save(event.target.checked, event.target.checked ? (permissions?.writeAccess ?? false) : false)}
          aria-label="Allow agent to read project files"
        />
      </label>
      <label className="project-permission-row">
        <span className="project-permission-copy"><FilePlus2 size={14} /><span><strong>Create new files</strong><small>Always asks before creating; existing files are never overwritten.</small></span></span>
        <input
          type="checkbox"
          checked={permissions?.writeAccess ?? false}
          disabled={!runtimeReady || !permissions || busy}
          onChange={(event) => void save(permissions?.readAccess ?? false, event.target.checked)}
          aria-label="Allow agent to propose creating new project files"
        />
      </label>
      <div className="project-permission-note"><AlertTriangle size={13} /> File contents read by an agent may later be sent to the selected AI provider. Review data-transfer choices before enabling read access.</div>
    </div>
  );
}
