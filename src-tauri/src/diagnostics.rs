use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use uuid::Uuid;

const MAX_LOG_BYTES: u64 = 1024 * 1024;
const MAX_LOG_FILES: usize = 3;
const MAX_RECENT_EVENTS: usize = 120;
const MAX_READ_BYTES: u64 = 128 * 1024;

/// Only operational metadata is accepted by this logger. Callers must never
/// pass prompts, file contents, credentials, URLs, filesystem paths or errors.
#[derive(Clone)]
pub struct DiagnosticsLogState {
    path: Arc<PathBuf>,
    write_lock: Arc<Mutex<()>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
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
        }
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
