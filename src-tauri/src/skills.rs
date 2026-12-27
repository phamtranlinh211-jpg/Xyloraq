use std::{
    collections::HashSet,
    fs,
    io::{ErrorKind, Read},
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::FromRow;
use tauri::{Manager, State};
use uuid::Uuid;

use crate::{storage::DatabaseState, workspace::ProjectRecord};

const MAX_SKILL_FILE_BYTES: u64 = 128 * 1024;
const MAX_SKILLS_PER_ROOT: usize = 500;

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
        .min(i64::MAX as u128) as i64
}

#[derive(Debug, Clone, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct SkillRecord {
    pub id: String,
    pub name: String,
    pub description: String,
    pub scope: String,
    pub project_id: Option<String>,
    pub source_path: String,
    pub trusted: bool,
    pub enabled: bool,
    pub compatibility: Option<String>,
    #[serde(skip_serializing)]
    source_root_path: String,
    #[serde(skip_serializing)]
    content_hash: String,
    pub last_scanned_at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillContent {
    pub skill: SkillRecord,
    pub content: String,
}

#[derive(Debug, Deserialize)]
struct SkillFrontmatter {
    name: String,
    description: String,
    compatibility: Option<String>,
}

struct SkillRoot {
    path: PathBuf,
    allowed_root: PathBuf,
    scope: &'static str,
    project_id: Option<String>,
}

struct DiscoveredSkill {
    id: String,
    name: String,
    description: String,
    scope: &'static str,
    project_id: Option<String>,
    source_path: String,
    source_root_path: String,
    content_hash: String,
    compatibility: Option<String>,
    scanned_at: i64,
}

fn split_frontmatter(content: &str) -> Result<(&str, &str), String> {
    let normalized = content.strip_prefix('\u{feff}').unwrap_or(content);
    let normalized = normalized
        .strip_prefix("---\r\n")
        .or_else(|| normalized.strip_prefix("---\n"))
        .ok_or_else(|| {
            "SKILL.md must start with YAML frontmatter delimited by --- lines.".to_string()
        })?;
    let end = normalized
        .find("\n---\n")
        .or_else(|| normalized.find("\r\n---\r\n"))
        .ok_or_else(|| "SKILL.md frontmatter is missing its closing --- delimiter.".to_string())?;
    let header = &normalized[..end];
    let delimiter_len = if normalized[end..].starts_with("\r\n---\r\n") {
        7
    } else {
        5
    };
    let body = &normalized[end + delimiter_len..];
    Ok((header, body.trim_start_matches(['\r', '\n'])))
}

fn validate_skill_name(name: &str, directory_name: &str) -> Result<(), String> {
    let valid = !name.is_empty()
        && name.len() <= 64
        && !name.starts_with('-')
        && !name.ends_with('-')
        && !name.contains("--")
        && name.chars().all(|character| {
            character.is_ascii_lowercase() || character.is_ascii_digit() || character == '-'
        });
    if !valid || name != directory_name {
        return Err("Skill name must be lowercase letters, numbers and single hyphens, and must match its folder name.".to_string());
    }
    Ok(())
}

fn content_hash(content: &str) -> String {
    let digest = Sha256::digest(content.as_bytes());
    format!("{digest:x}")
}

fn parse_skill_file(
    skill_dir: &Path,
    root: &Path,
    scope: &'static str,
    project_id: Option<String>,
) -> Result<DiscoveredSkill, String> {
    let canonical_root = root
        .canonicalize()
        .map_err(|error| format!("Could not resolve skills root: {error}"))?;
    let canonical_dir = skill_dir
        .canonicalize()
        .map_err(|error| format!("Could not resolve skill directory: {error}"))?;
    if !canonical_dir.starts_with(&canonical_root) {
        return Err("Skill directory resolves outside its trusted discovery root.".to_string());
    }

    let metadata = fs::symlink_metadata(skill_dir.join("SKILL.md"))
        .map_err(|error| format!("Could not inspect SKILL.md: {error}"))?;
    if metadata.file_type().is_symlink()
        || !metadata.is_file()
        || metadata.len() > MAX_SKILL_FILE_BYTES
    {
        return Err(
            "SKILL.md must be a regular, non-symlink file no larger than 128 KiB.".to_string(),
        );
    }
    let skill_file = skill_dir
        .join("SKILL.md")
        .canonicalize()
        .map_err(|error| format!("Could not resolve SKILL.md: {error}"))?;
    if !skill_file.starts_with(&canonical_dir) || !skill_file.starts_with(&canonical_root) {
        return Err("SKILL.md resolves outside its skill discovery root.".to_string());
    }

    let raw = fs::read_to_string(&skill_file)
        .map_err(|error| format!("Could not read SKILL.md: {error}"))?;
    if raw.len() as u64 > MAX_SKILL_FILE_BYTES {
        return Err("SKILL.md exceeds the 128 KiB limit.".to_string());
    }
    let (header, _) = split_frontmatter(&raw)?;
    let frontmatter: SkillFrontmatter = serde_yaml_ng::from_str(header)
        .map_err(|error| format!("Invalid SKILL.md YAML frontmatter: {error}"))?;
    let directory_name = skill_dir
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or("Skill folder name is not valid UTF-8.")?;
    validate_skill_name(frontmatter.name.trim(), directory_name)?;
    let description = frontmatter.description.trim();
    if description.is_empty() || description.chars().count() > 1024 {
        return Err("Skill description must contain 1 to 1024 characters.".to_string());
    }
    let compatibility = frontmatter
        .compatibility
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty());
    if compatibility
        .as_ref()
        .is_some_and(|value| value.chars().count() > 500)
    {
        return Err("Skill compatibility metadata must not exceed 500 characters.".to_string());
    }

    Ok(DiscoveredSkill {
        id: Uuid::new_v4().to_string(),
        name: frontmatter.name.trim().to_string(),
        description: description.to_string(),
        scope,
        project_id,
        source_path: skill_file.to_string_lossy().to_string(),
        source_root_path: canonical_root.to_string_lossy().to_string(),
        content_hash: content_hash(&raw),
        compatibility,
        scanned_at: now_ms(),
    })
}

fn read_skill_source(skill: &SkillRecord) -> Result<(String, String), String> {
    let stored_root = PathBuf::from(&skill.source_root_path);
    let root_metadata = fs::symlink_metadata(&stored_root)
        .map_err(|error| format!("Could not inspect the skill discovery root: {error}"))?;
    if root_metadata.file_type().is_symlink() || !root_metadata.is_dir() {
        return Err("Skill discovery root changed or is no longer a regular directory. Scan again before trusting this skill.".to_string());
    }
    let canonical_root = stored_root
        .canonicalize()
        .map_err(|error| format!("Could not resolve skill discovery root: {error}"))?;
    if canonical_root != stored_root {
        return Err("Skill discovery root resolves to a different location. Scan again before trusting this skill.".to_string());
    }

    let path = PathBuf::from(&skill.source_path);
    let metadata = fs::symlink_metadata(&path)
        .map_err(|error| format!("Could not inspect SKILL.md: {error}"))?;
    if metadata.file_type().is_symlink()
        || !metadata.is_file()
        || metadata.len() > MAX_SKILL_FILE_BYTES
    {
        return Err("SKILL.md is missing, is a symlink, or exceeds the 128 KiB limit.".to_string());
    }
    let canonical = path
        .canonicalize()
        .map_err(|error| format!("Could not resolve SKILL.md: {error}"))?;
    if !canonical.starts_with(&canonical_root) {
        return Err("SKILL.md resolves outside its original discovery root.".to_string());
    }
    let raw = fs::read_to_string(&canonical)
        .map_err(|error| format!("Could not read SKILL.md: {error}"))?;
    if raw.len() as u64 > MAX_SKILL_FILE_BYTES {
        return Err("SKILL.md exceeds the 128 KiB limit.".to_string());
    }
    let current_hash = content_hash(&raw);
    if current_hash != skill.content_hash {
        return Err("SKILL.md changed after it was scanned. Scan and review it again before trusting or enabling it.".to_string());
    }
    let (header, body) = split_frontmatter(&raw)?;
    let parsed: SkillFrontmatter = serde_yaml_ng::from_str(header)
        .map_err(|error| format!("Invalid skill metadata: {error}"))?;
    validate_skill_name(parsed.name.trim(), &skill.name)?;
    let body = body.to_string();
    Ok((raw, body))
}

fn discover_root(root: &SkillRoot) -> (Vec<DiscoveredSkill>, Vec<String>, bool) {
    let mut skills = Vec::new();
    let mut warnings = Vec::new();
    match fs::symlink_metadata(&root.path) {
        Err(error) if error.kind() == ErrorKind::NotFound => return (skills, warnings, true),
        Err(error) => {
            warnings.push(format!(
                "Could not inspect skills path {}: {error}",
                root.path.display()
            ));
            return (skills, warnings, false);
        }
        Ok(metadata) if metadata.file_type().is_symlink() || !metadata.is_dir() => {
            warnings.push(format!(
                "Skills path must be a regular, non-symlink directory: {}",
                root.path.display()
            ));
            return (skills, warnings, false);
        }
        Ok(_) => {}
    }

    let canonical_allowed_root = match root.allowed_root.canonicalize() {
        Ok(path) if path.is_dir() => path,
        Ok(_) => {
            warnings.push(format!(
                "Skills boundary is not a directory: {}",
                root.allowed_root.display()
            ));
            return (skills, warnings, false);
        }
        Err(error) => {
            warnings.push(format!(
                "Could not resolve skills boundary {}: {error}",
                root.allowed_root.display()
            ));
            return (skills, warnings, false);
        }
    };
    let canonical_root = match root.path.canonicalize() {
        Ok(path) if path.is_dir() => path,
        Ok(_) => {
            warnings.push(format!(
                "Skills path is not a directory: {}",
                root.path.display()
            ));
            return (skills, warnings, false);
        }
        Err(error) => {
            warnings.push(format!(
                "Could not access skills path {}: {error}",
                root.path.display()
            ));
            return (skills, warnings, false);
        }
    };
    if !canonical_root.starts_with(&canonical_allowed_root) {
        warnings.push(format!(
            "Skills path resolves outside its allowed {} boundary: {}",
            root.scope,
            root.path.display()
        ));
        return (skills, warnings, false);
    }

    let entries = match fs::read_dir(&canonical_root) {
        Ok(entries) => entries,
        Err(error) => {
            warnings.push(format!(
                "Could not list skills path {}: {error}",
                canonical_root.display()
            ));
            return (skills, warnings, false);
        }
    };

    let mut complete = true;
    for (index, entry) in entries.enumerate() {
        if index >= MAX_SKILLS_PER_ROOT {
            warnings.push(format!(
                "Skill scan stopped after {MAX_SKILLS_PER_ROOT} folders: {}",
                canonical_root.display()
            ));
            complete = false;
            break;
        }
        let entry = match entry {
            Ok(entry) => entry,
            Err(error) => {
                warnings.push(format!("Could not inspect a skill directory: {error}"));
                complete = false;
                continue;
            }
        };
        let file_type = match entry.file_type() {
            Ok(file_type) => file_type,
            Err(error) => {
                warnings.push(format!(
                    "Could not inspect {}: {error}",
                    entry.path().display()
                ));
                complete = false;
                continue;
            }
        };
        if !file_type.is_dir() || file_type.is_symlink() {
            continue;
        }
        match parse_skill_file(
            &entry.path(),
            &canonical_root,
            root.scope,
            root.project_id.clone(),
        ) {
            Ok(skill) => skills.push(skill),
            Err(error) => warnings.push(format!("{}: {error}", entry.path().display())),
        }
    }
    (skills, warnings, complete)
}

async fn project_root(database: &DatabaseState, project_id: &str) -> Result<ProjectRecord, String> {
    let pool = database.pool().await?;
    sqlx::query_as::<_, ProjectRecord>("SELECT id, name, root_path, instructions, created_at, updated_at, last_opened_at FROM projects WHERE id = ?")
        .bind(project_id)
        .fetch_one(pool)
        .await
        .map_err(|_| "The selected project could not be found.".to_string())
}

#[tauri::command]
pub async fn scan_skills(
    app: tauri::AppHandle,
    database: State<'_, DatabaseState>,
    project_id: Option<String>,
) -> Result<Vec<String>, String> {
    let mut roots = Vec::new();
    if let Some(home) = std::env::var_os("USERPROFILE")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(PathBuf::from))
    {
        roots.push(SkillRoot {
            path: home.join(".agents").join("skills"),
            allowed_root: home,
            scope: "user",
            project_id: None,
        });
    }
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("Could not resolve app data directory: {error}"))?;
    roots.push(SkillRoot {
        path: app_data.join("skills"),
        allowed_root: app_data.clone(),
        scope: "app",
        project_id: None,
    });
    if let Some(project_id) = project_id.as_deref() {
        let project = project_root(&database, project_id).await?;
        let project_path = PathBuf::from(project.root_path);
        roots.push(SkillRoot {
            path: project_path.join(".agents").join("skills"),
            allowed_root: project_path,
            scope: "project",
            project_id: Some(project.id),
        });
    }

    let mut discovered = Vec::new();
    let mut warnings = Vec::new();
    let mut reconciled_scopes: Vec<(String, Option<String>)> = Vec::new();
    for root in roots {
        let (mut items, mut root_warnings, complete) = discover_root(&root);
        if complete {
            reconciled_scopes.push((root.scope.to_string(), root.project_id.clone()));
        } else {
            warnings.push(format!("The {}-scope catalog was not reconciled because the scan was incomplete; existing entries were left unchanged.", root.scope));
        }
        discovered.append(&mut items);
        warnings.append(&mut root_warnings);
    }
    if discovered.len() > 1500 {
        return Err("Skill scan exceeded the 1,500 item application limit.".to_string());
    }

    let discovered_paths: HashSet<(String, Option<String>, String)> = discovered
        .iter()
        .map(|skill| {
            (
                skill.scope.to_string(),
                skill.project_id.clone(),
                skill.source_path.clone(),
            )
        })
        .collect();
    let pool = database.pool().await?;
    let mut transaction = pool
        .begin()
        .await
        .map_err(|error| format!("Could not start Skills catalog transaction: {error}"))?;

    // Reconcile each scanned scope. Removed, unreadable or now-invalid skills
    // remain visible in the catalog but lose trust and enablement immediately.
    for (scope, scope_project_id) in reconciled_scopes {
        let existing: Vec<(String,)> =
            sqlx::query_as("SELECT source_path FROM skills WHERE scope = ? AND project_id IS ?")
                .bind(&scope)
                .bind(&scope_project_id)
                .fetch_all(&mut *transaction)
                .await
                .map_err(|error| format!("Could not reconcile the Skills catalog: {error}"))?;
        let mut invalidated = 0usize;
        for (source_path,) in existing {
            if !discovered_paths.contains(&(
                scope.clone(),
                scope_project_id.clone(),
                source_path.clone(),
            )) {
                let update = sqlx::query("UPDATE skills SET trusted = 0, enabled = 0 WHERE source_path = ? AND scope = ? AND project_id IS ? AND (trusted = 1 OR enabled = 1)")
                    .bind(&source_path)
                    .bind(&scope)
                    .bind(&scope_project_id)
                    .execute(&mut *transaction)
                    .await
                    .map_err(|error| format!("Could not disable a stale skill: {error}"))?;
                invalidated += update.rows_affected() as usize;
            }
        }
        if invalidated > 0 {
            warnings.push(format!("{invalidated} missing or invalid {scope}-scope skill(s) were disabled and untrusted."));
        }
    }

    for skill in discovered {
        sqlx::query(
            "INSERT INTO skills (id, name, description, scope, project_id, source_path, trusted, enabled, compatibility, source_root_path, content_hash, last_scanned_at) VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?) ON CONFLICT(source_path) DO UPDATE SET name = excluded.name, description = excluded.description, scope = excluded.scope, project_id = excluded.project_id, compatibility = excluded.compatibility, trusted = CASE WHEN skills.content_hash = excluded.content_hash AND skills.source_root_path = excluded.source_root_path THEN skills.trusted ELSE 0 END, enabled = CASE WHEN skills.content_hash = excluded.content_hash AND skills.source_root_path = excluded.source_root_path THEN skills.enabled ELSE 0 END, source_root_path = excluded.source_root_path, content_hash = excluded.content_hash, last_scanned_at = excluded.last_scanned_at",
        )
        .bind(skill.id)
        .bind(skill.name)
        .bind(skill.description)
        .bind(skill.scope)
        .bind(skill.project_id)
        .bind(skill.source_path)
        .bind(skill.compatibility)
        .bind(skill.source_root_path)
        .bind(skill.content_hash)
        .bind(skill.scanned_at)
        .execute(&mut *transaction)
        .await
        .map_err(|error| format!("Could not update the local Skills catalog: {error}"))?;
    }
    transaction
        .commit()
        .await
        .map_err(|error| format!("Could not commit Skills catalog transaction: {error}"))?;
    Ok(warnings)
}

#[tauri::command]
pub async fn list_skills(
    database: State<'_, DatabaseState>,
    project_id: Option<String>,
) -> Result<Vec<SkillRecord>, String> {
    let pool = database.pool().await?;
    sqlx::query_as::<_, SkillRecord>(
        "SELECT id, name, description, scope, project_id, source_path, trusted, enabled, compatibility, source_root_path, content_hash, last_scanned_at FROM skills WHERE scope IN ('user', 'app') OR (scope = 'project' AND project_id = ?) ORDER BY scope, name",
    )
    .bind(project_id)
    .fetch_all(pool)
    .await
    .map_err(|error| format!("Could not load Skills catalog: {error}"))
}

#[tauri::command]
pub async fn set_skill_state(
    database: State<'_, DatabaseState>,
    skill_id: String,
    trusted: bool,
    enabled: bool,
) -> Result<SkillRecord, String> {
    if enabled && !trusted {
        return Err("A skill must be trusted before it can be enabled.".to_string());
    }
    let pool = database.pool().await?;
    if trusted || enabled {
        let current = sqlx::query_as::<_, SkillRecord>(
            "SELECT id, name, description, scope, project_id, source_path, trusted, enabled, compatibility, source_root_path, content_hash, last_scanned_at FROM skills WHERE id = ?",
        )
        .bind(&skill_id)
        .fetch_one(pool)
        .await
        .map_err(|_| "Skill not found.".to_string())?;
        if let Err(error) = read_skill_source(&current) {
            let _ = sqlx::query("UPDATE skills SET trusted = 0, enabled = 0 WHERE id = ?")
                .bind(&skill_id)
                .execute(pool)
                .await;
            return Err(error);
        }
    }
    let result = sqlx::query("UPDATE skills SET trusted = ?, enabled = ? WHERE id = ?")
        .bind(trusted)
        .bind(enabled)
        .bind(&skill_id)
        .execute(pool)
        .await
        .map_err(|error| format!("Could not update skill permissions: {error}"))?;
    if result.rows_affected() != 1 {
        return Err("Skill not found.".to_string());
    }
    sqlx::query_as::<_, SkillRecord>(
        "SELECT id, name, description, scope, project_id, source_path, trusted, enabled, compatibility, source_root_path, content_hash, last_scanned_at FROM skills WHERE id = ?",
    )
    .bind(skill_id)
    .fetch_one(pool)
    .await
    .map_err(|error| format!("Could not reload skill: {error}"))
}

async fn load_skill_record(
    database: &DatabaseState,
    skill_id: &str,
) -> Result<SkillRecord, String> {
    let pool = database.pool().await?;
    sqlx::query_as::<_, SkillRecord>(
        "SELECT id, name, description, scope, project_id, source_path, trusted, enabled, compatibility, source_root_path, content_hash, last_scanned_at FROM skills WHERE id = ?",
    )
    .bind(skill_id)
    .fetch_one(pool)
    .await
    .map_err(|_| "Skill not found.".to_string())
}

#[tauri::command]
pub async fn preview_skill_content(
    database: State<'_, DatabaseState>,
    skill_id: String,
) -> Result<SkillContent, String> {
    let skill = load_skill_record(&database, &skill_id).await?;
    let (_, content) = match read_skill_source(&skill) {
        Ok(value) => value,
        Err(error) => {
            let pool = database.pool().await?;
            let _ = sqlx::query("UPDATE skills SET trusted = 0, enabled = 0 WHERE id = ?")
                .bind(&skill.id)
                .execute(pool)
                .await;
            return Err(error);
        }
    };
    Ok(SkillContent { skill, content })
}

#[tauri::command]
pub async fn read_skill_content(
    database: State<'_, DatabaseState>,
    skill_id: String,
) -> Result<SkillContent, String> {
    let skill = load_skill_record(&database, &skill_id).await?;
    if !skill.trusted || !skill.enabled {
        return Err("Trust and enable this skill before activating its instructions.".to_string());
    }
    let (_, content) = match read_skill_source(&skill) {
        Ok(value) => value,
        Err(error) => {
            let pool = database.pool().await?;
            let _ = sqlx::query("UPDATE skills SET trusted = 0, enabled = 0 WHERE id = ?")
                .bind(&skill.id)
                .execute(pool)
                .await;
            return Err(error);
        }
    };
    Ok(SkillContent { skill, content })
}

#[tauri::command]
pub async fn remove_skill(
    database: State<'_, DatabaseState>,
    skill_id: String,
) -> Result<(), String> {
    let pool = database.pool().await?;
    sqlx::query("DELETE FROM skills WHERE id = ?")
        .bind(skill_id)
        .execute(pool)
        .await
        .map_err(|error| format!("Could not remove skill record: {error}"))?;
    Ok(())
}

pub(crate) const MAX_AGENT_SKILLS_PER_TURN: usize = 3;
pub(crate) const MAX_AGENT_SKILL_CONTEXT_BYTES: usize = 16 * 1024;
pub(crate) const MAX_AGENT_SKILL_REFERENCE_FILES: usize = 4;
pub(crate) const MAX_AGENT_SKILL_REFERENCE_FILE_BYTES: usize = 8 * 1024;
pub(crate) const MAX_AGENT_SKILL_REFERENCE_CATALOG_FILES: usize = 12;
pub(crate) const MAX_AGENT_SKILL_REFERENCE_CATALOG_ENTRIES: usize = 256;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AgentSkillSummary {
    pub id: String,
    pub name: String,
    pub description: String,
    pub scope: String,
}

#[derive(Debug, Clone)]
pub(crate) struct ActivatedAgentSkill {
    pub id: String,
    pub name: String,
    pub source_path: String,
    pub content_hash: String,
    pub instructions: String,
    pub available_references: Vec<String>,
    pub references: Vec<ActivatedAgentSkillReference>,
}

#[derive(Debug, Clone)]
pub(crate) struct ActivatedAgentSkillReference {
    pub relative_path: String,
    pub content_hash: String,
    pub content: String,
}

fn is_reserved_windows_device_name(filename: &str) -> bool {
    let stem = filename
        .split('.')
        .next()
        .unwrap_or_default()
        .trim_end_matches([' ', '.'])
        .to_ascii_uppercase();
    if matches!(
        stem.as_str(),
        "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$" | "CLOCK$"
    ) {
        return true;
    }
    ["COM", "LPT"].iter().any(|prefix| {
        stem.strip_prefix(prefix).is_some_and(|suffix| {
            suffix.len() == 1 && suffix.as_bytes()[0].is_ascii_digit() && suffix != "0"
        })
    })
}

fn validate_skill_reference_name(relative_path: &str) -> Result<(), String> {
    if relative_path.is_empty()
        || relative_path.len() > 160
        || relative_path.contains('\\')
        || relative_path.starts_with('/')
        || relative_path.contains(':')
    {
        return Err("Skill reference path is empty, overlong or not a relative path.".to_string());
    }
    let path = Path::new(relative_path);
    let components = path.components().collect::<Vec<_>>();
    if components.len() != 1 || !matches!(components.first(), Some(std::path::Component::Normal(_)))
    {
        return Err("Skill references must use a single filename directly inside references/; traversal and nested paths are not accepted.".to_string());
    }
    let name = components[0].as_os_str().to_string_lossy();
    if name.starts_with('.')
        || name.ends_with('.')
        || is_reserved_windows_device_name(&name)
        || name
            .chars()
            .any(|c| !(c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.')))
    {
        return Err("Skill reference filenames must be portable ASCII names; hidden files, trailing dots and reserved Windows device names are not accepted.".to_string());
    }
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if !matches!(extension.as_str(), "md" | "txt" | "json") {
        return Err("Only .md, .txt and .json Skill reference files may be loaded.".to_string());
    }
    Ok(())
}

fn skill_references_directory(skill: &SkillRecord) -> Result<Option<PathBuf>, String> {
    let skill_path = PathBuf::from(&skill.source_path);
    let skill_dir = skill_path
        .parent()
        .ok_or_else(|| "Skill directory could not be resolved.".to_string())?;
    let skill_metadata = fs::symlink_metadata(skill_dir)
        .map_err(|error| format!("Could not inspect Skill directory: {error}"))?;
    if skill_metadata.file_type().is_symlink() || !skill_metadata.is_dir() {
        return Err("Skill directory changed or is no longer a regular directory.".to_string());
    }
    let canonical_skill_dir = skill_dir
        .canonicalize()
        .map_err(|error| format!("Could not resolve Skill directory: {error}"))?;
    let canonical_root = PathBuf::from(&skill.source_root_path)
        .canonicalize()
        .map_err(|error| format!("Could not resolve Skill discovery root: {error}"))?;
    if !canonical_skill_dir.starts_with(&canonical_root) {
        return Err("Skill directory resolves outside its original discovery root.".to_string());
    }

    let references = canonical_skill_dir.join("references");
    let metadata = match fs::symlink_metadata(&references) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(None),
        Err(error) => {
            return Err(format!(
                "Could not inspect Skill references directory: {error}"
            ))
        }
    };
    if metadata.file_type().is_symlink() || !metadata.is_dir() {
        return Err("Skill references/ must be a regular, non-symlink directory.".to_string());
    }
    let canonical_references = references
        .canonicalize()
        .map_err(|error| format!("Could not resolve Skill references directory: {error}"))?;
    if !canonical_references.starts_with(&canonical_skill_dir) {
        return Err("Skill references directory resolves outside its Skill folder.".to_string());
    }
    Ok(Some(canonical_references))
}

fn list_skill_reference_files(skill: &SkillRecord) -> Result<Vec<String>, String> {
    let Some(directory) = skill_references_directory(skill)? else {
        return Ok(Vec::new());
    };
    let mut files = Vec::new();
    let mut entries_seen = 0usize;
    for entry in fs::read_dir(&directory)
        .map_err(|error| format!("Could not list Skill references: {error}"))?
    {
        entries_seen += 1;
        if entries_seen > MAX_AGENT_SKILL_REFERENCE_CATALOG_ENTRIES {
            return Err(format!("A Skill references/ folder may contain at most {MAX_AGENT_SKILL_REFERENCE_CATALOG_ENTRIES} entries. Curate the folder before activating this Skill."));
        }
        let entry =
            entry.map_err(|error| format!("Could not inspect a Skill reference entry: {error}"))?;
        let metadata = fs::symlink_metadata(entry.path())
            .map_err(|error| format!("Could not inspect a Skill reference file: {error}"))?;
        if metadata.file_type().is_symlink()
            || !metadata.is_file()
            || metadata.len() > MAX_AGENT_SKILL_REFERENCE_FILE_BYTES as u64
        {
            continue;
        }
        let Some(name) = entry.file_name().to_str().map(str::to_owned) else {
            continue;
        };
        if validate_skill_reference_name(&name).is_ok() {
            files.push(name);
        }
    }
    files.sort();
    files.truncate(MAX_AGENT_SKILL_REFERENCE_CATALOG_FILES);
    Ok(files)
}

fn read_skill_reference(
    skill: &SkillRecord,
    relative_path: &str,
) -> Result<ActivatedAgentSkillReference, String> {
    validate_skill_reference_name(relative_path)?;
    let directory = skill_references_directory(skill)?.ok_or_else(|| {
        "The selected Skill does not contain a references/ directory.".to_string()
    })?;
    let path = directory.join(relative_path);
    let metadata = fs::symlink_metadata(&path)
        .map_err(|error| format!("Could not inspect selected Skill reference: {error}"))?;
    if metadata.file_type().is_symlink()
        || !metadata.is_file()
        || metadata.len() > MAX_AGENT_SKILL_REFERENCE_FILE_BYTES as u64
    {
        return Err(
            "Selected Skill reference must be a regular non-symlink file no larger than 8 KiB."
                .to_string(),
        );
    }
    let canonical = path
        .canonicalize()
        .map_err(|error| format!("Could not resolve selected Skill reference: {error}"))?;
    if !canonical.starts_with(&directory) {
        return Err("Selected Skill reference resolves outside references/.".to_string());
    }
    let file = fs::File::open(&canonical)
        .map_err(|error| format!("Could not open selected Skill reference: {error}"))?;
    let opened_metadata = file
        .metadata()
        .map_err(|error| format!("Could not inspect opened Skill reference: {error}"))?;
    if !opened_metadata.is_file()
        || opened_metadata.len() > MAX_AGENT_SKILL_REFERENCE_FILE_BYTES as u64
    {
        return Err(
            "Selected Skill reference must remain a regular file no larger than 8 KiB when opened."
                .to_string(),
        );
    }
    let mut bytes = Vec::with_capacity(
        opened_metadata
            .len()
            .min(MAX_AGENT_SKILL_REFERENCE_FILE_BYTES as u64) as usize,
    );
    file.take((MAX_AGENT_SKILL_REFERENCE_FILE_BYTES as u64) + 1)
        .read_to_end(&mut bytes)
        .map_err(|error| format!("Could not read selected Skill reference: {error}"))?;
    if bytes.len() > MAX_AGENT_SKILL_REFERENCE_FILE_BYTES {
        return Err(
            "Selected Skill reference grew beyond the 8 KiB limit while being read.".to_string(),
        );
    }
    let content = String::from_utf8(bytes)
        .map_err(|_| "Selected Skill reference is not valid UTF-8 text.".to_string())?;
    Ok(ActivatedAgentSkillReference {
        relative_path: relative_path.to_string(),
        content_hash: content_hash(&content),
        content,
    })
}

/// Return metadata only. Full instructions are not read until the model selects a skill.
pub(crate) async fn agent_skill_catalog(
    database: &DatabaseState,
    project_id: &str,
) -> Result<Vec<AgentSkillSummary>, String> {
    let pool = database.pool().await?;
    let records = sqlx::query_as::<_, SkillRecord>(
        "SELECT id, name, description, scope, project_id, source_path, trusted, enabled, compatibility, source_root_path, content_hash, last_scanned_at FROM skills WHERE trusted = 1 AND enabled = 1 AND (scope IN ('user', 'app') OR (scope = 'project' AND project_id = ?)) ORDER BY CASE scope WHEN 'project' THEN 0 WHEN 'user' THEN 1 ELSE 2 END, name LIMIT 40",
    )
    .bind(project_id)
    .fetch_all(pool)
    .await
    .map_err(|error| format!("Could not load enabled Agent Skills: {error}"))?;

    Ok(records
        .into_iter()
        .map(|skill| AgentSkillSummary {
            id: skill.id,
            name: skill.name,
            description: skill.description.chars().take(220).collect(),
            scope: skill.scope,
        })
        .collect())
}

/// Load only explicitly selected skills, rechecking trust, scope, path and content hash.
pub(crate) async fn activate_agent_skills(
    database: &DatabaseState,
    project_id: &str,
    names: &[String],
) -> Result<Vec<ActivatedAgentSkill>, String> {
    if names.len() > MAX_AGENT_SKILLS_PER_TURN {
        return Err(format!(
            "The Agent may activate at most {MAX_AGENT_SKILLS_PER_TURN} skills in one turn."
        ));
    }
    let catalog = agent_skill_catalog(database, project_id).await?;
    let mut activated = Vec::new();
    let mut total_bytes = 0usize;
    let pool = database.pool().await?;

    for name in names {
        let summary = catalog.iter().find(|skill| skill.name == *name)
            .ok_or_else(|| format!("The Agent selected skill '{name}', but it is not currently trusted and enabled for this project."))?;
        let skill = load_skill_record(database, &summary.id).await?;
        if !skill.trusted || !skill.enabled {
            return Err(format!(
                "Skill '{}' was disabled before activation. Retry the Agent action.",
                skill.name
            ));
        }
        if skill.scope == "project" && skill.project_id.as_deref() != Some(project_id) {
            return Err(format!(
                "Project skill '{}' is not available to this task.",
                skill.name
            ));
        }
        let (_, instructions) = match read_skill_source(&skill) {
            Ok(value) => value,
            Err(error) => {
                let _ = sqlx::query("UPDATE skills SET trusted = 0, enabled = 0 WHERE id = ?")
                    .bind(&skill.id)
                    .execute(pool)
                    .await;
                return Err(format!(
                    "Skill '{}' failed integrity validation and was disabled: {error}",
                    skill.name
                ));
            }
        };
        let bytes = instructions.len();
        if bytes > MAX_AGENT_SKILL_CONTEXT_BYTES
            || total_bytes.saturating_add(bytes) > MAX_AGENT_SKILL_CONTEXT_BYTES
        {
            return Err(format!("Selected Agent Skill instructions exceed the {MAX_AGENT_SKILL_CONTEXT_BYTES}-byte per-turn context budget. Split detailed guidance into references and keep SKILL.md concise."));
        }
        total_bytes += bytes;
        let available_references = list_skill_reference_files(&skill)?;
        activated.push(ActivatedAgentSkill {
            id: skill.id,
            name: skill.name,
            source_path: skill.source_path,
            content_hash: skill.content_hash,
            instructions,
            available_references,
            references: Vec::new(),
        });
    }
    Ok(activated)
}

pub(crate) async fn load_agent_skill_references(
    database: &DatabaseState,
    project_id: &str,
    skills: &mut [ActivatedAgentSkill],
    requested: &[(String, String)],
) -> Result<(), String> {
    if requested.len() > MAX_AGENT_SKILL_REFERENCE_FILES {
        return Err(format!("The Agent may load at most {MAX_AGENT_SKILL_REFERENCE_FILES} Skill reference files per turn."));
    }
    let mut seen = HashSet::new();
    let mut total_bytes = skills
        .iter()
        .map(|skill| skill.instructions.len())
        .sum::<usize>();
    let mut loaded = Vec::<(String, ActivatedAgentSkillReference)>::new();
    for (skill_name, relative_path) in requested {
        validate_skill_reference_name(relative_path)?;
        let key = format!("{skill_name}/{relative_path}");
        if !seen.insert(key) {
            return Err("The Agent selected a duplicate Skill reference.".to_string());
        }
        let activated = skills
            .iter()
            .find(|skill| skill.name == *skill_name)
            .ok_or_else(|| {
                format!(
                    "Reference selection refers to Skill '{skill_name}' that was not activated."
                )
            })?;
        if !activated
            .available_references
            .iter()
            .any(|path| path == relative_path)
        {
            return Err(format!(
                "Reference '{relative_path}' is not listed by activated Skill '{skill_name}'."
            ));
        }
        let skill = load_skill_record(database, &activated.id).await?;
        if !skill.trusted
            || !skill.enabled
            || (skill.scope == "project" && skill.project_id.as_deref() != Some(project_id))
        {
            return Err(format!(
                "Skill '{skill_name}' is no longer trusted, enabled or in scope."
            ));
        }
        let _ = read_skill_source(&skill)?;
        let reference = read_skill_reference(&skill, relative_path)?;
        total_bytes = total_bytes.saturating_add(reference.content.len());
        if total_bytes > MAX_AGENT_SKILL_CONTEXT_BYTES {
            return Err(format!(
                "Selected Skill instructions and references exceed the {} KiB per-turn budget.",
                MAX_AGENT_SKILL_CONTEXT_BYTES / 1024
            ));
        }
        loaded.push((skill_name.clone(), reference));
    }
    for (skill_name, reference) in loaded {
        if let Some(skill) = skills.iter_mut().find(|skill| skill.name == skill_name) {
            skill.references.push(reference);
        }
    }
    Ok(())
}

pub(crate) async fn record_agent_skill_activations(
    pool: &sqlx::SqlitePool,
    task_id: &str,
    agent_run_id: Option<&str>,
    skills: &[ActivatedAgentSkill],
) -> Result<(), String> {
    if skills.is_empty() {
        return Ok(());
    }
    let mut transaction = pool
        .begin()
        .await
        .map_err(|error| format!("Could not start the Agent Skill audit transaction: {error}"))?;
    let task_is_planning: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM agent_tasks WHERE id = ? AND status = 'planning'")
            .bind(task_id)
            .fetch_one(&mut *transaction)
            .await
            .map_err(|error| {
                format!("Could not verify the task before recording Skill activation: {error}")
            })?;
    if task_is_planning != 1 {
        return Err(
            "The task is no longer planning; Skill activation was not recorded.".to_string(),
        );
    }
    if let Some(run_id) = agent_run_id {
        let valid: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM agent_runs WHERE id = ? AND task_id = ? AND status = 'running'",
        )
        .bind(run_id)
        .bind(task_id)
        .fetch_one(&mut *transaction)
        .await
        .map_err(|error| {
            format!("Could not verify the Agent run before recording Skill activation: {error}")
        })?;
        if valid != 1 {
            return Err(
                "The Agent run is no longer active; Skill activation was not recorded.".to_string(),
            );
        }
    }
    for skill in skills {
        let still_trusted: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM skills WHERE id = ? AND trusted = 1 AND enabled = 1 AND source_path = ? AND content_hash = ?")
            .bind(&skill.id)
            .bind(&skill.source_path)
            .bind(&skill.content_hash)
            .fetch_one(&mut *transaction)
            .await
            .map_err(|error| format!("Could not recheck Skill trust before recording activation: {error}"))?;
        if still_trusted != 1 {
            return Err(format!(
                "Skill '{}' was disabled or changed before activation could be recorded.",
                skill.name
            ));
        }
        let activation_id = Uuid::new_v4().to_string();
        sqlx::query("INSERT INTO agent_skill_activations (id, task_id, agent_run_id, skill_id, skill_name, source_path, content_hash, activated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
            .bind(&activation_id)
            .bind(task_id)
            .bind(agent_run_id)
            .bind(&skill.id)
            .bind(&skill.name)
            .bind(&skill.source_path)
            .bind(&skill.content_hash)
            .bind(now_ms())
            .execute(&mut *transaction)
            .await
            .map_err(|error| format!("Could not record Agent Skill activation: {error}"))?;
        for reference in &skill.references {
            sqlx::query("INSERT INTO agent_skill_reference_loads (id, activation_id, task_id, agent_run_id, skill_id, skill_name, relative_path, content_hash, size_bytes, loaded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
                .bind(Uuid::new_v4().to_string())
                .bind(&activation_id)
                .bind(task_id)
                .bind(agent_run_id)
                .bind(&skill.id)
                .bind(&skill.name)
                .bind(&reference.relative_path)
                .bind(&reference.content_hash)
                .bind(reference.content.len() as i64)
                .bind(now_ms())
                .execute(&mut *transaction)
                .await
                .map_err(|error| format!("Could not record Agent Skill reference load: {error}"))?;
        }
    }
    transaction
        .commit()
        .await
        .map_err(|error| format!("Could not commit Agent Skill activation records: {error}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn skill_frontmatter_requires_closing_delimiter() {
        let raw = "---\nname: test-skill\ndescription: A test skill.\n---\n# Instructions";
        let (header, body) = split_frontmatter(raw).expect("frontmatter should parse");
        assert!(header.contains("name: test-skill"));
        assert_eq!(body, "# Instructions");
    }

    #[test]
    fn skill_frontmatter_accepts_crlf_files() {
        let raw = "---\r\nname: test-skill\r\ndescription: A test skill.\r\n---\r\n# Instructions";
        let (header, body) = split_frontmatter(raw).expect("CRLF frontmatter should parse");
        assert!(header.contains("name: test-skill"));
        assert_eq!(body, "# Instructions");
    }

    #[test]
    fn skill_content_hash_is_stable_and_changes_with_content() {
        assert_eq!(content_hash("skill"), content_hash("skill"));
        assert_ne!(content_hash("skill"), content_hash("changed"));
    }

    #[test]
    fn reference_paths_are_single_level_relative_supported_text_files() {
        assert!(validate_skill_reference_name("guide.md").is_ok());
        assert!(validate_skill_reference_name("api_schema.json").is_ok());
        assert!(validate_skill_reference_name("../secret.md").is_err());
        assert!(validate_skill_reference_name("nested/guide.md").is_err());
        assert!(validate_skill_reference_name(".hidden.md").is_err());
        assert!(validate_skill_reference_name("run.ps1").is_err());
        assert!(validate_skill_reference_name("C:\\temp.md").is_err());
        assert!(validate_skill_reference_name("NUL.txt").is_err());
        assert!(validate_skill_reference_name("com1.md").is_err());
        assert!(validate_skill_reference_name("guide.md.").is_err());
        assert!(validate_skill_reference_name("normal-guide.md").is_ok());
    }

    fn temporary_skill_fixture() -> (PathBuf, SkillRecord) {
        let root = std::env::temp_dir().join(format!("xyloraq-skill-reference-{}", Uuid::new_v4()));
        let skill_dir = root.join("review-skill");
        let references = skill_dir.join("references");
        fs::create_dir_all(&references).expect("fixture directories should be created");
        let skill_content =
            "---\nname: review-skill\ndescription: Test skill.\n---\n# Instructions\n";
        fs::write(skill_dir.join("SKILL.md"), skill_content).expect("SKILL.md should be written");
        let canonical_root = root
            .canonicalize()
            .expect("fixture root should canonicalize");
        let skill_path = skill_dir
            .join("SKILL.md")
            .canonicalize()
            .expect("SKILL.md should canonicalize");
        let record = SkillRecord {
            id: Uuid::new_v4().to_string(),
            name: "review-skill".to_string(),
            description: "Test skill.".to_string(),
            scope: "user".to_string(),
            project_id: None,
            source_path: skill_path.to_string_lossy().to_string(),
            trusted: true,
            enabled: true,
            compatibility: None,
            source_root_path: canonical_root.to_string_lossy().to_string(),
            content_hash: content_hash(skill_content),
            last_scanned_at: now_ms(),
        };
        (root, record)
    }

    #[test]
    fn reference_catalog_is_sorted_and_excludes_oversized_files() {
        let (root, skill) = temporary_skill_fixture();
        let references = PathBuf::from(&skill.source_path)
            .parent()
            .unwrap()
            .join("references");
        fs::write(references.join("z-guide.md"), "z").unwrap();
        fs::write(references.join("a-guide.md"), "a").unwrap();
        fs::write(
            references.join("large.txt"),
            vec![b'x'; MAX_AGENT_SKILL_REFERENCE_FILE_BYTES + 1],
        )
        .unwrap();

        let listed = list_skill_reference_files(&skill).expect("reference catalog should load");
        assert_eq!(
            listed,
            vec!["a-guide.md".to_string(), "z-guide.md".to_string()]
        );
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn reference_reader_rejects_oversized_and_invalid_utf8_files() {
        let (root, skill) = temporary_skill_fixture();
        let references = PathBuf::from(&skill.source_path)
            .parent()
            .unwrap()
            .join("references");
        fs::write(
            references.join("large.md"),
            vec![b'x'; MAX_AGENT_SKILL_REFERENCE_FILE_BYTES + 1],
        )
        .unwrap();
        fs::write(references.join("invalid.md"), [0xff, 0xfe, 0xfd]).unwrap();

        assert!(read_skill_reference(&skill, "large.md").is_err());
        assert!(read_skill_reference(&skill, "invalid.md").is_err());
        fs::remove_dir_all(root).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn reference_catalog_and_reader_reject_symlink_files() {
        use std::os::unix::fs::symlink;

        let (root, skill) = temporary_skill_fixture();
        let references = PathBuf::from(&skill.source_path)
            .parent()
            .unwrap()
            .join("references");
        let outside = root.join("outside.md");
        fs::write(&outside, "outside content").unwrap();
        symlink(&outside, references.join("linked.md")).unwrap();

        let listed = list_skill_reference_files(&skill).expect("catalog should skip symlinks");
        assert!(!listed.iter().any(|name| name == "linked.md"));
        assert!(read_skill_reference(&skill, "linked.md").is_err());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn skill_name_matches_directory_and_uses_spec_format() {
        assert!(validate_skill_name("code-review", "code-review").is_ok());
        assert!(validate_skill_name("Code-Review", "Code-Review").is_err());
        assert!(validate_skill_name("code--review", "code--review").is_err());
        assert!(validate_skill_name("code-review", "different-folder").is_err());
    }
}
