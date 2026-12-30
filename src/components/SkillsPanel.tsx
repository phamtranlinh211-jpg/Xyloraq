import { useMemo, useState } from "react";
import { FileCode2, FolderOpen, RefreshCw, Search, ShieldCheck, Sparkles, Trash2, X } from "lucide-react";
import type { SkillContent, SkillRecord } from "../lib/ipcTypes";
import Tooltip from "./Tooltip";

interface SkillsPanelProps {
  active: boolean;
  runtimeReady: boolean;
  skills: SkillRecord[];
  busy: boolean;
  loading: boolean;
  loadError: string | null;
  scanWarnings: string[];
  preview: SkillContent | null;
  onScan: () => Promise<void>;
  onRetryLoad: () => Promise<SkillRecord[]>;
  onPreview: (skill: SkillRecord) => Promise<void>;
  onSetPermissions: (skill: SkillRecord, trusted: boolean, enabled: boolean) => Promise<void>;
  onRemove: (skill: SkillRecord) => Promise<void>;
  onClosePreview: () => void;
}

export default function SkillsPanel({
  active,
  runtimeReady,
  skills,
  busy,
  loading,
  loadError,
  scanWarnings,
  preview,
  onScan,
  onRetryLoad,
  onPreview,
  onSetPermissions,
  onRemove,
  onClosePreview,
}: SkillsPanelProps) {
  const [skillSearch, setSkillSearch] = useState("");
  const filteredSkills = useMemo(() => {
    const query = skillSearch.trim().toLowerCase();
    if (!query) return skills;
    return skills.filter((skill) => `${skill.name} ${skill.description} ${skill.scope}`.toLowerCase().includes(query));
  }, [skills, skillSearch]);

  if (!active) return null;

  return (
    <section className="extension-panel" aria-busy={loading}>
      <div className="extension-panel-heading">
        <div><h2>Installed Agent Skills</h2><p>Discover reusable instructions from user, application and current-project folders.</p></div>
        <button type="button" className="primary-button" onClick={() => void onScan()} disabled={!runtimeReady || busy || loading}><RefreshCw size={14} className={busy || loading ? "spinning" : ""} /> Scan folders</button>
      </div>
      <div className="extension-security-note"><ShieldCheck size={17} /><p><strong>Skills are instructions, not isolated code.</strong> A skill may contain prompts that influence an agent. New skills are untrusted and disabled until you preview and approve them.</p></div>
      <div className="skills-location-card"><FolderOpen size={15} /><span><strong>User:</strong> ~/.agents/skills</span><span><strong>Project:</strong> .agents/skills</span><span><strong>App:</strong> Local app-data/skills</span></div>
      {scanWarnings.length > 0 && <div className="extension-warning-list"><strong>Scan warnings</strong>{scanWarnings.slice(0, 8).map((warning, index) => <small key={`${index}-${warning}`}>{warning}</small>)}{scanWarnings.length > 8 && <small>And {scanWarnings.length - 8} more warning(s).</small>}</div>}
      <div className="skills-list-toolbar"><div className="extension-search"><Search size={13} /><input value={skillSearch} onChange={(event) => setSkillSearch(event.target.value)} placeholder="Search skills" aria-label="Search skills" disabled={!runtimeReady} /></div><span>{loading && skills.length === 0 ? "Loading…" : `${skills.length} skill(s)`}</span></div>
      {loadError && skills.length > 0 && <div className="provider-feedback error" role="alert">The Skills catalog could not be refreshed: {loadError}</div>}
      {!runtimeReady ? (
        <div className="extension-empty-state compact"><FolderOpen size={23} /><h3>Skills require the desktop app</h3><p>Local Skill folders are scanned by the installed Xyloraq desktop application.</p></div>
      ) : loading && skills.length === 0 ? (
        <div className="inline-loading-status" role="status" aria-live="polite" aria-atomic="true">
          <RefreshCw size={14} className="spinning" aria-hidden="true" /> Loading Skills catalog…
        </div>
      ) : loadError && skills.length === 0 ? (
        <div className="extension-empty-state compact" role="alert">
          <FolderOpen size={23} />
          <h3>Skills catalog unavailable</h3>
          <p>{loadError}</p>
          <button type="button" className="secondary-button" onClick={() => void onRetryLoad().catch(() => undefined)} disabled={loading}><RefreshCw size={14} /> Retry loading Skills</button>
        </div>
      ) : filteredSkills.length ? <div className="skills-list">{filteredSkills.map((skill) => <article className="skill-card" key={skill.id}>
        <div className="skill-card-main"><span className="skill-card-icon"><FileCode2 size={18} /></span><div><strong>{skill.name}</strong><small>{skill.description}</small><span className="skill-meta">{skill.scope} scope{skill.compatibility ? ` · ${skill.compatibility}` : ""}</span></div></div>
        <div className="skill-card-actions"><span className={`status-chip ${skill.enabled ? "ready" : skill.trusted ? "pending" : "danger"}`}>{skill.enabled ? "Enabled" : skill.trusted ? "Trusted · Off" : "Untrusted"}</span><button type="button" className="secondary-button" onClick={() => void onPreview(skill)}>Preview</button>{!skill.trusted ? <button type="button" className="primary-button" onClick={() => void onSetPermissions(skill, true, false)}>Trust</button> : <><button type="button" className="secondary-button" onClick={() => void onSetPermissions(skill, false, false)}>Revoke</button><button type="button" className={skill.enabled ? "secondary-button" : "primary-button"} onClick={() => void onSetPermissions(skill, true, !skill.enabled)}>{skill.enabled ? "Disable" : "Enable"}</button></>}<Tooltip label="Remove skill from catalog"><button type="button" className="icon-danger-button" onClick={() => void onRemove(skill)} aria-label={`Remove ${skill.name} from catalog`}><Trash2 size={14} /></button></Tooltip></div>
      </article>)}</div> : skills.length > 0 ? (
        <div className="extension-empty-state compact">
          <Search size={23} />
          <h3>No matching skills</h3>
          <p>Try another search term, or clear the filter to see every discovered Skill.</p>
          <button type="button" className="secondary-button" onClick={() => setSkillSearch("")}>Clear search</button>
        </div>
      ) : (
        <div className="extension-empty-state compact"><Sparkles size={23} /><h3>No skills discovered</h3><p>Place a folder containing a valid SKILL.md in one of the supported locations, then scan again.</p><button type="button" className="secondary-button" onClick={() => void onScan()} disabled={busy || loading}><RefreshCw size={14} /> Scan skill folders</button></div>
      )}
      {preview && <div className="skill-preview-card"><div className="skill-preview-header"><div><strong>{preview.skill.name}</strong><small>{preview.skill.trusted ? "Trusted skill" : "Untrusted preview · instructions are not activated"}</small></div><Tooltip label="Close skill preview"><button type="button" className="icon-button" onClick={onClosePreview} aria-label="Close skill preview"><X size={15} /></button></Tooltip></div><pre>{preview.content}</pre></div>}
    </section>
  );
}
