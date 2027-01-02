use std::{
    fs,
    io::Read,
    path::{Component, Path},
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::FromRow;
use tauri::State;
use uuid::Uuid;

use crate::storage::DatabaseState;

const MAX_ASSET_FILES: usize = 32;
const MAX_ASSET_FILE_BYTES: u64 = 64 * 1024;
const ALLOWED_PLUGIN_CAPABILITIES: &[&str] = &[
    "workspace_read",
    "browser_read",
    "mcp_tools",
    "skill_bundle",
];

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
        .min(i64::MAX as u128) as i64
}

fn sha256_hex(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    format!("{digest:x}")
}

#[derive(Debug, Clone, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct SkillAssetRecord {
    pub id: String,
    pub skill_id: String,
    pub relative_path: String,
    pub asset_kind: String,
    pub size_bytes: i64,
    pub content_hash: String,
    pub provenance: String,
    pub discovered_at: i64,
}

#[derive(Debug, Clone, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct PluginManifestRecord {
    pub id: String,
    pub name: String,
    pub version: String,
    pub source_kind: String,
    pub source_origin: String,
    pub content_hash: String,
    pub capabilities_json: String,
    pub trusted: bool,
    pub enabled: bool,
    pub installed_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegisterPluginManifestInput {
    pub name: String,
    pub version: String,
    pub source_kind: String,
    pub source_origin: String,
    pub content_hash: String,
    #[serde(default)]
    pub capabilities: Vec<String>,
}

fn is_reserved_windows_device_name(name: &str) -> bool {
    let stem = name
        .split('.')
        .next()
        .unwrap_or(name)
        .trim()
        .to_ascii_uppercase();
    matches!(
        stem.as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    )
}

fn is_safe_flat_asset_name(name: &str) -> bool {
    if is_reserved_windows_device_name(name) {
        return false;
    }
    let path = Path::new(name);
    let components: Vec<_> = path.components().collect();
    if components.len() != 1 || !matches!(components[0], Component::Normal(_)) {
        return false;
    }
    let ext = path
        .extension()
        .and_then(|v| v.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    matches!(
        ext.as_str(),
        "md" | "txt" | "json" | "svg" | "png" | "jpg" | "jpeg" | "webp" | "yaml" | "yml"
    )
}

#[tauri::command]
pub async fn scan_skill_assets(
    database: State<'_, DatabaseState>,
    skill_id: String,
) -> Result<Vec<SkillAssetRecord>, String> {
    if skill_id.trim().is_empty() {
        return Err("Skill ID is required.".to_string());
    }
    let pool = database.pool().await?;
    let source_path: Option<String> =
        sqlx::query_scalar("SELECT source_path FROM skills WHERE id = ?")
            .bind(skill_id.trim())
            .fetch_optional(pool)
            .await
            .map_err(|error| format!("Could not load Skill source path: {error}"))?;
    let source_path = source_path.ok_or_else(|| "Skill was not found.".to_string())?;
    let skill_dir = Path::new(&source_path)
        .parent()
        .ok_or_else(|| "Skill directory is invalid.".to_string())?;
    let assets_dir = skill_dir.join("assets");
    let now = now_ms();
    let mut records = Vec::new();
    if assets_dir.exists() {
        let dir_meta = fs::symlink_metadata(&assets_dir)
            .map_err(|error| format!("Could not inspect Skill assets directory: {error}"))?;
        if dir_meta.file_type().is_symlink() || !dir_meta.is_dir() {
            return Err(
                "Skill assets directory must be a regular, non-symlink directory.".to_string(),
            );
        }
        let canonical_skill_dir = skill_dir
            .canonicalize()
            .map_err(|error| format!("Could not resolve Skill directory: {error}"))?;
        let canonical_assets_dir = assets_dir
            .canonicalize()
            .map_err(|error| format!("Could not resolve Skill assets directory: {error}"))?;
        if !canonical_assets_dir.starts_with(&canonical_skill_dir) {
            return Err("Skill assets directory resolves outside its Skill folder.".to_string());
        }
        let mut entries = Vec::new();
        for entry in fs::read_dir(&canonical_assets_dir)
            .map_err(|error| format!("Could not read Skill assets directory: {error}"))?
        {
            let entry =
                entry.map_err(|error| format!("Could not inspect Skill asset entry: {error}"))?;
            let name = entry.file_name().to_string_lossy().to_string();
            if is_safe_flat_asset_name(&name) {
                entries.push((name, entry.path()));
            }
        }
        entries.sort_by(|a, b| a.0.cmp(&b.0));
        for (name, path) in entries.into_iter().take(MAX_ASSET_FILES) {
            let meta = match fs::symlink_metadata(&path) {
                Ok(m) => m,
                Err(_) => continue,
            };
            if meta.file_type().is_symlink() || !meta.is_file() || meta.len() > MAX_ASSET_FILE_BYTES
            {
                continue;
            }
            let file = match fs::File::open(&path) {
                Ok(f) => f,
                Err(_) => continue,
            };
            let mut bytes = Vec::new();
            if file
                .take(MAX_ASSET_FILE_BYTES + 1)
                .read_to_end(&mut bytes)
                .is_err()
                || bytes.len() as u64 > MAX_ASSET_FILE_BYTES
            {
                continue;
            }
            let asset_kind = Path::new(&name)
                .extension()
                .and_then(|v| v.to_str())
                .map(|s| s.to_ascii_lowercase())
                .unwrap_or_else(|| "asset".to_string());
            let hash = sha256_hex(&bytes);
            let id = Uuid::new_v4().to_string();
            let rel = format!("assets/{name}");
            let provenance = "local-skill-assets:unexecuted".to_string();
            records.push(SkillAssetRecord {
                id,
                skill_id: skill_id.trim().to_string(),
                relative_path: rel,
                asset_kind,
                size_bytes: bytes.len() as i64,
                content_hash: hash,
                provenance,
                discovered_at: now,
            });
        }
    }

    let mut tx = pool
        .begin()
        .await
        .map_err(|error| format!("Could not start transaction: {error}"))?;
    sqlx::query("DELETE FROM skill_assets WHERE skill_id = ?")
        .bind(skill_id.trim())
        .execute(&mut *tx)
        .await
        .map_err(|error| format!("Could not refresh Skill asset inventory: {error}"))?;
    for record in &records {
        sqlx::query(
            "INSERT INTO skill_assets (id, skill_id, relative_path, asset_kind, size_bytes, content_hash, provenance, discovered_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(&record.id)
        .bind(&record.skill_id)
        .bind(&record.relative_path)
        .bind(&record.asset_kind)
        .bind(record.size_bytes)
        .bind(&record.content_hash)
        .bind(&record.provenance)
        .bind(record.discovered_at)
        .execute(&mut *tx)
        .await
        .map_err(|error| format!("Could not store Skill asset metadata: {error}"))?;
    }
    tx.commit()
        .await
        .map_err(|error| format!("Could not commit Skill asset scan: {error}"))?;
    Ok(records)
}

#[tauri::command]
pub async fn register_plugin_manifest(
    database: State<'_, DatabaseState>,
    input: RegisterPluginManifestInput,
) -> Result<PluginManifestRecord, String> {
    let name = input.name.trim();
    let version = input.version.trim();
    let source_kind = input.source_kind.trim();
    let source_origin = input.source_origin.trim();
    let hash = input.content_hash.trim().to_ascii_lowercase();
    if name.is_empty() || name.chars().count() > 80 {
        return Err("Plugin name must be 1 to 80 characters.".to_string());
    }
    if version.is_empty() || version.chars().count() > 40 {
        return Err("Plugin version must be 1 to 40 characters.".to_string());
    }
    if !matches!(source_kind, "local_manifest" | "remote_https" | "bundled") {
        return Err("Unsupported plugin source kind.".to_string());
    }
    if source_origin.is_empty() || source_origin.chars().count() > 512 {
        return Err("Plugin source origin must be 1 to 512 characters.".to_string());
    }
    if source_kind == "remote_https" && !source_origin.starts_with("https://") {
        return Err("Remote plugins must declare an explicit https:// source origin.".to_string());
    }
    if hash.len() != 64 || !hash.chars().all(|ch| ch.is_ascii_hexdigit()) {
        return Err("Plugin provenance requires a 64-character SHA-256 hex digest.".to_string());
    }
    let mut caps = Vec::new();
    for cap in &input.capabilities {
        let cap = cap.trim();
        if !ALLOWED_PLUGIN_CAPABILITIES.contains(&cap) {
            return Err(format!("Unsupported plugin capability '{cap}'."));
        }
        if !caps.contains(&cap.to_string()) {
            caps.push(cap.to_string());
        }
    }
    let capabilities_json = serde_json::to_string(&caps)
        .map_err(|error| format!("Could not serialize plugin capabilities: {error}"))?;
    let id = Uuid::new_v4().to_string();
    let now = now_ms();
    let pool = database.pool().await?;
    // Untrusted by default: registering a plugin NEVER grants trust or enables it.
    sqlx::query(
        "INSERT INTO plugin_manifests (id, name, version, source_kind, source_origin, content_hash, capabilities_json, trusted, enabled, installed_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)",
    )
    .bind(&id)
    .bind(name)
    .bind(version)
    .bind(source_kind)
    .bind(source_origin)
    .bind(&hash)
    .bind(&capabilities_json)
    .bind(now)
    .bind(now)
    .execute(pool)
    .await
    .map_err(|error| format!("Could not register plugin manifest: {error}"))?;
    Ok(PluginManifestRecord {
        id,
        name: name.to_string(),
        version: version.to_string(),
        source_kind: source_kind.to_string(),
        source_origin: source_origin.to_string(),
        content_hash: hash,
        capabilities_json,
        trusted: false,
        enabled: false,
        installed_at: now,
        updated_at: now,
    })
}

#[tauri::command]
pub async fn list_plugin_manifests(
    database: State<'_, DatabaseState>,
) -> Result<Vec<PluginManifestRecord>, String> {
    let pool = database.pool().await?;
    sqlx::query_as::<_, PluginManifestRecord>(
        "SELECT id, name, version, source_kind, source_origin, content_hash, capabilities_json, trusted, enabled, installed_at, updated_at
         FROM plugin_manifests ORDER BY updated_at DESC",
    )
    .fetch_all(pool)
    .await
    .map_err(|error| format!("Could not list plugin manifests: {error}"))
}

#[tauri::command]
pub async fn set_plugin_trust(
    database: State<'_, DatabaseState>,
    plugin_id: String,
    trusted: bool,
    enabled: bool,
) -> Result<(), String> {
    if plugin_id.trim().is_empty() {
        return Err("Plugin ID is required.".to_string());
    }
    if enabled && !trusted {
        return Err("A plugin must be explicitly trusted before it can be enabled.".to_string());
    }
    let pool = database.pool().await?;
    let updated = sqlx::query(
        "UPDATE plugin_manifests SET trusted = ?, enabled = ?, updated_at = ? WHERE id = ?",
    )
    .bind(if trusted { 1_i64 } else { 0_i64 })
    .bind(if enabled { 1_i64 } else { 0_i64 })
    .bind(now_ms())
    .bind(plugin_id.trim())
    .execute(pool)
    .await
    .map_err(|error| format!("Could not update plugin trust state: {error}"))?;
    if updated.rows_affected() != 1 {
        return Err("Plugin manifest was not found.".to_string());
    }
    Ok(())
}

#[tauri::command]
pub async fn remove_plugin_manifest(
    database: State<'_, DatabaseState>,
    plugin_id: String,
) -> Result<(), String> {
    if plugin_id.trim().is_empty() {
        return Err("Plugin ID is required.".to_string());
    }
    let pool = database.pool().await?;
    sqlx::query("DELETE FROM plugin_manifests WHERE id = ?")
        .bind(plugin_id.trim())
        .execute(pool)
        .await
        .map_err(|error| format!("Could not remove plugin manifest: {error}"))?;
    Ok(())
}

async fn verify_plugin_hash_pool(
    pool: &sqlx::SqlitePool,
    plugin_id: &str,
    observed_hash: &str,
) -> Result<bool, String> {
    let observed = observed_hash.trim().to_ascii_lowercase();
    if observed.len() != 64 || !observed.chars().all(|ch| ch.is_ascii_hexdigit()) {
        return Err("Observed hash must be a 64-character SHA-256 hex digest.".to_string());
    }
    let stored_hash: Option<String> =
        sqlx::query_scalar("SELECT content_hash FROM plugin_manifests WHERE id = ?")
            .bind(plugin_id.trim())
            .fetch_optional(pool)
            .await
            .map_err(|error| format!("Could not load plugin manifest hash: {error}"))?;
    let Some(stored_hash) = stored_hash else {
        return Err("Plugin manifest was not found.".to_string());
    };
    let now = now_ms();
    if stored_hash.to_ascii_lowercase() != observed {
        // Fail closed: hash mismatch immediately revokes trust and disables plugin.
        sqlx::query(
            "UPDATE plugin_manifests SET trusted = 0, enabled = 0, updated_at = ? WHERE id = ?",
        )
        .bind(now)
        .bind(plugin_id.trim())
        .execute(pool)
        .await
        .map_err(|error| format!("Could not revoke mismatched plugin: {error}"))?;
        return Err("SHA-256 hash mismatch detected! Plugin trust has been revoked and the plugin was disabled.".to_string());
    }
    sqlx::query(
        "UPDATE plugin_manifests SET last_verified_hash = ?, last_verified_at = ?, updated_at = ? WHERE id = ?",
    )
    .bind(&observed)
    .bind(now)
    .bind(now)
    .bind(plugin_id.trim())
    .execute(pool)
    .await
    .map_err(|error| format!("Could not record plugin hash verification: {error}"))?;
    Ok(true)
}

#[tauri::command]
pub async fn verify_plugin_manifest_hash(
    database: State<'_, DatabaseState>,
    plugin_id: String,
    observed_hash: String,
) -> Result<bool, String> {
    let pool = database.pool().await?;
    verify_plugin_hash_pool(pool, &plugin_id, &observed_hash).await
}

async fn update_plugin_capabilities_pool(
    pool: &sqlx::SqlitePool,
    plugin_id: &str,
    capabilities: &[String],
) -> Result<(), String> {
    let mut caps = Vec::new();
    for cap in capabilities {
        let cap = cap.trim();
        if !ALLOWED_PLUGIN_CAPABILITIES.contains(&cap) {
            return Err(format!("Unsupported plugin capability '{cap}'."));
        }
        if !caps.contains(&cap.to_string()) {
            caps.push(cap.to_string());
        }
    }
    let existing_json: Option<String> =
        sqlx::query_scalar("SELECT capabilities_json FROM plugin_manifests WHERE id = ?")
            .bind(plugin_id.trim())
            .fetch_optional(pool)
            .await
            .map_err(|error| format!("Could not load existing plugin capabilities: {error}"))?;
    let Some(existing_json) = existing_json else {
        return Err("Plugin manifest was not found.".to_string());
    };
    let existing: Vec<String> = serde_json::from_str(&existing_json).unwrap_or_default();
    let escalated = caps.iter().any(|cap| !existing.contains(cap));
    let new_json = serde_json::to_string(&caps)
        .map_err(|error| format!("Could not serialize plugin capabilities: {error}"))?;
    let now = now_ms();
    if escalated {
        // Capability escalation always revokes trust and requires fresh review.
        sqlx::query(
            "UPDATE plugin_manifests SET capabilities_json = ?, trusted = 0, enabled = 0, updated_at = ? WHERE id = ?",
        )
        .bind(&new_json)
        .bind(now)
        .bind(plugin_id.trim())
        .execute(pool)
        .await
        .map_err(|error| format!("Could not update plugin capabilities: {error}"))?;
    } else {
        sqlx::query(
            "UPDATE plugin_manifests SET capabilities_json = ?, updated_at = ? WHERE id = ?",
        )
        .bind(&new_json)
        .bind(now)
        .bind(plugin_id.trim())
        .execute(pool)
        .await
        .map_err(|error| format!("Could not update plugin capabilities: {error}"))?;
    }
    Ok(())
}

#[tauri::command]
pub async fn update_plugin_capabilities(
    database: State<'_, DatabaseState>,
    plugin_id: String,
    capabilities: Vec<String>,
) -> Result<(), String> {
    let pool = database.pool().await?;
    update_plugin_capabilities_pool(pool, &plugin_id, &capabilities).await
}

/// Fail-closed runtime capability check for any future plugin consumer.
/// Xyloraq intentionally does not execute arbitrary native plugin code.
#[allow(dead_code)]
pub(crate) async fn require_plugin_capability(
    pool: &sqlx::SqlitePool,
    plugin_id: &str,
    capability: &str,
    observed_hash: &str,
) -> Result<(), String> {
    if !ALLOWED_PLUGIN_CAPABILITIES.contains(&capability.trim()) {
        return Err(format!("Unsupported plugin capability '{capability}'."));
    }
    let row: Option<(String, String, i64, i64)> = sqlx::query_as(
        "SELECT content_hash, capabilities_json, trusted, enabled FROM plugin_manifests WHERE id = ?",
    )
    .bind(plugin_id.trim())
    .fetch_optional(pool)
    .await
    .map_err(|error| format!("Could not check plugin capability: {error}"))?;
    let Some((stored_hash, caps_json, trusted, enabled)) = row else {
        return Err("Plugin manifest was not found.".to_string());
    };
    if trusted != 1 || enabled != 1 {
        return Err("Plugin must be explicitly trusted and enabled.".to_string());
    }
    if stored_hash.to_ascii_lowercase() != observed_hash.trim().to_ascii_lowercase() {
        let _ = verify_plugin_hash_pool(pool, plugin_id, observed_hash).await;
        return Err("Plugin hash mismatch; trust was revoked.".to_string());
    }
    let caps: Vec<String> = serde_json::from_str(&caps_json).unwrap_or_default();
    if !caps.iter().any(|c| c == capability.trim()) {
        return Err(format!(
            "Plugin does not hold explicit capability '{capability}'."
        ));
    }
    Ok(())
}

#[derive(Debug, Clone, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct PluginExecutionRecord {
    pub id: String,
    pub plugin_id: String,
    pub action_kind: String,
    pub target_ref: String,
    pub status: String,
    pub result_json: Option<String>,
    pub error_message: Option<String>,
    pub executed_at: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecutePluginActionInput {
    pub plugin_id: String,
    pub observed_hash: String,
    pub action_kind: String,
    pub target_ref: String,
}

fn required_capability_for_action(action_kind: &str) -> Result<&'static str, String> {
    match action_kind {
        "read_workspace_file" => Ok("workspace_read"),
        "fetch_browser_snapshot" => Ok("browser_read"),
        "list_skill_assets" => Ok("skill_bundle"),
        _ => Err(format!(
            "Unsupported declarative plugin action '{action_kind}'. Arbitrary native code execution is disabled."
        )),
    }
}

async fn record_plugin_execution(
    pool: &sqlx::SqlitePool,
    plugin_id: &str,
    action_kind: &str,
    target_ref: &str,
    status: &str,
    result_json: Option<&str>,
    error_message: Option<&str>,
) -> Result<PluginExecutionRecord, String> {
    let id = Uuid::new_v4().to_string();
    let now = now_ms();
    let bounded_target: String = target_ref.chars().take(2048).collect();
    let bounded_err = error_message.map(|e| e.chars().take(1000).collect::<String>());
    sqlx::query(
        "INSERT INTO plugin_executions (id, plugin_id, action_kind, target_ref, status, result_json, error_message, executed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&id)
    .bind(plugin_id.trim())
    .bind(action_kind)
    .bind(&bounded_target)
    .bind(status)
    .bind(result_json)
    .bind(&bounded_err)
    .bind(now)
    .execute(pool)
    .await
    .map_err(|error| format!("Could not record plugin execution journal: {error}"))?;
    Ok(PluginExecutionRecord {
        id,
        plugin_id: plugin_id.trim().to_string(),
        action_kind: action_kind.to_string(),
        target_ref: bounded_target,
        status: status.to_string(),
        result_json: result_json.map(ToOwned::to_owned),
        error_message: bounded_err,
        executed_at: now,
    })
}

async fn execute_plugin_declarative_action_pool(
    pool: &sqlx::SqlitePool,
    input: ExecutePluginActionInput,
) -> Result<PluginExecutionRecord, String> {
    let action_kind = input.action_kind.trim();
    let target_ref = input.target_ref.trim();
    let required_cap = required_capability_for_action(action_kind)?;
    if let Err(reason) =
        require_plugin_capability(pool, &input.plugin_id, required_cap, &input.observed_hash).await
    {
        let _ = record_plugin_execution(
            pool,
            &input.plugin_id,
            action_kind,
            target_ref,
            "denied",
            None,
            Some(&reason),
        )
        .await;
        return Err(reason);
    }

    let action_result: Result<String, String> = match action_kind {
        "list_skill_assets" => {
            let rows = sqlx::query_as::<_, SkillAssetRecord>(
                "SELECT id, skill_id, relative_path, asset_kind, size_bytes, content_hash, provenance, discovered_at
                 FROM skill_assets WHERE skill_id = ? ORDER BY relative_path ASC LIMIT 32",
            )
            .bind(target_ref)
            .fetch_all(pool)
            .await
            .map_err(|error| format!("Could not read Skill assets: {error}"))?;
            serde_json::to_string(&rows)
                .map_err(|error| format!("Could not serialize Skill assets: {error}"))
        }
        "read_workspace_file" => {
            let Some((project_id, rel_path)) = target_ref.split_once(':') else {
                return Err(
                    "read_workspace_file target must use format '<project_id>:<relative_path>'."
                        .to_string(),
                );
            };
            let perm: Option<(String, i64)> = sqlx::query_as(
                "SELECT p.root_path, COALESCE(pp.read_access, 0)
                 FROM projects p
                 LEFT JOIN project_permissions pp ON pp.project_id = p.id
                 WHERE p.id = ?",
            )
            .bind(project_id.trim())
            .fetch_optional(pool)
            .await
            .map_err(|error| format!("Could not verify project read permission: {error}"))?;
            let Some((root_path, read_access)) = perm else {
                let err = "Target project was not found.".to_string();
                let _ = record_plugin_execution(
                    pool,
                    &input.plugin_id,
                    action_kind,
                    target_ref,
                    "denied",
                    None,
                    Some(&err),
                )
                .await;
                return Err(err);
            };
            if read_access != 1 {
                let err =
                    "Project read permission is not enabled; declarative plugin action denied."
                        .to_string();
                let _ = record_plugin_execution(
                    pool,
                    &input.plugin_id,
                    action_kind,
                    target_ref,
                    "denied",
                    None,
                    Some(&err),
                )
                .await;
                return Err(err);
            }
            let rel = Path::new(rel_path.trim());
            if rel.is_absolute() || rel.components().any(|c| !matches!(c, Component::Normal(_))) {
                let err = "Path traversal or absolute paths are blocked.".to_string();
                let _ = record_plugin_execution(
                    pool,
                    &input.plugin_id,
                    action_kind,
                    target_ref,
                    "denied",
                    None,
                    Some(&err),
                )
                .await;
                return Err(err);
            }
            let base = Path::new(&root_path)
                .canonicalize()
                .map_err(|error| format!("Could not resolve project root: {error}"))?;
            let target = base.join(rel);
            let meta = fs::symlink_metadata(&target)
                .map_err(|error| format!("Could not inspect target file: {error}"))?;
            if meta.file_type().is_symlink() || !meta.is_file() || meta.len() > MAX_ASSET_FILE_BYTES
            {
                return Err(
                    "Target must be a regular non-symlink file no larger than 64 KiB.".to_string(),
                );
            }
            let canonical_target = target
                .canonicalize()
                .map_err(|error| format!("Could not resolve target file: {error}"))?;
            if !canonical_target.starts_with(&base) {
                return Err("Target resolves outside the project root.".to_string());
            }
            let mut bytes = Vec::new();
            fs::File::open(&canonical_target)
                .map_err(|error| format!("Could not open target file: {error}"))?
                .take(MAX_ASSET_FILE_BYTES + 1)
                .read_to_end(&mut bytes)
                .map_err(|error| format!("Could not read target file: {error}"))?;
            let hash = sha256_hex(&bytes);
            let content = String::from_utf8_lossy(&bytes).into_owned();
            serde_json::to_string(&serde_json::json!({
                "relativePath": rel_path.trim(),
                "sizeBytes": bytes.len(),
                "sha256": hash,
                "content": content,
                "untrustedData": true,
            }))
            .map_err(|error| format!("Could not encode file result: {error}"))
        }
        "fetch_browser_snapshot" => {
            let (url, origin) = crate::browser::validate_remote_url(target_ref, false)?;
            let client = crate::browser::build_pinned_http_client(
                &url,
                false,
                std::time::Duration::from_secs(10),
                "Xyloraq-DeclarativePlugin/1.0",
            )
            .await?;
            let resp = client
                .get(url.clone())
                .send()
                .await
                .map_err(|error| format!("Plugin HTTP snapshot failed: {error}"))?;
            if resp.status().is_redirection() {
                return Err("Plugin HTTP snapshot refused redirect.".to_string());
            }
            let status_code = resp.status().as_u16();
            let bytes =
                crate::browser::read_body_bounded(resp, 128 * 1024, "Plugin snapshot").await?;
            let excerpt: String = String::from_utf8_lossy(&bytes).chars().take(4000).collect();
            serde_json::to_string(&serde_json::json!({
                "url": url.as_str(),
                "origin": origin,
                "statusCode": status_code,
                "bytes": bytes.len(),
                "sha256": sha256_hex(&bytes),
                "excerpt": excerpt,
                "untrustedData": true,
            }))
            .map_err(|error| format!("Could not encode snapshot result: {error}"))
        }
        _ => Err("Unsupported declarative plugin action.".to_string()),
    };

    match action_result {
        Ok(json) => {
            record_plugin_execution(
                pool,
                &input.plugin_id,
                action_kind,
                target_ref,
                "succeeded",
                Some(&json),
                None,
            )
            .await
        }
        Err(error) => {
            let _ = record_plugin_execution(
                pool,
                &input.plugin_id,
                action_kind,
                target_ref,
                "failed",
                None,
                Some(&error),
            )
            .await;
            Err(error)
        }
    }
}

#[tauri::command]
pub async fn execute_plugin_declarative_action(
    database: State<'_, DatabaseState>,
    input: ExecutePluginActionInput,
) -> Result<PluginExecutionRecord, String> {
    let pool = database.pool().await?;
    execute_plugin_declarative_action_pool(pool, input).await
}

#[tauri::command]
pub async fn list_plugin_executions(
    database: State<'_, DatabaseState>,
    plugin_id: String,
) -> Result<Vec<PluginExecutionRecord>, String> {
    let pool = database.pool().await?;
    sqlx::query_as::<_, PluginExecutionRecord>(
        "SELECT id, plugin_id, action_kind, target_ref, status, result_json, error_message, executed_at
         FROM plugin_executions WHERE plugin_id = ? ORDER BY executed_at DESC LIMIT 30",
    )
    .bind(plugin_id.trim())
    .fetch_all(pool)
    .await
    .map_err(|error| format!("Could not list plugin executions: {error}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_flat_asset_names_and_rejects_windows_device_names() {
        assert!(is_safe_flat_asset_name("diagram.png"));
        assert!(is_safe_flat_asset_name("README.md"));
        assert!(!is_safe_flat_asset_name("../secret.txt"));
        assert!(!is_safe_flat_asset_name("sub/icon.svg"));
        assert!(!is_safe_flat_asset_name("run.ps1"));
        assert!(!is_safe_flat_asset_name("CON.txt"));
        assert!(!is_safe_flat_asset_name("nul.md"));
        assert!(!is_safe_flat_asset_name("COM1.json"));
    }

    #[tokio::test]
    async fn hash_mismatch_and_capability_escalation_revoke_trust() {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        sqlx::migrate!("./migrations").run(&pool).await.unwrap();
        let good_hash = "a".repeat(64);
        let bad_hash = "b".repeat(64);
        let now = now_ms();
        sqlx::query(
            "INSERT INTO plugin_manifests (id, name, version, source_kind, source_origin, content_hash, capabilities_json, trusted, enabled, installed_at, updated_at)
             VALUES ('p1', 'demo', '1.0.0', 'local_manifest', 'local', ?, '[\"workspace_read\"]', 1, 1, ?, ?)",
        )
        .bind(&good_hash)
        .bind(now)
        .bind(now)
        .execute(&pool)
        .await
        .unwrap();

        // Matching hash succeeds and keeps trust.
        assert!(verify_plugin_hash_pool(&pool, "p1", &good_hash)
            .await
            .unwrap());
        // Mismatched hash fails closed and revokes trust/enabled.
        assert!(verify_plugin_hash_pool(&pool, "p1", &bad_hash)
            .await
            .is_err());
        let (trusted, enabled): (i64, i64) =
            sqlx::query_as("SELECT trusted, enabled FROM plugin_manifests WHERE id = 'p1'")
                .fetch_one(&pool)
                .await
                .unwrap();
        assert_eq!((trusted, enabled), (0, 0));

        // Re-trust, then escalate capability -> trust must reset to 0!
        sqlx::query("UPDATE plugin_manifests SET trusted = 1, enabled = 1 WHERE id = 'p1'")
            .execute(&pool)
            .await
            .unwrap();
        update_plugin_capabilities_pool(
            &pool,
            "p1",
            &["workspace_read".to_string(), "mcp_tools".to_string()],
        )
        .await
        .unwrap();
        let (trusted_after, enabled_after): (i64, i64) =
            sqlx::query_as("SELECT trusted, enabled FROM plugin_manifests WHERE id = 'p1'")
                .fetch_one(&pool)
                .await
                .unwrap();
        assert_eq!((trusted_after, enabled_after), (0, 0));

        // Unsupported capability rejected.
        assert!(
            update_plugin_capabilities_pool(&pool, "p1", &["host_shell".to_string()])
                .await
                .is_err()
        );

        // Runtime capability gate rejects untrusted, missing capability, and hash mismatch.
        assert!(
            require_plugin_capability(&pool, "p1", "workspace_read", &good_hash)
                .await
                .is_err()
        );
        sqlx::query("UPDATE plugin_manifests SET trusted = 1, enabled = 1 WHERE id = 'p1'")
            .execute(&pool)
            .await
            .unwrap();
        assert!(
            require_plugin_capability(&pool, "p1", "workspace_read", &good_hash)
                .await
                .is_ok()
        );
        assert!(
            require_plugin_capability(&pool, "p1", "browser_read", &good_hash)
                .await
                .is_err()
        );
        assert!(
            require_plugin_capability(&pool, "p1", "workspace_read", &bad_hash)
                .await
                .is_err()
        );
    }

    #[tokio::test]
    async fn declarative_plugin_runtime_enforces_capabilities_and_audits() {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        sqlx::migrate!("./migrations").run(&pool).await.unwrap();
        let good_hash = "c".repeat(64);
        let now = now_ms();
        sqlx::query(
            "INSERT INTO plugin_manifests (id, name, version, source_kind, source_origin, content_hash, capabilities_json, trusted, enabled, installed_at, updated_at)
             VALUES ('p-run', 'assets-reader', '1.0.0', 'local_manifest', 'local', ?, '[\"skill_bundle\"]', 1, 1, ?, ?)",
        )
        .bind(&good_hash)
        .bind(now)
        .bind(now)
        .execute(&pool)
        .await
        .unwrap();

        // Missing capability -> denied & audited.
        let denied = execute_plugin_declarative_action_pool(
            &pool,
            ExecutePluginActionInput {
                plugin_id: "p-run".into(),
                observed_hash: good_hash.clone(),
                action_kind: "fetch_browser_snapshot".into(),
                target_ref: "https://example.com".into(),
            },
        )
        .await;
        assert!(denied.is_err());

        // Allowed declarative action -> succeeded & audited.
        let ok = execute_plugin_declarative_action_pool(
            &pool,
            ExecutePluginActionInput {
                plugin_id: "p-run".into(),
                observed_hash: good_hash.clone(),
                action_kind: "list_skill_assets".into(),
                target_ref: "skill-missing".into(),
            },
        )
        .await
        .unwrap();
        assert_eq!(ok.status, "succeeded");
        let count: i64 =
            sqlx::query_scalar("SELECT COUNT(*) FROM plugin_executions WHERE plugin_id = 'p-run'")
                .fetch_one(&pool)
                .await
                .unwrap();
        assert_eq!(count, 2);
    }
}
