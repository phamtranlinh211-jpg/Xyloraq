use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    path::{Path, PathBuf},
    process::Command,
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::FromRow;
use tauri::State;
use uuid::Uuid;
#[cfg(windows)]
use windows_sys::Win32::UI::Shell::ShellExecuteW;
#[cfg(windows)]
use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

use crate::{diagnostics::DiagnosticsLogState, storage::DatabaseState};

const MAX_TITLE_CHARS: usize = 200;
const MAX_PROJECT_NAME_CHARS: usize = 120;
const MAX_INSTRUCTIONS_CHARS: usize = 20_000;
const MAX_CHECKPOINT_BYTES: usize = 1_048_576;
const MAX_IMPORT_FILES: usize = 50;
const MAX_ATTACHMENT_PREVIEW_BYTES: u64 = 128 * 1024;

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
        .min(i64::MAX as u128) as i64
}

fn db_error(error: sqlx::Error) -> String {
    format!("Local database operation failed: {error}")
}

fn create_backup_temp_dir(parent: &Path) -> Result<PathBuf, String> {
    for _ in 0..8 {
        let directory = parent.join(format!(".xyloraq-backup-{}", Uuid::new_v4()));
        match fs::create_dir(&directory) {
            Ok(()) => return Ok(directory),
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(error) => {
                return Err(format!(
                    "Could not create a temporary backup folder: {error}"
                ));
            }
        }
    }
    Err("Could not allocate a unique temporary backup folder.".to_string())
}

fn publish_backup_without_overwrite(source: &Path, destination: &Path) -> Result<(), String> {
    match fs::hard_link(source, destination) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => Err(
            "The backup destination was created by another process. Xyloraq left it unchanged; choose a different file name.".to_string(),
        ),
        Err(_) => {
            let mut input = File::open(source)
                .map_err(|error| format!("Could not reopen the verified temporary backup: {error}"))?;
            let mut output = OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(destination)
                .map_err(|error| {
                    if error.kind() == std::io::ErrorKind::AlreadyExists {
                        "The backup destination was created by another process. Xyloraq left it unchanged; choose a different file name.".to_string()
                    } else {
                        format!("Could not create the backup destination without overwriting an existing file: {error}")
                    }
                })?;

            if let Err(error) = std::io::copy(&mut input, &mut output) {
                drop(output);
                return Err(format!(
                    "Could not finish publishing the backup. The destination may contain an incomplete file; do not restore from it until verified. Path: {}. Details: {error}",
                    destination.display()
                ));
            }
            if let Err(error) = output.flush().and_then(|_| output.sync_all()) {
                drop(output);
                return Err(format!(
                    "Could not flush the published backup. Do not restore from it until verified. Path: {}. Details: {error}",
                    destination.display()
                ));
            }
            Ok(())
        }
    }
}

fn validate_id(value: &str, label: &str) -> Result<(), String> {
    let valid = !value.is_empty()
        && value.len() <= 80
        && value
            .chars()
            .all(|character| character.is_ascii_alphanumeric() || matches!(character, '-' | '_'));
    if valid {
        Ok(())
    } else {
        Err(format!("Invalid {label}."))
    }
}

fn validate_text(value: &str, label: &str, max_chars: usize) -> Result<String, String> {
    let value = value.trim();
    if value.is_empty() {
        return Err(format!("{label} cannot be empty."));
    }
    if value.chars().count() > max_chars {
        return Err(format!(
            "{label} is longer than the supported limit ({max_chars} characters)."
        ));
    }
    Ok(value.to_string())
}

fn validate_instructions(value: &str) -> Result<String, String> {
    let value = value.trim();
    if value.chars().count() > MAX_INSTRUCTIONS_CHARS {
        return Err(format!(
            "Project instructions exceed the {MAX_INSTRUCTIONS_CHARS} character limit."
        ));
    }
    Ok(value.to_string())
}

#[derive(Debug, Clone, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct ProjectRecord {
    pub id: String,
    pub name: String,
    pub root_path: String,
    pub instructions: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub last_opened_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct ConversationSummary {
    pub id: String,
    pub project_id: Option<String>,
    pub title: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub pinned_at: Option<i64>,
    pub archived_at: Option<i64>,
    pub locked_at: Option<i64>,
    pub message_count: i64,
    pub preview: Option<String>,
}

#[derive(Debug, Clone, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct MessageRecord {
    pub id: String,
    pub conversation_id: String,
    pub role: String,
    pub content: String,
    pub status: String,
    pub model: Option<String>,
    pub error_message: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConversationData {
    pub conversation: ConversationSummary,
    pub messages: Vec<MessageRecord>,
}

#[derive(Debug, Clone, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct AttachmentRecord {
    pub id: String,
    pub project_id: Option<String>,
    pub conversation_id: Option<String>,
    pub display_name: String,
    pub file_path: String,
    pub extension: Option<String>,
    pub size_bytes: i64,
    pub mime_type: Option<String>,
    pub added_at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AttachmentPreview {
    pub attachment_id: String,
    pub display_name: String,
    pub extension: String,
    pub size_bytes: u64,
    pub content: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceFolder {
    pub path: String,
    pub folder_name: String,
}

#[derive(Debug, Clone, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceScope {
    pub id: String,
    pub project_id: String,
    pub canonical_path: String,
    pub display_name: String,
    pub read_access: bool,
    pub write_access: bool,
    pub created_at: i64,
    pub updated_at: i64,
    pub revoked_at: Option<i64>,
}

#[tauri::command]
pub async fn list_workspace_scopes(
    db: State<'_, DatabaseState>,
    project_id: String,
) -> Result<Vec<WorkspaceScope>, String> {
    if project_id.is_empty() || project_id.len() > 80 {
        return Err("Invalid project ID.".to_string());
    }
    sqlx::query_as::<_, WorkspaceScope>(
        "SELECT id, project_id, canonical_path, display_name, read_access, write_access, created_at, updated_at, revoked_at FROM workspace_scopes WHERE project_id = ? ORDER BY revoked_at IS NULL DESC, updated_at DESC LIMIT 100",
    )
    .bind(project_id)
    .fetch_all(db.pool().await?)
    .await
    .map_err(db_error)
}

#[tauri::command]
pub async fn choose_and_grant_workspace_scope(
    db: State<'_, DatabaseState>,
    project_id: String,
    read_access: bool,
    write_access: bool,
) -> Result<Option<WorkspaceScope>, String> {
    if project_id.is_empty() || project_id.len() > 80 {
        return Err("Invalid project ID.".to_string());
    }
    let pool = db.pool().await?;
    let exists: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM projects WHERE id = ?")
        .bind(&project_id)
        .fetch_one(pool)
        .await
        .map_err(db_error)?;
    if exists != 1 {
        return Err("Project not found.".to_string());
    }

    let selected = tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_title("Grant Xyloraq Agent access to a folder")
            .pick_folder()
    })
    .await
    .map_err(|error| format!("Folder picker failed: {error}"))?;
    let Some(selected) = selected else {
        return Ok(None);
    };
    let canonical = selected
        .canonicalize()
        .map_err(|error| format!("Could not resolve the selected folder: {error}"))?;
    if !canonical.is_dir() {
        return Err("The selected workspace scope is not a directory.".to_string());
    }
    let canonical_path = canonical
        .to_str()
        .ok_or_else(|| "The selected folder path is not valid Unicode.".to_string())?
        .to_string();
    if canonical_path.len() > 32_768 {
        return Err("The selected folder path exceeds the supported length.".to_string());
    }
    let display_name = canonical
        .file_name()
        .and_then(|name| name.to_str())
        .filter(|name| !name.trim().is_empty())
        .unwrap_or("Selected folder")
        .chars()
        .take(260)
        .collect::<String>();
    let read_access = read_access || write_access;
    let write_access = write_access;
    let now = now_ms();
    let id = Uuid::new_v4().to_string();
    let grant_update = sqlx::query(
        "INSERT INTO workspace_scopes (id, project_id, canonical_path, display_name, read_access, write_access, created_at, updated_at, revoked_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL) ON CONFLICT(project_id, canonical_path) WHERE revoked_at IS NULL DO UPDATE SET read_access = excluded.read_access, write_access = excluded.write_access, updated_at = excluded.updated_at WHERE NOT EXISTS (SELECT 1 FROM agent_tasks t JOIN tool_executions e ON e.task_id = t.id WHERE t.workspace_scope_id = workspace_scopes.id AND e.status IN ('proposed', 'awaiting_approval', 'approved', 'running', 'unknown'))",
    )
    .bind(&id)
    .bind(&project_id)
    .bind(&canonical_path)
    .bind(&display_name)
    .bind(read_access)
    .bind(write_access)
    .bind(now)
    .bind(now)
    .execute(pool)
    .await
    .map_err(db_error)?;
    if grant_update.rows_affected() != 1 {
        return Err("This folder scope is in use by a pending or uncertain Agent action. Resolve that action before changing its permissions.".to_string());
    }

    let scope = sqlx::query_as::<_, WorkspaceScope>(
        "SELECT id, project_id, canonical_path, display_name, read_access, write_access, created_at, updated_at, revoked_at FROM workspace_scopes WHERE project_id = ? AND canonical_path = ? AND revoked_at IS NULL",
    )
    .bind(&project_id)
    .bind(&canonical_path)
    .fetch_one(pool)
    .await
    .map_err(db_error)?;
    Ok(Some(scope))
}

#[tauri::command]
pub async fn get_agent_task_workspace_scope(
    db: State<'_, DatabaseState>,
    task_id: String,
) -> Result<Option<WorkspaceScope>, String> {
    if task_id.is_empty() || task_id.len() > 80 {
        return Err("Invalid Agent task ID.".into());
    }
    sqlx::query_as::<_, WorkspaceScope>(
        "SELECT ws.id, ws.project_id, ws.canonical_path, ws.display_name, ws.read_access, ws.write_access, ws.created_at, ws.updated_at, ws.revoked_at FROM workspace_scopes ws JOIN agent_tasks t ON t.workspace_scope_id = ws.id WHERE t.id = ? AND ws.revoked_at IS NULL"
    ).bind(task_id).fetch_optional(db.pool().await?).await.map_err(db_error)
}

#[tauri::command]
pub async fn bind_agent_task_to_git_worktree(
    db: State<'_, DatabaseState>,
    task_id: String,
    worktree_path: String,
) -> Result<WorkspaceScope, String> {
    if task_id.is_empty() || task_id.len() > 80 {
        return Err("Invalid Agent task ID.".into());
    }
    if worktree_path.is_empty() || worktree_path.len() > 32_768 {
        return Err("Invalid task worktree path.".into());
    }
    let canonical = PathBuf::from(&worktree_path)
        .canonicalize()
        .map_err(|error| format!("Could not resolve task worktree: {error}"))?;
    if !canonical.is_dir()
        || canonical.file_name().and_then(|name| name.to_str()) != Some(task_id.as_str())
        || canonical
            .parent()
            .and_then(Path::parent)
            .and_then(Path::file_name)
            .and_then(|name| name.to_str())
            != Some(".xyloraq-worktrees")
    {
        return Err("Only the managed task-owned Git worktree can be bound to this Agent.".into());
    }
    let top = Command::new("git")
        .arg("-C")
        .arg(&canonical)
        .args(["rev-parse", "--show-toplevel"])
        .output()
        .map_err(|error| format!("Could not inspect task worktree: {error}"))?;
    if !top.status.success()
        || PathBuf::from(String::from_utf8_lossy(&top.stdout).trim())
            .canonicalize()
            .ok()
            .as_deref()
            != Some(canonical.as_path())
    {
        return Err("The selected directory is not the root of a Git worktree.".into());
    }
    let branch_output = Command::new("git")
        .arg("-C")
        .arg(&canonical)
        .args(["branch", "--show-current"])
        .output()
        .map_err(|error| format!("Could not inspect task branch: {error}"))?;
    if !branch_output.status.success() {
        return Err("Could not verify the task worktree branch.".into());
    }
    let branch = String::from_utf8_lossy(&branch_output.stdout)
        .trim()
        .to_string();
    let expected_branch = format!("xyloraq/task-{task_id}");
    if branch != expected_branch {
        return Err("The Git worktree branch does not belong to this Agent task.".into());
    }
    let canonical_path = canonical
        .to_str()
        .ok_or_else(|| "Task worktree path is not valid Unicode.".to_string())?
        .to_string();
    let display_name = format!("Agent task {task_id}");
    let pool = db.pool().await?;
    let project_id: String = sqlx::query_scalar("SELECT project_id FROM agent_tasks WHERE id = ?")
        .bind(&task_id)
        .fetch_optional(pool)
        .await
        .map_err(db_error)?
        .ok_or_else(|| "Agent task does not exist.".to_string())?;
    let project_root: String = sqlx::query_scalar("SELECT root_path FROM projects WHERE id = ?")
        .bind(&project_id)
        .fetch_one(pool)
        .await
        .map_err(db_error)?;
    let project_root = PathBuf::from(project_root)
        .canonicalize()
        .map_err(|error| format!("Could not resolve the Agent project's Git root: {error}"))?;
    let common_dir = |path: &Path| -> Result<PathBuf, String> {
        let output = Command::new("git")
            .arg("-C")
            .arg(path)
            .args(["rev-parse", "--git-common-dir"])
            .output()
            .map_err(|error| format!("Could not inspect Git metadata: {error}"))?;
        if !output.status.success() {
            return Err(
                "The project and task worktree must belong to the same Git repository.".into(),
            );
        }
        let raw = PathBuf::from(String::from_utf8_lossy(&output.stdout).trim());
        let resolved = if raw.is_absolute() {
            raw
        } else {
            path.join(raw)
        };
        resolved
            .canonicalize()
            .map_err(|error| format!("Could not resolve Git common directory: {error}"))
    };
    let project_common = common_dir(&project_root)?;
    let worktree_common = common_dir(&canonical)?;
    if project_common != worktree_common {
        return Err(
            "The task worktree belongs to a different Git repository than the selected project."
                .into(),
        );
    }
    let digest = Sha256::digest(worktree_common.to_string_lossy().as_bytes());
    let expected_root_name = format!("{:x}", digest);
    if canonical
        .parent()
        .and_then(Path::file_name)
        .and_then(|name| name.to_str())
        != Some(expected_root_name.as_str())
    {
        return Err(
            "The task worktree path does not match Xyloraq's managed repository root.".into(),
        );
    }
    let task_status: String = sqlx::query_scalar("SELECT status FROM agent_tasks WHERE id = ?")
        .bind(&task_id)
        .fetch_one(pool)
        .await
        .map_err(db_error)?;
    if !matches!(
        task_status.as_str(),
        "queued" | "planning" | "ready" | "paused" | "interrupted"
    ) {
        return Err(
            "Bind the task worktree before execution begins or while the task is safely paused."
                .into(),
        );
    }
    let existing_actions: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM tool_executions WHERE task_id = ?")
            .bind(&task_id)
            .fetch_one(pool)
            .await
            .map_err(db_error)?;
    if existing_actions > 0 {
        return Err("This Agent task already has tool history. Its workspace cannot be switched safely after actions have begun.".into());
    }
    let now = now_ms();
    let id = Uuid::new_v4().to_string();
    let mut transaction = pool.begin().await.map_err(db_error)?;
    let inserted = sqlx::query(
        "INSERT INTO workspace_scopes (id, project_id, canonical_path, display_name, read_access, write_access, created_at, updated_at, revoked_at) VALUES (?, ?, ?, ?, 1, 1, ?, ?, NULL) ON CONFLICT(project_id, canonical_path) WHERE revoked_at IS NULL DO UPDATE SET display_name = excluded.display_name, read_access = 1, write_access = 1, updated_at = excluded.updated_at WHERE NOT EXISTS (SELECT 1 FROM agent_tasks t JOIN tool_executions e ON e.task_id = t.id WHERE t.workspace_scope_id = workspace_scopes.id AND e.status IN ('proposed', 'awaiting_approval', 'approved', 'running', 'unknown'))"
    ).bind(&id).bind(&project_id).bind(&canonical_path).bind(&display_name).bind(now).bind(now)
        .execute(&mut *transaction).await.map_err(db_error)?;
    if inserted.rows_affected() != 1 {
        transaction.rollback().await.map_err(db_error)?;
        return Err(
            "This worktree scope is already in use by a pending or uncertain Agent action.".into(),
        );
    }
    let scope = sqlx::query_as::<_, WorkspaceScope>(
        "SELECT id, project_id, canonical_path, display_name, read_access, write_access, created_at, updated_at, revoked_at FROM workspace_scopes WHERE project_id = ? AND canonical_path = ? AND revoked_at IS NULL"
    ).bind(&project_id).bind(&canonical_path).fetch_one(&mut *transaction).await.map_err(db_error)?;
    let updated = sqlx::query(
        "UPDATE agent_tasks SET workspace_scope_id = ?, updated_at = ? WHERE id = ? AND project_id = ? AND status IN ('queued', 'planning', 'ready', 'paused', 'interrupted') AND NOT EXISTS (SELECT 1 FROM tool_executions WHERE task_id = ?)"
    ).bind(&scope.id).bind(now).bind(&task_id).bind(&project_id).bind(&task_id)
        .execute(&mut *transaction).await.map_err(db_error)?;
    if updated.rows_affected() != 1 {
        transaction.rollback().await.map_err(db_error)?;
        return Err(
            "Agent task changed while binding its worktree; no workspace change was committed."
                .into(),
        );
    }
    transaction.commit().await.map_err(db_error)?;
    Ok(scope)
}

#[tauri::command]
pub async fn release_agent_task_workspace_scope(
    db: State<'_, DatabaseState>,
    task_id: String,
    expected_path: String,
) -> Result<(), String> {
    if task_id.is_empty()
        || task_id.len() > 80
        || expected_path.is_empty()
        || expected_path.len() > 32_768
    {
        return Err("Invalid Agent task workspace release request.".into());
    }
    let pool = db.pool().await?;
    let now = now_ms();
    let mut transaction = pool.begin().await.map_err(db_error)?;
    let scope: Option<(String, String)> = sqlx::query_as(
        "SELECT ws.id, ws.canonical_path FROM agent_tasks t JOIN workspace_scopes ws ON ws.id = t.workspace_scope_id WHERE t.id = ? AND ws.display_name = ? AND ws.revoked_at IS NULL"
    )
    .bind(&task_id)
    .bind(format!("Agent task {task_id}"))
    .fetch_optional(&mut *transaction)
    .await
    .map_err(db_error)?;
    let Some((scope_id, canonical_path)) = scope else {
        transaction.rollback().await.map_err(db_error)?;
        return Ok(());
    };
    if canonical_path != expected_path {
        transaction.rollback().await.map_err(db_error)?;
        return Err("The Agent task workspace changed before it could be released.".into());
    }
    let update = sqlx::query(
        "UPDATE agent_tasks SET workspace_scope_id = NULL, updated_at = ? WHERE id = ? AND workspace_scope_id = ? AND status IN ('completed', 'cancelled', 'failed') AND NOT EXISTS (SELECT 1 FROM tool_executions WHERE task_id = ? AND status IN ('proposed', 'awaiting_approval', 'approved', 'running', 'unknown'))"
    )
    .bind(now)
    .bind(&task_id)
    .bind(&scope_id)
    .bind(&task_id)
    .execute(&mut *transaction)
    .await
    .map_err(db_error)?;
    if update.rows_affected() != 1 {
        transaction.rollback().await.map_err(db_error)?;
        return Err("The task is not terminal or still has pending/uncertain tool executions; its workspace scope was retained.".into());
    }
    sqlx::query(
        "UPDATE workspace_scopes SET revoked_at = ?, updated_at = ? WHERE id = ? AND NOT EXISTS (SELECT 1 FROM agent_tasks WHERE workspace_scope_id = ?)"
    )
    .bind(now)
    .bind(now)
    .bind(&scope_id)
    .bind(&scope_id)
    .execute(&mut *transaction)
    .await
    .map_err(db_error)?;
    transaction.commit().await.map_err(db_error)?;
    Ok(())
}

#[tauri::command]
pub async fn set_workspace_scope_permissions(
    db: State<'_, DatabaseState>,
    scope_id: String,
    read_access: bool,
    write_access: bool,
) -> Result<WorkspaceScope, String> {
    if scope_id.is_empty() || scope_id.len() > 80 {
        return Err("Invalid workspace scope ID.".to_string());
    }
    let read_access = read_access || write_access;
    let pool = db.pool().await?;
    let now = now_ms();
    let update = sqlx::query(
        "UPDATE workspace_scopes SET read_access = ?, write_access = ?, updated_at = ? WHERE id = ? AND revoked_at IS NULL AND NOT EXISTS (SELECT 1 FROM agent_tasks t JOIN tool_executions e ON e.task_id = t.id WHERE t.workspace_scope_id = workspace_scopes.id AND e.status IN ('proposed', 'awaiting_approval', 'approved', 'running', 'unknown'))",
    )
    .bind(read_access)
    .bind(write_access)
    .bind(now)
    .bind(&scope_id)
    .execute(pool)
    .await
    .map_err(db_error)?;
    if update.rows_affected() != 1 {
        return Err("The folder grant is revoked, missing, or currently used by a pending or uncertain Agent action.".to_string());
    }
    sqlx::query_as::<_, WorkspaceScope>(
        "SELECT id, project_id, canonical_path, display_name, read_access, write_access, created_at, updated_at, revoked_at FROM workspace_scopes WHERE id = ?",
    )
    .bind(scope_id)
    .fetch_one(pool)
    .await
    .map_err(db_error)
}

#[tauri::command]
pub async fn revoke_workspace_scope(
    db: State<'_, DatabaseState>,
    scope_id: String,
) -> Result<WorkspaceScope, String> {
    if scope_id.is_empty() || scope_id.len() > 80 {
        return Err("Invalid workspace scope ID.".to_string());
    }
    let pool = db.pool().await?;
    let now = now_ms();
    let mut transaction = pool.begin().await.map_err(db_error)?;
    let active_runs: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM agent_tasks t JOIN tool_executions e ON e.task_id = t.id WHERE t.workspace_scope_id = ? AND e.status IN ('proposed', 'awaiting_approval', 'approved', 'running', 'unknown')",
    )
    .bind(&scope_id)
    .fetch_one(&mut *transaction)
    .await
    .map_err(db_error)?;
    if active_runs > 0 {
        transaction.rollback().await.map_err(db_error)?;
        return Err("This folder scope is used by a pending or uncertain Agent action. Resolve that action before revoking the grant.".to_string());
    }
    let update = sqlx::query(
        "UPDATE workspace_scopes SET revoked_at = ?, read_access = 0, write_access = 0, updated_at = ? WHERE id = ? AND revoked_at IS NULL",
    )
    .bind(now)
    .bind(now)
    .bind(&scope_id)
    .execute(&mut *transaction)
    .await
    .map_err(db_error)?;
    if update.rows_affected() != 1 {
        transaction.rollback().await.map_err(db_error)?;
        return Err("The folder grant was already revoked or no longer exists.".to_string());
    }
    let scope = sqlx::query_as::<_, WorkspaceScope>(
        "SELECT id, project_id, canonical_path, display_name, read_access, write_access, created_at, updated_at, revoked_at FROM workspace_scopes WHERE id = ?",
    )
    .bind(&scope_id)
    .fetch_one(&mut *transaction)
    .await
    .map_err(db_error)?;
    transaction.commit().await.map_err(db_error)?;
    Ok(scope)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageStatus {
    pub ready: bool,
    pub database_path: String,
    pub schema_version: i64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveMessageInput {
    pub id: String,
    pub conversation_id: String,
    pub role: String,
    pub content: String,
    pub status: String,
    pub model: Option<String>,
    pub created_at: i64,
}

#[tauri::command]
pub async fn get_storage_status(db: State<'_, DatabaseState>) -> Result<StorageStatus, String> {
    let pool = db.pool().await?;
    let schema_version: i64 = sqlx::query_scalar(
        "SELECT COALESCE(MAX(version), 0) FROM _sqlx_migrations WHERE success = 1",
    )
    .fetch_one(pool)
    .await
    .map_err(db_error)?;

    Ok(StorageStatus {
        ready: true,
        database_path: db.database_path().to_string_lossy().into_owned(),
        schema_version,
    })
}

#[tauri::command]
pub async fn backup_database(
    db: State<'_, DatabaseState>,
    diagnostics: State<'_, DiagnosticsLogState>,
) -> Result<String, String> {
    diagnostics.track_async("database", "backup", async {
    let selected = tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_title("Save Xyloraq database backup")
            .add_filter("SQLite database", &["sqlite3", "db"])
            .set_file_name("xyloraq-backup.sqlite3")
            .save_file()
    })
    .await
    .map_err(|error| format!("Backup file picker failed: {error}"))?;
    let Some(selected) = selected else {
        return Ok("Database backup cancelled.".to_string());
    };

    let file_name = selected
        .file_name()
        .ok_or_else(|| "The selected backup path has no file name.".to_string())?;
    let parent = selected
        .parent()
        .ok_or_else(|| "The selected backup path has no parent directory.".to_string())?
        .canonicalize()
        .map_err(|error| format!("Could not resolve the backup destination folder: {error}"))?;
    let destination = parent.join(file_name);
    if destination.exists() {
        return Err("The backup file already exists. Choose a new file name; Xyloraq never overwrites a backup.".to_string());
    }
    if let Ok(active) = db.database_path().canonicalize() {
        if active == destination {
            return Err("The active database cannot be overwritten by its own backup.".to_string());
        }
    }

    let temporary_directory = create_backup_temp_dir(&parent)?;
    let temporary_backup = temporary_directory.join("snapshot.sqlite3");
    let pool = match db.pool().await {
        Ok(pool) => pool,
        Err(error) => {
            let _ = fs::remove_dir_all(&temporary_directory);
            return Err(error);
        }
    };
    let mut connection = match pool.acquire().await {
        Ok(connection) => connection,
        Err(error) => {
            let _ = fs::remove_dir_all(&temporary_directory);
            return Err(db_error(error));
        }
    };
    let target = temporary_backup.to_string_lossy().into_owned();
    let result = sqlx::query("VACUUM INTO ?")
        .bind(target)
        .execute(&mut *connection)
        .await;
    drop(connection);
    if let Err(error) = result {
        let _ = fs::remove_dir_all(&temporary_directory);
        return Err(format!("Could not create a consistent SQLite backup. Another database write may be active; try again when Xyloraq is idle. Details: {error}"));
    }

    let file = match OpenOptions::new()
        .read(true)
        .write(true)
        .open(&temporary_backup)
    {
        Ok(file) => file,
        Err(error) => {
            let _ = fs::remove_dir_all(&temporary_directory);
            return Err(format!(
                "Could not reopen the completed temporary backup: {error}"
            ));
        }
    };
    if let Err(error) = file.sync_all() {
        drop(file);
        let _ = fs::remove_dir_all(&temporary_directory);
        return Err(format!(
            "Could not flush the completed temporary backup: {error}"
        ));
    }
    drop(file);

    let report = match crate::storage::inspect_database_file(&temporary_backup).await {
        Ok(report) if report.ok => report,
        Ok(report) => {
            let _ = fs::remove_dir_all(&temporary_directory);
            return Err(format!("The backup snapshot failed integrity checks and was not published. Foreign-key violations: {}.", report.foreign_key_violations));
        }
        Err(error) => {
            let _ = fs::remove_dir_all(&temporary_directory);
            return Err(format!(
                "The backup snapshot could not be verified and was not published: {error}"
            ));
        }
    };
    let backup_size = match fs::metadata(&temporary_backup) {
        Ok(metadata) => metadata.len(),
        Err(error) => {
            let _ = fs::remove_dir_all(&temporary_directory);
            return Err(format!(
                "Could not inspect the completed backup size: {error}"
            ));
        }
    };

    if let Err(error) = publish_backup_without_overwrite(&temporary_backup, &destination) {
        let _ = fs::remove_dir_all(&temporary_directory);
        return Err(error);
    }
    let _ = fs::remove_dir_all(&temporary_directory);

    Ok(format!(
        "Database backup created and verified. Schema v{}, {} bytes. File: {}",
        report.schema_version,
        backup_size,
        destination.display()
    ))
    }).await
}

#[tauri::command]
pub async fn check_database_integrity(
    db: State<'_, DatabaseState>,
    diagnostics: State<'_, DiagnosticsLogState>,
) -> Result<String, String> {
    diagnostics.track_async("database", "integrity_check", async {
    db.pool().await?;
    let report = crate::storage::inspect_database_file(db.database_path()).await?;
    if report.ok {
        Ok(format!(
            "Database integrity check passed. Schema v{}; no SQLite corruption or foreign-key violations found.",
            report.schema_version
        ))
    } else {
        Err(format!(
            "Database integrity check found problems. SQLite: {}; foreign-key violations: {}. Create a backup before attempting recovery.",
            report.integrity_messages.join("; "),
            report.foreign_key_violations
        ))
    }
    }).await
}

#[tauri::command]
pub async fn verify_database_backup(
    diagnostics: State<'_, DiagnosticsLogState>,
) -> Result<String, String> {
    diagnostics.track_async("database", "backup_verify", async {
    let selected = tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_title("Verify a Xyloraq database backup")
            .add_filter("SQLite database", &["sqlite3", "db"])
            .pick_file()
    })
    .await
    .map_err(|error| format!("Backup file picker failed: {error}"))?;
    let Some(path) = selected else {
        return Ok("Backup verification cancelled.".to_string());
    };
    let canonical = crate::storage::resolve_standalone_backup_file(&path)?;
    let report = crate::storage::inspect_database_file(&canonical).await?;
    if report.ok {
        Ok(format!("Backup verification passed. Xyloraq schema v{}; SQLite integrity and foreign-key checks are clean.", report.schema_version))
    } else {
        Err(format!(
            "Backup verification failed: SQLite reported {}; foreign-key violations: {}.",
            report.integrity_messages.join("; "),
            report.foreign_key_violations
        ))
    }
    }).await
}

#[tauri::command]
pub async fn stage_database_restore(
    db: State<'_, DatabaseState>,
    diagnostics: State<'_, DiagnosticsLogState>,
) -> Result<String, String> {
    diagnostics.track_async("database", "restore_stage", async {
    let selected = tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_title("Choose a verified Xyloraq database backup")
            .add_filter("SQLite database", &["sqlite3", "db"])
            .pick_file()
    })
    .await
    .map_err(|error| format!("Restore file picker failed: {error}"))?;
    let Some(path) = selected else {
        return Ok("Database restore cancelled.".to_string());
    };

    let schema_version = crate::storage::stage_database_restore(db.database_path(), &path).await?;
    Ok(format!(
        "Restore staged successfully from schema v{}. Close and reopen Xyloraq to apply it. Changes made after the selected backup will be replaced by the snapshot; a pre-restore safety copy of the current database will be retained.",
        schema_version
    ))
    }).await
}

#[tauri::command]
pub async fn cancel_staged_database_restore(
    db: State<'_, DatabaseState>,
    diagnostics: State<'_, DiagnosticsLogState>,
) -> Result<String, String> {
    diagnostics.track_async("database", "restore_cancel", async {
    let changed = crate::storage::cancel_staged_database_restore(db.database_path()).await?;
    if changed {
        Ok("The staged database restore was cancelled or its interrupted transition was rolled back. The active database was not overwritten.".to_string())
    } else {
        Ok("There is no staged database restore to cancel.".to_string())
    }
    }).await
}

#[tauri::command]
pub async fn list_projects(db: State<'_, DatabaseState>) -> Result<Vec<ProjectRecord>, String> {
    sqlx::query_as::<_, ProjectRecord>(
        "SELECT id, name, root_path, instructions, created_at, updated_at, last_opened_at FROM projects ORDER BY updated_at DESC",
    )
    .fetch_all(db.pool().await?)
    .await
    .map_err(db_error)
}

#[tauri::command]
pub async fn choose_project_folder() -> Result<Option<WorkspaceFolder>, String> {
    let selected = tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_title("Choose a project folder")
            .pick_folder()
    })
    .await
    .map_err(|error| format!("Folder picker failed: {error}"))?;

    selected.map(|path| workspace_folder(&path)).transpose()
}

fn workspace_folder(path: &Path) -> Result<WorkspaceFolder, String> {
    let canonical = path
        .canonicalize()
        .map_err(|error| format!("Could not resolve the selected folder: {error}"))?;
    if !canonical.is_dir() {
        return Err("The selected workspace is not a directory.".to_string());
    }
    let folder_name = canonical
        .file_name()
        .and_then(|value| value.to_str())
        .filter(|value| !value.trim().is_empty())
        .unwrap_or("Workspace")
        .to_string();

    Ok(WorkspaceFolder {
        path: canonical.to_string_lossy().into_owned(),
        folder_name,
    })
}

#[tauri::command]
pub async fn create_project(
    db: State<'_, DatabaseState>,
    name: String,
    root_path: String,
    instructions: Option<String>,
) -> Result<ProjectRecord, String> {
    let name = validate_text(&name, "Project name", MAX_PROJECT_NAME_CHARS)?;
    let instructions = validate_instructions(instructions.as_deref().unwrap_or_default())?;

    let selected_path = PathBuf::from(root_path.trim());
    let canonical_path = selected_path.canonicalize().map_err(|error| {
        format!("The selected workspace folder is no longer available: {error}")
    })?;
    if !canonical_path.is_dir() {
        return Err("The selected workspace path is not a directory.".to_string());
    }

    let id = Uuid::new_v4().to_string();
    let now = now_ms();
    let root_path = canonical_path.to_string_lossy().into_owned();
    let pool = db.pool().await?;

    sqlx::query(
        "INSERT INTO projects (id, name, root_path, instructions, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(&id)
    .bind(&name)
    .bind(&root_path)
    .bind(&instructions)
    .bind(now)
    .bind(now)
    .execute(pool)
    .await
    .map_err(|error| {
        if let sqlx::Error::Database(database_error) = &error {
            if database_error.is_unique_violation() {
                return "This folder is already registered as a project.".to_string();
            }
        }
        db_error(error)
    })?;

    sqlx::query_as::<_, ProjectRecord>(
        "SELECT id, name, root_path, instructions, created_at, updated_at, last_opened_at FROM projects WHERE id = ?",
    )
    .bind(id)
    .fetch_one(pool)
    .await
    .map_err(db_error)
}

#[tauri::command]
pub async fn mark_project_opened(
    db: State<'_, DatabaseState>,
    project_id: String,
) -> Result<(), String> {
    validate_id(&project_id, "project ID")?;
    let now = now_ms();
    let result = sqlx::query("UPDATE projects SET last_opened_at = ?, updated_at = ? WHERE id = ?")
        .bind(now)
        .bind(now)
        .bind(project_id)
        .execute(db.pool().await?)
        .await
        .map_err(db_error)?;
    if result.rows_affected() == 0 {
        return Err("Project not found.".to_string());
    }
    Ok(())
}

#[tauri::command]
pub async fn delete_project(
    db: State<'_, DatabaseState>,
    project_id: String,
) -> Result<(), String> {
    validate_id(&project_id, "project ID")?;
    let pool = db.pool().await?;
    let mut transaction = pool.begin().await.map_err(db_error)?;
    sqlx::query("UPDATE conversations SET project_id = NULL WHERE project_id = ?")
        .bind(&project_id)
        .execute(&mut *transaction)
        .await
        .map_err(db_error)?;
    sqlx::query("UPDATE attachments SET project_id = NULL WHERE project_id = ?")
        .bind(&project_id)
        .execute(&mut *transaction)
        .await
        .map_err(db_error)?;
    let result = sqlx::query("DELETE FROM projects WHERE id = ?")
        .bind(project_id)
        .execute(&mut *transaction)
        .await
        .map_err(db_error)?;
    if result.rows_affected() == 0 {
        return Err("Project not found.".to_string());
    }
    transaction.commit().await.map_err(db_error)
}

#[tauri::command]
pub async fn list_conversations(
    db: State<'_, DatabaseState>,
    project_id: Option<String>,
) -> Result<Vec<ConversationSummary>, String> {
    let pool = db.pool().await?;

    const PROJECT_CONVERSATIONS_QUERY: &str = "SELECT c.id, c.project_id, c.title, c.created_at, c.updated_at, c.pinned_at, c.archived_at, c.locked_at, (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count, (SELECT substr(m.content, 1, 180) FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS preview FROM conversations c WHERE c.project_id = ? AND c.archived_at IS NULL ORDER BY (c.pinned_at IS NOT NULL) DESC, c.pinned_at DESC, c.updated_at DESC LIMIT 200";
    const ALL_CONVERSATIONS_QUERY: &str = "SELECT c.id, c.project_id, c.title, c.created_at, c.updated_at, c.pinned_at, c.archived_at, c.locked_at, (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count, (SELECT substr(m.content, 1, 180) FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS preview FROM conversations c WHERE c.archived_at IS NULL ORDER BY (c.pinned_at IS NOT NULL) DESC, c.pinned_at DESC, c.updated_at DESC LIMIT 200";

    if let Some(project_id) = project_id {
        validate_id(&project_id, "project ID")?;
        sqlx::query_as::<_, ConversationSummary>(PROJECT_CONVERSATIONS_QUERY)
            .bind(project_id)
            .fetch_all(pool)
            .await
            .map_err(db_error)
    } else {
        sqlx::query_as::<_, ConversationSummary>(ALL_CONVERSATIONS_QUERY)
            .fetch_all(pool)
            .await
            .map_err(db_error)
    }
}

#[tauri::command]
pub async fn list_archived_conversations(
    db: State<'_, DatabaseState>,
    project_id: Option<String>,
) -> Result<Vec<ConversationSummary>, String> {
    let pool = db.pool().await?;
    const PROJECT_ARCHIVED_QUERY: &str = "SELECT c.id, c.project_id, c.title, c.created_at, c.updated_at, c.pinned_at, c.archived_at, c.locked_at, (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count, (SELECT substr(m.content, 1, 180) FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS preview FROM conversations c WHERE c.project_id = ? AND c.archived_at IS NOT NULL ORDER BY c.archived_at DESC, c.updated_at DESC LIMIT 200";
    const ALL_ARCHIVED_QUERY: &str = "SELECT c.id, c.project_id, c.title, c.created_at, c.updated_at, c.pinned_at, c.archived_at, c.locked_at, (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count, (SELECT substr(m.content, 1, 180) FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS preview FROM conversations c WHERE c.archived_at IS NOT NULL ORDER BY c.archived_at DESC, c.updated_at DESC LIMIT 200";
    if let Some(project_id) = project_id {
        validate_id(&project_id, "project ID")?;
        sqlx::query_as::<_, ConversationSummary>(PROJECT_ARCHIVED_QUERY)
            .bind(project_id)
            .fetch_all(pool)
            .await
            .map_err(db_error)
    } else {
        sqlx::query_as::<_, ConversationSummary>(ALL_ARCHIVED_QUERY)
            .fetch_all(pool)
            .await
            .map_err(db_error)
    }
}

#[tauri::command]
pub async fn set_conversation_pinned(
    db: State<'_, DatabaseState>,
    conversation_id: String,
    pinned: bool,
) -> Result<(), String> {
    validate_id(&conversation_id, "conversation ID")?;
    let now = now_ms();
    let result = sqlx::query("UPDATE conversations SET pinned_at = CASE WHEN ? THEN COALESCE(pinned_at, ?) ELSE NULL END, updated_at = ? WHERE id = ?")
        .bind(pinned)
        .bind(now)
        .bind(now)
        .bind(conversation_id)
        .execute(db.pool().await?)
        .await
        .map_err(db_error)?;
    if result.rows_affected() == 0 {
        return Err("Conversation not found.".to_string());
    }
    Ok(())
}

#[tauri::command]
pub async fn set_conversation_archived(
    db: State<'_, DatabaseState>,
    conversation_id: String,
    archived: bool,
) -> Result<(), String> {
    validate_id(&conversation_id, "conversation ID")?;
    let pool = db.pool().await?;
    let now = now_ms();
    let result = sqlx::query(
        "UPDATE conversations SET archived_at = CASE WHEN ? THEN COALESCE(archived_at, ?) ELSE NULL END, updated_at = ? WHERE id = ? AND (? = 0 OR NOT EXISTS (SELECT 1 FROM messages WHERE conversation_id = conversations.id AND status = 'streaming'))",
    )
    .bind(archived)
    .bind(now)
    .bind(now)
    .bind(&conversation_id)
    .bind(archived)
    .execute(pool)
    .await
    .map_err(db_error)?;
    if result.rows_affected() == 0 {
        let exists: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM conversations WHERE id = ?")
            .bind(&conversation_id)
            .fetch_one(pool)
            .await
            .map_err(db_error)?;
        if exists == 0 {
            return Err("Conversation not found.".to_string());
        }
        return Err("Stop the active response before archiving this conversation.".to_string());
    }
    Ok(())
}

#[tauri::command]
pub async fn set_conversation_locked(
    db: State<'_, DatabaseState>,
    conversation_id: String,
    locked: bool,
) -> Result<(), String> {
    validate_id(&conversation_id, "conversation ID")?;
    let pool = db.pool().await?;
    let now = now_ms();
    let result = sqlx::query(
        "UPDATE conversations SET locked_at = CASE WHEN ? THEN COALESCE(locked_at, ?) ELSE NULL END, updated_at = ? WHERE id = ? AND (? = 0 OR NOT EXISTS (SELECT 1 FROM messages WHERE conversation_id = conversations.id AND status = 'streaming'))",
    )
    .bind(locked)
    .bind(now)
    .bind(now)
    .bind(&conversation_id)
    .bind(locked)
    .execute(pool)
    .await
    .map_err(db_error)?;
    if result.rows_affected() == 0 {
        let exists: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM conversations WHERE id = ?")
            .bind(&conversation_id)
            .fetch_one(pool)
            .await
            .map_err(db_error)?;
        if exists == 0 {
            return Err("Conversation not found.".to_string());
        }
        return Err("Stop the active response before locking this conversation.".to_string());
    }
    Ok(())
}

#[tauri::command]
pub async fn move_conversation_to_project(
    db: State<'_, DatabaseState>,
    conversation_id: String,
    project_id: Option<String>,
) -> Result<(), String> {
    validate_id(&conversation_id, "conversation ID")?;
    let pool = db.pool().await?;
    if let Some(project_id) = project_id.as_deref() {
        validate_id(project_id, "project ID")?;
        let exists: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM projects WHERE id = ?")
            .bind(project_id)
            .fetch_one(pool)
            .await
            .map_err(db_error)?;
        if exists == 0 {
            return Err("The destination project no longer exists.".to_string());
        }
    }
    let result =
        sqlx::query("UPDATE conversations SET project_id = ?, updated_at = ? WHERE id = ?")
            .bind(project_id)
            .bind(now_ms())
            .bind(conversation_id)
            .execute(pool)
            .await
            .map_err(db_error)?;
    if result.rows_affected() == 0 {
        return Err("Conversation not found.".to_string());
    }
    Ok(())
}

#[tauri::command]
pub async fn export_conversation_markdown(
    db: State<'_, DatabaseState>,
    diagnostics: State<'_, DiagnosticsLogState>,
    conversation_id: String,
) -> Result<Option<String>, String> {
    diagnostics.track_async("workspace", "conversation_export", async {
        validate_id(&conversation_id, "conversation ID")?;
        let pool = db.pool().await?;
        let conversation = fetch_conversation_summary(pool, &conversation_id).await?;
        let messages = sqlx::query_as::<_, MessageRecord>(
            "SELECT id, conversation_id, role, content, status, model, error_message, created_at, updated_at FROM messages WHERE conversation_id = ? ORDER BY created_at ASC, id ASC",
        )
        .bind(&conversation_id)
        .fetch_all(pool)
        .await
        .map_err(db_error)?;

        let safe_title = conversation.title.chars().map(|ch| {
            if ch.is_ascii_alphanumeric() || matches!(ch, ' ' | '-' | '_') { ch } else { '-' }
        }).collect::<String>();
        let file_name = format!("{}.md", safe_title.trim().trim_matches('-').replace(' ', "-"));
        let export_name = if file_name == ".md" { String::from("conversation.md") } else { file_name };
        let selected = tauri::async_runtime::spawn_blocking(move || {
            rfd::FileDialog::new()
                .set_title("Export Xyloraq conversation")
                .set_file_name(&export_name)
                .add_filter("Markdown", &["md"])
                .save_file()
        })
        .await
        .map_err(|error| format!("Conversation export dialog failed: {error}"))?;
        let Some(path) = selected else { return Ok(None); };

        let mut markdown = format!("# {}\n\n", conversation.title);
        if let Some(project_id) = conversation.project_id.as_deref() {
            markdown.push_str(&format!("Project ID: {}\n\n", project_id));
        }
        markdown.push_str("---\n\n");
        for message in messages {
            let role = if message.role == "user" { "You" } else { "Xyloraq" };
            markdown.push_str(&format!("## {}\n\n", role));
            markdown.push_str(&message.content);
            markdown.push_str("\n\n");
            if let Some(error) = message.error_message {
                markdown.push_str(&format!("> Response status: {}\n> {}\n\n", message.status, error));
            }
            markdown.push_str("---\n\n");
        }

        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&path)
            .map_err(|error| {
                if error.kind() == std::io::ErrorKind::AlreadyExists {
                    "The selected export file already exists. Choose a new file name; Xyloraq will not overwrite it.".to_string()
                } else {
                    format!("Could not create the Markdown export: {error}")
                }
            })?;
        if let Err(error) = file.write_all(markdown.as_bytes()).and_then(|_| file.flush()).and_then(|_| file.sync_all()) {
            drop(file);
            let _ = fs::remove_file(&path);
            return Err(format!("Could not finish the Markdown export: {error}"));
        }
        Ok(Some(path.to_string_lossy().into_owned()))
    }).await
}

#[tauri::command]
pub async fn create_conversation(
    db: State<'_, DatabaseState>,
    project_id: Option<String>,
) -> Result<ConversationSummary, String> {
    let pool = db.pool().await?;
    if let Some(project_id) = project_id.as_deref() {
        validate_id(project_id, "project ID")?;
        let exists: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM projects WHERE id = ?")
            .bind(project_id)
            .fetch_one(pool)
            .await
            .map_err(db_error)?;
        if exists == 0 {
            return Err("The selected project no longer exists.".to_string());
        }
    }

    let id = Uuid::new_v4().to_string();
    let now = now_ms();
    sqlx::query("INSERT INTO conversations (id, project_id, title, created_at, updated_at) VALUES (?, ?, 'New conversation', ?, ?)")
        .bind(&id)
        .bind(project_id)
        .bind(now)
        .bind(now)
        .execute(pool)
        .await
        .map_err(db_error)?;

    fetch_conversation_summary(pool, &id).await
}

async fn fetch_conversation_summary(
    pool: &sqlx::SqlitePool,
    conversation_id: &str,
) -> Result<ConversationSummary, String> {
    sqlx::query_as::<_, ConversationSummary>(
        "SELECT c.id, c.project_id, c.title, c.created_at, c.updated_at, c.pinned_at, c.archived_at, c.locked_at, (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count, (SELECT substr(m.content, 1, 180) FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS preview FROM conversations c WHERE c.id = ?",
    )
    .bind(conversation_id)
    .fetch_one(pool)
    .await
    .map_err(db_error)
}

#[tauri::command]
pub async fn load_conversation(
    db: State<'_, DatabaseState>,
    conversation_id: String,
) -> Result<ConversationData, String> {
    validate_id(&conversation_id, "conversation ID")?;
    let pool = db.pool().await?;
    let conversation = fetch_conversation_summary(pool, &conversation_id).await?;
    let messages = sqlx::query_as::<_, MessageRecord>(
        "SELECT id, conversation_id, role, content, status, model, error_message, created_at, updated_at FROM messages WHERE conversation_id = ? ORDER BY created_at ASC, id ASC",
    )
    .bind(&conversation_id)
    .fetch_all(pool)
    .await
    .map_err(db_error)?;

    Ok(ConversationData {
        conversation,
        messages,
    })
}

#[tauri::command]
pub async fn rename_conversation(
    db: State<'_, DatabaseState>,
    conversation_id: String,
    title: String,
) -> Result<(), String> {
    validate_id(&conversation_id, "conversation ID")?;
    let title = validate_text(&title, "Conversation title", MAX_TITLE_CHARS)?;
    let result = sqlx::query("UPDATE conversations SET title = ?, updated_at = ? WHERE id = ? AND locked_at IS NULL AND archived_at IS NULL")
        .bind(title)
        .bind(now_ms())
        .bind(conversation_id)
        .execute(db.pool().await?)
        .await
        .map_err(db_error)?;
    if result.rows_affected() == 0 {
        return Err("Conversation not found, archived, or locked read-only.".to_string());
    }
    Ok(())
}

#[tauri::command]
pub async fn delete_conversation(
    db: State<'_, DatabaseState>,
    conversation_id: String,
) -> Result<(), String> {
    validate_id(&conversation_id, "conversation ID")?;
    let result = sqlx::query("DELETE FROM conversations WHERE id = ? AND locked_at IS NULL")
        .bind(conversation_id)
        .execute(db.pool().await?)
        .await
        .map_err(db_error)?;
    if result.rows_affected() == 0 {
        return Err(
            "Conversation not found or locked read-only. Unlock it before deleting.".to_string(),
        );
    }
    Ok(())
}

#[tauri::command]
pub async fn save_message(
    db: State<'_, DatabaseState>,
    input: SaveMessageInput,
) -> Result<(), String> {
    validate_id(&input.id, "message ID")?;
    validate_id(&input.conversation_id, "conversation ID")?;
    if !matches!(input.role.as_str(), "user" | "assistant") {
        return Err("Unsupported message role.".to_string());
    }
    if !matches!(
        input.status.as_str(),
        "streaming" | "complete" | "error" | "cancelled"
    ) {
        return Err("Unsupported message status.".to_string());
    }
    if input.content.len() > 2_000_000 {
        return Err("Message content exceeds the 2 MB storage limit.".to_string());
    }
    let now = now_ms();
    let pool = db.pool().await?;
    let mut transaction = pool.begin().await.map_err(db_error)?;
    let conversation_state: Option<(Option<i64>, Option<i64>)> =
        sqlx::query_as("SELECT locked_at, archived_at FROM conversations WHERE id = ?")
            .bind(&input.conversation_id)
            .fetch_optional(&mut *transaction)
            .await
            .map_err(db_error)?;
    let Some((locked_at, archived_at)) = conversation_state else {
        return Err("Conversation not found.".to_string());
    };
    if locked_at.is_some() {
        return Err(
            "This conversation is locked read-only. Unlock it before sending messages.".to_string(),
        );
    }
    if archived_at.is_some() {
        return Err(
            "This conversation is archived. Restore it before sending messages.".to_string(),
        );
    }

    let result = sqlx::query(
        "INSERT INTO messages (id, conversation_id, role, content, status, model, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET content = excluded.content, status = excluded.status, model = excluded.model, updated_at = excluded.updated_at WHERE messages.conversation_id = excluded.conversation_id",
    )
    .bind(&input.id)
    .bind(&input.conversation_id)
    .bind(&input.role)
    .bind(&input.content)
    .bind(&input.status)
    .bind(&input.model)
    .bind(input.created_at)
    .bind(now)
    .execute(&mut *transaction)
    .await
    .map_err(db_error)?;

    if result.rows_affected() == 0 {
        return Err("Message ID already belongs to another conversation.".to_string());
    }

    let title_seed = input.content.trim();
    sqlx::query(
        "UPDATE conversations SET updated_at = ?, title = CASE WHEN title = 'New conversation' AND ? = 'user' AND length(trim(?)) > 0 THEN substr(trim(?), 1, 64) ELSE title END WHERE id = ?",
    )
    .bind(now)
    .bind(&input.role)
    .bind(title_seed)
    .bind(title_seed)
    .bind(&input.conversation_id)
    .execute(&mut *transaction)
    .await
    .map_err(db_error)?;

    transaction.commit().await.map_err(db_error)
}

#[tauri::command]
pub async fn update_message(
    db: State<'_, DatabaseState>,
    message_id: String,
    content: String,
    status: String,
    error_message: Option<String>,
) -> Result<(), String> {
    validate_id(&message_id, "message ID")?;
    if !matches!(
        status.as_str(),
        "streaming" | "complete" | "error" | "cancelled"
    ) {
        return Err("Unsupported message status.".to_string());
    }
    if content.len() > 2_000_000 {
        return Err("Message content exceeds the 2 MB storage limit.".to_string());
    }
    let error_message = error_message.map(|value| value.chars().take(2000).collect::<String>());
    let result = sqlx::query("UPDATE messages SET content = ?, status = ?, error_message = ?, updated_at = ? WHERE id = ? AND EXISTS (SELECT 1 FROM conversations c WHERE c.id = messages.conversation_id AND c.locked_at IS NULL AND c.archived_at IS NULL)")
        .bind(content)
        .bind(status)
        .bind(error_message)
        .bind(now_ms())
        .bind(message_id)
        .execute(db.pool().await?)
        .await
        .map_err(db_error)?;
    if result.rows_affected() == 0 {
        return Err(
            "Message not found or its conversation is locked read-only/archived.".to_string(),
        );
    }
    Ok(())
}

#[tauri::command]
pub async fn list_attachments(
    db: State<'_, DatabaseState>,
) -> Result<Vec<AttachmentRecord>, String> {
    sqlx::query_as::<_, AttachmentRecord>(
        "SELECT id, project_id, conversation_id, display_name, file_path, extension, size_bytes, mime_type, added_at FROM attachments ORDER BY added_at DESC LIMIT 500",
    )
    .fetch_all(db.pool().await?)
    .await
    .map_err(db_error)
}

#[tauri::command]
pub async fn import_library_files(
    db: State<'_, DatabaseState>,
    project_id: Option<String>,
) -> Result<Vec<AttachmentRecord>, String> {
    if let Some(project_id) = project_id.as_deref() {
        validate_id(project_id, "project ID")?;
    }
    let selected = tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_title("Add files to Xyloraq Library")
            .pick_files()
    })
    .await
    .map_err(|error| format!("File picker failed: {error}"))?;

    let Some(paths) = selected else {
        return Ok(Vec::new());
    };
    if paths.len() > MAX_IMPORT_FILES {
        return Err(format!(
            "Select no more than {MAX_IMPORT_FILES} files at a time."
        ));
    }

    let pool = db.pool().await?;
    let now = now_ms();
    let mut transaction = pool.begin().await.map_err(db_error)?;
    let mut imported_ids = Vec::with_capacity(paths.len());

    for path in paths {
        let canonical = path
            .canonicalize()
            .map_err(|error| format!("Could not resolve a selected file: {error}"))?;
        let metadata = fs::metadata(&canonical)
            .map_err(|error| format!("Could not inspect a selected file: {error}"))?;
        if !metadata.is_file() {
            continue;
        }
        let display_name = canonical
            .file_name()
            .and_then(|value| value.to_str())
            .ok_or_else(|| "A selected file has an invalid file name.".to_string())?;
        let extension = canonical
            .extension()
            .and_then(|value| value.to_str())
            .map(str::to_ascii_lowercase);
        let mime_type = mime_for_extension(extension.as_deref());
        let id = Uuid::new_v4().to_string();
        sqlx::query(
            "INSERT INTO attachments (id, project_id, display_name, file_path, extension, size_bytes, mime_type, added_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(&id)
        .bind(project_id.as_deref())
        .bind(display_name)
        .bind(canonical.to_string_lossy().into_owned())
        .bind(extension)
        .bind(metadata.len().min(i64::MAX as u64) as i64)
        .bind(mime_type)
        .bind(now)
        .execute(&mut *transaction)
        .await
        .map_err(db_error)?;
        imported_ids.push(id);
    }

    transaction.commit().await.map_err(db_error)?;
    let mut imported = Vec::with_capacity(imported_ids.len());
    for id in imported_ids {
        let attachment = sqlx::query_as::<_, AttachmentRecord>(
            "SELECT id, project_id, conversation_id, display_name, file_path, extension, size_bytes, mime_type, added_at FROM attachments WHERE id = ?",
        )
        .bind(id)
        .fetch_one(pool)
        .await
        .map_err(db_error)?;
        imported.push(attachment);
    }
    Ok(imported)
}

fn mime_for_extension(extension: Option<&str>) -> Option<&'static str> {
    match extension.unwrap_or_default() {
        "txt" | "md" | "rs" | "py" | "js" | "ts" | "tsx" | "jsx" | "json" | "toml" | "yaml"
        | "yml" | "log" => Some("text/plain"),
        "pdf" => Some("application/pdf"),
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "webp" => Some("image/webp"),
        "gif" => Some("image/gif"),
        "svg" => Some("image/svg+xml"),
        "csv" => Some("text/csv"),
        "html" | "htm" => Some("text/html"),
        "css" => Some("text/css"),
        "docx" => Some("application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
        "xlsx" => Some("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
        "pptx" => Some("application/vnd.openxmlformats-officedocument.presentationml.presentation"),
        _ => None,
    }
}

fn is_previewable_text_extension(extension: &str) -> bool {
    matches!(
        extension,
        "txt"
            | "md"
            | "markdown"
            | "rs"
            | "py"
            | "js"
            | "jsx"
            | "ts"
            | "tsx"
            | "mjs"
            | "cjs"
            | "json"
            | "toml"
            | "yaml"
            | "yml"
            | "log"
            | "csv"
            | "html"
            | "htm"
            | "css"
            | "scss"
            | "sql"
            | "sh"
            | "ps1"
            | "xml"
            | "svg"
            | "go"
            | "java"
            | "kt"
            | "c"
            | "h"
            | "cpp"
            | "hpp"
    )
}

#[cfg(windows)]
fn normalize_windows_path_for_comparison(path: &Path) -> String {
    let value = path.to_string_lossy().replace('/', "\\");
    let without_verbatim_prefix = if let Some(unc_path) = value.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{unc_path}")
    } else if let Some(drive_path) = value.strip_prefix(r"\\?\") {
        drive_path.to_string()
    } else {
        value
    };

    without_verbatim_prefix.trim_end_matches('\\').to_string()
}

fn resolve_regular_attachment_path(path: &Path) -> Result<PathBuf, String> {
    let path_metadata = fs::symlink_metadata(path).map_err(|_| {
        "The saved file is no longer available at its original location.".to_string()
    })?;
    if path_metadata.file_type().is_symlink() || !path_metadata.is_file() {
        return Err("The saved Library reference no longer points to a regular file.".to_string());
    }

    let canonical = path.canonicalize().map_err(|_| {
        "The saved file could not be resolved. Re-import it into Library.".to_string()
    })?;
    let canonical_metadata = fs::metadata(&canonical)
        .map_err(|_| "The saved file could not be inspected.".to_string())?;
    if !canonical_metadata.is_file() {
        return Err("The saved Library reference no longer points to a regular file.".to_string());
    }
    Ok(canonical)
}

async fn load_library_attachment_path(
    db: &DatabaseState,
    attachment_id: &str,
) -> Result<PathBuf, String> {
    validate_id(attachment_id, "attachment ID")?;
    let stored_path =
        sqlx::query_scalar::<_, String>("SELECT file_path FROM attachments WHERE id = ?")
            .bind(attachment_id)
            .fetch_optional(db.pool().await?)
            .await
            .map_err(db_error)?
            .ok_or_else(|| {
                "Library item not found. Refresh the Library and try again.".to_string()
            })?;
    resolve_regular_attachment_path(Path::new(&stored_path))
}

#[cfg(windows)]
fn open_attachment_with_default_app(path: &Path) -> Result<(), String> {
    use std::os::windows::ffi::OsStrExt;

    let operation: Vec<u16> = "open".encode_utf16().chain(std::iter::once(0)).collect();
    let target: Vec<u16> = path
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    let result = unsafe {
        ShellExecuteW(
            std::ptr::null_mut(),
            operation.as_ptr(),
            target.as_ptr(),
            std::ptr::null(),
            std::ptr::null(),
            SW_SHOWNORMAL,
        )
    };
    if result as isize <= 32 {
        return Err("Windows could not open this file with its default application.".to_string());
    }
    Ok(())
}

#[cfg(not(windows))]
fn open_attachment_with_default_app(_path: &Path) -> Result<(), String> {
    Err("Opening Library files is only supported by the Windows desktop runtime.".to_string())
}

#[cfg(windows)]
fn reveal_attachment_in_explorer(path: &Path) -> Result<(), String> {
    let windows_directory = std::env::var_os("WINDIR")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(r"C:\Windows"));
    let explorer = windows_directory.join("explorer.exe");
    let target = normalize_windows_path_for_comparison(path);
    std::process::Command::new(explorer)
        .arg(format!("/select,{target}"))
        .spawn()
        .map_err(|_| "Windows File Explorer could not reveal this Library file.".to_string())?;
    Ok(())
}

#[cfg(not(windows))]
fn reveal_attachment_in_explorer(_path: &Path) -> Result<(), String> {
    Err("Revealing Library files is only supported by the Windows desktop runtime.".to_string())
}

fn read_bounded_text_attachment(
    path: &Path,
    stored_extension: &str,
) -> Result<(String, u64), String> {
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .map(str::to_ascii_lowercase)
        .ok_or_else(|| "This file type does not support local text preview.".to_string())?;
    if extension != stored_extension.to_ascii_lowercase()
        || !is_previewable_text_extension(&extension)
    {
        return Err("This file type does not support local text preview.".to_string());
    }

    let canonical = resolve_regular_attachment_path(path)?;

    let file = File::open(&canonical)
        .map_err(|_| "The saved file could not be opened for local preview.".to_string())?;
    let opened_metadata = file
        .metadata()
        .map_err(|_| "The saved file metadata could not be read.".to_string())?;
    if !opened_metadata.is_file() {
        return Err("The saved Library reference no longer points to a regular file.".to_string());
    }
    if opened_metadata.len() > MAX_ATTACHMENT_PREVIEW_BYTES {
        return Err(format!(
            "This file is too large for local preview. The limit is {} KB.",
            MAX_ATTACHMENT_PREVIEW_BYTES / 1024
        ));
    }

    let mut bytes = Vec::with_capacity(opened_metadata.len() as usize);
    file.take(MAX_ATTACHMENT_PREVIEW_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| "The saved file could not be read for local preview.".to_string())?;
    if bytes.len() as u64 > MAX_ATTACHMENT_PREVIEW_BYTES {
        return Err("The file changed while it was being previewed. Try again.".to_string());
    }

    let size_bytes = bytes.len() as u64;
    let mut content = String::from_utf8(bytes).map_err(|_| {
        "This file is not valid UTF-8 text and cannot be previewed safely.".to_string()
    })?;
    if let Some(without_bom) = content.strip_prefix('\u{feff}') {
        content = without_bom.to_string();
    }
    if content.chars().any(|character| {
        character == '\0' || (character.is_control() && !matches!(character, '\n' | '\r' | '\t'))
    }) {
        return Err("This file contains binary or unsupported control data.".to_string());
    }
    Ok((content, size_bytes))
}

#[tauri::command]
pub async fn read_attachment_preview(
    db: State<'_, DatabaseState>,
    attachment_id: String,
) -> Result<AttachmentPreview, String> {
    validate_id(&attachment_id, "attachment ID")?;
    let attachment = sqlx::query_as::<_, AttachmentRecord>(
        "SELECT id, project_id, conversation_id, display_name, file_path, extension, size_bytes, mime_type, added_at FROM attachments WHERE id = ?",
    )
    .bind(&attachment_id)
    .fetch_optional(db.pool().await?)
    .await
    .map_err(db_error)?
    .ok_or_else(|| "Library item not found. Refresh the Library and try again.".to_string())?;

    let stored_extension = attachment.extension.as_deref().unwrap_or_default();
    let path = PathBuf::from(&attachment.file_path);
    let (content, size_bytes) = read_bounded_text_attachment(&path, stored_extension)?;

    Ok(AttachmentPreview {
        attachment_id: attachment.id,
        display_name: attachment.display_name,
        extension: stored_extension.to_ascii_lowercase(),
        size_bytes,
        content,
    })
}

#[tauri::command]
pub async fn open_attachment(
    db: State<'_, DatabaseState>,
    attachment_id: String,
) -> Result<(), String> {
    let path = load_library_attachment_path(&db, &attachment_id).await?;
    open_attachment_with_default_app(&path)
}

#[tauri::command]
pub async fn reveal_attachment(
    db: State<'_, DatabaseState>,
    attachment_id: String,
) -> Result<(), String> {
    let path = load_library_attachment_path(&db, &attachment_id).await?;
    reveal_attachment_in_explorer(&path)
}

#[tauri::command]
pub async fn remove_attachment(
    db: State<'_, DatabaseState>,
    attachment_id: String,
) -> Result<(), String> {
    validate_id(&attachment_id, "attachment ID")?;
    let result = sqlx::query("DELETE FROM attachments WHERE id = ?")
        .bind(attachment_id)
        .execute(db.pool().await?)
        .await
        .map_err(db_error)?;
    if result.rows_affected() == 0 {
        return Err("Library item not found.".to_string());
    }
    Ok(())
}

#[tauri::command]
pub async fn save_task_checkpoint(
    db: State<'_, DatabaseState>,
    task_id: String,
    conversation_id: Option<String>,
    status: String,
    state_json: String,
) -> Result<(), String> {
    validate_id(&task_id, "task ID")?;
    if let Some(conversation_id) = conversation_id.as_deref() {
        validate_id(conversation_id, "conversation ID")?;
    }
    if !matches!(
        status.as_str(),
        "running" | "paused" | "completed" | "failed"
    ) {
        return Err("Unsupported checkpoint status.".to_string());
    }
    if state_json.len() > MAX_CHECKPOINT_BYTES {
        return Err("Checkpoint data exceeds the 1 MB limit.".to_string());
    }
    let _: serde_json::Value = serde_json::from_str(&state_json)
        .map_err(|error| format!("Checkpoint must contain valid JSON: {error}"))?;
    let now = now_ms();
    sqlx::query(
        "INSERT INTO task_checkpoints (task_id, conversation_id, status, state_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(task_id) DO UPDATE SET conversation_id = excluded.conversation_id, status = excluded.status, state_json = excluded.state_json, updated_at = excluded.updated_at",
    )
    .bind(task_id)
    .bind(conversation_id)
    .bind(status)
    .bind(state_json)
    .bind(now)
    .bind(now)
    .execute(db.pool().await?)
    .await
    .map_err(db_error)?;
    Ok(())
}

#[tauri::command]
pub async fn load_task_checkpoint(
    db: State<'_, DatabaseState>,
    task_id: String,
) -> Result<Option<String>, String> {
    validate_id(&task_id, "task ID")?;
    sqlx::query_scalar("SELECT state_json FROM task_checkpoints WHERE task_id = ?")
        .bind(task_id)
        .fetch_optional(db.pool().await?)
        .await
        .map_err(db_error)
}

#[tauri::command]
pub async fn delete_task_checkpoint(
    db: State<'_, DatabaseState>,
    task_id: String,
) -> Result<(), String> {
    validate_id(&task_id, "task ID")?;
    sqlx::query("DELETE FROM task_checkpoints WHERE task_id = ?")
        .bind(task_id)
        .execute(db.pool().await?)
        .await
        .map_err(db_error)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::DatabaseState;
    use std::env;

    fn test_state() -> DatabaseState {
        let file = format!("xyloraq-test-{}.sqlite3", Uuid::new_v4());
        DatabaseState::new(env::temp_dir().join(file))
    }

    #[test]
    fn backup_publish_never_overwrites_a_destination_created_by_another_process() {
        let root = env::temp_dir().join(format!("xyloraq-backup-publish-{}", Uuid::new_v4()));
        fs::create_dir_all(&root).expect("test directory should be created");
        let source = root.join("verified.sqlite3");
        let destination = root.join("user-file.sqlite3");
        fs::write(&source, b"verified snapshot").expect("source file should be created");
        fs::write(&destination, b"user-owned data").expect("destination should be created first");

        let result = publish_backup_without_overwrite(&source, &destination);
        assert!(
            result.is_err(),
            "publishing over an existing file must fail"
        );
        assert_eq!(
            fs::read(&destination).expect("destination should remain"),
            b"user-owned data"
        );
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn backup_publish_creates_a_new_destination_without_replacing_the_snapshot() {
        let root = env::temp_dir().join(format!("xyloraq-backup-publish-new-{}", Uuid::new_v4()));
        fs::create_dir_all(&root).expect("test directory should be created");
        let source = root.join("verified.sqlite3");
        let destination = root.join("published.sqlite3");
        fs::write(&source, b"verified snapshot").expect("source file should be created");

        publish_backup_without_overwrite(&source, &destination)
            .expect("new backup destination should be published");
        assert_eq!(
            fs::read(&destination).expect("destination should exist"),
            b"verified snapshot"
        );
        assert_eq!(
            fs::read(&source).expect("temporary source should remain"),
            b"verified snapshot"
        );
        let _ = fs::remove_dir_all(root);
    }

    #[cfg(windows)]
    #[test]
    fn canonical_windows_paths_normalize_extended_drive_and_unc_prefixes() {
        assert_eq!(
            normalize_windows_path_for_comparison(Path::new(r"C:\Users\Admin\notes.txt")),
            normalize_windows_path_for_comparison(Path::new(r"\\?\C:\Users\Admin\notes.txt")),
        );
        assert_eq!(
            normalize_windows_path_for_comparison(Path::new(r"\\server\share\project\notes.txt")),
            normalize_windows_path_for_comparison(Path::new(
                r"\\?\UNC\server\share\project\notes.txt"
            )),
        );
        assert_ne!(
            normalize_windows_path_for_comparison(Path::new(r"C:\Users\Admin\notes.txt")),
            normalize_windows_path_for_comparison(Path::new(r"\\?\C:\Users\Admin\other.txt")),
        );
    }

    #[test]
    fn library_attachment_path_resolver_only_returns_existing_regular_files() {
        let root = env::temp_dir().join(format!("xyloraq-library-open-{}", Uuid::new_v4()));
        fs::create_dir_all(&root).expect("test directory should be created");
        let file = root.join("notes.txt");
        fs::write(&file, "local file").expect("test file should be written");

        let resolved =
            resolve_regular_attachment_path(&file).expect("a regular Library file should resolve");
        assert!(resolved.is_absolute());
        assert!(resolved.is_file());
        assert_eq!(
            resolved.file_name().and_then(|name| name.to_str()),
            Some("notes.txt")
        );

        assert!(
            resolve_regular_attachment_path(&root).is_err(),
            "a directory must not be accepted as a file reference"
        );
        assert!(
            resolve_regular_attachment_path(&root.join("missing.txt")).is_err(),
            "a missing file must not be opened or revealed"
        );
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn bounded_text_preview_reads_utf8_text_without_modifying_the_file() {
        let root = env::temp_dir().join(format!("xyloraq-preview-{}", Uuid::new_v4()));
        fs::create_dir_all(&root).expect("test directory should be created");
        let path = root.join("notes.md");
        let expected = "# Local note\n\nPreview only.";
        fs::write(&path, expected.as_bytes()).expect("text file should be written");
        let canonical = path.canonicalize().expect("test file should canonicalize");
        let (content, size_bytes) =
            read_bounded_text_attachment(&canonical, "md").expect("supported text should preview");
        assert_eq!(content, expected);
        assert_eq!(size_bytes, expected.len() as u64);
        assert_eq!(
            fs::read_to_string(&path).expect("source file should remain readable"),
            expected
        );
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn bounded_text_preview_rejects_unsupported_binary_and_oversized_files() {
        let root = env::temp_dir().join(format!("xyloraq-preview-reject-{}", Uuid::new_v4()));
        fs::create_dir_all(&root).expect("test directory should be created");

        let image = root.join("image.png");
        fs::write(&image, b"not an image").expect("image fixture should be written");
        let image = image
            .canonicalize()
            .expect("image fixture should canonicalize");
        assert!(read_bounded_text_attachment(&image, "png").is_err());

        let binary = root.join("binary.txt");
        fs::write(&binary, [b'a', 0, b'b']).expect("binary fixture should be written");
        let binary = binary
            .canonicalize()
            .expect("binary fixture should canonicalize");
        assert!(read_bounded_text_attachment(&binary, "txt").is_err());

        let large = root.join("large.txt");
        fs::write(
            &large,
            vec![b'x'; MAX_ATTACHMENT_PREVIEW_BYTES as usize + 1],
        )
        .expect("large fixture should be written");
        let large = large
            .canonicalize()
            .expect("large fixture should canonicalize");
        assert!(read_bounded_text_attachment(&large, "txt").is_err());
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn bounded_text_preview_rejects_non_utf8_and_mismatched_extensions() {
        let root = env::temp_dir().join(format!("xyloraq-preview-utf8-{}", Uuid::new_v4()));
        fs::create_dir_all(&root).expect("test directory should be created");

        let invalid_utf8 = root.join("invalid.txt");
        fs::write(&invalid_utf8, [0xff, 0xfe, 0xfd])
            .expect("invalid UTF-8 fixture should be written");
        let invalid_utf8 = invalid_utf8
            .canonicalize()
            .expect("invalid fixture should canonicalize");
        assert!(read_bounded_text_attachment(&invalid_utf8, "txt").is_err());

        let source = root.join("source.rs");
        fs::write(&source, "fn main() {}").expect("source fixture should be written");
        let source = source
            .canonicalize()
            .expect("source fixture should canonicalize");
        assert!(read_bounded_text_attachment(&source, "txt").is_err());
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn validate_id_rejects_path_separators() {
        assert!(validate_id("safe-id_123", "test ID").is_ok());
        assert!(validate_id("../escape", "test ID").is_err());
    }

    #[test]
    fn validates_project_name_and_instructions_limits() {
        assert!(validate_text("My project", "Project name", MAX_PROJECT_NAME_CHARS).is_ok());
        assert!(validate_text("  ", "Project name", MAX_PROJECT_NAME_CHARS).is_err());
        assert!(validate_instructions("  Keep changes minimal.  ").is_ok());
        let too_many_instructions = "x".repeat(MAX_INSTRUCTIONS_CHARS + 1);
        assert!(validate_instructions(&too_many_instructions).is_err());
    }

    #[tokio::test]
    async fn conversation_and_message_round_trip() {
        let state = test_state();
        let pool = state.pool().await.expect("database should migrate");
        let id = Uuid::new_v4().to_string();
        let now = now_ms();
        sqlx::query("INSERT INTO conversations (id, title, created_at, updated_at) VALUES (?, 'New conversation', ?, ?)")
            .bind(&id)
            .bind(now)
            .bind(now)
            .execute(pool)
            .await
            .expect("conversation should insert");
        sqlx::query("INSERT INTO messages (id, conversation_id, role, content, status, created_at, updated_at) VALUES ('message-1', ?, 'user', 'Hello', 'complete', ?, ?)")
            .bind(&id)
            .bind(now)
            .bind(now)
            .execute(pool)
            .await
            .expect("message should insert");
        let count: i64 =
            sqlx::query_scalar("SELECT COUNT(*) FROM messages WHERE conversation_id = ?")
                .bind(id)
                .fetch_one(pool)
                .await
                .expect("message count should be readable");
        assert_eq!(count, 1);
        pool.close().await;
    }
}
