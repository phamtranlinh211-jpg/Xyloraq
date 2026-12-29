use std::{
    fs::{self, File, OpenOptions},
    future::Future,
    io::{Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::{Instant, SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use uuid::Uuid;

const MAX_LOG_BYTES: u64 = 1024 * 1024;
const MAX_LOG_FILES: usize = 3;
const MAX_RECENT_EVENTS: usize = 120;
const MAX_READ_BYTES: u64 = 128 * 1024;
const MAX_UI_EVENTS_PER_MINUTE: u32 = 90;

/// Only operational metadata is accepted by this logger. Callers must never
/// pass prompts, file contents, credentials, URLs, filesystem paths or errors.
#[derive(Clone)]
pub struct DiagnosticsLogState {
    path: Arc<PathBuf>,
    write_lock: Arc<Mutex<()>>,
    ui_rate_limit: Arc<Mutex<(i64, u32)>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SafeDiagnosticEvent {
    pub timestamp_ms: i64,
    pub operation_id: String,
    pub subsystem: String,
    pub operation: String,
    pub outcome: String,
    pub duration_ms: Option<u64>,
}

impl DiagnosticsLogState {
    pub fn new(log_path: PathBuf) -> Self {
        Self {
            path: Arc::new(log_path),
            write_lock: Arc::new(Mutex::new(())),
            ui_rate_limit: Arc::new(Mutex::new((0, 0))),
        }
    }

    /// Record a fixed UI action without accepting page names, labels,
    /// prompts, selectors, URLs or other caller-controlled content.
    pub fn record_ui_action(&self, action: &str) -> Result<(), String> {
        if !matches!(
            action,
            "navigate"
                | "new_chat"
                | "chat_submit"
                | "stop_generation"
                | "search_open"
                | "diagnostics_preview"
        ) {
            return Err("Unsupported UI diagnostic action.".to_string());
        }

        let current_window = now_ms() / 60_000;
        let Ok(mut rate_limit) = self.ui_rate_limit.lock() else {
            return Err("The diagnostics rate limiter is unavailable.".to_string());
        };
        if rate_limit.0 != current_window {
            *rate_limit = (current_window, 0);
        }
        if rate_limit.1 >= MAX_UI_EVENTS_PER_MINUTE {
            return Err("The diagnostics event rate limit was reached.".to_string());
        }
        rate_limit.1 += 1;
        drop(rate_limit);

        let operation_id = Uuid::new_v4().to_string();
        self.record(&operation_id, "ui", action, "succeeded", None);
        Ok(())
    }

    /// Record a bounded operation lifecycle without serializing arguments,
    /// result payloads, error strings or user-controlled values.
    pub async fn track_async<T, F>(
        &self,
        subsystem: &str,
        operation: &str,
        action: F,
    ) -> Result<T, String>
    where
        F: Future<Output = Result<T, String>>,
    {
        let operation_id = Uuid::new_v4().to_string();
        let started = Instant::now();
        self.record(&operation_id, subsystem, operation, "started", None);
        let result = action.await;
        self.record(
            &operation_id,
            subsystem,
            operation,
            if result.is_ok() {
                "succeeded"
            } else {
                "failed"
            },
            Some(started.elapsed().as_millis().min(u64::MAX as u128) as u64),
        );
        result
    }

    pub fn track_sync<T, F>(&self, subsystem: &str, operation: &str, action: F) -> Result<T, String>
    where
        F: FnOnce() -> Result<T, String>,
    {
        let operation_id = Uuid::new_v4().to_string();
        let started = Instant::now();
        self.record(&operation_id, subsystem, operation, "started", None);
        let result = action();
        self.record(
            &operation_id,
            subsystem,
            operation,
            if result.is_ok() {
                "succeeded"
            } else {
                "failed"
            },
            Some(started.elapsed().as_millis().min(u64::MAX as u128) as u64),
        );
        result
    }

    /// Append one bounded JSONL event. Invalid identifiers and I/O failures
    /// are deliberately ignored so diagnostics can never break product work.
    pub fn record(
        &self,
        operation_id: &str,
        subsystem: &str,
        operation: &str,
        outcome: &str,
        duration_ms: Option<u64>,
    ) {
        if Uuid::parse_str(operation_id).is_err()
            || !is_safe_identifier(subsystem, 32)
            || !is_safe_identifier(operation, 48)
            || !is_allowed_operation(subsystem, operation)
            || !matches!(outcome, "started" | "succeeded" | "failed" | "cancelled")
        {
            return;
        }

        let event = SafeDiagnosticEvent {
            timestamp_ms: now_ms(),
            operation_id: operation_id.to_string(),
            subsystem: subsystem.to_string(),
            operation: operation.to_string(),
            outcome: outcome.to_string(),
            duration_ms,
        };
        let Ok(mut line) = serde_json::to_vec(&event) else {
            return;
        };
        if line.len() > 1024 {
            return;
        }
        line.push(b'\n');

        let Ok(_guard) = self.write_lock.lock() else {
            return;
        };
        let Some(parent) = self.path.parent() else {
            return;
        };
        if fs::create_dir_all(parent).is_err() || self.rotate_if_needed().is_err() {
            return;
        }
        let Ok(mut file) = OpenOptions::new()
            .create(true)
            .append(true)
            .open(self.path.as_ref())
        else {
            return;
        };
        let _ = file.write_all(&line);
        let _ = file.flush();
    }

    pub fn recent_events(&self) -> Vec<SafeDiagnosticEvent> {
        let Ok(_guard) = self.write_lock.lock() else {
            return Vec::new();
        };
        let Ok(mut file) = File::open(self.path.as_ref()) else {
            return Vec::new();
        };
        let Ok(length) = file.metadata().map(|metadata| metadata.len()) else {
            return Vec::new();
        };
        let start = length.saturating_sub(MAX_READ_BYTES);
        if file.seek(SeekFrom::Start(start)).is_err() {
            return Vec::new();
        }
        let mut bytes = Vec::with_capacity((length - start) as usize);
        if file.take(MAX_READ_BYTES).read_to_end(&mut bytes).is_err() {
            return Vec::new();
        }

        let text = String::from_utf8_lossy(&bytes);
        let mut events = text
            .lines()
            .rev()
            .take(MAX_RECENT_EVENTS)
            .filter_map(|line| serde_json::from_str::<SafeDiagnosticEvent>(line).ok())
            .filter(|event| {
                Uuid::parse_str(&event.operation_id).is_ok()
                    && is_safe_identifier(&event.subsystem, 32)
                    && is_safe_identifier(&event.operation, 48)
                    && is_allowed_operation(&event.subsystem, &event.operation)
                    && matches!(
                        event.outcome.as_str(),
                        "started" | "succeeded" | "failed" | "cancelled"
                    )
            })
            .collect::<Vec<_>>();
        events.reverse();
        events
    }

    fn rotate_if_needed(&self) -> std::io::Result<()> {
        let size = fs::metadata(self.path.as_ref())
            .map(|metadata| metadata.len())
            .unwrap_or(0);
        if size < MAX_LOG_BYTES {
            return Ok(());
        }

        for index in (1..MAX_LOG_FILES).rev() {
            let source = rotated_path(self.path.as_ref(), index);
            let destination = rotated_path(self.path.as_ref(), index + 1);
            if destination.exists() {
                fs::remove_file(&destination)?;
            }
            if source.exists() {
                fs::rename(source, destination)?;
            }
        }

        let first = rotated_path(self.path.as_ref(), 1);
        if first.exists() {
            fs::remove_file(first)?;
        }
        if self.path.exists() {
            fs::rename(self.path.as_ref(), first)?;
        }
        Ok(())
    }
}

fn rotated_path(path: &Path, index: usize) -> PathBuf {
    let mut name = path.as_os_str().to_os_string();
    name.push(format!(".{index}"));
    PathBuf::from(name)
}

fn is_allowed_operation(subsystem: &str, operation: &str) -> bool {
    match subsystem {
        "application" => matches!(operation, "startup" | "shutdown"),
        "ui" => matches!(
            operation,
            "navigate"
                | "new_chat"
                | "chat_submit"
                | "stop_generation"
                | "search_open"
                | "diagnostics_preview"
        ),
        "provider" => matches!(
            operation,
            "chat_stream"
                | "legacy_chat_stream"
                | "account_save"
                | "account_remove"
                | "account_default"
        ),
        "agent" => matches!(operation, "run_start" | "approval_decision"),
        "mcp" => matches!(
            operation,
            "connect"
                | "disconnect"
                | "trust_change"
                | "enabled_change"
                | "tool_execute"
                | "agent_tool_execute"
                | "remove"
                | "approval_prepare"
                | "approval_decision"
        ),
        "terminal" => matches!(operation, "session_start" | "session_stop"),
        "computer" => matches!(
            operation,
            "control_toggle"
                | "emergency_stop"
                | "screen_capture"
                | "ui_inspect"
                | "approved_input"
                | "prepared_action_discard"
                | "action_prepare"
        ),
        "database" => matches!(
            operation,
            "backup" | "integrity_check" | "backup_verify" | "restore_stage" | "restore_cancel"
        ),
        "updater" => matches!(operation, "install"),
        "diagnostics" => matches!(operation, "export"),
        _ => false,
    }
}

fn is_safe_identifier(value: &str, max_len: usize) -> bool {
    !value.is_empty()
        && value.len() <= max_len
        && value.bytes().all(|byte| {
            byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'_' || byte == b'-'
        })
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
        .min(i64::MAX as u128) as i64
}

use crate::{credentials, mcp::McpState, storage::DatabaseState};
use tauri::State;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticsCounts {
    pub provider_accounts: i64,
    pub mcp_servers: i64,
    pub enabled_mcp_servers: i64,
    pub connected_mcp_servers: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticsProviderCredentialStore {
    pub available: bool,
    pub legacy_openai_configured: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticsStorage {
    pub ready: bool,
    pub schema_version: Option<i64>,
    pub applied_migrations: Option<i64>,
    pub integrity_check: &'static str,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticsPrivacy {
    pub user_content_included: bool,
    pub credentials_included: bool,
    pub filesystem_paths_included: bool,
    pub automatic_upload_enabled: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticsPreview {
    pub generated_at_ms: i64,
    pub app_version: String,
    pub release_channel: String,
    pub platform: String,
    pub architecture: String,
    pub webview_version: Option<String>,
    pub updater_configured: bool,
    pub updater_target: String,
    pub provider_credential_store: DiagnosticsProviderCredentialStore,
    pub storage: DiagnosticsStorage,
    pub counts: DiagnosticsCounts,
    pub provider_connectivity: &'static str,
    pub recent_events: Vec<SafeDiagnosticEvent>,
    pub privacy: DiagnosticsPrivacy,
}

async fn build_preview(
    database: &DatabaseState,
    mcp: &McpState,
    diagnostics: &DiagnosticsLogState,
) -> Result<DiagnosticsPreview, String> {
    let mut storage = DiagnosticsStorage {
        ready: false,
        schema_version: None,
        applied_migrations: None,
        integrity_check: "not_run",
    };
    let mut counts = DiagnosticsCounts {
        provider_accounts: 0,
        mcp_servers: 0,
        enabled_mcp_servers: 0,
        connected_mcp_servers: 0,
    };

    // Do not call DatabaseState::pool() here: it may initialize storage and
    // apply migrations. A diagnostics preview must not mutate app state.
    if let Some(pool) = database.existing_pool() {
        storage.ready = true;
        storage.schema_version = sqlx::query_scalar::<_, i64>(
            "SELECT COALESCE(MAX(version), 0) FROM _sqlx_migrations WHERE success = 1",
        )
        .fetch_one(pool)
        .await
        .ok();
        storage.applied_migrations =
            sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM _sqlx_migrations WHERE success = 1")
                .fetch_one(pool)
                .await
                .ok();

        counts.provider_accounts =
            sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM provider_accounts")
                .fetch_one(pool)
                .await
                .unwrap_or_default();
        counts.mcp_servers = sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM mcp_servers")
            .fetch_one(pool)
            .await
            .unwrap_or_default();
        counts.enabled_mcp_servers =
            sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM mcp_servers WHERE enabled = 1")
                .fetch_one(pool)
                .await
                .unwrap_or_default();
    }

    counts.connected_mcp_servers = mcp.connected_count().await;

    let configured_target = option_env!("XYLORAQ_UPDATER_TARGET").unwrap_or("windows-x86_64");
    let updater_target_supported = matches!(
        configured_target,
        "windows-x86_64" | "windows-x86_64-nsis" | "windows-x86_64-msi"
    );
    let updater_target = if updater_target_supported {
        configured_target
    } else {
        "unsupported"
    }
    .to_string();
    let credential_status = tauri::async_runtime::spawn_blocking(credentials::get_status)
        .await
        .ok()
        .and_then(Result::ok);
    let provider_credential_store = DiagnosticsProviderCredentialStore {
        available: credential_status
            .as_ref()
            .is_some_and(|status| status.credential_store_available),
        legacy_openai_configured: credential_status
            .as_ref()
            .is_some_and(|status| status.openai_configured),
    };
    let updater_configured = updater_target_supported
        && option_env!("XYLORAQ_UPDATER_PUBLIC_KEY").is_some_and(|value| !value.trim().is_empty())
        && option_env!("XYLORAQ_UPDATER_ENDPOINT")
            .is_some_and(|value| value.starts_with("https://"));
    let release_channel = match option_env!("XYLORAQ_RELEASE_CHANNEL") {
        Some("stable") => "stable",
        Some("preview") => "preview",
        _ => "unspecified",
    };

    Ok(DiagnosticsPreview {
        generated_at_ms: now_ms(),
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        release_channel: release_channel.to_string(),
        platform: std::env::consts::OS.to_string(),
        architecture: std::env::consts::ARCH.to_string(),
        webview_version: tauri::webview_version().ok(),
        updater_configured,
        updater_target,
        provider_credential_store,
        storage,
        counts,
        provider_connectivity: "not_probed",
        recent_events: diagnostics.recent_events(),
        privacy: DiagnosticsPrivacy {
            user_content_included: false,
            credentials_included: false,
            filesystem_paths_included: false,
            automatic_upload_enabled: false,
        },
    })
}

#[tauri::command]
pub async fn get_diagnostics_preview(
    database: State<'_, DatabaseState>,
    mcp: State<'_, McpState>,
    diagnostics: State<'_, DiagnosticsLogState>,
) -> Result<DiagnosticsPreview, String> {
    build_preview(&database, &mcp, &diagnostics).await
}

fn write_diagnostics_report(destination: &Path, content: &[u8]) -> Result<(), String> {
    // create_new is an atomic no-clobber boundary: an existing file or
    // symlink is never opened, truncated or followed by the diagnostics export.
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(destination)
        .map_err(|error| {
            if error.kind() == std::io::ErrorKind::AlreadyExists {
                "The selected diagnostics report already exists. Choose a new file name; Xyloraq never overwrites a report.".to_string()
            } else {
                "Could not create the selected diagnostics report.".to_string()
            }
        })?;

    let write_result = file
        .write_all(content)
        .and_then(|_| file.flush())
        .and_then(|_| file.sync_all());
    if write_result.is_err() {
        drop(file);
        let _ = fs::remove_file(destination);
        return Err("Could not finish writing the diagnostics report.".to_string());
    }
    Ok(())
}

#[tauri::command]
pub async fn export_diagnostics(
    database: State<'_, DatabaseState>,
    mcp: State<'_, McpState>,
    diagnostics: State<'_, DiagnosticsLogState>,
    confirmed: bool,
) -> Result<Option<String>, String> {
    if !confirmed {
        return Err("Explicit confirmation is required before exporting diagnostics.".to_string());
    }

    let preview = build_preview(&database, &mcp, &diagnostics).await?;
    let content = serde_json::to_vec_pretty(&preview)
        .map_err(|_| "Could not prepare the diagnostics report.".to_string())?;
    if content.len() > 512 * 1024 {
        return Err("The diagnostics report exceeded its safe size limit.".to_string());
    }

    let destination = tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_file_name("xyloraq-diagnostics.json")
            .add_filter("JSON diagnostics", &["json"])
            .save_file()
    })
    .await
    .map_err(|_| "The diagnostics save dialog could not be opened.".to_string())?;

    let Some(destination) = destination else {
        return Ok(None);
    };
    write_diagnostics_report(&destination, &content)?;

    let operation_id = Uuid::new_v4().to_string();
    diagnostics.record(&operation_id, "diagnostics", "export", "succeeded", None);
    Ok(Some(destination.to_string_lossy().into_owned()))
}

#[tauri::command]
pub fn record_ui_event(
    diagnostics: State<'_, DiagnosticsLogState>,
    action: String,
) -> Result<(), String> {
    diagnostics.record_ui_action(&action)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_directory(label: &str) -> PathBuf {
        let directory =
            std::env::temp_dir().join(format!("xyloraq-diagnostics-{label}-{}", Uuid::new_v4()));
        fs::create_dir_all(&directory).expect("temporary diagnostics directory should be created");
        directory
    }

    #[test]
    fn safe_events_are_uuid_correlated_and_reject_unlisted_metadata() {
        let directory = temp_directory("events");
        let log_path = directory.join("operations.jsonl");
        let diagnostics = DiagnosticsLogState::new(log_path.clone());
        let operation_id = Uuid::new_v4().to_string();

        diagnostics.record(&operation_id, "ui", "navigate", "succeeded", Some(3));
        diagnostics.record(
            &Uuid::new_v4().to_string(),
            "ui",
            "private_marker_payload",
            "succeeded",
            Some(1),
        );
        diagnostics.record("not-a-uuid", "ui", "navigate", "succeeded", Some(1));

        let events = diagnostics.recent_events();
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].operation_id, operation_id);
        assert_eq!(events[0].subsystem, "ui");
        assert_eq!(events[0].operation, "navigate");
        assert_eq!(events[0].outcome, "succeeded");
        assert_eq!(events[0].duration_ms, Some(3));

        let raw = fs::read_to_string(&log_path).expect("the allowed event should be persisted");
        assert!(!raw.contains("private_marker_payload"));
        assert!(!raw.contains("not-a-uuid"));
        fs::remove_dir_all(directory).expect("temporary diagnostics directory should be removed");
    }

    #[test]
    fn ui_events_enforce_the_per_minute_allowlist_limit() {
        let directory = temp_directory("ui-limit");
        let diagnostics = DiagnosticsLogState::new(directory.join("operations.jsonl"));

        for _ in 0..MAX_UI_EVENTS_PER_MINUTE {
            diagnostics
                .record_ui_action("navigate")
                .expect("an allow-listed UI event should be recorded under the limit");
        }
        assert!(diagnostics.record_ui_action("navigate").is_err());
        assert!(diagnostics
            .record_ui_action("https://private.example/path")
            .is_err());
        assert_eq!(
            diagnostics.recent_events().len(),
            MAX_UI_EVENTS_PER_MINUTE as usize
        );

        fs::remove_dir_all(directory).expect("temporary diagnostics directory should be removed");
    }

    #[test]
    fn operation_log_rotation_keeps_only_the_newest_three_archives() {
        let directory = temp_directory("rotation");
        let log_path = directory.join("operations.jsonl");
        let archive_one = rotated_path(&log_path, 1);
        let archive_two = rotated_path(&log_path, 2);
        let archive_three = rotated_path(&log_path, 3);

        fs::write(&log_path, vec![b'x'; MAX_LOG_BYTES as usize])
            .expect("the active log should reach the rotation threshold");
        fs::write(&archive_one, b"archive-one").expect("archive one should be written");
        fs::write(&archive_two, b"archive-two").expect("archive two should be written");
        fs::write(&archive_three, b"archive-three").expect("archive three should be written");

        let diagnostics = DiagnosticsLogState::new(log_path.clone());
        diagnostics.record(
            &Uuid::new_v4().to_string(),
            "ui",
            "navigate",
            "succeeded",
            Some(1),
        );

        assert_eq!(
            fs::read(&archive_one).expect("newest archive should exist"),
            vec![b'x'; MAX_LOG_BYTES as usize]
        );
        assert_eq!(
            fs::read(&archive_two).expect("second archive should exist"),
            b"archive-one"
        );
        assert_eq!(
            fs::read(&archive_three).expect("third archive should exist"),
            b"archive-two"
        );
        let active = fs::read_to_string(&log_path).expect("a new active log should be created");
        assert!(active.contains("\"operation\":\"navigate\""));
        assert!(!active.contains("archive-three"));
        assert_eq!(
            fs::read_dir(&directory)
                .expect("rotation directory should be readable")
                .count(),
            4,
            "the active log plus exactly three rotated archives should remain",
        );

        fs::remove_dir_all(directory).expect("temporary diagnostics directory should be removed");
    }

    #[test]
    fn diagnostics_export_writer_never_overwrites_an_existing_file() {
        let directory = temp_directory("export");
        let existing = directory.join("existing.json");
        fs::write(&existing, b"original report").expect("existing fixture should be written");

        let error = write_diagnostics_report(&existing, b"replacement report")
            .expect_err("existing reports must not be overwritten");
        assert!(error.contains("never overwrites"));
        assert_eq!(
            fs::read(&existing).expect("existing report should remain readable"),
            b"original report"
        );

        let fresh = directory.join("fresh.json");
        write_diagnostics_report(&fresh, b"new report")
            .expect("a new report path should be written");
        assert_eq!(
            fs::read(&fresh).expect("new report should exist"),
            b"new report"
        );
        fs::remove_dir_all(directory).expect("temporary diagnostics directory should be removed");
    }
}
