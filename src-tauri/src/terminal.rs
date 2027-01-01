//! Managed interactive terminal sessions backed by the native PTY implementation.
//!
//! On Windows, portable-pty uses ConPTY. Each spawned shell is immediately placed
//! in a Job Object configured with KILL_ON_JOB_CLOSE so descendants are cleaned up
//! when a session is stopped or Xyloraq exits.

use std::{
    collections::{HashMap, VecDeque},
    io::{Read, Write},
    path::{Component, Path, PathBuf},
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Arc, Mutex,
    },
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
#[cfg(not(windows))]
use portable_pty::ChildKiller;
use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;
use tauri::{AppHandle, Emitter, State};
use uuid::Uuid;

use crate::{diagnostics::DiagnosticsLogState, storage::DatabaseState};

const MAX_SESSIONS: usize = 3;
const MAX_RETAINED_SESSIONS: usize = 12;
const MAX_INPUT_BYTES: usize = 32 * 1024;
const MAX_OUTPUT_BYTES: u64 = 32 * 1024 * 1024;
const MAX_REPLAY_OUTPUT_BYTES: usize = 512 * 1024;
const MAX_SESSION_LIFETIME_SECONDS: u64 = 4 * 60 * 60;
const DEFAULT_SESSION_LIFETIME_SECONDS: u64 = 2 * 60 * 60;
const MIN_SESSION_LIFETIME_SECONDS: u64 = 60;
const READER_CHUNK_BYTES: usize = 8 * 1024;
const MAX_TERMINAL_COLS: u16 = 500;
const MAX_TERMINAL_ROWS: u16 = 200;

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
        .min(i64::MAX as u128) as i64
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateTerminalRequest {
    pub project_id: String,
    pub shell: String,
    pub working_directory: Option<String>,
    pub cols: u16,
    pub rows: u16,
    pub max_lifetime_seconds: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalSessionInfo {
    pub session_id: String,
    pub project_id: String,
    pub shell: String,
    pub working_directory: String,
    pub process_id: u32,
    pub status: String,
    pub started_at: i64,
    pub max_lifetime_seconds: u64,
    pub output_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalEvent {
    pub session_id: String,
    pub event_type: String,
    pub data_base64: Option<String>,
    pub message: Option<String>,
    pub exit_code: Option<u32>,
    pub sequence_start: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalOutputSnapshot {
    pub session_id: String,
    pub from_sequence: u64,
    pub through_sequence: u64,
    pub data_base64: String,
    pub truncated: bool,
}

struct TerminalOutputChunk {
    sequence_start: u64,
    bytes: Vec<u8>,
}

#[derive(Default)]
struct TerminalOutputHistory {
    total_bytes: u64,
    retained_bytes: usize,
    chunks: VecDeque<TerminalOutputChunk>,
}

impl TerminalOutputHistory {
    fn append(&mut self, chunk: &[u8]) -> u64 {
        let sequence_start = self.total_bytes;
        self.total_bytes = self.total_bytes.saturating_add(chunk.len() as u64);
        if chunk.is_empty() {
            return sequence_start;
        }

        // Retain complete PTY read chunks rather than cutting arbitrary bytes
        // from their front. A native read boundary can still split UTF-8 or ANSI
        // sequences, but replay does not introduce additional mid-chunk cuts.
        let excess = chunk.len().saturating_sub(MAX_REPLAY_OUTPUT_BYTES);
        let retained = &chunk[excess..];
        self.chunks.push_back(TerminalOutputChunk {
            sequence_start: sequence_start.saturating_add(excess as u64),
            bytes: retained.to_vec(),
        });
        self.retained_bytes = self.retained_bytes.saturating_add(retained.len());

        while self.retained_bytes > MAX_REPLAY_OUTPUT_BYTES {
            let Some(oldest) = self.chunks.pop_front() else {
                break;
            };
            self.retained_bytes = self.retained_bytes.saturating_sub(oldest.bytes.len());
        }
        sequence_start
    }

    fn snapshot(&self, session_id: String) -> TerminalOutputSnapshot {
        let mut bytes = Vec::with_capacity(self.retained_bytes);
        for chunk in &self.chunks {
            bytes.extend_from_slice(&chunk.bytes);
        }
        let through_sequence = self.total_bytes;
        let from_sequence = self
            .chunks
            .front()
            .map(|chunk| chunk.sequence_start)
            .unwrap_or(through_sequence);
        TerminalOutputSnapshot {
            session_id,
            from_sequence,
            through_sequence,
            data_base64: BASE64.encode(bytes),
            truncated: from_sequence > 0,
        }
    }

    fn snapshot_from(
        &self,
        session_id: String,
        requested_from: u64,
    ) -> Result<TerminalOutputSnapshot, String> {
        if requested_from > self.total_bytes {
            return Err(
                "Requested terminal replay sequence is newer than the available output."
                    .to_string(),
            );
        }
        let earliest = self
            .chunks
            .front()
            .map(|chunk| chunk.sequence_start)
            .unwrap_or(self.total_bytes);
        let effective_from = requested_from.max(earliest);
        let mut bytes = Vec::new();
        for chunk in &self.chunks {
            let chunk_end = chunk
                .sequence_start
                .saturating_add(chunk.bytes.len() as u64);
            if chunk_end <= effective_from {
                continue;
            }
            let skip = effective_from.saturating_sub(chunk.sequence_start) as usize;
            bytes.extend_from_slice(&chunk.bytes[skip.min(chunk.bytes.len())..]);
        }
        Ok(TerminalOutputSnapshot {
            session_id,
            from_sequence: effective_from,
            through_sequence: self.total_bytes,
            data_base64: BASE64.encode(bytes),
            truncated: requested_from < earliest,
        })
    }
}

#[derive(Default, Clone)]
pub struct TerminalState {
    sessions: Arc<Mutex<HashMap<String, Arc<TerminalSession>>>>,
}

impl TerminalState {
    /// Request active PTY monitors to stop before a normal or updater-driven exit.
    /// This method is deliberately non-blocking; Windows Job Objects provide
    /// process-tree cleanup when the owning state is dropped.
    pub fn shutdown_for_exit(&self) {
        if let Ok(sessions) = self.sessions.try_lock() {
            for session in sessions.values() {
                session.stop_requested.store(true, Ordering::Release);
                let _ = session.process_guard.terminate();
            }
        }
    }
}

struct TerminalSession {
    info: Mutex<TerminalSessionInfo>,
    agent_task_id: Option<String>,
    writer: Mutex<Box<dyn Write + Send>>,
    master: Mutex<Box<dyn MasterPty + Send>>,
    child: Mutex<Box<dyn Child + Send + Sync>>,
    process_guard: ProcessGuard,
    stop_requested: AtomicBool,
    output_bytes: AtomicU64,
    output_history: Mutex<TerminalOutputHistory>,
}

impl TerminalSession {
    fn info(&self) -> Result<TerminalSessionInfo, String> {
        let mut info = self
            .info
            .lock()
            .map_err(|_| "Terminal session metadata is unavailable.".to_string())?
            .clone();
        info.output_bytes = self.output_bytes.load(Ordering::Relaxed);
        Ok(info)
    }
}

#[cfg(windows)]
struct ProcessGuard {
    job: usize,
    terminated: Mutex<bool>,
}

#[cfg(windows)]
fn terminate_uncontained_child(
    process_id: Option<u32>,
    process_handle: Option<windows_sys::Win32::Foundation::HANDLE>,
) -> String {
    use std::process::Command;
    use windows_sys::Win32::System::Threading::TerminateProcess;

    let mut attempts = Vec::new();
    if let Some(pid) = process_id {
        let root = std::env::var_os("SystemRoot")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from(r"C:\Windows"));
        let taskkill = root.join(r"System32\taskkill.exe");
        match Command::new(taskkill)
            .args(["/PID", &pid.to_string(), "/T", "/F"])
            .output()
        {
            Ok(output) if output.status.success() => {
                return format!("Uncontained process tree {pid} was terminated.");
            }
            Ok(output) => attempts.push(format!(
                "taskkill returned {}: {}",
                output.status,
                String::from_utf8_lossy(&output.stderr).trim()
            )),
            Err(error) => attempts.push(format!("taskkill could not start: {error}")),
        }
    }
    if let Some(handle) = process_handle {
        // SAFETY: the raw handle is borrowed from the live PTY child.
        if unsafe { TerminateProcess(handle, 1) } != 0 {
            return "The terminal process was terminated directly; descendants may need separate cleanup.".to_string();
        }
        attempts.push(format!(
            "TerminateProcess failed: {}",
            std::io::Error::last_os_error()
        ));
    }
    if attempts.is_empty() {
        "No process identifier was available for emergency cleanup.".to_string()
    } else {
        format!("Emergency cleanup was incomplete: {}", attempts.join("; "))
    }
}

#[cfg(windows)]
impl ProcessGuard {
    fn attach(child: &dyn Child) -> Result<Self, String> {
        use std::{ffi::c_void, mem::size_of};
        use windows_sys::Win32::{
            Foundation::{CloseHandle, HANDLE},
            System::JobObjects::{
                AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
                SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
                JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
            },
        };

        let process = child.as_raw_handle();
        let process_id = child.process_id();
        let Some(process) = process else {
            let cleanup = terminate_uncontained_child(process_id, None);
            return Err(format!(
                "Windows did not expose the terminal process handle. {cleanup}"
            ));
        };
        // SAFETY: null attributes/name request a private unnamed Job Object.
        let job = unsafe { CreateJobObjectW(std::ptr::null(), std::ptr::null()) };
        if job.is_null() {
            let error = std::io::Error::last_os_error();
            let cleanup = terminate_uncontained_child(process_id, Some(process as HANDLE));
            return Err(format!(
                "Could not create a Windows Job Object: {error}. {cleanup}"
            ));
        }

        let mut info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        // SAFETY: `info` is initialized and remains alive for the duration of the call.
        let configured = unsafe {
            SetInformationJobObject(
                job,
                JobObjectExtendedLimitInformation,
                (&mut info as *mut JOBOBJECT_EXTENDED_LIMIT_INFORMATION).cast::<c_void>(),
                size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            )
        };
        if configured == 0 {
            let error = std::io::Error::last_os_error();
            // SAFETY: `job` is a valid handle returned above.
            unsafe { CloseHandle(job) };
            let cleanup = terminate_uncontained_child(process_id, Some(process as HANDLE));
            return Err(format!(
                "Could not configure process cleanup: {error}. {cleanup}"
            ));
        }

        // SAFETY: the PTY child owns a live process handle until it is dropped.
        let assigned = unsafe { AssignProcessToJobObject(job, process as HANDLE) };
        if assigned == 0 {
            let error = std::io::Error::last_os_error();
            // SAFETY: `job` is ours and `process` is borrowed from the live child.
            unsafe { CloseHandle(job) };
            let cleanup = terminate_uncontained_child(process_id, Some(process as HANDLE));
            return Err(format!(
                "Could not contain the terminal process tree in a Job Object: {error}. {cleanup}"
            ));
        }

        Ok(Self {
            job: job as usize,
            terminated: Mutex::new(false),
        })
    }

    fn terminate(&self) -> Result<(), String> {
        use windows_sys::Win32::System::JobObjects::TerminateJobObject;
        let mut terminated_once = self
            .terminated
            .lock()
            .map_err(|_| "Terminal process-control state is unavailable.".to_string())?;
        if *terminated_once {
            return Ok(());
        }
        // SAFETY: the handle remains owned by this guard until Drop.
        let terminated = unsafe { TerminateJobObject(self.job as *mut _, 1) };
        if terminated == 0 {
            return Err(format!(
                "Could not terminate the terminal process tree: {}",
                std::io::Error::last_os_error()
            ));
        }
        *terminated_once = true;
        Ok(())
    }
}

#[cfg(windows)]
impl Drop for ProcessGuard {
    fn drop(&mut self) {
        use windows_sys::Win32::Foundation::CloseHandle;
        if self.job != 0 {
            // Closing the final KILL_ON_JOB_CLOSE handle terminates remaining descendants.
            unsafe { CloseHandle(self.job as *mut _) };
            self.job = 0;
        }
    }
}

#[cfg(not(windows))]
struct ProcessGuard {
    // Portable fallback for development/test hosts. The shipping target is Windows;
    // this fallback terminates only the PTY child, not an entire process tree.
    killer: Mutex<Box<dyn ChildKiller + Send + Sync>>,
}

#[cfg(not(windows))]
impl ProcessGuard {
    fn attach(child: &dyn Child) -> Result<Self, String> {
        Ok(Self {
            killer: Mutex::new(child.clone_killer()),
        })
    }

    fn terminate(&self) -> Result<(), String> {
        self.killer
            .lock()
            .map_err(|_| "Terminal process-control handle is unavailable.".to_string())?
            .kill()
            .map_err(|error| format!("Could not terminate terminal process: {error}"))
    }
}

fn db_error(error: sqlx::Error) -> String {
    format!("Terminal database lookup failed: {error}")
}

fn validate_project_id(value: &str) -> Result<(), String> {
    if !value.is_empty()
        && value.len() <= 80
        && value
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_'))
    {
        Ok(())
    } else {
        Err("Invalid project ID.".to_string())
    }
}

async fn project_root(pool: &SqlitePool, project_id: &str) -> Result<PathBuf, String> {
    validate_project_id(project_id)?;
    let value: Option<String> = sqlx::query_scalar("SELECT root_path FROM projects WHERE id = ?")
        .bind(project_id)
        .fetch_optional(pool)
        .await
        .map_err(db_error)?;
    let path = value.ok_or_else(|| "Project not found.".to_string())?;
    let canonical = PathBuf::from(path)
        .canonicalize()
        .map_err(|error| format!("The project folder is unavailable: {error}"))?;
    if !canonical.is_dir() {
        return Err("The project root is no longer a directory.".to_string());
    }
    Ok(canonical)
}

fn validate_terminal_dimensions(cols: u16, rows: u16) -> Result<(), String> {
    if !(20..=MAX_TERMINAL_COLS).contains(&cols) || !(5..=MAX_TERMINAL_ROWS).contains(&rows) {
        return Err("Terminal size is outside the supported range.".to_string());
    }
    Ok(())
}

fn validate_session_lifetime(requested: Option<u64>) -> Result<u64, String> {
    let lifetime = requested.unwrap_or(DEFAULT_SESSION_LIFETIME_SECONDS);
    if !(MIN_SESSION_LIFETIME_SECONDS..=MAX_SESSION_LIFETIME_SECONDS).contains(&lifetime) {
        return Err(
            "Terminal session lifetime must be between 60 seconds and 4 hours.".to_string(),
        );
    }
    Ok(lifetime)
}

fn resolve_working_directory(root: &Path, relative: Option<&str>) -> Result<PathBuf, String> {
    let Some(relative) = relative.map(str::trim).filter(|value| !value.is_empty()) else {
        return Ok(root.to_path_buf());
    };
    if relative.len() > 1024 {
        return Err("Working-directory path is too long.".to_string());
    }
    let candidate = Path::new(relative);
    if candidate.is_absolute()
        || candidate.components().any(|component| {
            matches!(
                component,
                Component::ParentDir | Component::RootDir | Component::Prefix(_)
            )
        })
    {
        return Err(
            "Working directory must be a relative path inside the selected project.".to_string(),
        );
    }
    let canonical = root
        .join(candidate)
        .canonicalize()
        .map_err(|error| format!("Could not resolve the working directory: {error}"))?;
    if !canonical.is_dir() || !canonical.starts_with(root) {
        return Err(
            "Working directory must resolve to a folder inside the selected project.".to_string(),
        );
    }
    Ok(canonical)
}

fn shell_command(shell: &str) -> Result<(PathBuf, Vec<String>), String> {
    let system_root = std::env::var_os("SystemRoot")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(r"C:\Windows"));
    match shell {
        "powershell" => {
            let program_files = std::env::var_os("ProgramFiles").map(PathBuf::from);
            if let Some(pwsh) = program_files.map(|path| path.join(r"PowerShell\7\pwsh.exe")) {
                if pwsh.is_file() {
                    return Ok((
                        pwsh,
                        vec!["-NoLogo".into(), "-NoProfile".into(), "-NoExit".into()],
                    ));
                }
            }
            let powershell = system_root.join(r"System32\WindowsPowerShell\v1.0\powershell.exe");
            if powershell.is_file() {
                Ok((
                    powershell,
                    vec!["-NoLogo".into(), "-NoProfile".into(), "-NoExit".into()],
                ))
            } else {
                Err("Windows PowerShell could not be found.".to_string())
            }
        }
        "cmd" => {
            let cmd = system_root.join(r"System32\cmd.exe");
            if cmd.is_file() {
                Ok((cmd, vec!["/Q".into(), "/D".into(), "/K".into()]))
            } else {
                Err("Windows Command Prompt could not be found.".to_string())
            }
        }
        _ => Err("Unsupported shell. Choose PowerShell or Command Prompt.".to_string()),
    }
}

fn apply_safe_environment(command: &mut CommandBuilder) {
    command.env_clear();
    // Intentionally omit provider keys and arbitrary parent-process environment values.
    for key in [
        "PATH",
        "SystemRoot",
        "WINDIR",
        "USERPROFILE",
        "HOMEDRIVE",
        "HOMEPATH",
        "TEMP",
        "TMP",
        "LOCALAPPDATA",
        "APPDATA",
        "PROGRAMDATA",
        "PATHEXT",
    ] {
        if let Some(value) = std::env::var_os(key) {
            command.env(key, value);
        }
    }
    command.env("TERM", "xterm-256color");
    command.env("COLORTERM", "truecolor");
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct AgentTerminalStreamEvent {
    task_id: String,
    session_id: String,
    event_type: String,
    data_base64: String,
    sequence_start: u64,
}

fn emit_event(app: &AppHandle, event: TerminalEvent) {
    let _ = app.emit("terminal-event", event);
}

fn emit_agent_output_event(
    app: &AppHandle,
    task_id: Option<&str>,
    session_id: &str,
    data: &[u8],
    sequence_start: u64,
) {
    if let Some(task_id) = task_id {
        let _ = app.emit(
            "xyloraq-agent-terminal",
            AgentTerminalStreamEvent {
                task_id: task_id.to_string(),
                session_id: session_id.to_string(),
                event_type: "output".to_string(),
                data_base64: BASE64.encode(data),
                sequence_start,
            },
        );
    }
}

fn update_status(session: &TerminalSession, status: &str) {
    if let Ok(mut info) = session.info.lock() {
        info.status = status.to_string();
        info.output_bytes = session.output_bytes.load(Ordering::Relaxed);
    }
}

fn terminate_session(session: &TerminalSession) -> Result<(), String> {
    if session.info()?.status != "running" {
        return Ok(());
    }
    // The monitor owns process termination. This single flag avoids racing a
    // direct Stop call against the monitor's own timeout/stop cleanup.
    session.stop_requested.store(true, Ordering::Release);
    Ok(())
}

fn create_session_sync(
    app: AppHandle,
    state: TerminalState,
    request: CreateTerminalRequest,
    root: PathBuf,
    agent_task_id: Option<String>,
) -> Result<TerminalSessionInfo, String> {

    #[cfg(windows)]
    {
        let _ = (app, state, request, root, agent_task_id);
        return Err("Interactive host PTY sessions are disabled on Windows until an isolated sandbox PTY is available. Use the sandboxed Agent command runner; Xyloraq will not launch a shell directly on the host.".to_string());
    }
    validate_terminal_dimensions(request.cols, request.rows)?;
    let lifetime = validate_session_lifetime(request.max_lifetime_seconds)?;

    let cwd = resolve_working_directory(&root, request.working_directory.as_deref())?;
    let (program, args) = shell_command(&request.shell)?;

    let mut sessions = state
        .sessions
        .lock()
        .map_err(|_| "Terminal session registry is unavailable.".to_string())?;
    let active = sessions
        .values()
        .filter(|session| {
            session
                .info
                .lock()
                .map(|info| info.status == "running")
                .unwrap_or(false)
        })
        .count();
    if active >= MAX_SESSIONS {
        return Err(format!(
            "Xyloraq allows at most {MAX_SESSIONS} active terminal sessions."
        ));
    }
    if sessions.len() >= MAX_RETAINED_SESSIONS {
        let mut finished = sessions
            .iter()
            .filter_map(|(id, session)| {
                session.info.lock().ok().and_then(|info| {
                    (info.status != "running").then_some((id.clone(), info.started_at))
                })
            })
            .collect::<Vec<_>>();
        finished.sort_by_key(|(_, started_at)| *started_at);
        for (id, _) in finished {
            if sessions.len() < MAX_RETAINED_SESSIONS {
                break;
            }
            sessions.remove(&id);
        }
    }
    if sessions.len() >= MAX_RETAINED_SESSIONS {
        return Err("Close an old terminal tab before creating another session.".to_string());
    }

    let pty_system = native_pty_system();
    let pair = pty_system
        .openpty(PtySize {
            rows: request.rows,
            cols: request.cols,
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|error| format!("Could not create the terminal session: {error}"))?;

    let mut command = CommandBuilder::new(program);
    command.args(args);
    command.cwd(&cwd);
    apply_safe_environment(&mut command);

    let child = pair
        .slave
        .spawn_command(command)
        .map_err(|error| format!("Could not start the requested shell: {error}"))?;
    drop(pair.slave);

    let process_guard = ProcessGuard::attach(child.as_ref())?;
    let process_id = child
        .process_id()
        .ok_or_else(|| "The shell did not expose a process ID.".to_string())?;
    let reader = pair
        .master
        .try_clone_reader()
        .map_err(|error| format!("Could not open terminal output: {error}"))?;
    let writer = pair
        .master
        .take_writer()
        .map_err(|error| format!("Could not open terminal input: {error}"))?;

    let session_id = Uuid::new_v4().to_string();
    let started_at = now_ms();
    let session = Arc::new(TerminalSession {
        agent_task_id,
        info: Mutex::new(TerminalSessionInfo {
            session_id: session_id.clone(),
            project_id: request.project_id,
            shell: request.shell,
            working_directory: cwd.to_string_lossy().into_owned(),
            process_id,
            status: "running".to_string(),
            started_at,
            max_lifetime_seconds: lifetime,
            output_bytes: 0,
        }),
        writer: Mutex::new(writer),
        master: Mutex::new(pair.master),
        child: Mutex::new(child),
        process_guard,
        stop_requested: AtomicBool::new(false),
        output_bytes: AtomicU64::new(0),
        output_history: Mutex::new(TerminalOutputHistory::default()),
    });

    sessions.insert(session_id.clone(), session.clone());

    let reader_session = session.clone();
    let reader_app = app.clone();
    let reader_session_id = session_id.clone();
    let reader_spawn = thread::Builder::new()
        .name(format!("xyloraq-terminal-reader-{process_id}"))
        .spawn(move || {
            let mut reader = reader;
            let mut buffer = vec![0_u8; READER_CHUNK_BYTES];
            loop {
                match reader.read(&mut buffer) {
                    Ok(0) => break,
                    Ok(read) => {
                        let previous = reader_session.output_bytes.fetch_add(read as u64, Ordering::Relaxed);
                        if previous.saturating_add(read as u64) > MAX_OUTPUT_BYTES {
                            reader_session.stop_requested.store(true, Ordering::Release);
                            emit_event(&reader_app, TerminalEvent {
                                session_id: reader_session_id.clone(),
                                event_type: "warning".to_string(),
                                data_base64: None,
                                message: Some("Terminal output reached the 32 MiB safety limit. The session will be stopped.".to_string()),
                                exit_code: None,
                                sequence_start: None,
                            });
                            break;
                        }
                        let sequence_start = match reader_session.output_history.lock() {
                            Ok(mut history) => history.append(&buffer[..read]),
                            Err(_) => {
                                reader_session.stop_requested.store(true, Ordering::Release);
                                emit_event(&reader_app, TerminalEvent {
                                    session_id: reader_session_id.clone(),
                                    event_type: "warning".to_string(),
                                    data_base64: None,
                                    message: Some("Terminal replay buffer became unavailable; the session will be stopped.".to_string()),
                                    exit_code: None,
                                    sequence_start: None,
                                });
                                break;
                            }
                        };
                        emit_event(&reader_app, TerminalEvent {
                            session_id: reader_session_id.clone(),
                            event_type: "output".to_string(),
                            data_base64: Some(BASE64.encode(&buffer[..read])),
                            message: None,
                            exit_code: None,
                            sequence_start: Some(sequence_start),
                        });
                        emit_agent_output_event(
                            &reader_app,
                            reader_session.agent_task_id.as_deref(),
                            &reader_session_id,
                            &buffer[..read],
                            sequence_start,
                        );
                    }
                    Err(error) => {
                        emit_event(&reader_app, TerminalEvent {
                            session_id: reader_session_id.clone(),
                            event_type: "readError".to_string(),
                            data_base64: None,
                            message: Some(format!("Terminal output stream ended: {error}")),
                            exit_code: None,
                            sequence_start: None,
                        });
                        break;
                    }
                }
            }
        });
    if let Err(error) = reader_spawn {
        let _ = session.process_guard.terminate();
        update_status(&session, "failed");
        sessions.remove(&session_id);
        return Err(format!("Could not start terminal output reader: {error}"));
    }

    let monitor_session = session.clone();
    let monitor_app = app.clone();
    let monitor_session_id = session_id.clone();
    let monitor_spawn = thread::Builder::new()
        .name(format!("xyloraq-terminal-monitor-{process_id}"))
        .spawn(move || {
            let deadline = Instant::now() + Duration::from_secs(lifetime);
            let mut terminal_status = "exited".to_string();
            let mut exit_code = None;
            let mut termination_sent = false;
            let mut termination_warning_sent = false;
            let mut timeout_warning_sent = false;
            let mut next_termination_attempt = Instant::now();
            let mut failure_stop_requested = false;
            let mut child_poll_errors = 0_u8;

            loop {
                let requested_status = if monitor_session.stop_requested.load(Ordering::Acquire) {
                    Some("stopped")
                } else if Instant::now() >= deadline {
                    Some("timedOut")
                } else if failure_stop_requested {
                    Some("failed")
                } else {
                    None
                };

                if !termination_sent
                    && requested_status.is_some()
                    && Instant::now() >= next_termination_attempt
                {
                    let requested_status = requested_status.unwrap_or("failed");
                    if requested_status == "timedOut" && !timeout_warning_sent {
                        timeout_warning_sent = true;
                        emit_event(&monitor_app, TerminalEvent {
                            session_id: monitor_session_id.clone(),
                            event_type: "warning".to_string(),
                            data_base64: None,
                            message: Some("Terminal session reached its maximum lifetime and is being stopped.".to_string()),
                            exit_code: None,
                            sequence_start: None,
                        });
                    }
                    match monitor_session.process_guard.terminate() {
                        Ok(()) => {
                            terminal_status = requested_status.to_string();
                            termination_sent = true;
                        }
                        Err(error) => {
                            terminal_status = "failed".to_string();
                            next_termination_attempt = Instant::now() + Duration::from_secs(2);
                            if !termination_warning_sent {
                                termination_warning_sent = true;
                                emit_event(&monitor_app, TerminalEvent {
                                    session_id: monitor_session_id.clone(),
                                    event_type: "warning".to_string(),
                                    data_base64: None,
                                    message: Some(format!("Could not stop terminal process tree; cleanup will be retried: {error}")),
                                    exit_code: None,
                                    sequence_start: None,
                                });
                            }
                        }
                    }
                }

                let wait_result = match monitor_session.child.lock() {
                    Ok(mut child) => child.try_wait(),
                    Err(_) => {
                        terminal_status = "failed".to_string();
                        failure_stop_requested = true;
                        child_poll_errors = child_poll_errors.saturating_add(1);
                        if !termination_warning_sent {
                            termination_warning_sent = true;
                            emit_event(&monitor_app, TerminalEvent {
                                session_id: monitor_session_id.clone(),
                                event_type: "warning".to_string(),
                                data_base64: None,
                                message: Some("Terminal process status became unavailable; cleanup will be attempted.".to_string()),
                                exit_code: None,
                                sequence_start: None,
                            });
                        }
                        if child_poll_errors >= 20 {
                            break;
                        }
                        thread::sleep(Duration::from_millis(250));
                        continue;
                    }
                };

                match wait_result {
                    Ok(Some(status)) => {
                        exit_code = Some(status.exit_code());
                        if !status.success() && terminal_status == "exited" {
                            terminal_status = "failed".to_string();
                        }
                        // On Windows, the shell may exit while a child still holds the PTY.
                        // Terminate the Job Object once to clean up the remaining descendants.
                        #[cfg(windows)]
                        if !termination_sent {
                            if let Err(error) = monitor_session.process_guard.terminate() {
                                terminal_status = "failed".to_string();
                                if !termination_warning_sent {
                                    emit_event(&monitor_app, TerminalEvent {
                                        session_id: monitor_session_id.clone(),
                                        event_type: "warning".to_string(),
                                        data_base64: None,
                                        message: Some(format!("Shell exited but descendant cleanup failed: {error}")),
                                        exit_code: None,
                                        sequence_start: None,
                                    });
                                }
                            }
                        }
                        break;
                    }
                    Ok(None) => {
                        child_poll_errors = 0;
                    }
                    Err(error) => {
                        terminal_status = "failed".to_string();
                        failure_stop_requested = true;
                        child_poll_errors = child_poll_errors.saturating_add(1);
                        if !termination_warning_sent {
                            termination_warning_sent = true;
                            emit_event(&monitor_app, TerminalEvent {
                                session_id: monitor_session_id.clone(),
                                event_type: "warning".to_string(),
                                data_base64: None,
                                message: Some(format!("Could not read terminal process status; cleanup will be attempted: {error}")),
                                exit_code: None,
                                sequence_start: None,
                            });
                        }
                        if child_poll_errors >= 20 {
                            break;
                        }
                    }
                }

                thread::sleep(if termination_sent { Duration::from_millis(100) } else { Duration::from_millis(250) });
            }

            update_status(&monitor_session, &terminal_status);
            emit_event(&monitor_app, TerminalEvent {
                session_id: monitor_session_id,
                event_type: "exit".to_string(),
                data_base64: None,
                message: Some(terminal_status),
                exit_code,
                sequence_start: None,
            });
        });
    if let Err(error) = monitor_spawn {
        let _ = session.process_guard.terminate();
        update_status(&session, "failed");
        sessions.remove(&session_id);
        return Err(format!("Could not start terminal process monitor: {error}"));
    }

    session.info()
}

#[tauri::command]
pub async fn create_terminal_session(
    app: AppHandle,
    db: State<'_, DatabaseState>,
    terminal_state: State<'_, TerminalState>,
    diagnostics: State<'_, DiagnosticsLogState>,
    request: CreateTerminalRequest,
) -> Result<TerminalSessionInfo, String> {
    diagnostics
        .track_async("terminal", "session_start", async {
            let pool = db.pool().await?;
            let root = project_root(pool, &request.project_id).await?;
            let app_handle = app.clone();
            let state = terminal_state.inner().clone();
            tauri::async_runtime::spawn_blocking(move || {
                create_session_sync(app_handle, state, request, root, None)
            })
            .await
            .map_err(|error| format!("Terminal startup worker failed: {error}"))?
        })
        .await
}

/// Start or reuse one bounded interactive PowerShell PTY owned by an Agent task.
/// The task/project pair is checked against the database before any process is spawned.
pub(crate) async fn create_agent_terminal_session(
    app: AppHandle,
    db: &DatabaseState,
    terminal_state: &TerminalState,
    project_id: &str,
    task_id: &str,
) -> Result<TerminalSessionInfo, String> {
    validate_project_id(project_id)?;
    validate_project_id(task_id)?;
    let pool = db.pool().await?;
    let root_path: Option<String> = sqlx::query_scalar(
        "SELECT p.root_path FROM agent_tasks t JOIN projects p ON p.id = t.project_id WHERE t.id = ? AND t.project_id = ? AND t.status = 'running'",
    )
    .bind(task_id)
    .bind(project_id)
    .fetch_optional(pool)
    .await
    .map_err(db_error)?;
    let root = PathBuf::from(root_path.ok_or_else(|| {
        "The Agent task is not running in the selected project. Terminal session creation was refused.".to_string()
    })?)
    .canonicalize()
    .map_err(|error| format!("The Agent project root is unavailable: {error}"))?;
    if !root.is_dir() {
        return Err("The Agent project root is not a directory.".to_string());
    }
    {
        let sessions = terminal_state
            .sessions
            .lock()
            .map_err(|_| "Terminal session registry is unavailable.".to_string())?;
        if let Some(existing) = sessions.values().find(|session| {
            session.agent_task_id.as_deref() == Some(task_id)
                && session
                    .info
                    .lock()
                    .map(|info| info.status == "running")
                    .unwrap_or(false)
        }) {
            return existing.info();
        }
    }
    let request = CreateTerminalRequest {
        project_id: project_id.to_string(),
        shell: "powershell".to_string(),
        working_directory: None,
        cols: 120,
        rows: 32,
        max_lifetime_seconds: Some(2 * 60 * 60),
    };
    let app_handle = app.clone();
    let state = terminal_state.clone();
    let agent_task_id = task_id.to_string();
    let info = tauri::async_runtime::spawn_blocking(move || {
        create_session_sync(app_handle, state, request, root, Some(agent_task_id))
    })
    .await
    .map_err(|error| format!("Agent PTY startup worker failed: {error}"))??;
    let still_running: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM agent_tasks WHERE id = ? AND project_id = ? AND status = 'running')"
    ).bind(task_id).bind(project_id).fetch_one(pool).await.map_err(db_error)?;
    if !still_running {
        let _ = stop_agent_task_sessions(terminal_state, task_id);
        return Err("The Agent task stopped while its PTY was starting. The new process tree was terminated.".to_string());
    }
    Ok(info)
}

fn agent_owned_session(
    terminal_state: &TerminalState,
    task_id: &str,
    session_id: &str,
) -> Result<Arc<TerminalSession>, String> {
    if task_id.is_empty() || task_id.len() > 80 || session_id.is_empty() || session_id.len() > 80 {
        return Err("Invalid Agent terminal task or session ID.".to_string());
    }
    let session = terminal_state.sessions.lock()
        .map_err(|_| "Terminal session registry is unavailable.".to_string())?
        .get(session_id)
        .cloned()
        .ok_or_else(|| "Agent terminal session no longer exists (the app may have restarted or the process exited). Create a fresh task-scoped session; do not replay previous command input automatically.".to_string())?;
    if session.agent_task_id.as_deref() != Some(task_id) {
        return Err("This terminal session does not belong to the active Agent task.".to_string());
    }
    Ok(session)
}

/// Agent shell input is always invoked only after the broker has claimed an approved tool.
pub(crate) fn write_agent_terminal_input(
    terminal_state: &TerminalState,
    task_id: &str,
    session_id: &str,
    data: &str,
) -> Result<(), String> {
    if data.is_empty() || data.len() > MAX_INPUT_BYTES || data.contains('\0') {
        return Err("Agent terminal input must contain 1 to 32,768 valid bytes.".to_string());
    }
    let session = agent_owned_session(terminal_state, task_id, session_id)?;
    if session.info()?.status != "running" || session.stop_requested.load(Ordering::Acquire) {
        return Err("Agent terminal session is not accepting input.".to_string());
    }
    let mut writer = session
        .writer
        .lock()
        .map_err(|_| "Terminal input stream is unavailable.".to_string())?;
    writer
        .write_all(data.as_bytes())
        .and_then(|_| writer.flush())
        .map_err(|error| format!("Could not write Agent terminal input: {error}"))
}

pub(crate) fn read_agent_terminal_output(
    terminal_state: &TerminalState,
    task_id: &str,
    session_id: &str,
    from_sequence: Option<u64>,
) -> Result<TerminalOutputSnapshot, String> {
    let session = agent_owned_session(terminal_state, task_id, session_id)?;
    let history = session
        .output_history
        .lock()
        .map_err(|_| "Terminal output replay buffer is unavailable.".to_string())?;
    history.snapshot_from(session_id.to_string(), from_sequence.unwrap_or(0))
}

pub(crate) fn stop_agent_task_sessions(
    terminal_state: &TerminalState,
    task_id: &str,
) -> Result<usize, String> {
    let _ = crate::sandbox::stop_task(task_id)?;
    let sessions = terminal_state
        .sessions
        .lock()
        .map_err(|_| "Terminal session registry is unavailable.".to_string())?;
    let mut stopped = 0;
    for session in sessions
        .values()
        .filter(|session| session.agent_task_id.as_deref() == Some(task_id))
    {
        if session.info()?.status == "running" {
            terminate_session(session)?;
            stopped += 1;
        }
    }
    Ok(stopped)
}

pub(crate) fn stop_agent_terminal_session(
    terminal_state: &TerminalState,
    task_id: &str,
    session_id: &str,
) -> Result<bool, String> {
    let session = agent_owned_session(terminal_state, task_id, session_id)?;
    if session.info()?.status != "running" {
        return Ok(false);
    }
    terminate_session(&session)?;
    Ok(true)
}

pub(crate) fn resize_agent_terminal_session(
    terminal_state: &TerminalState,
    task_id: &str,
    session_id: &str,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    validate_terminal_dimensions(cols, rows)?;
    let session = agent_owned_session(terminal_state, task_id, session_id)?;
    if session.info()?.status != "running" {
        return Ok(());
    }
    let master = session
        .master
        .lock()
        .map_err(|_| "Terminal control handle is unavailable.".to_string())?;
    master
        .resize(PtySize {
            rows,
            cols,
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|error| format!("Could not resize Agent terminal: {error}"))
}

#[tauri::command]
pub fn list_terminal_sessions(
    terminal_state: State<'_, TerminalState>,
) -> Result<Vec<TerminalSessionInfo>, String> {
    let sessions = terminal_state
        .sessions
        .lock()
        .map_err(|_| "Terminal session registry is unavailable.".to_string())?;
    let mut result = sessions
        .values()
        .map(|session| session.info())
        .collect::<Result<Vec<_>, _>>()?;
    result.sort_by_key(|item| item.started_at);
    Ok(result)
}

#[tauri::command]
pub fn get_terminal_output_snapshot(
    terminal_state: State<'_, TerminalState>,
    session_id: String,
) -> Result<TerminalOutputSnapshot, String> {
    if session_id.is_empty() || session_id.len() > 80 {
        return Err("Invalid terminal session ID.".to_string());
    }
    let session = terminal_state
        .sessions
        .lock()
        .map_err(|_| "Terminal session registry is unavailable.".to_string())?
        .get(&session_id)
        .cloned()
        .ok_or_else(|| "Terminal session was not found.".to_string())?;
    let history = session
        .output_history
        .lock()
        .map_err(|_| "Terminal output replay buffer is unavailable.".to_string())?;
    Ok(history.snapshot(session_id))
}

#[tauri::command]
pub fn write_terminal_input(
    terminal_state: State<'_, TerminalState>,
    session_id: String,
    data: String,
) -> Result<(), String> {
    if session_id.len() > 80 || data.len() > MAX_INPUT_BYTES {
        return Err("Terminal input exceeds the supported size.".to_string());
    }
    let session = terminal_state
        .sessions
        .lock()
        .map_err(|_| "Terminal session registry is unavailable.".to_string())?
        .get(&session_id)
        .cloned()
        .ok_or_else(|| "Terminal session was not found.".to_string())?;
    if session.info()?.status != "running" || session.stop_requested.load(Ordering::Acquire) {
        return Err(
            "Terminal session is not accepting input because it is stopping or has ended."
                .to_string(),
        );
    }
    let mut writer = session
        .writer
        .lock()
        .map_err(|_| "Terminal input stream is unavailable.".to_string())?;
    writer
        .write_all(data.as_bytes())
        .map_err(|error| format!("Could not write terminal input: {error}"))?;
    writer
        .flush()
        .map_err(|error| format!("Could not flush terminal input: {error}"))
}

#[tauri::command]
pub fn resize_terminal_session(
    terminal_state: State<'_, TerminalState>,
    session_id: String,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    validate_terminal_dimensions(cols, rows)?;
    let session = terminal_state
        .sessions
        .lock()
        .map_err(|_| "Terminal session registry is unavailable.".to_string())?
        .get(&session_id)
        .cloned()
        .ok_or_else(|| "Terminal session was not found.".to_string())?;
    if session.info()?.status != "running" {
        return Ok(());
    }
    let master = session
        .master
        .lock()
        .map_err(|_| "Terminal control handle is unavailable.".to_string())?;
    master
        .resize(PtySize {
            rows,
            cols,
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|error| format!("Could not resize terminal: {error}"))
}

#[tauri::command]
pub async fn stop_terminal_session(
    terminal_state: State<'_, TerminalState>,
    diagnostics: State<'_, DiagnosticsLogState>,
    session_id: String,
) -> Result<bool, String> {
    diagnostics
        .track_async("terminal", "session_stop", async {
            let session = terminal_state
                .sessions
                .lock()
                .map_err(|_| "Terminal session registry is unavailable.".to_string())?
                .get(&session_id)
                .cloned();
            let Some(session) = session else {
                return Ok(false);
            };
            if session.info()?.status != "running" {
                return Ok(false);
            }
            let session_for_stop = session.clone();
            tauri::async_runtime::spawn_blocking(move || terminate_session(&session_for_stop))
                .await
                .map_err(|error| format!("Terminal stop worker failed: {error}"))??;
            Ok(true)
        })
        .await
}

#[tauri::command]
pub fn close_terminal_session(
    terminal_state: State<'_, TerminalState>,
    session_id: String,
) -> Result<bool, String> {
    let mut sessions = terminal_state
        .sessions
        .lock()
        .map_err(|_| "Terminal session registry is unavailable.".to_string())?;
    let Some(session) = sessions.get(&session_id) else {
        return Ok(false);
    };
    let status = session.info()?.status;
    if status == "running" {
        return Err("Stop the terminal session before closing its tab.".to_string());
    }
    // On Windows, closing a terminal tab also cleans up any remaining Job Object
    // descendants, including a child that outlived the interactive shell process.
    #[cfg(windows)]
    session.process_guard.terminate()?;
    sessions.remove(&session_id);
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_parent_and_absolute_working_directories() {
        let root = std::env::temp_dir();
        assert!(resolve_working_directory(&root, Some("..\\outside")).is_err());
        assert!(resolve_working_directory(&root, Some("C:\\outside")).is_err());
    }

    #[test]
    fn accepts_only_supported_shell_identifiers() {
        assert!(shell_command("bash").is_err());
        assert!(shell_command("powershell.exe").is_err());
        assert!(shell_command("cmd /c whoami").is_err());
    }

    #[test]
    fn validates_terminal_dimensions_and_lifetime_boundaries() {
        assert!(validate_terminal_dimensions(19, 40).is_err());
        assert!(validate_terminal_dimensions(120, 4).is_err());
        assert!(validate_terminal_dimensions(120, 40).is_ok());
        assert_eq!(
            validate_session_lifetime(None).unwrap(),
            DEFAULT_SESSION_LIFETIME_SECONDS
        );
        assert!(validate_session_lifetime(Some(MIN_SESSION_LIFETIME_SECONDS - 1)).is_err());
        assert!(validate_session_lifetime(Some(MAX_SESSION_LIFETIME_SECONDS + 1)).is_err());
        assert!(validate_session_lifetime(Some(MAX_SESSION_LIFETIME_SECONDS)).is_ok());
    }

    #[test]
    fn agent_terminal_output_replay_starts_at_requested_sequence() {
        let mut history = TerminalOutputHistory::default();
        assert_eq!(history.append(b"first"), 0);
        assert_eq!(history.append(b"-second"), 5);
        let snapshot = history.snapshot_from("session".to_string(), 5).unwrap();
        let decoded = BASE64.decode(snapshot.data_base64).unwrap();
        assert_eq!(decoded, b"-second");
        assert_eq!(snapshot.from_sequence, 5);
        assert_eq!(snapshot.through_sequence, 12);
        assert!(!snapshot.truncated);
        assert!(history.snapshot_from("session".to_string(), 13).is_err());
    }

    #[test]
    fn terminal_output_history_replays_a_bounded_tail_with_byte_sequences() {
        let mut history = TerminalOutputHistory::default();
        assert_eq!(history.append(b"first"), 0);
        assert_eq!(history.append(b"-second"), 5);

        let initial = history.snapshot("session".to_string());
        assert_eq!(initial.from_sequence, 0);
        assert_eq!(initial.through_sequence, 12);
        assert!(!initial.truncated);
        assert_eq!(BASE64.decode(initial.data_base64).unwrap(), b"first-second");

        let chunk_size = 16 * 1024;
        let chunk_count = MAX_REPLAY_OUTPUT_BYTES / chunk_size + 2;
        for index in 0..chunk_count {
            let chunk = vec![b'x' + (index % 2) as u8; chunk_size];
            history.append(&chunk);
        }
        let bounded = history.snapshot("session".to_string());
        assert_eq!(
            bounded.through_sequence,
            12 + (chunk_count * chunk_size) as u64
        );
        assert_eq!(bounded.from_sequence, 12 + (chunk_size * 2) as u64);
        assert!(bounded.truncated);
        let replay = BASE64.decode(bounded.data_base64).unwrap();
        assert_eq!(replay.len(), MAX_REPLAY_OUTPUT_BYTES);
        assert!(replay.chunks(chunk_size).enumerate().all(|(index, chunk)| {
            chunk
                .iter()
                .all(|byte| *byte == b'x' + ((index + 2) % 2) as u8)
        }));
    }

    #[test]
    fn resolves_a_valid_existing_project_subfolder() {
        let root = std::env::temp_dir().join(format!("xyloraq-terminal-test-{}", Uuid::new_v4()));
        let nested = root.join("nested");
        std::fs::create_dir_all(&nested).unwrap();
        let canonical_root = root.canonicalize().unwrap();
        let resolved = resolve_working_directory(&canonical_root, Some("nested")).unwrap();
        assert_eq!(resolved, nested.canonicalize().unwrap());
        let _ = std::fs::remove_dir_all(root);
    }

    #[cfg(unix)]
    #[test]
    fn rejects_a_symlink_that_resolves_outside_the_project() {
        use std::os::unix::fs::symlink;
        let root = std::env::temp_dir().join(format!("xyloraq-terminal-root-{}", Uuid::new_v4()));
        let outside =
            std::env::temp_dir().join(format!("xyloraq-terminal-outside-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        std::fs::create_dir_all(&outside).unwrap();
        symlink(&outside, root.join("escape")).unwrap();
        let canonical_root = root.canonicalize().unwrap();
        assert!(resolve_working_directory(&canonical_root, Some("escape")).is_err());
        let _ = std::fs::remove_dir_all(root);
        let _ = std::fs::remove_dir_all(outside);
    }
}
