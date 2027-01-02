use std::{
    fs::{self, File, OpenOptions, TryLockError},
    io::Write,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::Duration,
};

use serde::Serialize;
use sqlx::{
    migrate::Migrator,
    sqlite::{
        SqliteConnectOptions, SqliteConnection, SqliteJournalMode, SqlitePool, SqlitePoolOptions,
        SqliteSynchronous,
    },
    Connection, Row,
};
use tokio::sync::OnceCell;

static MIGRATOR: Migrator = sqlx::migrate!("./migrations");
const LATEST_SCHEMA_VERSION: i64 = 24;
const MAX_DATABASE_BACKUP_BYTES: u64 = 8 * 1024 * 1024 * 1024;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseIntegrityReport {
    pub ok: bool,
    pub integrity_messages: Vec<String>,
    pub foreign_key_violations: usize,
    pub schema_version: i64,
}

#[derive(Clone)]
pub struct DatabaseState {
    path: PathBuf,
    pool: Arc<OnceCell<SqlitePool>>,
    instance_lock: Arc<OnceCell<File>>,
    startup_recovery_report: Arc<Mutex<Option<crate::agent::AgentRecoveryReport>>>,
}

impl DatabaseState {
    pub fn new(path: PathBuf) -> Self {
        Self {
            path,
            pool: Arc::new(OnceCell::new()),
            instance_lock: Arc::new(OnceCell::new()),
            startup_recovery_report: Arc::new(Mutex::new(None)),
        }
    }

    pub fn database_path(&self) -> &std::path::Path {
        &self.path
    }

    /// Return an already-open pool without initializing the database or
    /// running migrations. Diagnostics must remain a read-only operation.
    pub(crate) fn existing_pool(&self) -> Option<&SqlitePool> {
        self.pool.get()
    }

    pub(crate) fn take_startup_recovery_report(
        &self,
    ) -> Result<crate::agent::AgentRecoveryReport, String> {
        let mut report = self
            .startup_recovery_report
            .lock()
            .map_err(|_| "Startup recovery report is unavailable.".to_string())?;
        Ok(report.take().unwrap_or_default())
    }

    pub async fn pool(&self) -> Result<&SqlitePool, String> {
        self.pool
            .get_or_try_init(|| async {
                // Startup recovery assumes this process is the sole owner of the
                // local database. Without a process lock, a second Xyloraq launch
                // could classify the first process's live executions as crashed.
                // Keep the locked handle in an Arc<OnceCell<_>> for the lifetime
                // of every DatabaseState clone. The empty lock file is intentionally
                // retained after exit; deleting it can split locks across inodes.
                let lock_path = instance_lock_path(&self.path);
                self.instance_lock
                    .get_or_try_init(|| async { acquire_instance_lock(&lock_path) })
                    .await?;
                ensure_active_database_path(&self.path)?;

                // A restore is staged by the user and applied only before this
                // process opens SQLite. The previous database is snapshotted first.
                apply_staged_restore(&self.path).await?;
                ensure_active_database_path(&self.path)?;

                let options = SqliteConnectOptions::new()
                    .filename(&self.path)
                    .create_if_missing(true)
                    .foreign_keys(true)
                    .journal_mode(SqliteJournalMode::Wal)
                    .synchronous(SqliteSynchronous::Normal)
                    .busy_timeout(Duration::from_secs(5));

                let pool = SqlitePoolOptions::new()
                    .min_connections(1)
                    .max_connections(5)
                    .connect_with(options)
                    .await
                    .map_err(|error| format!("Could not open the local database: {error}"))?;

                MIGRATOR
                    .run(&pool)
                    .await
                    .map_err(|error| format!("Could not apply database migrations: {error}"))?;

                // Recover persisted agent state before exposing the first pool
                // to any command. This closes the window where another UI action
                // could observe stale approvals before the frontend startup hook.
                let recovery_report = crate::agent::recover_agent_runtime_pool(&pool).await?;
                let _ = crate::automation::recover_automation_runtime_pool(&pool).await?;
                let mut stored_report = self
                    .startup_recovery_report
                    .lock()
                    .map_err(|_| "Startup recovery report is unavailable.".to_string())?;
                *stored_report = Some(recovery_report);

                Ok::<SqlitePool, String>(pool)
            })
            .await
    }
}

fn ensure_active_database_path(path: &Path) -> Result<(), String> {
    match fs::symlink_metadata(path) {
        Ok(metadata) if metadata.file_type().is_symlink() => Err(
            "The local database path is a symbolic link. Xyloraq will not open or replace a linked database file.".to_string(),
        ),
        Ok(metadata) if !metadata.is_file() => Err(
            "The local database path is not a regular file. Xyloraq will not open or replace it.".to_string(),
        ),
        Ok(_) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!("Could not inspect the local database path: {error}")),
    }
}

fn append_suffix(path: &Path, suffix: &str) -> PathBuf {
    let mut value = path.as_os_str().to_os_string();
    value.push(suffix);
    PathBuf::from(value)
}

pub(crate) fn restore_pending_path(database_path: &Path) -> PathBuf {
    append_suffix(database_path, ".restore-pending.sqlite3")
}

fn restore_previous_path(database_path: &Path) -> PathBuf {
    append_suffix(database_path, ".restore-previous.sqlite3")
}

fn sidecar_path(database_path: &Path, suffix: &str) -> PathBuf {
    append_suffix(database_path, suffix)
}

fn remove_sqlite_sidecars(database_path: &Path) -> Result<(), String> {
    for suffix in ["-wal", "-shm"] {
        let sidecar = sidecar_path(database_path, suffix);
        if sidecar.exists() {
            fs::remove_file(&sidecar)
                .map_err(|error| format!("Could not remove an obsolete SQLite sidecar: {error}"))?;
        }
    }
    Ok(())
}

fn timestamp_suffix() -> String {
    format!("{}-{}", std::process::id(), uuid::Uuid::new_v4())
}

fn sqlite_options(path: &Path, read_only: bool) -> SqliteConnectOptions {
    SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(false)
        .read_only(read_only)
        .foreign_keys(true)
        .busy_timeout(Duration::from_secs(10))
}

pub fn resolve_standalone_backup_file(path: &Path) -> Result<PathBuf, String> {
    let metadata = fs::symlink_metadata(path)
        .map_err(|error| format!("Could not inspect the selected backup path: {error}"))?;
    if metadata.file_type().is_symlink() || !metadata.is_file() {
        return Err("The selected backup must be a regular file; symbolic links and directories are not accepted.".to_string());
    }

    let canonical = path
        .canonicalize()
        .map_err(|error| format!("Could not resolve the selected backup: {error}"))?;
    ensure_standalone_backup_file(&canonical)?;
    Ok(canonical)
}

pub fn ensure_standalone_backup_file(path: &Path) -> Result<(), String> {
    for suffix in ["-wal", "-journal"] {
        let sidecar = sidecar_path(path, suffix);
        match fs::symlink_metadata(&sidecar) {
            Ok(metadata) if metadata.file_type().is_symlink() => {
                return Err(format!(
                    "The selected SQLite {suffix} sidecar is a symbolic link. Select an exported Xyloraq backup instead."
                ));
            }
            Ok(metadata) if metadata.len() > 0 => {
                return Err(format!(
                    "The selected file still has a non-empty SQLite {suffix} sidecar. Select an exported Xyloraq backup created with Create backup instead of copying a live database file."
                ));
            }
            Ok(_) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => {
                return Err(format!(
                    "Could not inspect the selected SQLite {suffix} sidecar: {error}"
                ));
            }
        }
    }
    Ok(())
}

pub async fn inspect_database_file(path: &Path) -> Result<DatabaseIntegrityReport, String> {
    let metadata = fs::symlink_metadata(path)
        .map_err(|error| format!("Could not inspect the selected database file: {error}"))?;
    if metadata.file_type().is_symlink() || !metadata.is_file() || metadata.len() == 0 {
        return Err(
            "The selected backup is not a non-empty regular file (symbolic links are not accepted)."
                .to_string(),
        );
    }
    if metadata.len() > MAX_DATABASE_BACKUP_BYTES {
        return Err("The selected database exceeds the 8 GiB backup limit.".to_string());
    }

    let mut connection = SqliteConnection::connect_with(&sqlite_options(path, true))
        .await
        .map_err(|error| {
            format!("The selected file could not be opened as a SQLite database: {error}")
        })?;

    let integrity_messages: Vec<String> = sqlx::query_scalar("PRAGMA integrity_check")
        .fetch_all(&mut connection)
        .await
        .map_err(|error| format!("SQLite integrity check failed to run: {error}"))?;
    let foreign_key_rows = sqlx::query("PRAGMA foreign_key_check")
        .fetch_all(&mut connection)
        .await
        .map_err(|error| format!("SQLite foreign-key check failed to run: {error}"))?;

    let migration_table_exists: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = '_sqlx_migrations'",
    )
    .fetch_one(&mut connection)
    .await
    .map_err(|error| format!("Could not inspect the migration table: {error}"))?;
    if migration_table_exists != 1 {
        let _ = connection.close().await;
        return Err(
            "The selected SQLite file is not a recognized Xyloraq database backup.".to_string(),
        );
    }

    let migrations: Vec<(i64, String, i64, Vec<u8>)> = sqlx::query_as(
        "SELECT version, description, success, checksum FROM _sqlx_migrations ORDER BY version",
    )
    .fetch_all(&mut connection)
    .await
    .map_err(|error| format!("Could not read the Xyloraq migration history: {error}"))?;
    if migrations.is_empty() {
        let _ = connection.close().await;
        return Err("The selected backup has no completed Xyloraq migrations.".to_string());
    }

    for (index, (version, description, success, checksum)) in migrations.iter().enumerate() {
        let expected_version = index as i64 + 1;
        let expected_migration = MIGRATOR
            .iter()
            .find(|migration| migration.version == *version);
        let migration_matches_source = expected_migration.is_some_and(|migration| {
            migration.description.as_ref() == description.as_str()
                && migration.checksum.as_ref() == checksum.as_slice()
        });
        if *version != expected_version
            || *success != 1
            || *version > LATEST_SCHEMA_VERSION
            || !migration_matches_source
        {
            let _ = connection.close().await;
            return Err(format!(
                "The backup migration history does not match this Xyloraq build (version {version}). The backup may come from modified or incompatible migration files and cannot be restored safely."
            ));
        }
    }

    let schema_version = migrations.last().map(|entry| entry.0).unwrap_or_default();
    let required_tables: &[&str] = match schema_version {
        1 => &[
            "projects",
            "conversations",
            "messages",
            "attachments",
            "task_checkpoints",
        ],
        2 => &[
            "projects",
            "conversations",
            "messages",
            "attachments",
            "task_checkpoints",
            "project_permissions",
            "agent_tasks",
            "agent_steps",
            "tool_executions",
            "tool_approvals",
        ],
        3 => &[
            "projects",
            "conversations",
            "messages",
            "attachments",
            "task_checkpoints",
            "project_permissions",
            "agent_tasks",
            "agent_steps",
            "tool_executions",
            "tool_approvals",
            "provider_accounts",
        ],
        4 | 5 => &[
            "projects",
            "conversations",
            "messages",
            "attachments",
            "task_checkpoints",
            "project_permissions",
            "agent_tasks",
            "agent_steps",
            "tool_executions",
            "tool_approvals",
            "provider_accounts",
            "mcp_servers",
            "mcp_tools",
            "mcp_tool_approvals",
            "skills",
        ],
        6 | 7 => &[
            "projects",
            "conversations",
            "messages",
            "attachments",
            "task_checkpoints",
            "project_permissions",
            "agent_tasks",
            "agent_steps",
            "tool_executions",
            "tool_approvals",
            "provider_accounts",
            "mcp_servers",
            "mcp_tools",
            "mcp_tool_approvals",
            "skills",
            "agent_runs",
        ],
        8 => &[
            "projects",
            "conversations",
            "messages",
            "attachments",
            "task_checkpoints",
            "project_permissions",
            "agent_tasks",
            "agent_steps",
            "tool_executions",
            "tool_approvals",
            "provider_accounts",
            "mcp_servers",
            "mcp_tools",
            "mcp_tool_approvals",
            "skills",
            "agent_runs",
            "agent_skill_activations",
        ],
        9 => &[
            "projects",
            "conversations",
            "messages",
            "attachments",
            "task_checkpoints",
            "project_permissions",
            "agent_tasks",
            "agent_steps",
            "tool_executions",
            "tool_approvals",
            "provider_accounts",
            "mcp_servers",
            "mcp_tools",
            "mcp_tool_approvals",
            "skills",
            "agent_runs",
            "agent_skill_activations",
            "agent_skill_reference_loads",
        ],
        10 => &[
            "projects",
            "conversations",
            "messages",
            "attachments",
            "task_checkpoints",
            "project_permissions",
            "agent_tasks",
            "agent_steps",
            "tool_executions",
            "tool_approvals",
            "provider_accounts",
            "mcp_servers",
            "mcp_tools",
            "mcp_tool_approvals",
            "skills",
            "agent_runs",
            "agent_skill_activations",
            "agent_skill_reference_loads",
        ],
        11..=14 => &[
            "projects",
            "conversations",
            "messages",
            "attachments",
            "task_checkpoints",
            "project_permissions",
            "agent_tasks",
            "agent_steps",
            "tool_executions",
            "tool_approvals",
            "provider_accounts",
            "mcp_servers",
            "mcp_tools",
            "mcp_tool_approvals",
            "skills",
            "agent_runs",
            "agent_skill_activations",
            "agent_skill_reference_loads",
            "workspace_scopes",
        ],
        15 => &[
            "projects",
            "conversations",
            "messages",
            "attachments",
            "task_checkpoints",
            "project_permissions",
            "agent_tasks",
            "agent_steps",
            "tool_executions",
            "tool_approvals",
            "provider_accounts",
            "mcp_servers",
            "mcp_tools",
            "mcp_tool_approvals",
            "skills",
            "agent_runs",
            "agent_skill_activations",
            "agent_skill_reference_loads",
            "workspace_scopes",
            "agent_task_dependencies",
        ],
        16 => &[
            "projects",
            "conversations",
            "messages",
            "attachments",
            "task_checkpoints",
            "project_permissions",
            "agent_tasks",
            "agent_steps",
            "tool_executions",
            "tool_approvals",
            "provider_accounts",
            "mcp_servers",
            "mcp_tools",
            "mcp_tool_approvals",
            "skills",
            "agent_runs",
            "agent_skill_activations",
            "agent_skill_reference_loads",
            "workspace_scopes",
            "agent_task_dependencies",
            "agent_task_shared_budgets",
            "agent_task_budget_reservations",
        ],
        17 => &[
            "projects",
            "conversations",
            "messages",
            "attachments",
            "task_checkpoints",
            "project_permissions",
            "agent_tasks",
            "agent_steps",
            "tool_executions",
            "tool_approvals",
            "provider_accounts",
            "mcp_servers",
            "mcp_tools",
            "mcp_tool_approvals",
            "skills",
            "agent_runs",
            "agent_skill_activations",
            "agent_skill_reference_loads",
            "workspace_scopes",
            "agent_task_dependencies",
            "agent_task_shared_budgets",
            "agent_task_budget_reservations",
            "agent_task_summaries",
        ],
        18 | 19 => &[
            "projects",
            "conversations",
            "messages",
            "attachments",
            "task_checkpoints",
            "project_permissions",
            "agent_tasks",
            "agent_steps",
            "tool_executions",
            "tool_approvals",
            "provider_accounts",
            "mcp_servers",
            "mcp_tools",
            "mcp_tool_approvals",
            "skills",
            "agent_runs",
            "agent_skill_activations",
            "agent_skill_reference_loads",
            "workspace_scopes",
            "agent_task_dependencies",
            "agent_task_shared_budgets",
            "agent_task_budget_reservations",
            "agent_task_summaries",
            "agent_task_aux_budget_reservations",
        ],
        20 => &[
            "projects",
            "conversations",
            "messages",
            "attachments",
            "task_checkpoints",
            "project_permissions",
            "agent_tasks",
            "agent_steps",
            "tool_executions",
            "tool_approvals",
            "provider_accounts",
            "mcp_servers",
            "mcp_tools",
            "mcp_tool_approvals",
            "skills",
            "agent_runs",
            "agent_skill_activations",
            "agent_skill_reference_loads",
            "workspace_scopes",
            "agent_task_dependencies",
            "agent_task_shared_budgets",
            "agent_task_budget_reservations",
            "agent_task_summaries",
            "agent_task_aux_budget_reservations",
            "mcp_remote_endpoints",
            "browser_sessions",
            "browser_navigations",
            "skill_assets",
            "plugin_manifests",
        ],
        21 => &[
            "projects",
            "conversations",
            "messages",
            "attachments",
            "task_checkpoints",
            "project_permissions",
            "agent_tasks",
            "agent_steps",
            "tool_executions",
            "tool_approvals",
            "provider_accounts",
            "mcp_servers",
            "mcp_tools",
            "mcp_tool_approvals",
            "skills",
            "agent_runs",
            "agent_skill_activations",
            "agent_skill_reference_loads",
            "workspace_scopes",
            "agent_task_dependencies",
            "agent_task_shared_budgets",
            "agent_task_budget_reservations",
            "agent_task_summaries",
            "agent_task_aux_budget_reservations",
            "mcp_remote_endpoints",
            "browser_sessions",
            "browser_navigations",
            "skill_assets",
            "plugin_manifests",
            "agent_automations",
            "agent_automation_runs",
            "agent_task_memory",
            "agent_notifications",
        ],
        22 => &[
            "projects",
            "conversations",
            "messages",
            "attachments",
            "task_checkpoints",
            "project_permissions",
            "agent_tasks",
            "agent_steps",
            "tool_executions",
            "tool_approvals",
            "provider_accounts",
            "mcp_servers",
            "mcp_tools",
            "mcp_tool_approvals",
            "skills",
            "agent_runs",
            "agent_skill_activations",
            "agent_skill_reference_loads",
            "workspace_scopes",
            "agent_task_dependencies",
            "agent_task_shared_budgets",
            "agent_task_budget_reservations",
            "agent_task_summaries",
            "agent_task_aux_budget_reservations",
            "mcp_remote_endpoints",
            "browser_sessions",
            "browser_navigations",
            "skill_assets",
            "plugin_manifests",
            "agent_automations",
            "agent_automation_runs",
            "agent_task_memory",
            "agent_notifications",
        ],
        23 => &[
            "projects",
            "conversations",
            "messages",
            "attachments",
            "task_checkpoints",
            "project_permissions",
            "agent_tasks",
            "agent_steps",
            "tool_executions",
            "tool_approvals",
            "provider_accounts",
            "mcp_servers",
            "mcp_tools",
            "mcp_tool_approvals",
            "skills",
            "agent_runs",
            "agent_skill_activations",
            "agent_skill_reference_loads",
            "workspace_scopes",
            "agent_task_dependencies",
            "agent_task_shared_budgets",
            "agent_task_budget_reservations",
            "agent_task_summaries",
            "agent_task_aux_budget_reservations",
            "mcp_remote_endpoints",
            "browser_sessions",
            "browser_navigations",
            "skill_assets",
            "plugin_manifests",
            "agent_automations",
            "agent_automation_runs",
            "agent_task_memory",
            "agent_notifications",
            "browser_action_approvals",
        ],
        24 => &[
            "projects",
            "conversations",
            "messages",
            "attachments",
            "task_checkpoints",
            "project_permissions",
            "agent_tasks",
            "agent_steps",
            "tool_executions",
            "tool_approvals",
            "provider_accounts",
            "mcp_servers",
            "mcp_tools",
            "mcp_tool_approvals",
            "skills",
            "agent_runs",
            "agent_skill_activations",
            "agent_skill_reference_loads",
            "workspace_scopes",
            "agent_task_dependencies",
            "agent_task_shared_budgets",
            "agent_task_budget_reservations",
            "agent_task_summaries",
            "agent_task_aux_budget_reservations",
            "mcp_remote_endpoints",
            "browser_sessions",
            "browser_navigations",
            "skill_assets",
            "plugin_manifests",
            "agent_automations",
            "agent_automation_runs",
            "agent_task_memory",
            "agent_notifications",
            "browser_action_approvals",
            "plugin_executions",
        ],
        _ => return Err("The backup uses an unsupported Xyloraq schema version.".to_string()),
    };

    for table in required_tables {
        let exists: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?",
        )
        .bind(*table)
        .fetch_one(&mut connection)
        .await
        .map_err(|error| format!("Could not verify database table {table}: {error}"))?;
        if exists != 1 {
            let _ = connection.close().await;
            return Err(format!("The backup is missing required table '{table}'."));
        }
    }

    if schema_version >= 11 {
        let task_columns: Vec<String> =
            sqlx::query_scalar("SELECT name FROM pragma_table_info('agent_tasks')")
                .fetch_all(&mut connection)
                .await
                .map_err(|error| format!("Could not verify Agent task scope schema: {error}"))?;
        if !task_columns.iter().any(|name| name == "workspace_scope_id") {
            let _ = connection.close().await;
            return Err(
                "The schema 11 backup is missing agent_tasks.workspace_scope_id.".to_string(),
            );
        }
        let scope_columns: Vec<String> =
            sqlx::query_scalar("SELECT name FROM pragma_table_info('workspace_scopes')")
                .fetch_all(&mut connection)
                .await
                .map_err(|error| format!("Could not verify workspace scope schema: {error}"))?;
        for column in [
            "id",
            "project_id",
            "canonical_path",
            "read_access",
            "write_access",
            "revoked_at",
        ] {
            if !scope_columns.iter().any(|name| name == column) {
                let _ = connection.close().await;
                return Err(format!(
                    "The schema 11 backup is missing workspace_scopes.{column}."
                ));
            }
        }
    }

    if schema_version >= 10 {
        let conversation_columns: Vec<String> =
            sqlx::query_scalar("SELECT name FROM pragma_table_info('conversations')")
                .fetch_all(&mut connection)
                .await
                .map_err(|error| format!("Could not verify conversation schema: {error}"))?;
        for column in ["pinned_at", "archived_at", "locked_at"] {
            if !conversation_columns.iter().any(|name| name == column) {
                let _ = connection.close().await;
                return Err(format!(
                    "The schema 10 backup is missing conversation column '{column}'."
                ));
            }
        }
    }

    let _ = connection.close().await;
    let ok = integrity_messages.len() == 1
        && integrity_messages.first().map(String::as_str) == Some("ok")
        && foreign_key_rows.is_empty();

    Ok(DatabaseIntegrityReport {
        ok,
        integrity_messages,
        foreign_key_violations: foreign_key_rows.len(),
        schema_version,
    })
}

async fn vacuum_snapshot(source: &Path, destination: &Path) -> Result<(), String> {
    if destination.exists() {
        return Err(
            "The safety backup destination already exists; refusing to overwrite it.".to_string(),
        );
    }
    let mut connection = SqliteConnection::connect_with(&sqlite_options(source, false))
        .await
        .map_err(|error| format!("Could not open the current database for backup: {error}"))?;
    let target = destination.to_string_lossy().into_owned();
    let result = sqlx::query("VACUUM INTO ?")
        .bind(target)
        .execute(&mut connection)
        .await
        .map_err(|error| format!("Could not create a consistent SQLite snapshot: {error}"));
    let close_result = connection.close().await;
    result?;
    close_result
        .map_err(|error| format!("Could not close the SQLite snapshot connection: {error}"))?;
    let file = OpenOptions::new()
        .read(true)
        .write(true)
        .open(destination)
        .map_err(|error| format!("Could not reopen the completed snapshot: {error}"))?;
    file.sync_all()
        .map_err(|error| format!("Could not flush the completed snapshot: {error}"))?;
    Ok(())
}

async fn checkpoint_database(path: &Path) -> Result<(), String> {
    let mut connection = SqliteConnection::connect_with(&sqlite_options(path, false))
        .await
        .map_err(|error| {
            format!("Could not open the database for a safe restore transition: {error}")
        })?;
    let row = sqlx::query("PRAGMA wal_checkpoint(TRUNCATE)")
        .fetch_one(&mut connection)
        .await
        .map_err(|error| format!("Could not checkpoint the database before restore: {error}"))?;
    let busy: i64 = row
        .try_get("busy")
        .map_err(|error| format!("Could not read SQLite checkpoint status: {error}"))?;
    let close_result = connection.close().await;
    close_result.map_err(|error| format!("Could not close the checkpoint connection: {error}"))?;
    if busy != 0 {
        return Err("The database is busy and could not be checkpointed safely. Close active Xyloraq work and try again.".to_string());
    }
    Ok(())
}

async fn validate_restore_rollback_file(path: &Path) -> Result<(), String> {
    let metadata = fs::symlink_metadata(path).map_err(|error| {
        format!("Could not inspect the previous database rollback file: {error}")
    })?;
    if metadata.file_type().is_symlink() || !metadata.is_file() {
        return Err("The previous database rollback path is not a regular file. Xyloraq left all database files unchanged.".to_string());
    }
    ensure_standalone_backup_file(path)?;
    let report = inspect_database_file(path).await.map_err(|error| {
        format!("The previous database rollback file could not be verified: {error}")
    })?;
    if !report.ok {
        return Err("The previous database rollback file failed SQLite integrity or foreign-key checks. Xyloraq preserved it and did not install it.".to_string());
    }
    Ok(())
}

async fn apply_staged_restore(database_path: &Path) -> Result<(), String> {
    let pending = restore_pending_path(database_path);
    let previous = restore_previous_path(database_path);

    if !pending.exists() {
        if previous.exists() {
            validate_restore_rollback_file(&previous).await?;
            let active_is_valid = if database_path.exists() {
                matches!(inspect_database_file(database_path).await, Ok(report) if report.ok)
            } else {
                false
            };
            if active_is_valid {
                fs::remove_file(&previous).map_err(|error| {
                    format!("Could not clean up the completed restore transition: {error}")
                })?;
                remove_sqlite_sidecars(&previous)?;
            } else {
                if database_path.exists() {
                    let rejected =
                        append_suffix(database_path, &format!(".rejected-{}", timestamp_suffix()));
                    fs::rename(database_path, rejected).map_err(|error| {
                        format!("Could not quarantine an incomplete restored database: {error}")
                    })?;
                    remove_sqlite_sidecars(database_path)?;
                }
                fs::rename(&previous, database_path).map_err(|error| {
                    format!("Could not roll back an interrupted restore: {error}")
                })?;
                remove_sqlite_sidecars(database_path)?;
            }
        }
        return Ok(());
    }

    let pending_report = match inspect_database_file(&pending).await {
        Ok(report) if report.ok => report,
        Ok(_) | Err(_) => {
            if previous.exists() {
                validate_restore_rollback_file(&previous).await?;
            }
            let rejected = append_suffix(&pending, &format!(".rejected-{}", timestamp_suffix()));
            fs::rename(&pending, &rejected).map_err(|error| {
                format!("The staged restore is invalid and could not be quarantined: {error}")
            })?;
            if previous.exists() {
                let active_is_valid = if database_path.exists() {
                    matches!(inspect_database_file(database_path).await, Ok(report) if report.ok)
                } else {
                    false
                };
                if !active_is_valid {
                    if database_path.exists() {
                        let rejected_active = append_suffix(
                            database_path,
                            &format!(".rejected-{}", timestamp_suffix()),
                        );
                        fs::rename(database_path, rejected_active).map_err(|error| {
                            format!("Could not quarantine the invalid active database: {error}")
                        })?;
                        remove_sqlite_sidecars(database_path)?;
                    }
                    fs::rename(&previous, database_path)
                        .map_err(|error| format!("The staged restore was rejected, but the previous database could not be restored: {error}"))?;
                    remove_sqlite_sidecars(database_path)?;
                }
            }
            return Ok(());
        }
    };

    if previous.exists() {
        validate_restore_rollback_file(&previous).await?;
    }

    if database_path.exists() && !previous.exists() {
        let safety = append_suffix(
            database_path,
            &format!(".pre-restore-{}.sqlite3", timestamp_suffix()),
        );
        vacuum_snapshot(database_path, &safety).await?;
        let safety_report = inspect_database_file(&safety).await?;
        let sqlite_pages_are_valid = safety_report.integrity_messages.len() == 1
            && safety_report.integrity_messages.first().map(String::as_str) == Some("ok");
        if !sqlite_pages_are_valid {
            return Err("The pre-restore safety snapshot did not pass SQLite structural integrity checks. The active database was left unchanged.".to_string());
        }
        checkpoint_database(database_path).await?;
        fs::rename(database_path, &previous).map_err(|error| {
            format!("Could not move the current database into the restore rollback slot: {error}")
        })?;
        remove_sqlite_sidecars(database_path)?;
    } else if database_path.exists() && previous.exists() {
        return Err("An ambiguous database restore state was detected. Both the active and previous database exist; no files were changed.".to_string());
    }

    if !database_path.exists() {
        // The main database may have been moved aside by an interrupted swap.
        // Remove only its stale sidecars before the staged file takes this name.
        remove_sqlite_sidecars(database_path)?;
        if let Err(error) = fs::rename(&pending, database_path) {
            if previous.exists() {
                let _ = fs::rename(&previous, database_path);
            }
            return Err(format!("Could not install the staged database backup; the previous database was restored when possible: {error}"));
        }
    }

    let installed_report = inspect_database_file(database_path).await;
    match installed_report {
        Ok(report) if report.ok => {
            if previous.exists() {
                fs::remove_file(&previous)
                    .map_err(|error| format!("The restored database is valid, but the temporary rollback file could not be removed: {error}"))?;
            }
            remove_sqlite_sidecars(database_path)?;
            let _ = pending_report.schema_version;
            Ok(())
        }
        _ => {
            let rejected =
                append_suffix(database_path, &format!(".rejected-{}", timestamp_suffix()));
            let _ = fs::rename(database_path, rejected);
            if previous.exists() {
                fs::rename(&previous, database_path).map_err(|error| {
                    format!(
                        "The restored database failed validation and rollback also failed: {error}"
                    )
                })?;
                remove_sqlite_sidecars(database_path)?;
            }
            Err("The restored database failed post-install validation. Xyloraq rolled back to the previous database when available.".to_string())
        }
    }
}

pub async fn stage_database_restore(
    database_path: &Path,
    source_path: &Path,
) -> Result<i64, String> {
    // Inspect the original picker path before canonicalization. Canonicalizing a
    // symlink first would erase the evidence that the user selected a symlink.
    let source = resolve_standalone_backup_file(source_path)?;
    let active_path = database_path
        .canonicalize()
        .unwrap_or_else(|_| database_path.to_path_buf());
    if source == active_path {
        return Err(
            "The active database cannot be selected as its own restore source.".to_string(),
        );
    }
    if restore_previous_path(database_path).exists() {
        return Err("A previous restore transition needs to be reconciled before another restore can be staged. Restart Xyloraq first.".to_string());
    }
    let source_report = inspect_database_file(&source).await?;
    if !source_report.ok {
        return Err("The selected backup failed SQLite integrity or foreign-key checks and cannot be staged.".to_string());
    }

    let pending = restore_pending_path(database_path);
    if pending.exists() {
        return Err("A database restore is already staged. Restart Xyloraq to apply it before staging another restore.".to_string());
    }
    if let Some(parent) = database_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("Could not access the application data directory: {error}"))?;
    }
    let temporary = append_suffix(&pending, &format!(".tmp-{}", timestamp_suffix()));
    let source_for_copy = source.clone();
    let temporary_for_copy = temporary.clone();
    let copy_result = tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        let mut input = File::open(&source_for_copy)
            .map_err(|error| format!("Could not open the selected backup: {error}"))?;
        let mut output = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary_for_copy)
            .map_err(|error| format!("Could not create the staged restore file: {error}"))?;
        std::io::copy(&mut input, &mut output)
            .map_err(|error| format!("Could not copy the selected backup: {error}"))?;
        output
            .flush()
            .map_err(|error| format!("Could not flush the staged backup: {error}"))?;
        output
            .sync_all()
            .map_err(|error| format!("Could not sync the staged backup: {error}"))?;
        Ok(())
    })
    .await
    .map_err(|error| format!("Restore staging worker failed: {error}"))?;
    if let Err(error) = copy_result {
        let _ = fs::remove_file(&temporary);
        return Err(error);
    }

    let staged_report = match inspect_database_file(&temporary).await {
        Ok(report) if report.ok => report,
        Ok(_) => {
            let _ = fs::remove_file(&temporary);
            return Err("The copied restore candidate failed integrity checks.".to_string());
        }
        Err(error) => {
            let _ = fs::remove_file(&temporary);
            return Err(error);
        }
    };
    fs::rename(&temporary, &pending)
        .map_err(|error| format!("Could not finalize the staged restore file: {error}"))?;
    Ok(staged_report.schema_version)
}

pub async fn cancel_staged_database_restore(database_path: &Path) -> Result<bool, String> {
    let pending = restore_pending_path(database_path);
    let previous = restore_previous_path(database_path);

    let active_is_valid = if previous.exists() && database_path.exists() {
        matches!(inspect_database_file(database_path).await, Ok(report) if report.ok)
    } else {
        false
    };

    // If cancellation needs the rollback slot, verify it before changing either
    // the pending candidate or the active database.
    if previous.exists() && !active_is_valid {
        validate_restore_rollback_file(&previous).await?;
    }

    let mut changed = false;
    if pending.exists() {
        fs::remove_file(&pending)
            .map_err(|error| format!("Could not cancel the staged database restore: {error}"))?;
        changed = true;
    }

    if previous.exists() {
        if !active_is_valid {
            if database_path.exists() {
                let rejected =
                    append_suffix(database_path, &format!(".rejected-{}", timestamp_suffix()));
                fs::rename(database_path, rejected).map_err(|error| {
                    format!(
                        "Could not quarantine the invalid active database during rollback: {error}"
                    )
                })?;
                remove_sqlite_sidecars(database_path)?;
            }
            fs::rename(&previous, database_path)
                .map_err(|error| format!("Could not roll back the interrupted restore: {error}"))?;
            remove_sqlite_sidecars(database_path)?;
        } else {
            fs::remove_file(&previous).map_err(|error| {
                format!("Could not remove the obsolete restore rollback file: {error}")
            })?;
            remove_sqlite_sidecars(&previous)?;
        }
        changed = true;
    }
    Ok(changed)
}

fn instance_lock_path(database_path: &Path) -> PathBuf {
    let mut lock_path = database_path.as_os_str().to_os_string();
    lock_path.push(".instance.lock");
    PathBuf::from(lock_path)
}

fn acquire_instance_lock(database_path: &Path) -> Result<File, String> {
    let lock_path = instance_lock_path(database_path);
    let file = OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(&lock_path)
        .map_err(|error| format!("Could not open the Xyloraq instance lock: {error}"))?;

    match file.try_lock() {
        Ok(()) => Ok(file),
        Err(TryLockError::WouldBlock) => Err(
            "Another Xyloraq process is already using this local database. Close the other instance before starting another one.".to_string(),
        ),
        Err(TryLockError::Error(error)) => Err(format!(
            "Could not acquire the Xyloraq instance lock: {error}"
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn runtime_query_indexes_cover_agent_and_mcp_hot_paths() {
        let root =
            std::env::temp_dir().join(format!("xyloraq-query-index-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).expect("test directory should be created");
        let path = root.join("query-index.sqlite3");
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect_with(
                SqliteConnectOptions::new()
                    .filename(&path)
                    .create_if_missing(true)
                    .foreign_keys(true),
            )
            .await
            .expect("test database should open");
        MIGRATOR
            .run(&pool)
            .await
            .expect("all migrations should apply");

        let expected = [
            "idx_agent_tasks_updated",
            "idx_tool_approvals_task_status",
            "idx_tool_approvals_task_created",
            "idx_mcp_approvals_server_created",
            "idx_mcp_approvals_server_status",
            "idx_mcp_approvals_server_running",
        ];
        for index in expected {
            let exists: i64 = sqlx::query_scalar(
                "SELECT COUNT(*) FROM sqlite_master WHERE type = 'index' AND name = ?",
            )
            .bind(index)
            .fetch_one(&pool)
            .await
            .expect("index metadata should be queryable");
            assert_eq!(exists, 1, "missing runtime index {index}");
        }

        let history_plan = sqlx::query("EXPLAIN QUERY PLAN SELECT id FROM mcp_tool_approvals WHERE server_id = ? ORDER BY created_at DESC LIMIT 30")
            .bind("server-test")
            .fetch_all(&pool)
            .await
            .expect("MCP history query plan should be available");
        let history_details = history_plan
            .iter()
            .map(|row| row.get::<String, _>("detail"))
            .collect::<Vec<_>>()
            .join(" ");
        assert!(
            history_details.contains("idx_mcp_approvals_server_created"),
            "MCP history must use its composite index: {history_details}"
        );

        let pending_plan = sqlx::query("EXPLAIN QUERY PLAN SELECT COUNT(*) FROM tool_approvals WHERE task_id = ? AND status = 'pending'")
            .bind("task-test")
            .fetch_all(&pool)
            .await
            .expect("pending approval query plan should be available");
        let pending_details = pending_plan
            .iter()
            .map(|row| row.get::<String, _>("detail"))
            .collect::<Vec<_>>()
            .join(" ");
        assert!(
            pending_details.contains("idx_tool_approvals_task_status"),
            "pending approval counts must use their composite index: {pending_details}"
        );

        let running_plan = sqlx::query("EXPLAIN QUERY PLAN SELECT COUNT(*) FROM mcp_tool_approvals WHERE server_id = ? AND status = 'running'")
            .bind("server-test")
            .fetch_all(&pool)
            .await
            .expect("MCP running-call query plan should be available");
        let running_details = running_plan
            .iter()
            .map(|row| row.get::<String, _>("detail"))
            .collect::<Vec<_>>()
            .join(" ");
        assert!(
            running_details.contains("idx_mcp_approvals_server_running")
                || running_details.contains("idx_mcp_approvals_server_status"),
            "running-call checks must use a server/status-specific index: {running_details}",
        );

        let task_list_plan = sqlx::query(
            "EXPLAIN QUERY PLAN SELECT id FROM agent_tasks ORDER BY updated_at DESC LIMIT 200",
        )
        .fetch_all(&pool)
        .await
        .expect("Agent task-list query plan should be available");
        let task_list_details = task_list_plan
            .iter()
            .map(|row| row.get::<String, _>("detail"))
            .collect::<Vec<_>>()
            .join(" ");
        assert!(
            task_list_details.contains("idx_agent_tasks_updated"),
            "global task listing must use its ordering index: {task_list_details}"
        );

        let task_history_plan = sqlx::query("EXPLAIN QUERY PLAN SELECT id FROM tool_approvals WHERE task_id = ? ORDER BY created_at DESC")
            .bind("task-test")
            .fetch_all(&pool)
            .await
            .expect("Agent approval-history query plan should be available");
        let task_history_details = task_history_plan
            .iter()
            .map(|row| row.get::<String, _>("detail"))
            .collect::<Vec<_>>()
            .join(" ");
        assert!(
            task_history_details.contains("idx_tool_approvals_task_created"),
            "Agent approval history must use its ordering index: {task_history_details}"
        );

        let server_status_plan = sqlx::query("EXPLAIN QUERY PLAN SELECT id FROM mcp_tool_approvals WHERE server_id = ? AND status IN ('pending', 'approved')")
            .bind("server-test")
            .fetch_all(&pool)
            .await
            .expect("MCP approval cleanup query plan should be available");
        let server_status_details = server_status_plan
            .iter()
            .map(|row| row.get::<String, _>("detail"))
            .collect::<Vec<_>>()
            .join(" ");
        assert!(
            server_status_details.contains("idx_mcp_approvals_server_status"),
            "MCP approval cleanup must use its server/status index: {server_status_details}"
        );

        pool.close().await;
        let _ = std::fs::remove_dir_all(root);
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn database_state_refuses_a_symlinked_active_database_path() {
        use std::os::unix::fs::symlink;

        let root = std::env::temp_dir().join(format!(
            "xyloraq-active-db-symlink-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&root).expect("test directory should be created");
        let target = root.join("target.sqlite3");
        let database = root.join("xyloraq.sqlite3");
        std::fs::write(&target, b"preserve target bytes").expect("target should be written");
        symlink(&target, &database).expect("database symlink should be created");

        let state = DatabaseState::new(database.clone());
        let error = match state.pool().await {
            Err(error) => error,
            Ok(_) => panic!("Xyloraq must refuse a symlinked active database path"),
        };
        assert!(error.contains("symbolic link"));
        assert_eq!(
            std::fs::read(&target).expect("target remains readable"),
            b"preserve target bytes"
        );
        drop(state);
        let _ = std::fs::remove_file(instance_lock_path(&database));
        let _ = std::fs::remove_dir_all(root);
    }

    #[tokio::test]
    async fn only_one_database_state_can_own_the_local_database() {
        let path = std::env::temp_dir().join(format!(
            "xyloraq-instance-lock-{}.sqlite3",
            uuid::Uuid::new_v4()
        ));
        let first_state = DatabaseState::new(path.clone());
        let first_state_clone = first_state.clone();
        let first_pool = first_state
            .pool()
            .await
            .expect("first instance should open");

        let second_state = DatabaseState::new(path.clone());
        let error = match second_state.pool().await {
            Err(error) => error,
            Ok(_) => panic!("second instance must not run startup recovery"),
        };
        assert!(error.contains("Another Xyloraq process is already using this local database"));

        first_pool.close().await;
        drop(first_state);

        // A clone still owns the lock; the OS lock is released only when the
        // last DatabaseState clone holding the lock cell is dropped.
        let still_locked = second_state.pool().await;
        assert!(
            still_locked.is_err(),
            "a remaining state clone must retain ownership"
        );
        drop(first_state_clone);

        // The same second state can initialize after the original owner exits.
        let second_pool = second_state
            .pool()
            .await
            .expect("lock should be released after the first state is dropped");
        second_pool.close().await;
        drop(second_state);

        let _ = std::fs::remove_file(&path);
        let _ = std::fs::remove_file(path.with_extension("sqlite3-wal"));
        let _ = std::fs::remove_file(path.with_extension("sqlite3-shm"));
        let _ = std::fs::remove_file(instance_lock_path(&path));
    }

    #[tokio::test]
    async fn staged_restore_is_applied_before_the_pool_is_exposed() {
        let root =
            std::env::temp_dir().join(format!("xyloraq-restore-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).expect("test directory should be created");
        let path = root.join("xyloraq.sqlite3");
        let backup = root.join("xyloraq-backup.sqlite3");

        let state = DatabaseState::new(path.clone());
        let pool = state.pool().await.expect("database should initialize");
        sqlx::query(
            "INSERT INTO projects (id, name, root_path, instructions, created_at, updated_at) VALUES (?, ?, ?, '', 1, 1)",
        )
        .bind("restore-test-project")
        .bind("Before restore")
        .bind(root.to_string_lossy().to_string())
        .execute(pool)
        .await
        .expect("initial project should be inserted");

        vacuum_snapshot(&path, &backup)
            .await
            .expect("consistent backup should be created");
        let backup_report = inspect_database_file(&backup)
            .await
            .expect("backup should be inspected");
        assert!(
            backup_report.ok,
            "backup should pass SQLite and foreign-key checks"
        );

        sqlx::query("UPDATE projects SET name = 'After backup' WHERE id = ?")
            .bind("restore-test-project")
            .execute(pool)
            .await
            .expect("live database should be updated after backup");

        let staged_version = stage_database_restore(&path, &backup)
            .await
            .expect("verified backup should be staged");
        assert_eq!(staged_version, LATEST_SCHEMA_VERSION);
        let current_name: String = sqlx::query_scalar("SELECT name FROM projects WHERE id = ?")
            .bind("restore-test-project")
            .fetch_one(pool)
            .await
            .expect("active database should remain online until restart");
        assert_eq!(current_name, "After backup");

        pool.close().await;
        drop(state);

        let restarted = DatabaseState::new(path.clone());
        let restored_pool = restarted
            .pool()
            .await
            .expect("startup should apply the staged restore");
        let restored_name: String = sqlx::query_scalar("SELECT name FROM projects WHERE id = ?")
            .bind("restore-test-project")
            .fetch_one(restored_pool)
            .await
            .expect("restored project should be queryable");
        assert_eq!(restored_name, "Before restore");
        assert!(
            !restore_pending_path(&path).exists(),
            "pending restore should be consumed"
        );
        assert!(
            !restore_previous_path(&path).exists(),
            "temporary rollback file should be cleaned up"
        );

        let safety_backups: Vec<PathBuf> = std::fs::read_dir(&root)
            .expect("test directory should be readable")
            .filter_map(Result::ok)
            .map(|entry| entry.path())
            .filter(|candidate| candidate.to_string_lossy().contains(".pre-restore-"))
            .collect();
        assert_eq!(
            safety_backups.len(),
            1,
            "one pre-restore safety snapshot should be retained"
        );
        let safety_report = inspect_database_file(&safety_backups[0])
            .await
            .expect("safety snapshot should remain readable");
        assert!(
            safety_report.ok,
            "safety snapshot should pass integrity checks"
        );

        restored_pool.close().await;
        drop(restarted);
        let _ = std::fs::remove_dir_all(root);
    }

    #[tokio::test]
    async fn cancelling_a_staged_restore_keeps_the_active_database_unchanged() {
        let root =
            std::env::temp_dir().join(format!("xyloraq-restore-cancel-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).expect("test directory should be created");
        let path = root.join("xyloraq.sqlite3");
        let backup = root.join("xyloraq-backup.sqlite3");
        let state = DatabaseState::new(path.clone());
        let pool = state.pool().await.expect("database should initialize");
        sqlx::query(
            "INSERT INTO projects (id, name, root_path, instructions, created_at, updated_at) VALUES (?, ?, ?, '', 1, 1)",
        )
        .bind("cancel-restore-project")
        .bind("Keep this database")
        .bind(root.to_string_lossy().to_string())
        .execute(pool)
        .await
        .expect("project should be inserted");
        vacuum_snapshot(&path, &backup)
            .await
            .expect("backup should be created");
        stage_database_restore(&path, &backup)
            .await
            .expect("restore should stage");

        assert!(restore_pending_path(&path).exists());
        assert!(cancel_staged_database_restore(&path)
            .await
            .expect("staged restore should cancel"));
        assert!(!restore_pending_path(&path).exists());
        let name: String = sqlx::query_scalar("SELECT name FROM projects WHERE id = ?")
            .bind("cancel-restore-project")
            .fetch_one(pool)
            .await
            .expect("active database should remain available");
        assert_eq!(name, "Keep this database");

        pool.close().await;
        drop(state);
        let _ = std::fs::remove_dir_all(root);
    }

    #[tokio::test]
    async fn restore_rejects_a_database_copy_with_pending_wal_content() {
        let root =
            std::env::temp_dir().join(format!("xyloraq-wal-backup-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).expect("test directory should be created");
        let path = root.join("raw-copy.sqlite3");
        std::fs::write(&path, b"placeholder").expect("placeholder should be written");
        let wal = PathBuf::from(format!("{}-wal", path.to_string_lossy()));
        std::fs::write(&wal, b"uncheckpointed WAL data").expect("WAL fixture should be written");
        assert!(ensure_standalone_backup_file(&path).is_err());
        let _ = std::fs::remove_dir_all(root);
    }

    #[cfg(unix)]
    #[test]
    fn selected_backup_symlink_is_rejected_before_canonicalization() {
        use std::os::unix::fs::symlink;

        let root =
            std::env::temp_dir().join(format!("xyloraq-backup-symlink-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).expect("test directory should be created");
        let target = root.join("target.sqlite3");
        let selected = root.join("selected.sqlite3");
        std::fs::write(&target, b"not a database").expect("target should be written");
        symlink(&target, &selected).expect("symlink fixture should be created");

        let result = resolve_standalone_backup_file(&selected);
        assert!(
            result.is_err(),
            "a selected symlink must be rejected before canonicalization"
        );
        assert!(result.unwrap_err().contains("symbolic links"));
        let _ = std::fs::remove_dir_all(root);
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn cancel_restore_does_not_install_symlink_rollback_file() {
        use std::os::unix::fs::symlink;

        let root =
            std::env::temp_dir().join(format!("xyloraq-rollback-symlink-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).expect("test directory should be created");
        let database = root.join("xyloraq.sqlite3");
        let previous = restore_previous_path(&database);
        let target = root.join("target.sqlite3");
        std::fs::write(&target, b"not a database").expect("target should be written");
        symlink(&target, &previous).expect("rollback symlink fixture should be created");

        let result = cancel_staged_database_restore(&database).await;
        assert!(
            result.is_err(),
            "a symlink rollback file must not be installed"
        );
        assert!(
            !database.exists(),
            "the active database path must remain absent"
        );
        assert!(
            fs::symlink_metadata(&previous).is_ok(),
            "the untrusted rollback entry must be preserved"
        );
        let _ = std::fs::remove_dir_all(root);
    }

    #[tokio::test]
    async fn cancel_restore_preserves_pending_candidate_when_rollback_file_is_corrupt() {
        let root =
            std::env::temp_dir().join(format!("xyloraq-rollback-corrupt-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).expect("test directory should be created");
        let database = root.join("xyloraq.sqlite3");
        let previous = restore_previous_path(&database);
        let pending = restore_pending_path(&database);
        std::fs::write(&previous, b"corrupt rollback database")
            .expect("rollback fixture should be written");
        std::fs::write(&pending, b"pending restore candidate")
            .expect("pending fixture should be written");

        let result = cancel_staged_database_restore(&database).await;
        assert!(
            result.is_err(),
            "a corrupt rollback file must not be installed"
        );
        assert!(
            !database.exists(),
            "the active database path must remain absent"
        );
        assert!(
            previous.exists(),
            "the failed rollback file must be preserved"
        );
        assert!(
            pending.exists(),
            "the pending candidate must not be deleted before rollback validation"
        );
        let _ = std::fs::remove_dir_all(root);
    }

    #[tokio::test]
    async fn database_inspection_rejects_non_sqlite_files() {
        let root =
            std::env::temp_dir().join(format!("xyloraq-invalid-backup-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).expect("test directory should be created");
        let path = root.join("not-a-database.sqlite3");
        std::fs::write(&path, b"not a sqlite database").expect("fixture should be written");
        assert!(inspect_database_file(&path).await.is_err());
        let _ = std::fs::remove_dir_all(root);
    }

    #[tokio::test]
    async fn database_inspection_rejects_migration_checksum_mismatch() {
        let root =
            std::env::temp_dir().join(format!("xyloraq-invalid-checksum-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).expect("test directory should be created");
        let path = root.join("checksum-mismatch.sqlite3");
        let state = DatabaseState::new(path.clone());
        let pool = state.pool().await.expect("database should initialize");
        sqlx::query("UPDATE _sqlx_migrations SET checksum = ? WHERE version = 1")
            .bind(vec![0_u8; 48])
            .execute(pool)
            .await
            .expect("migration checksum should be modified for the fixture");
        pool.close().await;
        drop(state);

        let result = inspect_database_file(&path).await;
        assert!(
            result.is_err(),
            "modified migration checksums must be rejected before restore"
        );
        let _ = std::fs::remove_dir_all(root);
    }

    #[tokio::test]
    async fn database_inspection_rejects_migration_description_mismatch() {
        let root = std::env::temp_dir().join(format!(
            "xyloraq-invalid-description-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&root).expect("test directory should be created");
        let path = root.join("description-mismatch.sqlite3");
        let state = DatabaseState::new(path.clone());
        let pool = state.pool().await.expect("database should initialize");
        sqlx::query(
            "UPDATE _sqlx_migrations SET description = 'unexpected migration' WHERE version = 1",
        )
        .execute(pool)
        .await
        .expect("migration description should be modified for the fixture");
        pool.close().await;
        drop(state);

        let result = inspect_database_file(&path).await;
        assert!(
            result.is_err(),
            "modified migration descriptions must be rejected before restore"
        );
        let _ = std::fs::remove_dir_all(root);
    }

    #[tokio::test]
    async fn migrations_create_expected_tables() {
        let file = format!("xyloraq-storage-test-{}.sqlite3", std::process::id());
        let path = std::env::temp_dir().join(file);
        let state = DatabaseState::new(path.clone());
        let pool = state.pool().await.expect("database should initialize");
        let tables: Vec<String> = sqlx::query_scalar(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
        )
        .fetch_all(pool)
        .await
        .expect("table list should be readable");

        assert!(tables.iter().any(|name| name == "projects"));
        assert!(tables.iter().any(|name| name == "conversations"));
        assert!(tables.iter().any(|name| name == "messages"));
        assert!(tables.iter().any(|name| name == "attachments"));
        assert!(tables.iter().any(|name| name == "task_checkpoints"));

        let conversation_columns: Vec<String> =
            sqlx::query_scalar("SELECT name FROM pragma_table_info('conversations')")
                .fetch_all(pool)
                .await
                .expect("conversation columns should be readable");
        for column in ["pinned_at", "archived_at", "locked_at"] {
            assert!(
                conversation_columns.iter().any(|name| name == column),
                "conversation migration should add the {column} column"
            );
        }

        let management_indexes: Vec<String> = sqlx::query_scalar(
            "SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_conversations_%' ORDER BY name",
        )
        .fetch_all(pool)
        .await
        .expect("conversation management indexes should be readable");
        assert!(management_indexes
            .iter()
            .any(|name| name == "idx_conversations_pinned"));
        assert!(management_indexes
            .iter()
            .any(|name| name == "idx_conversations_archived"));
        pool.close().await;
        let _ = std::fs::remove_file(&path);
        let _ = std::fs::remove_file(path.with_extension("sqlite3-wal"));
        let _ = std::fs::remove_file(path.with_extension("sqlite3-shm"));
    }
}
