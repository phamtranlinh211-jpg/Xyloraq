import { useCallback, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { SkillContent, SkillRecord } from "./ipcTypes";
import { invokeTyped } from "./tauriCommands";
import { errorText } from "./errorText";

interface UseSkillsCatalogOptions {
  runtimeReady: boolean;
  activeProjectId: string | null;
  onToast: (message: string) => void;
}

export function useSkillsCatalog({ runtimeReady, activeProjectId, onToast }: UseSkillsCatalogOptions) {
  const [skills, setSkills] = useState<SkillRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [scanWarnings, setScanWarnings] = useState<string[]>([]);
  const [skillPreview, setSkillPreview] = useState<SkillContent | null>(null);
  const refreshGenerationRef = useRef(0);

  const refreshSkills = useCallback(async () => {
    const generation = ++refreshGenerationRef.current;
    setLoading(true);
    setLoadError(null);
    try {
      const next = await invokeTyped(invoke, "list_skills", { projectId: activeProjectId });
      if (generation !== refreshGenerationRef.current) return next;
      setSkills(next);
      return next;
    } catch (error) {
      if (generation === refreshGenerationRef.current) setLoadError(errorText(error));
      throw error;
    } finally {
      if (generation === refreshGenerationRef.current) setLoading(false);
    }
  }, [activeProjectId]);

  const scanSkills = useCallback(async () => {
    if (!runtimeReady || !isTauri()) return;
    setBusy(true);
    try {
      const warnings = await invokeTyped(invoke, "scan_skills", { projectId: activeProjectId });
      setScanWarnings(warnings);
      await refreshSkills();
      onToast(warnings.length ? `Skill scan completed with ${warnings.length} warning(s).` : "Skill scan completed.");
    } catch (error) {
      onToast(`Could not scan skills: ${errorText(error)}`);
    } finally {
      setBusy(false);
    }
  }, [runtimeReady, activeProjectId, refreshSkills, onToast]);

  const previewSkill = useCallback(async (skill: SkillRecord) => {
    try {
      const preview = await invokeTyped(invoke, "preview_skill_content", { skillId: skill.id });
      setSkillPreview(preview);
    } catch (error) {
      onToast(`Could not preview skill: ${errorText(error)}`);
      await refreshSkills().catch(() => undefined);
    }
  }, [onToast, refreshSkills]);

  const setSkillPermissions = useCallback(async (skill: SkillRecord, trusted: boolean, enabled: boolean) => {
    try {
      const updated = await invokeTyped(invoke, "set_skill_state", { skillId: skill.id, trusted, enabled });
      setSkills((current) => current.map((item) => item.id === updated.id ? updated : item));
      onToast(enabled ? "Skill enabled. Its instructions can now be loaded by the agent runtime." : trusted ? "Skill reviewed and trusted, but not enabled." : "Skill trust revoked and disabled.");
    } catch (error) {
      onToast(`Could not update skill state: ${errorText(error)}`);
      await refreshSkills().catch(() => undefined);
    }
  }, [onToast, refreshSkills]);

  const removeSkill = useCallback(async (skill: SkillRecord) => {
    if (!window.confirm(`Remove ${skill.name} from Xyloraq's local catalog? The source SKILL.md will not be deleted.`)) return;
    try {
      await invokeTyped(invoke, "remove_skill", { skillId: skill.id });
      setSkills((current) => current.filter((item) => item.id !== skill.id));
      setSkillPreview((current) => current?.skill.id === skill.id ? null : current);
    } catch (error) {
      onToast(`Could not remove skill: ${errorText(error)}`);
    }
  }, [onToast]);

  const closeSkillPreview = useCallback(() => setSkillPreview(null), []);

  return {
    skills,
    busy,
    loading,
    loadError,
    scanWarnings,
    skillPreview,
    refreshSkills,
    scanSkills,
    previewSkill,
    setSkillPermissions,
    removeSkill,
    closeSkillPreview,
  };
}
