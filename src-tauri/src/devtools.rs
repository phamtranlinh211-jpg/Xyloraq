//! Fixed Git diagnostics and user-approved project checks, plus bounded Agent terminal execution.
//!
//! The ordinary developer-check API remains an allowlist. The Agent-only terminal
//! runner accepts a command string only after the Agent broker has persisted a
//! per-command approval; it runs in the selected project root with bounded output,
//! a hard timeout and Windows Job Object process-tree containment.

use std::{
    collections::HashMap,
    io::Read,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{Arc, Mutex},
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use serde::Serialize;
use serde_json::Value;
use sqlx::SqlitePool;
use tauri::State;
use uuid::Uuid;

use crate::storage::DatabaseState;

const MAX_OUTPUT_BYTES: usize = 1_500_000;
const GIT_TIMEOUT_SECONDS: u64 = 30;
const CHECK_TIMEOUT_SECONDS: u64 = 10 * 60;
const PROPOSAL_LIFETIME_SECONDS: u64 = 90;

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
        .min(i64::MAX as u128) as i64
}

fn db_error(error: sqlx::Error) -> String {
    format!("Developer tools database lookup failed: {error}")
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeveloperCommandResult {
    pub project_id: String,
    pub action: String,
    pub command_label: String,
    pub exit_code: Option<i32>,
    pub success: bool,
    pub timed_out: bool,
    pub truncated: bool,
    pub stdout: String,
    pub stderr: String,
    pub duration_ms: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AvailableProjectCheck {
    pub id: String,
    pub label: String,
    pub command_preview: String,
    pub warning: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectCheckProposal {
    pub proposal_id: String,
    pub project_id: String,
    pub action: String,
    pub command_preview: String,
    pub warning: String,
    pub expires_at: i64,
}

#[derive(Debug, Clone)]
struct StoredProposal {
    project_id: String,
    root_path: PathBuf,
    action: CheckAction,
    expires_at: i64,
}

#[derive(Debug, Clone, Copy)]
enum CheckAction {
    CargoTest,
    NpmTest,
    NpmBuild,
    Pytest,
}

impl CheckAction {
    fn parse(value: &str) -> Result<Self, String> {
        match value {
            "cargo-test" => Ok(Self::CargoTest),
            "npm-test" => Ok(Self::NpmTest),
            "npm-build" => Ok(Self::NpmBuild),
            "pytest" => Ok(Self::Pytest),
            _ => Err("Unsupported project check.".to_string()),
        }
    }

    fn id(self) -> &'static str {
        match self {
            Self::CargoTest => "cargo-test",
            Self::NpmTest => "npm-test",
            Self::NpmBuild => "npm-build",
            Self::Pytest => "pytest",
        }
    }

    fn label(self) -> &'static str {
        match self {
            Self::CargoTest => "Rust tests",
            Self::NpmTest => "Node.js tests",
            Self::NpmBuild => "Node.js production build",
            Self::Pytest => "Python tests",
        }
    }

    fn preview(self) -> &'static str {
        match self {
            Self::CargoTest => "cargo test",
            Self::NpmTest => "npm test",
            Self::NpmBuild => "npm run build",
            Self::Pytest => "python -m pytest",
        }
    }

    fn command(self) -> (String, Vec<String>) {
        match self {
            Self::CargoTest => ("cargo".to_string(), vec!["test".to_string()]),
            Self::NpmTest => npm_command("npm test"),
            Self::NpmBuild => npm_command("npm run build"),
            Self::Pytest => (
                "python".to_string(),
                vec!["-m".to_string(), "pytest".to_string()],
            ),
        }
    }

    fn warning(self) -> &'static str {
        match self {
            Self::CargoTest => "This starts Cargo and build scripts from the project. Those scripts can execute code with your Windows user privileges.",
            Self::NpmTest | Self::NpmBuild => "This runs scripts defined by this project's package.json. npm lifecycle scripts can execute arbitrary project code with your Windows user privileges.",
            Self::Pytest => "This starts Python and project test code with your Windows user privileges. Tests may read or modify files and access the network.",
        }
    }
}

#[cfg(windows)]
fn npm_command(command_text: &str) -> (String, Vec<String>) {
    let root = std::env::var_os("SystemRoot")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(r"C:\Windows"));
    (
        root.join(r"System32\cmd.exe")
            .to_string_lossy()
            .into_owned(),
        vec!["/D".into(), "/S".into(), "/C".into(), command_text.into()],
    )
}

#[cfg(not(windows))]
fn npm_command(command_text: &str) -> (String, Vec<String>) {
    let args = if command_text == "npm test" {
        vec!["test".into()]
    } else {
        vec!["run".into(), "build".into()]
    };
    ("npm".into(), args)
}

#[derive(Default, Clone)]
pub struct DeveloperState {
    proposals: Arc<Mutex<HashMap<String, StoredProposal>>>,
    running_projects: Arc<Mutex<std::collections::HashSet<String>>>,
}

struct RunningProjectGuard {
    state: DeveloperState,
    project_id: String,
}

impl Drop for RunningProjectGuard {
    fn drop(&mut self) {
        if let Ok(mut running) = self.state.running_projects.lock() {
            running.remove(&self.project_id);
        }
    }
}

async fn project_root(pool: &SqlitePool, project_id: &str) -> Result<PathBuf, String> {
    if project_id.is_empty() || project_id.len() > 80 {
        return Err("Invalid project ID.".to_string());
    }
    let root: Option<String> = sqlx::query_scalar("SELECT root_path FROM projects WHERE id = ?")
        .bind(project_id)
        .fetch_optional(pool)
        .await
        .map_err(db_error)?;
    let root = root.ok_or_else(|| "Project not found.".to_string())?;
    let canonical = PathBuf::from(root)
        .canonicalize()
        .map_err(|error| format!("Project folder is unavailable: {error}"))?;
    if !canonical.is_dir() {
        return Err("Project root is no longer a directory.".to_string());
    }
    Ok(canonical)
}

fn package_has_script(root: &Path, name: &str) -> bool {
    let package = root.join("package.json");
    let Ok(contents) = std::fs::read_to_string(package) else {
        return false;
    };
    let Ok(json) = serde_json::from_str::<Value>(&contents) else {
        return false;
    };
    json.get("scripts")
        .and_then(Value::as_object)
        .and_then(|scripts| scripts.get(name))
        .and_then(Value::as_str)
        .map(|script| !script.trim().is_empty())
        .unwrap_or(false)
}

fn checks_for_root(root: &Path) -> Vec<AvailableProjectCheck> {
    let mut checks = Vec::new();
    for action in [
        CheckAction::CargoTest,
        CheckAction::NpmTest,
        CheckAction::NpmBuild,
        CheckAction::Pytest,
    ] {
        let available = match action {
            CheckAction::CargoTest => root.join("Cargo.toml").is_file(),
            CheckAction::NpmTest => package_has_script(root, "test"),
            CheckAction::NpmBuild => package_has_script(root, "build"),
            CheckAction::Pytest => {
                root.join("pytest.ini").is_file()
                    || root.join("pyproject.toml").is_file()
                    || root.join("tests").is_dir()
            }
        };
        if available {
            checks.push(AvailableProjectCheck {
                id: action.id().to_string(),
                label: action.label().to_string(),
                command_preview: action.preview().to_string(),
                warning: action.warning().to_string(),
            });
        }
    }
    checks
}

fn git_diagnostic_args(operation: &str) -> Result<(Vec<String>, &'static str), String> {
    let common = vec![
        "--no-pager".into(),
        "-c".into(),
        "core.fsmonitor=false".into(),
    ];
    let (tail, label): (Vec<&str>, &'static str) = match operation {
        "status" => (vec!["status", "--short", "--branch"], "git status"),
        "diff" => (
            vec!["diff", "--no-ext-diff", "--no-textconv", "--unified=3"],
            "git diff",
        ),
        "log" => (vec!["log", "-8", "--oneline", "--decorate"], "git log -8"),
        _ => return Err("Unsupported Git diagnostic.".to_string()),
    };
    let mut args = common;
    args.extend(tail.into_iter().map(str::to_string));
    Ok((args, label))
}

fn add_safe_environment(command: &mut Command) {
    command.env_clear();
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
}

#[cfg(windows)]
struct ProjectCheckJob {
    handle: usize,
}

#[cfg(windows)]
impl ProjectCheckJob {
    fn attach(child: &mut std::process::Child) -> Result<Self, String> {
        use std::{ffi::c_void, mem::size_of, os::windows::io::AsRawHandle};
        use windows_sys::Win32::{
            Foundation::{CloseHandle, HANDLE},
            System::JobObjects::{
                AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
                SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
                JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
            },
        };

        // A private Job Object ensures project scripts cannot leave background
        // descendants holding the captured stdout/stderr pipes after the parent exits.
        // If a very short command has already exited, fail closed: it is too late to
        // guarantee that any descendants it created were assigned to the job.
        if child
            .try_wait()
            .map_err(|error| {
                format!("Could not inspect project-check process before containment: {error}")
            })?
            .is_some()
        {
            return Err("The project-check process exited before Job Object containment could be established. Retry the check; child-process cleanup could not be verified.".to_string());
        }
        let job = unsafe { CreateJobObjectW(std::ptr::null(), std::ptr::null()) };
        if job.is_null() {
            return Err(format!(
                "Could not create project-check Job Object: {}",
                std::io::Error::last_os_error()
            ));
        }
        let mut info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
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
            unsafe { CloseHandle(job) };
            return Err(format!(
                "Could not configure project-check Job Object: {error}"
            ));
        }
        let process = child.as_raw_handle() as HANDLE;
        let assigned = unsafe { AssignProcessToJobObject(job, process) };
        if assigned == 0 {
            let error = std::io::Error::last_os_error();
            unsafe { CloseHandle(job) };
            return Err(format!(
                "Could not attach project-check process to Job Object: {error}"
            ));
        }
        Ok(Self {
            handle: job as usize,
        })
    }

    fn terminate(&self) -> Result<(), String> {
        use windows_sys::Win32::System::JobObjects::TerminateJobObject;
        let result = unsafe { TerminateJobObject(self.handle as *mut _, 1) };
        if result == 0 {
            return Err(format!(
                "Could not terminate project-check process tree: {}",
                std::io::Error::last_os_error()
            ));
        }
        Ok(())
    }
}

#[cfg(windows)]
impl Drop for ProjectCheckJob {
    fn drop(&mut self) {
        use windows_sys::Win32::Foundation::CloseHandle;
        if self.handle != 0 {
            // KILL_ON_JOB_CLOSE also cleans up descendants when the main command exits normally.
            unsafe { CloseHandle(self.handle as *mut _) };
            self.handle = 0;
        }
    }
}

fn kill_process_tree(child: &mut std::process::Child) -> Result<(), String> {
    let pid = child.id();
    let mut termination_errors = Vec::new();

    #[cfg(windows)]
    {
        let root = std::env::var_os("SystemRoot")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from(r"C:\Windows"));
        let taskkill = root.join(r"System32\taskkill.exe");
        match Command::new(taskkill)
            .args(["/PID", &pid.to_string(), "/T", "/F"])
            .output()
        {
            Ok(output) if output.status.success() => return Ok(()),
            Ok(output) => {
                if child.try_wait().ok().flatten().is_some() {
                    return Ok(());
                }
                termination_errors.push(format!(
                    "taskkill returned {}: {}",
                    output.status,
                    String::from_utf8_lossy(&output.stderr).trim()
                ));
            }
            Err(error) => termination_errors.push(format!("taskkill could not start: {error}")),
        }
    }

    if child
        .try_wait()
        .map_err(|error| format!("Could not inspect process {pid}: {error}"))?
        .is_some()
    {
        return Ok(());
    }

    if let Err(error) = child.kill() {
        termination_errors.push(format!("direct process termination failed: {error}"));
    }
    match child.wait() {
        Ok(_) => Ok(()),
        Err(error) => {
            termination_errors.push(format!("waiting for process termination failed: {error}"));
            Err(format!(
                "Could not fully stop process tree for PID {pid}: {}",
                termination_errors.join("; ")
            ))
        }
    }
}

fn collect_pipe<R: Read + Send + 'static>(mut pipe: R) -> thread::JoinHandle<(Vec<u8>, bool)> {
    thread::spawn(move || {
        let mut collected = Vec::with_capacity(32 * 1024);
        let mut truncated = false;
        let mut buffer = [0_u8; 16 * 1024];
        loop {
            match pipe.read(&mut buffer) {
                Ok(0) => break,
                Ok(count) => {
                    let available = MAX_OUTPUT_BYTES.saturating_sub(collected.len());
                    let keep = available.min(count);
                    collected.extend_from_slice(&buffer[..keep]);
                    if keep < count {
                        truncated = true;
                    }
                }
                Err(_) => break,
            }
        }
        (collected, truncated)
    })
}

#[cfg(windows)]
fn powershell_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "''"))
}

#[cfg(windows)]
fn run_bounded_command(
    root: PathBuf,
    program: String,
    args: Vec<String>,
    timeout_seconds: u64,
    project_id: String,
    action: String,
    command_label: String,
    _contain_process_tree: bool,
) -> Result<DeveloperCommandResult, String> {
    let invocation = if args.is_empty() {
        format!("& {}; exit $LASTEXITCODE", powershell_quote(&program))
    } else {
        let arguments = args
            .iter()
            .map(|value| powershell_quote(value))
            .collect::<Vec<_>>()
            .join(" ");
        format!(
            "& {} {}; exit $LASTEXITCODE",
            powershell_quote(&program),
            arguments
        )
    };
    let result = crate::sandbox::run_command(root, &invocation, timeout_seconds, None)?;
    Ok(DeveloperCommandResult {
        project_id,
        action,
        command_label,
        exit_code: result.exit_code,
        success: result.exit_code == Some(0) && !result.timed_out,
        timed_out: result.timed_out,
        truncated: result.truncated,
        stdout: result.stdout,
        stderr: result.stderr,
        duration_ms: result.duration_ms,
    })
}

#[cfg(not(windows))]
fn run_bounded_command(
    root: PathBuf,
    program: String,
    args: Vec<String>,
    timeout_seconds: u64,
    project_id: String,
    action: String,
    command_label: String,
    contain_process_tree: bool,
) -> Result<DeveloperCommandResult, String> {
    let started = Instant::now();
    let mut command = Command::new(&program);
    command
        .args(&args)
        .current_dir(&root)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    add_safe_environment(&mut command);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NEW_PROCESS_GROUP | CREATE_NO_WINDOW);
    }

    let mut child = command
        .spawn()
        .map_err(|error| format!("Could not start {command_label}: {error}"))?;
    #[cfg(windows)]
    let process_job = if contain_process_tree {
        match ProjectCheckJob::attach(&mut child) {
            Ok(job) => Some(job),
            Err(error) => {
                let cleanup = kill_process_tree(&mut child);
                return Err(match cleanup {
                    Ok(()) => error,
                    Err(cleanup_error) => {
                        format!("{error}. Emergency process cleanup also failed: {cleanup_error}")
                    }
                });
            }
        }
    } else {
        None
    };
    #[cfg(not(windows))]
    let _ = contain_process_tree;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Could not capture command output.".to_string())?;
    let stderr = child
        .stderr
        .take()
        .ok_or_else(|| "Could not capture command errors.".to_string())?;
    let stdout_reader = collect_pipe(stdout);
    let stderr_reader = collect_pipe(stderr);

    let deadline = started + Duration::from_secs(timeout_seconds);
    let mut timed_out = false;
    let mut cleanup_warning: Option<String> = None;
    let status = loop {
        if let Some(status) = child
            .try_wait()
            .map_err(|error| format!("Could not check {command_label}: {error}"))?
        {
            break Some(status);
        }
        if Instant::now() >= deadline {
            timed_out = true;
            #[cfg(windows)]
            if let Some(job) = process_job.as_ref() {
                if let Err(error) = job.terminate() {
                    // Dropping the Job Object below still invokes KILL_ON_JOB_CLOSE.
                    cleanup_warning = Some(error);
                }
            } else if let Err(error) = child.kill() {
                cleanup_warning = Some(format!(
                    "Could not terminate the Git diagnostic process: {error}"
                ));
            }
            #[cfg(not(windows))]
            kill_process_tree(&mut child)?;
            break child.try_wait().ok().flatten();
        }
        thread::sleep(Duration::from_millis(150));
    };

    // Close the Windows Job Object before joining the output readers. If a script's
    // parent exited but a descendant inherited stdout/stderr, KILL_ON_JOB_CLOSE
    // closes those pipe handles and prevents an unbounded join.
    #[cfg(windows)]
    drop(process_job);

    let status = if status.is_some() {
        status
    } else {
        let wait_deadline = Instant::now() + Duration::from_secs(5);
        loop {
            match child.try_wait() {
                Ok(Some(status)) => break Some(status),
                Ok(None) if Instant::now() < wait_deadline => {
                    thread::sleep(Duration::from_millis(50))
                }
                Ok(None) => {
                    if cleanup_warning.is_none() {
                        cleanup_warning = Some(
                            "The process did not report exit within 5 seconds after cleanup."
                                .to_string(),
                        );
                    }
                    break None;
                }
                Err(error) => {
                    if cleanup_warning.is_none() {
                        cleanup_warning = Some(format!(
                            "Could not confirm process exit after cleanup: {error}"
                        ));
                    }
                    break None;
                }
            }
        }
    };

    let (stdout_bytes, stdout_truncated) = stdout_reader
        .join()
        .map_err(|_| "The stdout reader failed.".to_string())?;
    let (stderr_bytes, stderr_truncated) = stderr_reader
        .join()
        .map_err(|_| "The stderr reader failed.".to_string())?;
    let stdout = String::from_utf8_lossy(&stdout_bytes).into_owned();
    let mut stderr = String::from_utf8_lossy(&stderr_bytes).into_owned();
    if let Some(warning) = cleanup_warning {
        if !stderr.is_empty() && !stderr.ends_with('\n') {
            stderr.push('\n');
        }
        stderr.push_str("Process cleanup warning: ");
        stderr.push_str(&warning);
    }
    let exit_code = status.as_ref().map(|value| value.code().unwrap_or(-1));
    let success = status
        .as_ref()
        .map(|value| value.success())
        .unwrap_or(false)
        && !timed_out;

    Ok(DeveloperCommandResult {
        project_id,
        action,
        command_label,
        exit_code,
        success,
        timed_out,
        truncated: stdout_truncated || stderr_truncated,
        stdout,
        stderr,
        duration_ms: started.elapsed().as_millis().min(u64::MAX as u128) as u64,
    })
}

/// Execute an Agent-approved command through the same bounded process runner used by
/// project checks. Commands are always approval-gated by the Agent broker.
pub(crate) fn run_agent_terminal_command(
    root: PathBuf,
    command: String,
    timeout_seconds: u64,
    project_id: String,
    task_id: String,
) -> Result<DeveloperCommandResult, String> {
    if command.trim().is_empty() || command.len() > 8_192 || command.contains('\0') {
        return Err("Terminal command must contain 1 to 8,192 valid characters.".to_string());
    }
    if !(1..=120).contains(&timeout_seconds) {
        return Err("Terminal command timeout must be between 1 and 120 seconds.".to_string());
    }
    let current_root = root
        .canonicalize()
        .map_err(|error| format!("Project root is no longer available: {error}"))?;
    if current_root != root || !current_root.is_dir() {
        return Err("Project root changed or is not a directory. Review the project before running a command.".to_string());
    }
    #[cfg(windows)]
    {
        let result =
            crate::sandbox::run_command(current_root, &command, timeout_seconds, Some(&task_id))?;
        return Ok(DeveloperCommandResult {
            project_id,
            action: "terminal.run_command".to_string(),
            command_label: "Agent command in Windows Sandbox".to_string(),
            exit_code: result.exit_code,
            success: result.exit_code == Some(0) && !result.timed_out,
            timed_out: result.timed_out,
            truncated: result.truncated,
            stdout: result.stdout,
            stderr: result.stderr,
            duration_ms: result.duration_ms,
        });
    }
    #[cfg(not(windows))]
    {
        let _ = (current_root, command, timeout_seconds, task_id);
        Err("Agent terminal command execution is currently supported only on Windows.".to_string())
    }
}

async fn agent_task_terminal_workspace(
    pool: &SqlitePool,
    task_id: &str,
) -> Result<PathBuf, String> {
    if task_id.trim().is_empty() || task_id.len() > 80 {
        return Err("Invalid Agent task ID for Sandbox terminal startup.".into());
    }
    let row: Option<(String, Option<String>, Option<String>, Option<bool>, String, String)> = sqlx::query_as(
        "SELECT p.root_path, t.workspace_scope_id, ws.canonical_path, ws.write_access, t.status, t.project_id FROM agent_tasks t JOIN projects p ON p.id = t.project_id LEFT JOIN workspace_scopes ws ON ws.id = t.workspace_scope_id AND ws.revoked_at IS NULL WHERE t.id = ?"
    )
    .bind(task_id)
    .fetch_optional(pool)
    .await
    .map_err(db_error)?;
    let Some((project_root, scope_id, scoped_path, scoped_write_access, status, project_id)) = row
    else {
        return Err("Agent task was not found.".into());
    };
    if !matches!(
        status.as_str(),
        "queued" | "planning" | "ready" | "running" | "paused" | "interrupted"
    ) {
        return Err("Persistent Sandbox terminal can only start for an active Agent task.".into());
    }
    let selected = match (scope_id, scoped_path, scoped_write_access) {
        (Some(_), Some(path), Some(true)) => PathBuf::from(path),
        (Some(_), Some(_), _) => {
            return Err(
                "The Agent task workspace is read-only; persistent terminal startup is refused."
                    .into(),
            )
        }
        (Some(_), None, _) => return Err(
            "The Agent task workspace permission was revoked; Sandbox terminal startup is refused."
                .into(),
        ),
        (None, _, _) => {
            let write_access: Option<bool> = sqlx::query_scalar(
                "SELECT write_access FROM project_permissions WHERE project_id = ?",
            )
            .bind(&project_id)
            .fetch_optional(pool)
            .await
            .map_err(db_error)?;
            if write_access != Some(true) {
                return Err("The project does not grant write access; persistent terminal startup is refused.".into());
            }
            PathBuf::from(project_root)
        }
    };
    let canonical = selected
        .canonicalize()
        .map_err(|error| format!("Agent task workspace is unavailable: {error}"))?;
    if canonical != selected || !canonical.is_dir() {
        return Err("Agent task workspace changed or is not a directory.".into());
    }
    Ok(canonical)
}

#[tauri::command]
pub async fn sandbox_terminal_start(
    db: State<'_, DatabaseState>,
    task_id: String,
) -> Result<Value, String> {
    let pool = db.pool().await?;
    let workspace = agent_task_terminal_workspace(pool, &task_id).await?;
    tauri::async_runtime::spawn_blocking(move || {
        crate::sandbox::start_terminal_session(&task_id, workspace)
    })
    .await
    .map_err(|error| format!("Sandbox terminal startup worker failed: {error}"))?
}

#[tauri::command]
pub async fn sandbox_terminal_validate(
    db: State<'_, DatabaseState>,
    task_id: String,
) -> Result<Value, String> {
    let pool = db.pool().await?;
    let workspace = match agent_task_terminal_workspace(pool, &task_id).await {
        Ok(workspace) => workspace,
        Err(error) => {
            let _ = tauri::async_runtime::spawn_blocking({
                let task_id = task_id.clone();
                move || crate::sandbox::close_terminal_session(&task_id)
            })
            .await;
            return Err(error);
        }
    };
    let validate_task_id = task_id.clone();
    let matches = tauri::async_runtime::spawn_blocking(move || {
        crate::sandbox::terminal_session_matches(&validate_task_id, &workspace)
    })
    .await
    .map_err(|error| format!("Sandbox terminal validation worker failed: {error}"))??;
    if !matches {
        let _ = tauri::async_runtime::spawn_blocking({
            let task_id = task_id.clone();
            move || crate::sandbox::close_terminal_session(&task_id)
        })
        .await;
        return Err("Persistent Sandbox terminal no longer matches the active task workspace and was closed.".into());
    }
    Ok(serde_json::json!({ "status": "ready" }))
}

#[tauri::command]
pub async fn sandbox_terminal_run(
    db: State<'_, DatabaseState>,
    task_id: String,
    command: String,
    timeout_seconds: u64,
) -> Result<Value, String> {
    let pool = db.pool().await?;
    let workspace = match agent_task_terminal_workspace(pool, &task_id).await {
        Ok(workspace) => workspace,
        Err(error) => {
            let _ = tauri::async_runtime::spawn_blocking({
                let task_id = task_id.clone();
                move || crate::sandbox::close_terminal_session(&task_id)
            })
            .await;
            return Err(error);
        }
    };
    let run_task_id = task_id.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        crate::sandbox::run_terminal_command(&run_task_id, &workspace, &command, timeout_seconds)
    })
    .await
    .map_err(|error| format!("Sandbox terminal command worker failed: {error}"))?;
    if result
        .as_ref()
        .err()
        .is_some_and(|error| error.contains("workspace changed"))
    {
        let _ = tauri::async_runtime::spawn_blocking({
            let task_id = task_id.clone();
            move || crate::sandbox::close_terminal_session(&task_id)
        })
        .await;
    }
    result
}

#[tauri::command]
pub async fn sandbox_terminal_poll(
    db: State<'_, DatabaseState>,
    task_id: String,
    run_id: String,
) -> Result<Value, String> {
    let pool = db.pool().await?;
    let workspace = match agent_task_terminal_workspace(pool, &task_id).await {
        Ok(workspace) => workspace,
        Err(_) => {
            let _ = tauri::async_runtime::spawn_blocking({
                let task_id = task_id.clone();
                move || crate::sandbox::close_terminal_session(&task_id)
            })
            .await;
            return Err("The Agent task ended or its write workspace was revoked; the persistent Sandbox terminal was closed.".into());
        }
    };
    let poll_task_id = task_id.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        crate::sandbox::poll_terminal_command(&poll_task_id, &workspace, &run_id)
    })
    .await
    .map_err(|error| format!("Sandbox terminal poll worker failed: {error}"))?;
    if result.is_err() {
        let _ = tauri::async_runtime::spawn_blocking({
            let task_id = task_id.clone();
            move || crate::sandbox::close_terminal_session(&task_id)
        })
        .await;
    }
    result
}

#[tauri::command]
pub async fn sandbox_terminal_input(
    db: State<'_, DatabaseState>,
    task_id: String,
    run_id: String,
    data: String,
) -> Result<(), String> {
    let pool = db.pool().await?;
    let workspace = match agent_task_terminal_workspace(pool, &task_id).await {
        Ok(workspace) => workspace,
        Err(error) => {
            let _ = tauri::async_runtime::spawn_blocking({
                let task_id = task_id.clone();
                move || crate::sandbox::close_terminal_session(&task_id)
            })
            .await;
            return Err(error);
        }
    };
    let input_task_id = task_id.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        crate::sandbox::write_terminal_input(&input_task_id, &workspace, &run_id, &data)
    })
    .await
    .map_err(|error| format!("Sandbox terminal input worker failed: {error}"))?;
    if result
        .as_ref()
        .err()
        .is_some_and(|error| error.contains("workspace changed"))
    {
        let _ = tauri::async_runtime::spawn_blocking({
            let task_id = task_id.clone();
            move || crate::sandbox::close_terminal_session(&task_id)
        })
        .await;
    }
    result
}

#[tauri::command]
pub async fn sandbox_terminal_stop(task_id: String, run_id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        crate::sandbox::stop_terminal_command(&task_id, &run_id)
    })
    .await
    .map_err(|error| format!("Sandbox terminal Stop worker failed: {error}"))?
}

#[tauri::command]
pub async fn sandbox_terminal_close(task_id: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || crate::sandbox::close_terminal_session(&task_id))
        .await
        .map_err(|error| format!("Sandbox terminal close worker failed: {error}"))?
}

#[tauri::command]
pub async fn list_available_project_checks(
    db: State<'_, DatabaseState>,
    project_id: String,
) -> Result<Vec<AvailableProjectCheck>, String> {
    let pool = db.pool().await?;
    let root = project_root(pool, &project_id).await?;
    tauri::async_runtime::spawn_blocking(move || Ok(checks_for_root(&root)))
        .await
        .map_err(|error| format!("Project check discovery failed: {error}"))?
}

#[tauri::command]
pub async fn inspect_project_git(
    db: State<'_, DatabaseState>,
    project_id: String,
    operation: String,
) -> Result<DeveloperCommandResult, String> {
    let (args, label) = git_diagnostic_args(&operation)?;
    let pool = db.pool().await?;
    let root = project_root(pool, &project_id).await?;
    tauri::async_runtime::spawn_blocking(move || {
        run_bounded_command(
            root,
            "git".into(),
            args,
            GIT_TIMEOUT_SECONDS,
            project_id,
            operation,
            label.into(),
            false,
        )
    })
    .await
    .map_err(|error| format!("Git diagnostic worker failed: {error}"))?
}

#[tauri::command]
pub async fn prepare_project_check(
    db: State<'_, DatabaseState>,
    developer_state: State<'_, DeveloperState>,
    project_id: String,
    action: String,
) -> Result<ProjectCheckProposal, String> {
    let action = CheckAction::parse(&action)?;
    let pool = db.pool().await?;
    let root = project_root(pool, &project_id).await?;
    if !checks_for_root(&root)
        .iter()
        .any(|check| check.id == action.id())
    {
        return Err("This check is not available for the selected project.".to_string());
    }

    let proposal_id = Uuid::new_v4().to_string();
    let expires_at = now_ms() + (PROPOSAL_LIFETIME_SECONDS as i64 * 1000);
    let stored = StoredProposal {
        project_id: project_id.clone(),
        root_path: root,
        action,
        expires_at,
    };
    let mut proposals = developer_state
        .proposals
        .lock()
        .map_err(|_| "Project check proposal store is unavailable.".to_string())?;
    proposals.retain(|_, proposal| proposal.expires_at > now_ms());
    if proposals.len() >= 10 {
        return Err(
            "Too many pending project check approvals. Complete or let an earlier approval expire."
                .to_string(),
        );
    }
    proposals.insert(proposal_id.clone(), stored);

    Ok(ProjectCheckProposal {
        proposal_id,
        project_id,
        action: action.id().to_string(),
        command_preview: action.preview().to_string(),
        warning: action.warning().to_string(),
        expires_at,
    })
}

#[tauri::command]
pub async fn run_prepared_project_check(
    developer_state: State<'_, DeveloperState>,
    proposal_id: String,
) -> Result<DeveloperCommandResult, String> {
    if proposal_id.len() > 80 {
        return Err("Invalid project check proposal.".to_string());
    }
    let proposal = developer_state
        .proposals
        .lock()
        .map_err(|_| "Project check proposal store is unavailable.".to_string())?
        .remove(&proposal_id)
        .ok_or_else(|| {
            "Project check approval was not found or has already been used.".to_string()
        })?;
    if proposal.expires_at < now_ms() {
        return Err(
            "Project check approval expired. Review the command and approve it again.".to_string(),
        );
    }
    {
        let mut running = developer_state
            .running_projects
            .lock()
            .map_err(|_| "Project check runner is unavailable.".to_string())?;
        if running.contains(&proposal.project_id) {
            return Err("A project check is already running for this workspace.".to_string());
        }
        running.insert(proposal.project_id.clone());
    }
    let _running_guard = RunningProjectGuard {
        state: developer_state.inner().clone(),
        project_id: proposal.project_id.clone(),
    };
    let current_root = proposal
        .root_path
        .canonicalize()
        .map_err(|error| format!("Project root is no longer available: {error}"))?;
    if current_root != proposal.root_path || !current_root.is_dir() {
        return Err(
            "Project root changed after approval. Review the project and approve again."
                .to_string(),
        );
    }

    let (program, args) = proposal.action.command();
    let project_id = proposal.project_id;
    let action = proposal.action.id().to_string();
    let label = proposal.action.preview().to_string();
    tauri::async_runtime::spawn_blocking(move || {
        run_bounded_command(
            current_root,
            program,
            args,
            CHECK_TIMEOUT_SECONDS,
            project_id,
            action,
            label,
            true,
        )
    })
    .await
    .map_err(|error| format!("Project check worker failed: {error}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_fixed_check_actions_are_parsed() {
        assert!(CheckAction::parse("cargo-test").is_ok());
        assert!(CheckAction::parse("npm-build").is_ok());
        assert!(CheckAction::parse("powershell -command whoami").is_err());
    }

    #[test]
    fn npm_preview_has_no_user_supplied_arguments() {
        assert_eq!(CheckAction::NpmTest.preview(), "npm test");
        assert_eq!(CheckAction::NpmBuild.preview(), "npm run build");
    }

    #[cfg(windows)]
    #[test]
    fn project_check_job_close_terminates_a_long_running_child() {
        use std::process::Command;
        use std::thread;
        use std::time::{Duration, Instant};

        let mut child = Command::new("cmd.exe")
            .args(["/D", "/S", "/C", "ping -n 30 127.0.0.1 >nul"])
            .spawn()
            .expect("cmd.exe must be available on Windows");
        let job = ProjectCheckJob::attach(&mut child)
            .expect("the child should be assigned to a Job Object");
        drop(job);

        let deadline = Instant::now() + Duration::from_secs(5);
        loop {
            if child
                .try_wait()
                .expect("child status should be readable")
                .is_some()
            {
                break;
            }
            assert!(
                Instant::now() < deadline,
                "KILL_ON_JOB_CLOSE did not terminate the child in time"
            );
            thread::sleep(Duration::from_millis(50));
        }
    }

    #[test]
    fn git_diagnostics_disable_pagers_and_fsmonitor_hooks() {
        for operation in ["status", "diff", "log"] {
            let (args, _) = git_diagnostic_args(operation).unwrap();
            assert!(args.contains(&"--no-pager".to_string()));
            assert!(args
                .windows(2)
                .any(|pair| pair[0] == "-c" && pair[1] == "core.fsmonitor=false"));
        }
        let (diff_args, _) = git_diagnostic_args("diff").unwrap();
        assert!(diff_args.contains(&"--no-ext-diff".to_string()));
        assert!(diff_args.contains(&"--no-textconv".to_string()));
        assert!(git_diagnostic_args("push").is_err());
    }
}
