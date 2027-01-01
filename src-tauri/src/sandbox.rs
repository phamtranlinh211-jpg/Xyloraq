//! Windows Sandbox-backed execution for untrusted project commands.
//!
//! Each command runs in a disposable Hyper-V-backed guest. Only the selected
//! workspace and a per-run result bridge are mapped; both are the only host
//! paths exposed to the guest. Networking and host-device redirection are off.

use std::{
    fs,
    path::{Path, PathBuf},
    process::{Child, Command},
    thread,
    time::{Duration, Instant},
};
use serde::Deserialize;
use serde_json::{json, Value};
use uuid::Uuid;
#[cfg(windows)]
use std::sync::{Arc, Mutex, OnceLock};
#[cfg(windows)]
use std::collections::{HashMap, HashSet};

const MAX_OUTPUT_BYTES: u64 = 1_500_000;
const MAX_TREE_ENTRIES: usize = 250_000;
const MAX_TREE_DEPTH: usize = 64;
const MAX_MAPPED_TOOL_DIRS: usize = 8;

#[cfg(windows)]
static ACTIVE_SANDBOXES: OnceLock<Mutex<HashMap<String, Arc<Mutex<Child>>>>> = OnceLock::new();
#[cfg(windows)]
static CANCELLED_TASKS: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();
#[cfg(windows)]
static STARTING_SANDBOXES: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();

#[cfg(windows)]
#[derive(Clone)]
struct ActiveTerminalRun {
    id: String,
    command: String,
    stdout_path: PathBuf,
    stderr_path: PathBuf,
    result_path: PathBuf,
    stop_path: PathBuf,
    input_path: PathBuf,
    started_at: Instant,
}

#[cfg(windows)]
struct SandboxTerminalJob {
    handle: usize,
}

#[cfg(windows)]
impl SandboxTerminalJob {
    fn attach(child: &mut Child) -> Result<Self, String> {
        use std::{ffi::c_void, mem::size_of, os::windows::io::AsRawHandle};
        use windows_sys::Win32::{
            Foundation::{CloseHandle, HANDLE},
            System::JobObjects::{
                AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
                SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
                JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
            },
        };
        if child.try_wait().map_err(|error| format!("Could not inspect persistent Sandbox process before containment: {error}"))?.is_some() {
            return Err("Windows Sandbox exited before its process tree could be contained.".into());
        }
        let job = unsafe { CreateJobObjectW(std::ptr::null(), std::ptr::null()) };
        if job.is_null() {
            return Err(format!("Could not create persistent Sandbox Job Object: {}", std::io::Error::last_os_error()));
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
            return Err(format!("Could not configure persistent Sandbox Job Object: {error}"));
        }
        let assigned = unsafe { AssignProcessToJobObject(job, child.as_raw_handle() as HANDLE) };
        if assigned == 0 {
            let error = std::io::Error::last_os_error();
            unsafe { CloseHandle(job) };
            return Err(format!("Could not attach Windows Sandbox to its Job Object: {error}"));
        }
        Ok(Self { handle: job as usize })
    }
}

#[cfg(windows)]
impl Drop for SandboxTerminalJob {
    fn drop(&mut self) {
        use windows_sys::Win32::Foundation::CloseHandle;
        if self.handle != 0 {
            // Closing a KILL_ON_JOB_CLOSE job prevents a crashed Xyloraq process
            // from leaving its persistent Windows Sandbox terminal behind.
            unsafe { CloseHandle(self.handle as *mut _) };
            self.handle = 0;
        }
    }
}

#[cfg(windows)]
struct SandboxTerminalSession {
    id: String,
    child: Arc<Mutex<Child>>,
    _job: SandboxTerminalJob,
    session_root: PathBuf,
    workspace: PathBuf,
    next_sequence: u64,
    active: HashMap<String, ActiveTerminalRun>,
}

#[cfg(windows)]
static TERMINAL_SESSIONS: OnceLock<Mutex<HashMap<String, Arc<Mutex<SandboxTerminalSession>>>>> = OnceLock::new();

#[derive(Debug)]
pub(crate) struct SandboxCommandResult {
    pub exit_code: Option<i32>,
    pub timed_out: bool,
    pub truncated: bool,
    pub stdout: String,
    pub stderr: String,
    pub duration_ms: u64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GuestResult {
    exit_code: i32,
    output_limit_reached: bool,
}

fn xml_escape(value: &str) -> String {
    value.replace('&', "&amp;").replace('<', "&lt;")
        .replace('>', "&gt;").replace('"', "&quot;").replace('\'', "&apos;")
}

#[cfg(windows)]
fn is_sensitive_workspace_entry(name: &str) -> bool {
    let name = name.to_ascii_lowercase();
    if matches!(
        name.as_str(),
        ".env" | ".npmrc" | ".pypirc" | ".netrc" | ".git-credentials"
            | "credentials" | "credentials.json" | "secrets" | ".ssh"
            | ".aws" | ".azure" | ".kube" | ".docker" | "nuget.config"
            | "id_rsa" | "id_ed25519" | "id_ecdsa" | "id_dsa"
            | "service-account.json" | "serviceaccount.json" | "secrets.json"
    ) {
        return true;
    }
    if name.starts_with(".env.")
        && !name.ends_with(".example")
        && !name.ends_with(".sample")
        && !name.ends_with(".template")
    {
        return true;
    }
    [".pem", ".key", ".p8", ".ppk", ".p12", ".pfx", ".jks", ".kdbx", ".tfstate", ".tfvars"]
        .iter()
        .any(|suffix| name.ends_with(suffix))
}

#[cfg(windows)]
fn git_config_embeds_credentials(path: &Path) -> bool {
    if path.file_name().and_then(|name| name.to_str()) != Some("config")
        || path.parent().and_then(Path::file_name).and_then(|name| name.to_str()) != Some(".git")
    {
        return false;
    }
    let Ok(contents) = fs::read_to_string(path) else { return true };
    contents.lines().any(|line| {
        let line = line.trim().to_ascii_lowercase();
        if !line.starts_with("url") { return false; }
        let Some((_, value)) = line.split_once('=') else { return false };
        let Some((_, authority_and_path)) = value.trim().split_once("://") else { return false };
        authority_and_path.split('/').next().is_some_and(|authority| authority.contains('@'))
    })
}

#[cfg(windows)]
fn reject_reparse_points(root: &Path) -> Result<(), String> {
    use std::os::windows::fs::MetadataExt;
    let mut pending = vec![(root.to_path_buf(), 0usize)];
    let mut visited = 0usize;
    while let Some((directory, depth)) = pending.pop() {
        if depth > MAX_TREE_DEPTH {
            return Err("The workspace exceeds the Windows Sandbox directory-depth safety limit.".to_string());
        }
        for entry in fs::read_dir(&directory)
            .map_err(|error| format!("Could not inspect workspace before sandboxing: {error}"))? {
            let entry = entry.map_err(|error| format!("Could not inspect a workspace entry: {error}"))?;
            let path = entry.path();
            let metadata = fs::symlink_metadata(&path)
                .map_err(|error| format!("Could not inspect workspace entry {}: {error}", path.display()))?;
            visited += 1;
            if visited > MAX_TREE_ENTRIES {
                return Err("The workspace contains too many entries to verify safely for Windows Sandbox sharing.".to_string());
            }
            if metadata.file_attributes() & 0x400 != 0 {
                return Err(format!("Windows Sandbox refused to share a workspace containing a reparse point: {}", path.display()));
            }
            let entry_name = entry.file_name().to_string_lossy().to_string();
            if is_sensitive_workspace_entry(&entry_name) {
                return Err(format!("Windows Sandbox refused to expose a credential-like workspace entry: {}. Move the secret outside the workspace or provide a non-secret example file.", path.display()));
            }
            if git_config_embeds_credentials(&path) {
                return Err(format!("Windows Sandbox refused to expose a Git config containing embedded URL credentials: {}.", path.display()));
            }
            if metadata.is_dir() {
                pending.push((path, depth + 1));
            }
        }
    }
    Ok(())
}

#[cfg(windows)]
fn host_tool_directories() -> Vec<PathBuf> {
    let profile = std::env::var_os("USERPROFILE").map(PathBuf::from)
        .and_then(|path| path.canonicalize().ok());
    let mut result = Vec::new();
    if let Some(path_value) = std::env::var_os("PATH") {
        for path in std::env::split_paths(&path_value) {
            let Ok(path) = path.canonicalize() else { continue };
            if !path.is_dir() || profile.as_ref().is_some_and(|home| path.starts_with(home)) {
                continue;
            }
            let candidate = if matches!(
                path.file_name().and_then(|name| name.to_str()).unwrap_or("").to_ascii_lowercase().as_str(),
                "bin" | "cmd" | "scripts"
            ) {
                path.parent().unwrap_or(&path).to_path_buf()
            } else {
                path.clone()
            };
            if profile.as_ref().is_some_and(|home| candidate.starts_with(home))
                || result.iter().any(|existing| existing == &candidate) {
                continue;
            }
            result.push(candidate);
            if result.len() >= MAX_MAPPED_TOOL_DIRS { break; }
        }
    }
    result
}

#[cfg(windows)]
fn sandbox_executable() -> Result<PathBuf, String> {
    let root = std::env::var_os("WINDIR").map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(r"C:\Windows"));
    let executable = root.join(r"System32\WindowsSandbox.exe");
    if !executable.is_file() {
        return Err("Windows Sandbox is not installed or enabled. Enable the Windows Sandbox optional feature on a supported Windows edition, restart Windows, then retry. Xyloraq will not fall back to running commands on the host.".to_string());
    }
    Ok(executable)
}

#[cfg(windows)]
fn read_limited_live(path: &Path, limit: usize) -> Result<(String, bool), String> {
    if !path.exists() {
        return Ok((String::new(), false));
    }
    match fs::read(path) {
        Ok(bytes) => {
            let truncated = bytes.len() > limit;
            Ok((String::from_utf8_lossy(&bytes[..bytes.len().min(limit)]).into_owned(), truncated))
        }
        Err(error) if matches!(error.kind(), std::io::ErrorKind::PermissionDenied | std::io::ErrorKind::WouldBlock) => {
            // Windows may briefly deny reads while the sandbox child is appending output.
            Ok((String::new(), false))
        }
        Err(error) => Err(format!("Could not read live sandbox terminal output: {error}")),
    }
}

fn read_limited(path: &Path, limit: usize) -> Result<(String, bool), String> {
    if !path.exists() { return Ok((String::new(), false)); }
    let bytes = fs::read(path).map_err(|error| format!("Could not read sandbox output: {error}"))?;
    let truncated = bytes.len() > limit;
    Ok((String::from_utf8_lossy(&bytes[..bytes.len().min(limit)]).into_owned(), truncated))
}

#[cfg(windows)]
fn stop_sandbox(child: &Arc<Mutex<Child>>) {
    if let Ok(mut child) = child.lock() {
        let _ = child.kill();
        let _ = child.wait();
    }
}

#[cfg(windows)]
fn begin_task_sandbox(task_id: Option<&str>) -> Result<(), String> {
    let Some(task_id) = task_id else { return Ok(()) };
    if task_id.trim().is_empty() || task_id.len() > 80 {
        return Err("Invalid Agent task ID for sandbox process tracking.".to_string());
    }
    let mut cancelled = CANCELLED_TASKS.get_or_init(|| Mutex::new(HashSet::new()))
        .lock().map_err(|_| "Sandbox cancellation registry is unavailable.".to_string())?;
    let mut starting = STARTING_SANDBOXES.get_or_init(|| Mutex::new(HashSet::new()))
        .lock().map_err(|_| "Sandbox startup registry is unavailable.".to_string())?;
    let active = ACTIVE_SANDBOXES.get_or_init(|| Mutex::new(HashMap::new()))
        .lock().map_err(|_| "Sandbox process registry is unavailable.".to_string())?;
    if active.contains_key(task_id) || starting.contains(task_id) {
        return Err("This Agent task already owns an active or starting Windows Sandbox session.".into());
    }
    if cancelled.remove(task_id) {
        return Err("The Agent task was stopped before its sandbox command could start.".to_string());
    }
    starting.insert(task_id.to_string());
    Ok(())
}

#[cfg(windows)]
fn finish_task_sandbox_start(task_id: Option<&str>) {
    if let Some(task_id) = task_id {
        let cancelled = CANCELLED_TASKS.get_or_init(|| Mutex::new(HashSet::new()));
        if let Ok(mut cancelled) = cancelled.lock() {
            if let Some(starting) = STARTING_SANDBOXES.get() {
                if let Ok(mut starting) = starting.lock() { starting.remove(task_id); }
            }
            cancelled.remove(task_id);
        }
    }
}

#[cfg(windows)]
fn register_task_sandbox(task_id: &str, child: Arc<Mutex<Child>>) -> Result<(), String> {
    let mut cancelled = CANCELLED_TASKS.get_or_init(|| Mutex::new(HashSet::new()))
        .lock().map_err(|_| "Sandbox cancellation registry is unavailable.".to_string())?;
    let mut starting = STARTING_SANDBOXES.get_or_init(|| Mutex::new(HashSet::new()))
        .lock().map_err(|_| "Sandbox startup registry is unavailable.".to_string())?;
    if cancelled.remove(task_id) {
        starting.remove(task_id);
        drop(starting);
        drop(cancelled);
        stop_sandbox(&child);
        return Err("The Agent task was stopped while its sandbox was starting.".to_string());
    }
    let mut active = ACTIVE_SANDBOXES.get_or_init(|| Mutex::new(HashMap::new()))
        .lock().map_err(|_| "Sandbox process registry is unavailable.".to_string())?;
    active.insert(task_id.to_string(), child);
    starting.remove(task_id);
    drop(active);
    drop(starting);
    drop(cancelled);
    Ok(())
}

#[cfg(windows)]
fn unregister_task_sandbox(task_id: Option<&str>, child: &Arc<Mutex<Child>>) {
    if let Some(task_id) = task_id {
        let cancelled = CANCELLED_TASKS.get_or_init(|| Mutex::new(HashSet::new()));
        if let Ok(mut cancelled) = cancelled.lock() {
            if let Some(starting) = STARTING_SANDBOXES.get() {
                if let Ok(mut starting) = starting.lock() { starting.remove(task_id); }
            }
            let active = ACTIVE_SANDBOXES.get_or_init(|| Mutex::new(HashMap::new()));
            if let Ok(mut active) = active.lock() {
                if active.get(task_id).is_some_and(|registered| Arc::ptr_eq(registered, child)) {
                    active.remove(task_id);
                }
            }
            cancelled.remove(task_id);
        }
    }
}

#[cfg(windows)]
pub(crate) fn stop_task(task_id: &str) -> Result<bool, String> {
    if task_id.trim().is_empty() || task_id.len() > 80 {
        return Err("Invalid Agent task ID.".to_string());
    }
    let mut cancelled = CANCELLED_TASKS.get_or_init(|| Mutex::new(HashSet::new()))
        .lock().map_err(|_| "Sandbox cancellation registry is unavailable.".to_string())?;
    let mut starting = STARTING_SANDBOXES.get_or_init(|| Mutex::new(HashSet::new()))
        .lock().map_err(|_| "Sandbox startup registry is unavailable.".to_string())?;
    cancelled.insert(task_id.to_string());
    let child = ACTIVE_SANDBOXES.get_or_init(|| Mutex::new(HashMap::new()))
        .lock().map_err(|_| "Sandbox process registry is unavailable.".to_string())?
        .remove(task_id);
    drop(starting);
    drop(cancelled);
    let terminal = TERMINAL_SESSIONS.get_or_init(|| Mutex::new(HashMap::new()))
        .lock().map_err(|_| "Sandbox terminal registry is unavailable.".to_string())?
        .remove(task_id);
    if let Some(terminal) = terminal {
        if let Ok(terminal) = terminal.lock() {
            stop_sandbox(&terminal.child);
            let _ = fs::remove_dir_all(&terminal.session_root);
        }
        Ok(true)
    } else if let Some(child) = child {
        stop_sandbox(&child);
        Ok(true)
    } else {
        Ok(false)
    }
}

#[cfg(not(windows))]
pub(crate) fn stop_task(_task_id: &str) -> Result<bool, String> { Ok(false) }

#[cfg(windows)]
pub(crate) fn clear_task_stop(task_id: &str) -> Result<(), String> {
    if task_id.trim().is_empty() || task_id.len() > 80 {
        return Err("Invalid Agent task ID.".to_string());
    }
    CANCELLED_TASKS.get_or_init(|| Mutex::new(HashSet::new()))
        .lock().map_err(|_| "Sandbox cancellation registry is unavailable.".to_string())?
        .remove(task_id);
    Ok(())
}

#[cfg(not(windows))]
pub(crate) fn clear_task_stop(_task_id: &str) -> Result<(), String> { Ok(()) }

#[cfg(windows)]
pub(crate) fn run_command(
    workspace: PathBuf,
    command: &str,
    timeout_seconds: u64,
    task_id: Option<&str>,
) -> Result<SandboxCommandResult, String> {
    if command.trim().is_empty() || command.len() > 8_192 || command.contains('\0') {
        return Err("Sandbox command must contain 1 to 8,192 valid characters.".to_string());
    }
    if !(1..=600).contains(&timeout_seconds) {
        return Err("Sandbox command timeout must be between 1 and 600 seconds.".to_string());
    }
    let started = Instant::now();
    let canonical = workspace.canonicalize()
        .map_err(|error| format!("Workspace is unavailable: {error}"))?;
    if canonical != workspace || !canonical.is_dir() {
        return Err("Workspace changed or is not a directory; sandbox execution was refused.".to_string());
    }
    reject_reparse_points(&canonical)?;
    let executable = sandbox_executable()?;
    let local = std::env::var_os("LOCALAPPDATA").map(PathBuf::from)
        .ok_or_else(|| "LOCALAPPDATA is unavailable; cannot create an isolated sandbox session.".to_string())?;
    let session = local.join("Xyloraq").join("sandbox").join(Uuid::new_v4().to_string());
    let bridge = session.join("bridge");
    fs::create_dir_all(&bridge)
        .map_err(|error| format!("Could not create sandbox session folder: {error}"))?;
    let config_path = session.join("command.wsb");
    let command_b64 = base64::Engine::encode(&base64::engine::general_purpose::STANDARD, command.as_bytes());
    fs::write(bridge.join("command.b64"), command_b64)
        .map_err(|error| format!("Could not stage sandbox command: {error}"))?;

    let tool_dirs = host_tool_directories();
    let guest_paths = tool_dirs.iter().enumerate()
        .map(|(index, _)| format!(r"C:\XyloraqTools\{index}"))
        .collect::<Vec<_>>();
    let guest_path = std::iter::once(r"C:\Windows\System32".to_string())
        .chain(std::iter::once(r"C:\Windows".to_string()))
        .chain(guest_paths.iter().cloned())
        .collect::<Vec<_>>().join(";");
    let bootstrap = format!(r#"
$ErrorActionPreference = 'Stop'
$bridge = 'C:\XyloraqBridge'
$workspace = 'C:\XyloraqWorkspace'
$env:PATH = '{}'
$stdout = Join-Path $bridge 'stdout.txt'
$stderr = Join-Path $bridge 'stderr.txt'
$resultPath = Join-Path $bridge 'result.json'
$exitCode = -1
$outputLimitReached = $false
try {{
    $commandBytes = [Convert]::FromBase64String(([IO.File]::ReadAllText((Join-Path $bridge 'command.b64'))).Trim())
    $commandText = [Text.Encoding]::UTF8.GetString($commandBytes)
    $encodedCommand = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($commandText))
    $powershell = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $proc = Start-Process -FilePath $powershell -ArgumentList @('-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',$encodedCommand) -WorkingDirectory $workspace -PassThru -RedirectStandardOutput $stdout -RedirectStandardError $stderr
    while (-not $proc.HasExited) {{
        $proc.Refresh()
        $outSize = if (Test-Path $stdout) {{ (Get-Item $stdout).Length }} else {{ 0 }}
        $errSize = if (Test-Path $stderr) {{ (Get-Item $stderr).Length }} else {{ 0 }}
        if (($outSize + $errSize) -gt 1500000) {{
            Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
            $outputLimitReached = $true
            break
        }}
        Start-Sleep -Milliseconds 100
    }}
    try {{ $proc.WaitForExit() }} catch {{}}
    $proc.Refresh()
    if (-not $outputLimitReached) {{ $exitCode = $proc.ExitCode }}
}} catch {{
    [IO.File]::WriteAllText($stderr, $_.Exception.ToString(), [Text.UTF8Encoding]::new($false))
}}
$payload = @{{ exitCode = $exitCode; outputLimitReached = $outputLimitReached }} | ConvertTo-Json -Compress
[IO.File]::WriteAllText($resultPath, $payload, [Text.UTF8Encoding]::new($false))
Start-Process -FilePath (Join-Path $env:WINDIR 'System32\shutdown.exe') -ArgumentList @('/s','/t','0','/f') -WindowStyle Hidden
"#, guest_path.replace('\'', "''"));
    fs::write(bridge.join("bootstrap.ps1"), bootstrap)
        .map_err(|error| format!("Could not prepare sandbox bootstrap: {error}"))?;

    let mut mapped = vec![
        format!("<MappedFolder><HostFolder>{}</HostFolder><SandboxFolder>C:\\XyloraqWorkspace</SandboxFolder><ReadOnly>false</ReadOnly></MappedFolder>", xml_escape(&canonical.to_string_lossy())),
        format!("<MappedFolder><HostFolder>{}</HostFolder><SandboxFolder>C:\\XyloraqBridge</SandboxFolder><ReadOnly>false</ReadOnly></MappedFolder>", xml_escape(&bridge.to_string_lossy())),
    ];
    for (index, path) in tool_dirs.iter().enumerate() {
        mapped.push(format!(
            "<MappedFolder><HostFolder>{}</HostFolder><SandboxFolder>C:\\XyloraqTools\\{index}</SandboxFolder><ReadOnly>true</ReadOnly></MappedFolder>",
            xml_escape(&path.to_string_lossy())
        ));
    }
    let config = format!(
        "<Configuration><vGPU>Disable</vGPU><Networking>Disable</Networking><ClipboardRedirection>Disable</ClipboardRedirection><PrinterRedirection>Disable</PrinterRedirection><AudioInput>Disable</AudioInput><VideoInput>Disable</VideoInput><ProtectedClient>Enable</ProtectedClient><MemoryInMB>4096</MemoryInMB><vCPU>2</vCPU><MappedFolders>{}</MappedFolders><LogonCommand><Command>powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File C:\\XyloraqBridge\\bootstrap.ps1</Command></LogonCommand></Configuration>",
        mapped.join("")
    );
    fs::write(&config_path, config)
        .map_err(|error| format!("Could not write Windows Sandbox configuration: {error}"))?;

    begin_task_sandbox(task_id)?;
    let spawned = Command::new(executable).arg(&config_path).spawn();
    let child = match spawned {
        Ok(child) => child,
        Err(error) => {
            finish_task_sandbox_start(task_id);
            let _ = fs::remove_dir_all(&session);
            return Err(format!("Could not start Windows Sandbox: {error}. Verify the optional feature and virtualization support."));
        }
    };
    let child = Arc::new(Mutex::new(child));
    if let Some(task_id) = task_id {
        if let Err(error) = register_task_sandbox(task_id, child.clone()) {
            stop_sandbox(&child);
            finish_task_sandbox_start(Some(task_id));
            let _ = fs::remove_dir_all(&session);
            return Err(error);
        }
    }
    let result_path = bridge.join("result.json");
    let stdout_path = bridge.join("stdout.txt");
    let stderr_path = bridge.join("stderr.txt");
    let deadline = started + Duration::from_secs(timeout_seconds);
    let guest = loop {
        if result_path.is_file() {
            let raw = fs::read_to_string(&result_path).unwrap_or_default();
            if let Ok(parsed) = serde_json::from_str::<GuestResult>(&raw) { break Some(parsed); }
        }
        if Instant::now() >= deadline {
            stop_sandbox(&child);
            break None;
        }
        let poll_result = child.lock()
            .map_err(|_| "Sandbox process handle is unavailable.".to_string())
            .and_then(|mut process| process.try_wait()
                .map_err(|error| format!("Could not monitor Windows Sandbox: {error}")));
        let child_status = match poll_result {
            Ok(status) => status,
            Err(error) => {
                stop_sandbox(&child);
                unregister_task_sandbox(task_id, &child);
                let _ = fs::remove_dir_all(&session);
                return Err(error);
            }
        };
        if let Some(status) = child_status {
            if !result_path.is_file() {
                unregister_task_sandbox(task_id, &child);
                let _ = fs::remove_dir_all(&session);
                return Err(format!("Windows Sandbox exited ({status}) before returning a command result. The command was not retried."));
            }
        }
        thread::sleep(Duration::from_millis(100));
    };
    let Some(guest) = guest else {
        unregister_task_sandbox(task_id, &child);
        let _ = fs::remove_dir_all(&session);
        return Ok(SandboxCommandResult {
            exit_code: None, timed_out: true, truncated: false, stdout: String::new(),
            stderr: format!("Windows Sandbox command exceeded the {timeout_seconds}-second time budget; the guest session was terminated."),
            duration_ms: started.elapsed().as_millis().min(u64::MAX as u128) as u64,
        });
    };
    stop_sandbox(&mut child);
    let limit = MAX_OUTPUT_BYTES as usize;
    let (stdout, stdout_truncated) = read_limited(&stdout_path, limit)?;
    let (stderr, stderr_truncated) = read_limited(&stderr_path, limit.saturating_sub(stdout.len()))?;
    let truncated = guest.output_limit_reached || stdout_truncated || stderr_truncated;
    let mut stderr = stderr;
    if truncated { stderr.push_str("\n[Output truncated at the Xyloraq sandbox limit.]"); }
    let _ = fs::remove_dir_all(&session);
    Ok(SandboxCommandResult {
        exit_code: Some(guest.exit_code), timed_out: false, truncated, stdout, stderr,
        duration_ms: started.elapsed().as_millis().min(u64::MAX as u128) as u64,
    })
}


#[cfg(windows)]
pub(crate) fn start_terminal_session(
    task_id: &str,
    workspace: PathBuf,
) -> Result<Value, String> {
    if task_id.trim().is_empty() || task_id.len() > 80 {
        return Err("Invalid Agent task ID for the persistent sandbox terminal.".into());
    }
    let canonical = workspace.canonicalize()
        .map_err(|error| format!("Terminal workspace is unavailable: {error}"))?;
    if canonical != workspace || !canonical.is_dir() {
        return Err("Terminal workspace changed or is not a directory; sandbox startup was refused.".into());
    }
    reject_reparse_points(&canonical)?;
    let sessions = TERMINAL_SESSIONS.get_or_init(|| Mutex::new(HashMap::new()));
    let existing_session = {
        let registry = sessions.lock()
            .map_err(|_| "Sandbox terminal registry is unavailable.".to_string())?;
        registry.get(task_id).cloned()
    };
    if let Some(existing_session) = existing_session {
        let existing = existing_session.lock()
            .map_err(|_| "Sandbox terminal session is unavailable.".to_string())?;
        if existing.workspace != canonical {
            drop(existing);
            let _ = close_terminal_session(task_id);
            return Err("The Agent task workspace changed; the old persistent Sandbox terminal was closed. Open a new session for the current scope.".into());
        }
        let exited = existing.child.lock().map_err(|_| "Sandbox process handle is unavailable.".to_string())?
            .try_wait().map_err(|error| format!("Could not inspect terminal sandbox: {error}"))?.is_some();
        if !exited {
            return Ok(json!({ "sessionId": existing.id, "workspace": r"C:\XyloraqWorkspace", "status": "ready" }));
        }
        drop(existing);
        let _ = close_terminal_session(task_id);
        return Err("The previous persistent Sandbox terminal exited unexpectedly and was closed. Retry to start a new session.".into());
    }

    let executable = sandbox_executable()?;
    let local = std::env::var_os("LOCALAPPDATA").map(PathBuf::from)
        .ok_or_else(|| "LOCALAPPDATA is unavailable; cannot create a persistent Sandbox terminal.".to_string())?;
    let session_root = local.join("Xyloraq").join("sandbox-terminal").join(Uuid::new_v4().to_string());
    let bridge = session_root.join("bridge");
    fs::create_dir_all(&bridge)
        .map_err(|error| format!("Could not create persistent terminal bridge: {error}"))?;
    let config_path = session_root.join("terminal.wsb");
    let tool_dirs = host_tool_directories();
    let guest_paths = tool_dirs.iter().enumerate()
        .map(|(index, _)| format!(r"C:\XyloraqTools\{index}"))
        .collect::<Vec<_>>();
    let guest_path = std::iter::once(r"C:\Windows\System32".to_string())
        .chain(std::iter::once(r"C:\Windows".to_string()))
        .chain(guest_paths.iter().cloned())
        .collect::<Vec<_>>().join(";");

    let worker = format!(r#"
$ErrorActionPreference = 'Continue'
$bridge = 'C:\XyloraqBridge'
$workspace = 'C:\XyloraqWorkspace'
$env:PATH = '{}'
$currentDirectory = $workspace
$readyPath = Join-Path $bridge 'ready.txt'
[IO.File]::WriteAllText($readyPath, 'ready', [Text.UTF8Encoding]::new($false))
$processes = @{}
while ($true) {{
    $requestFiles = @(Get-ChildItem -LiteralPath $bridge -Filter 'request-*.json' -File -ErrorAction SilentlyContinue)
    foreach ($requestFile in $requestFiles) {{
        $runId = ''
        try {{
            $request = Get-Content -LiteralPath $requestFile.FullName -Raw | ConvertFrom-Json
            Remove-Item -LiteralPath $requestFile.FullName -Force -ErrorAction SilentlyContinue
            $runId = [string]$request.runId
            $stdout = Join-Path $bridge ($runId + '.stdout')
            $stderr = Join-Path $bridge ($runId + '.stderr')
            $resultPath = Join-Path $bridge ($runId + '.result.json')
            $stopPath = Join-Path $bridge ($runId + '.stop')
            $inputPath = Join-Path $bridge ($runId + '.input')
            [IO.File]::WriteAllText($stdout, '', [Text.UTF8Encoding]::new($false))
            [IO.File]::WriteAllText($stderr, '', [Text.UTF8Encoding]::new($false))
            $commandBytes = [Convert]::FromBase64String([string]$request.commandBase64)
            $commandText = [Text.Encoding]::UTF8.GetString($commandBytes)
            if ($commandText -match '^\s*(?:cd|Set-Location)\s+(.+?)\s*$') {{
                $target = $matches[1].Trim().Trim('"').Trim("'")
                if (-not [IO.Path]::IsPathRooted($target)) {{ $target = Join-Path $currentDirectory $target }}
                if (Test-Path -LiteralPath $target -PathType Container) {{
                    $currentDirectory = (Resolve-Path -LiteralPath $target).Path
                    [IO.File]::WriteAllText($stdout, $currentDirectory, [Text.UTF8Encoding]::new($false))
                    $exitCode = 0
                    $errorMessage = ''
                }} else {{
                    $exitCode = 1
                    $errorMessage = 'Directory not found: ' + $target
                    [IO.File]::WriteAllText($stderr, $errorMessage, [Text.UTF8Encoding]::new($false))
                }}
                $payload = @{{ runId = $runId; exitCode = $exitCode; timedOut = $false; stopped = $false; outputLimitReached = $false; currentDirectory = $currentDirectory; error = $errorMessage }} | ConvertTo-Json -Compress
                [IO.File]::WriteAllText($resultPath + '.tmp', $payload, [Text.UTF8Encoding]::new($false))
                Move-Item -LiteralPath ($resultPath + '.tmp') -Destination $resultPath -Force
                continue
            }}
            if ($processes.Count -ge 4) {{
                throw 'The persistent Sandbox terminal already has four active processes.'
            }}
            $encodedCommand = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($commandText))
            $powershell = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
            $psi = New-Object System.Diagnostics.ProcessStartInfo
            $psi.FileName = $powershell
            $psi.Arguments = '-NoLogo -NoProfile -EncodedCommand ' + $encodedCommand
            $psi.WorkingDirectory = $currentDirectory
            $psi.UseShellExecute = $false
            $psi.CreateNoWindow = $true
            $psi.RedirectStandardInput = $true
            $psi.RedirectStandardOutput = $true
            $psi.RedirectStandardError = $true
            $psi.StandardOutputEncoding = [Text.Encoding]::UTF8
            $psi.StandardErrorEncoding = [Text.Encoding]::UTF8
            $proc = New-Object System.Diagnostics.Process
            $proc.StartInfo = $psi
            if (-not $proc.Start()) {{ throw 'Could not start the guest PowerShell process.' }}
            $outBuffer = New-Object char[] 2048
            $errBuffer = New-Object char[] 2048
            $outTask = $proc.StandardOutput.ReadAsync($outBuffer, 0, $outBuffer.Length)
            $errTask = $proc.StandardError.ReadAsync($errBuffer, 0, $errBuffer.Length)
            $processes[$runId] = [pscustomobject]@{{
                Process = $proc; StdoutPath = $stdout; StderrPath = $stderr; ResultPath = $resultPath
                StopPath = $stopPath; InputPath = $inputPath; OutBuffer = $outBuffer; ErrBuffer = $errBuffer
                OutTask = $outTask; ErrTask = $errTask; OutDone = $false; ErrDone = $false
                Deadline = (Get-Date).AddSeconds([Math]::Max(1, [Math]::Min(600, [int]$request.timeoutSeconds)))
                Stopped = $false; TimedOut = $false; OutputLimitReached = $false
                CurrentDirectory = $currentDirectory
            }}
        }} catch {{
            if ($runId) {{
                $failure = @{{ runId = $runId; exitCode = 1; timedOut = $false; stopped = $false; outputLimitReached = $false; currentDirectory = $currentDirectory; error = $_.Exception.Message }} | ConvertTo-Json -Compress
                [IO.File]::WriteAllText((Join-Path $bridge ($runId + '.result.json')), $failure, [Text.UTF8Encoding]::new($false))
            }}
        }}
    }}
    foreach ($runId in @($processes.Keys)) {{
        $state = $processes[$runId]
        $proc = $state.Process
        if (-not $state.OutDone -and $state.OutTask.IsCompleted) {{
            try {{
                $count = $state.OutTask.GetAwaiter().GetResult()
                if ($count -le 0) {{ $state.OutDone = $true }}
                else {{
                    [IO.File]::AppendAllText($state.StdoutPath, (-join $state.OutBuffer[0..($count - 1)]), [Text.UTF8Encoding]::new($false))
                    $state.OutBuffer = New-Object char[] 2048
                    $state.OutTask = $proc.StandardOutput.ReadAsync($state.OutBuffer, 0, $state.OutBuffer.Length)
                }}
            }} catch {{ $state.OutDone = $true }}
        }}
        if (-not $state.ErrDone -and $state.ErrTask.IsCompleted) {{
            try {{
                $count = $state.ErrTask.GetAwaiter().GetResult()
                if ($count -le 0) {{ $state.ErrDone = $true }}
                else {{
                    [IO.File]::AppendAllText($state.StderrPath, (-join $state.ErrBuffer[0..($count - 1)]), [Text.UTF8Encoding]::new($false))
                    $state.ErrBuffer = New-Object char[] 2048
                    $state.ErrTask = $proc.StandardError.ReadAsync($state.ErrBuffer, 0, $state.ErrBuffer.Length)
                }}
            }} catch {{ $state.ErrDone = $true }}
        }}
        if (Test-Path -LiteralPath $state.InputPath) {{
            $inputData = [IO.File]::ReadAllText($state.InputPath)
            Remove-Item -LiteralPath $state.InputPath -Force -ErrorAction SilentlyContinue
            try {{ $proc.StandardInput.Write($inputData); $proc.StandardInput.Flush() }} catch {{}}
        }}
        if (-not $proc.HasExited) {{
            if (Test-Path -LiteralPath $state.StopPath) {{
                Remove-Item -LiteralPath $state.StopPath -Force -ErrorAction SilentlyContinue
                & (Join-Path $env:WINDIR 'System32\taskkill.exe') /PID $proc.Id /T /F | Out-Null
                $state.Stopped = $true
            }} elseif ((Get-Date) -ge $state.Deadline) {{
                & (Join-Path $env:WINDIR 'System32\taskkill.exe') /PID $proc.Id /T /F | Out-Null
                $state.TimedOut = $true
            }} else {{
                $outSize = if (Test-Path -LiteralPath $state.StdoutPath) {{ (Get-Item -LiteralPath $state.StdoutPath).Length }} else {{ 0 }}
                $errSize = if (Test-Path -LiteralPath $state.StderrPath) {{ (Get-Item -LiteralPath $state.StderrPath).Length }} else {{ 0 }}
                if (($outSize + $errSize) -gt 1500000) {{
                    & (Join-Path $env:WINDIR 'System32\taskkill.exe') /PID $proc.Id /T /F | Out-Null
                    $state.OutputLimitReached = $true
                }}
            }}
        }}
        if ($proc.HasExited -and $state.OutDone -and $state.ErrDone) {{
            $exitCode = if ($state.TimedOut -or $state.OutputLimitReached) {{ 1 }} elseif ($state.Stopped) {{ 130 }} else {{ $proc.ExitCode }}
            $payload = @{{ runId = $runId; exitCode = $exitCode; timedOut = $state.TimedOut; stopped = $state.Stopped; outputLimitReached = $state.OutputLimitReached; currentDirectory = $state.CurrentDirectory; error = '' }} | ConvertTo-Json -Compress
            [IO.File]::WriteAllText($state.ResultPath + '.tmp', $payload, [Text.UTF8Encoding]::new($false))
            Move-Item -LiteralPath ($state.ResultPath + '.tmp') -Destination $state.ResultPath -Force
            try {{ $proc.Dispose() }} catch {{}}
            $processes.Remove($runId)
        }}
    }}
    Start-Sleep -Milliseconds 40
}}
"#, guest_path.replace('\'', "''"));
    fs::write(bridge.join("terminal-worker.ps1"), worker)
        .map_err(|error| format!("Could not prepare persistent terminal worker: {error}"))?;

    let mut mapped = vec![
        format!("<MappedFolder><HostFolder>{}</HostFolder><SandboxFolder>C:\\XyloraqWorkspace</SandboxFolder><ReadOnly>false</ReadOnly></MappedFolder>", xml_escape(&canonical.to_string_lossy())),
        format!("<MappedFolder><HostFolder>{}</HostFolder><SandboxFolder>C:\\XyloraqBridge</SandboxFolder><ReadOnly>false</ReadOnly></MappedFolder>", xml_escape(&bridge.to_string_lossy())),
    ];
    for (index, path) in tool_dirs.iter().enumerate() {
        mapped.push(format!(
            "<MappedFolder><HostFolder>{}</HostFolder><SandboxFolder>C:\\XyloraqTools\\{index}</SandboxFolder><ReadOnly>true</ReadOnly></MappedFolder>",
            xml_escape(&path.to_string_lossy())
        ));
    }
    let config = format!(
        "<Configuration><vGPU>Disable</vGPU><Networking>Disable</Networking><ClipboardRedirection>Disable</ClipboardRedirection><PrinterRedirection>Disable</PrinterRedirection><AudioInput>Disable</AudioInput><VideoInput>Disable</VideoInput><ProtectedClient>Enable</ProtectedClient><MemoryInMB>4096</MemoryInMB><vCPU>2</vCPU><MappedFolders>{}</MappedFolders><LogonCommand><Command>powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File C:\\XyloraqBridge\\terminal-worker.ps1</Command></LogonCommand></Configuration>",
        mapped.join("")
    );
    fs::write(&config_path, config)
        .map_err(|error| format!("Could not write persistent terminal Sandbox configuration: {error}"))?;

    if let Err(error) = begin_task_sandbox(Some(task_id)) {
        let _ = fs::remove_dir_all(&session_root);
        return Err(error);
    }
    let mut spawned = match Command::new(executable).arg(&config_path).spawn() {
        Ok(child) => child,
        Err(error) => {
            finish_task_sandbox_start(Some(task_id));
            let _ = fs::remove_dir_all(&session_root);
            return Err(format!("Could not start persistent Windows Sandbox terminal: {error}"));
        }
    };
    let job = match SandboxTerminalJob::attach(&mut spawned) {
        Ok(job) => job,
        Err(error) => {
            let _ = spawned.kill();
            finish_task_sandbox_start(Some(task_id));
            let _ = fs::remove_dir_all(&session_root);
            return Err(error);
        }
    };
    let child = Arc::new(Mutex::new(spawned));
    if let Err(error) = register_task_sandbox(task_id, child.clone()) {
        stop_sandbox(&child);
        finish_task_sandbox_start(Some(task_id));
        let _ = fs::remove_dir_all(&session_root);
        return Err(error);
    }
    let session_id = Uuid::new_v4().to_string();
    let session = Arc::new(Mutex::new(SandboxTerminalSession {
        id: session_id.clone(),
        child: child.clone(),
        _job: job,
        session_root: session_root.clone(),
        workspace: canonical.clone(),
        next_sequence: 1,
        active: HashMap::new(),
    }));
    sessions.lock().map_err(|_| "Sandbox terminal registry is unavailable.".to_string())?
        .insert(task_id.to_string(), session);

    let ready_path = bridge.join("ready.txt");
    let deadline = Instant::now() + Duration::from_secs(30);
    loop {
        if ready_path.is_file() {
            return Ok(json!({ "sessionId": session_id, "workspace": r"C:\XyloraqWorkspace", "status": "ready" }));
        }
        if Instant::now() >= deadline {
            let _ = close_terminal_session(task_id);
            return Err("Windows Sandbox started but its persistent terminal worker did not become ready within 30 seconds.".into());
        }
        if child.lock().map_err(|_| "Sandbox process handle is unavailable.".to_string())?
            .try_wait().map_err(|error| format!("Could not monitor terminal Sandbox startup: {error}"))?.is_some()
        {
            let _ = close_terminal_session(task_id);
            return Err("Windows Sandbox exited before the persistent terminal worker became ready.".into());
        }
        thread::sleep(Duration::from_millis(100));
    }
}

#[cfg(windows)]
pub(crate) fn terminal_session_matches(task_id: &str, workspace: &Path) -> Result<bool, String> {
    let session = TERMINAL_SESSIONS.get_or_init(|| Mutex::new(HashMap::new()))
        .lock().map_err(|_| "Sandbox terminal registry is unavailable.".to_string())?
        .get(task_id).cloned();
    let Some(session) = session else { return Ok(false) };
    let session = session.lock().map_err(|_| "Sandbox terminal session is unavailable.".to_string())?;
    if &session.workspace != workspace {
        return Ok(false);
    }
    let exited = session.child.lock()
        .map_err(|_| "Sandbox process handle is unavailable.".to_string())?
        .try_wait().map_err(|error| format!("Could not inspect persistent Sandbox terminal: {error}"))?
        .is_some();
    Ok(!exited)
}

#[cfg(windows)]
pub(crate) fn run_terminal_command(
    task_id: &str,
    workspace: &Path,
    command: &str,
    timeout_seconds: u64,
) -> Result<Value, String> {
    if command.trim().is_empty() || command.len() > 8_192 || command.contains('\0') {
        return Err("Sandbox terminal command must contain 1 to 8,192 valid characters.".into());
    }
    if !(1..=600).contains(&timeout_seconds) {
        return Err("Sandbox terminal timeout must be between 1 and 600 seconds.".into());
    }
    let session = TERMINAL_SESSIONS.get_or_init(|| Mutex::new(HashMap::new()))
        .lock().map_err(|_| "Sandbox terminal registry is unavailable.".to_string())?
        .get(task_id).cloned()
        .ok_or_else(|| "No persistent Sandbox terminal is open for this Agent task.".to_string())?;
    let mut session = session.lock().map_err(|_| "Sandbox terminal session is unavailable.".to_string())?;
    if &session.workspace != workspace {
        return Err("The Agent task workspace changed after the terminal opened; close and reopen the Sandbox terminal.".into());
    }
    if session.active.is_some() {
        return Err("A Sandbox terminal process is already running for this task. Poll or stop it before starting another command.".into());
    }
    let sequence = session.next_sequence;
    session.next_sequence = session.next_sequence.saturating_add(1);
    let run_id = format!("{}-{sequence}", session.id);
    let bridge = session.session_root.join("bridge");
    let stdout_path = bridge.join(format!("{run_id}.stdout"));
    let stderr_path = bridge.join(format!("{run_id}.stderr"));
    let result_path = bridge.join(format!("{run_id}.result.json"));
    let stop_path = bridge.join(format!("{run_id}.stop"));
    let input_path = bridge.join(format!("{run_id}.input"));
    let request_path = bridge.join("request.json");
    if request_path.exists() {
        return Err("The persistent terminal request bridge is busy; no command was submitted.".into());
    }
    let command_base64 = base64::Engine::encode(&base64::engine::general_purpose::STANDARD, command.as_bytes());
    let request = json!({
        "runId": run_id,
        "commandBase64": command_base64,
        "timeoutSeconds": timeout_seconds
    });
    let request_bytes = serde_json::to_vec(&request)
        .map_err(|error| format!("Could not encode terminal request: {error}"))?;
    let request_temp = bridge.join("request.tmp");
    fs::write(&request_temp, request_bytes)
        .map_err(|error| format!("Could not stage command for the isolated terminal: {error}"))?;
    fs::rename(&request_temp, &request_path)
        .map_err(|error| format!("Could not atomically submit command to the isolated terminal: {error}"))?;
    session.active = Some(ActiveTerminalRun {
        id: run_id.clone(),
        command: command.to_string(),
        stdout_path,
        stderr_path,
        result_path,
        stop_path,
        input_path,
        started_at: Instant::now(),
    });
    Ok(json!({ "runId": run_id, "command": command, "status": "running" }))
}

#[cfg(windows)]
pub(crate) fn poll_terminal_command(task_id: &str, workspace: &Path, run_id: &str) -> Result<Value, String> {
    let session = TERMINAL_SESSIONS.get_or_init(|| Mutex::new(HashMap::new()))
        .lock().map_err(|_| "Sandbox terminal registry is unavailable.".to_string())?
        .get(task_id).cloned()
        .ok_or_else(|| "No persistent Sandbox terminal is open for this Agent task.".to_string())?;
    let mut session = session.lock().map_err(|_| "Sandbox terminal session is unavailable.".to_string())?;
    if &session.workspace != workspace {
        return Err("The Agent task workspace changed while the terminal was open; close and reopen the Sandbox terminal.".into());
    }
    let active = session.active.as_ref()
        .filter(|active| active.id == run_id)
        .ok_or_else(|| "The requested Sandbox terminal run is not active.".to_string())?;
    let limit = MAX_OUTPUT_BYTES as usize;
    let worker_error_path = session.session_root.join("bridge").join("worker-error.txt");
    if worker_error_path.is_file() {
        let (worker_error, _) = read_limited_live(&worker_error_path, 32 * 1024)?;
        let run_id = active.id.clone();
        let command = active.command.clone();
        let duration_ms = active.started_at.elapsed().as_millis().min(u64::MAX as u128) as u64;
        session.active = None;
        return Ok(json!({
            "runId": run_id,
            "command": command,
            "status": "worker-error",
            "exitCode": null,
            "timedOut": false,
            "stopped": false,
            "truncated": false,
            "stdout": "",
            "stderr": worker_error,
            "durationMs": duration_ms,
            "currentDirectory": r"C:\XyloraqWorkspace"
        }));
    }
    let (stdout, stdout_truncated) = read_limited_live(&active.stdout_path, limit)?;
    let (stderr, stderr_truncated) = read_limited_live(&active.stderr_path, limit.saturating_sub(stdout.len()))?;
    if active.result_path.is_file() {
        let raw = fs::read_to_string(&active.result_path).unwrap_or_default();
        let result: Value = serde_json::from_str(&raw)
            .map_err(|error| format!("Sandbox terminal result was invalid: {error}"))?;
        let completed = json!({
            "runId": active.id,
            "command": active.command,
            "status": "completed",
            "exitCode": result.get("exitCode").cloned().unwrap_or(Value::Null),
            "timedOut": result.get("timedOut").and_then(Value::as_bool).unwrap_or(false),
            "stopped": result.get("stopped").and_then(Value::as_bool).unwrap_or(false),
            "truncated": result.get("outputLimitReached").and_then(Value::as_bool).unwrap_or(false) || stdout_truncated || stderr_truncated,
            "stdout": stdout,
            "stderr": stderr,
            "durationMs": active.started_at.elapsed().as_millis().min(u64::MAX as u128) as u64,
            "currentDirectory": result.get("currentDirectory").cloned().unwrap_or(Value::Null)
        });
        session.active = None;
        return Ok(completed);
    }
    let child_exited = session.child.lock()
        .map_err(|_| "Sandbox process handle is unavailable.".to_string())?
        .try_wait().map_err(|error| format!("Could not inspect persistent Sandbox terminal: {error}"))?
        .is_some();
    if child_exited {
        return Ok(json!({
            "runId": active.id,
            "command": active.command,
            "status": "sandbox-exited",
            "exitCode": null,
            "timedOut": false,
            "stopped": false,
            "truncated": stdout_truncated || stderr_truncated,
            "stdout": stdout,
            "stderr": stderr,
            "durationMs": active.started_at.elapsed().as_millis().min(u64::MAX as u128) as u64,
            "currentDirectory": r"C:\XyloraqWorkspace"
        }));
    }
    Ok(json!({
        "runId": active.id,
        "command": active.command,
        "status": "running",
        "exitCode": null,
        "timedOut": false,
        "stopped": false,
        "truncated": stdout_truncated || stderr_truncated,
        "stdout": stdout,
        "stderr": stderr,
        "durationMs": active.started_at.elapsed().as_millis().min(u64::MAX as u128) as u64,
        "currentDirectory": r"C:\XyloraqWorkspace"
    }))
}

#[cfg(windows)]
pub(crate) fn write_terminal_input(
    task_id: &str,
    workspace: &Path,
    run_id: &str,
    data: &str,
) -> Result<(), String> {
    if data.is_empty() || data.len() > 8_192 || data.contains('\0') {
        return Err("Terminal input must contain 1 to 8,192 valid characters.".into());
    }
    let session = TERMINAL_SESSIONS.get_or_init(|| Mutex::new(HashMap::new()))
        .lock().map_err(|_| "Sandbox terminal registry is unavailable.".to_string())?
        .get(task_id).cloned()
        .ok_or_else(|| "No persistent Sandbox terminal is open for this Agent task.".to_string())?;
    let session = session.lock().map_err(|_| "Sandbox terminal session is unavailable.".to_string())?;
    if &session.workspace != workspace {
        return Err("The Agent task workspace changed while the terminal was open.".into());
    }
    let active = session.active.as_ref()
        .filter(|active| active.id == run_id)
        .ok_or_else(|| "No active terminal process accepts input.".to_string())?;
    if active.input_path.exists() {
        return Err("Terminal input is already queued; wait for the guest process to consume it.".into());
    }
    let temporary = active.input_path.with_extension("input.tmp");
    fs::write(&temporary, data.as_bytes())
        .map_err(|error| format!("Could not stage terminal input: {error}"))?;
    fs::rename(&temporary, &active.input_path)
        .map_err(|error| format!("Could not submit terminal input to the isolated process: {error}"))
}

#[cfg(windows)]
pub(crate) fn stop_terminal_command(task_id: &str, run_id: &str) -> Result<(), String> {
    let session = TERMINAL_SESSIONS.get_or_init(|| Mutex::new(HashMap::new()))
        .lock().map_err(|_| "Sandbox terminal registry is unavailable.".to_string())?
        .get(task_id).cloned()
        .ok_or_else(|| "No persistent Sandbox terminal is open for this Agent task.".to_string())?;
    let session = session.lock().map_err(|_| "Sandbox terminal session is unavailable.".to_string())?;
    let active = session.active.as_ref()
        .filter(|active| active.id == run_id)
        .ok_or_else(|| "The requested Sandbox terminal run is not active.".to_string())?;
    fs::write(&active.stop_path, b"stop")
        .map_err(|error| format!("Could not send Stop to the isolated terminal process: {error}"))
}

#[cfg(windows)]
pub(crate) fn close_terminal_session(task_id: &str) -> Result<bool, String> {
    let session = TERMINAL_SESSIONS.get_or_init(|| Mutex::new(HashMap::new()))
        .lock().map_err(|_| "Sandbox terminal registry is unavailable.".to_string())?
        .remove(task_id);
    let Some(session) = session else { return Ok(false) };
    let session = session.lock().map_err(|_| "Sandbox terminal session is unavailable.".to_string())?;
    stop_sandbox(&session.child);
    unregister_task_sandbox(Some(task_id), &session.child);
    let _ = fs::remove_dir_all(&session.session_root);
    Ok(true)
}

#[cfg(windows)]
pub(crate) fn shutdown_all_terminal_sessions() {
    let sessions = TERMINAL_SESSIONS.get_or_init(|| Mutex::new(HashMap::new()));
    let task_ids = sessions.lock().map(|sessions| sessions.keys().cloned().collect::<Vec<_>>()).unwrap_or_default();
    for task_id in task_ids {
        let _ = close_terminal_session(&task_id);
    }
}

#[cfg(not(windows))]
pub(crate) fn start_terminal_session(_task_id: &str, _workspace: PathBuf) -> Result<Value, String> {
    Err("Persistent Sandbox terminals are available only on Windows.".into())
}
#[cfg(not(windows))]
pub(crate) fn terminal_session_matches(_task_id: &str, _workspace: &Path) -> Result<bool, String> { Ok(false) }
#[cfg(not(windows))]
pub(crate) fn run_terminal_command(_task_id: &str, _workspace: &Path, _command: &str, _timeout_seconds: u64) -> Result<Value, String> {
    Err("Persistent Sandbox terminals are available only on Windows.".into())
}
#[cfg(not(windows))]
pub(crate) fn poll_terminal_command(_task_id: &str, _workspace: &Path, _run_id: &str) -> Result<Value, String> {
    Err("Persistent Sandbox terminals are available only on Windows.".into())
}
#[cfg(not(windows))]
pub(crate) fn write_terminal_input(_task_id: &str, _workspace: &Path, _run_id: &str, _data: &str) -> Result<(), String> {
    Err("Persistent Sandbox terminals are available only on Windows.".into())
}
#[cfg(not(windows))]
pub(crate) fn stop_terminal_command(_task_id: &str, _run_id: &str) -> Result<(), String> {
    Err("Persistent Sandbox terminals are available only on Windows.".into())
}
#[cfg(not(windows))]
pub(crate) fn close_terminal_session(_task_id: &str) -> Result<bool, String> { Ok(false) }
#[cfg(not(windows))]
pub(crate) fn shutdown_all_terminal_sessions() {}

#[cfg(not(windows))]
pub(crate) fn run_command(
    _workspace: PathBuf,
    _command: &str,
    _timeout_seconds: u64,
    _task_id: Option<&str>,
) -> Result<SandboxCommandResult, String> {
    Err("The Windows Sandbox provider is available only on Windows.".to_string())
}
) {{
                $target = $matches[1].Trim().Trim('"').Trim("'")
                if (Test-Path -LiteralPath $target -PathType Container) {{
                    $currentDirectory = (Resolve-Path -LiteralPath $target).Path
                    [IO.File]::WriteAllText($stdout, $currentDirectory, [Text.UTF8Encoding]::new($false))
                }} else {{
                    $exitCode = 1
                    [IO.File]::WriteAllText($stderr, ('Directory not found: ' + $target), [Text.UTF8Encoding]::new($false))
                }}
            }} else {{
                $encodedCommand = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($commandText))
                $powershell = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
                $proc = Start-Process -FilePath $powershell -ArgumentList @('-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',$encodedCommand) -WorkingDirectory $currentDirectory -PassThru -RedirectStandardOutput $stdout -RedirectStandardError $stderr
                $deadline = (Get-Date).AddSeconds([Math]::Max(1, [Math]::Min(600, [int]$request.timeoutSeconds)))
                while (-not $proc.HasExited) {{
                    $proc.Refresh()
                    if (Test-Path -LiteralPath $stopPath) {{
                        Remove-Item -LiteralPath $stopPath -Force -ErrorAction SilentlyContinue
                        & (Join-Path $env:WINDIR 'System32\taskkill.exe') /PID $proc.Id /T /F | Out-Null
                        $stopped = $true
                        break
                    }}
                    if ((Get-Date) -ge $deadline) {{
                        & (Join-Path $env:WINDIR 'System32\taskkill.exe') /PID $proc.Id /T /F | Out-Null
                        $timedOut = $true
                        break
                    }}
                    $outSize = if (Test-Path -LiteralPath $stdout) {{ (Get-Item -LiteralPath $stdout).Length }} else {{ 0 }}
                    $errSize = if (Test-Path -LiteralPath $stderr) {{ (Get-Item -LiteralPath $stderr).Length }} else {{ 0 }}
                    if (($outSize + $errSize) -gt 1500000) {{
                        & (Join-Path $env:WINDIR 'System32\taskkill.exe') /PID $proc.Id /T /F | Out-Null
                        $outputLimitReached = $true
                        break
                    }}
                    Start-Sleep -Milliseconds 100
                }}
                try {{ $proc.WaitForExit() }} catch {{}}
                $proc.Refresh()
                if (-not $timedOut -and -not $stopped -and -not $outputLimitReached) {{ $exitCode = $proc.ExitCode }}
                if ($stopped) {{ $exitCode = 130 }}
            }}
            $payload = @{{ runId = $runId; exitCode = $exitCode; timedOut = $timedOut; stopped = $stopped; outputLimitReached = $outputLimitReached; currentDirectory = $currentDirectory }} | ConvertTo-Json -Compress
            [IO.File]::WriteAllText($resultPath, $payload, [Text.UTF8Encoding]::new($false))
        }} catch {{
            try {{
                $errorText = $_.Exception.ToString()
                [IO.File]::WriteAllText((Join-Path $bridge 'worker-error.txt'), $errorText, [Text.UTF8Encoding]::new($false))
            }} catch {{}}
        }}
    }}
    Start-Sleep -Milliseconds 100
}}
"#, guest_path.replace('\'', "''"));
    fs::write(bridge.join("terminal-worker.ps1"), worker)
        .map_err(|error| format!("Could not prepare persistent terminal worker: {error}"))?;

    let mut mapped = vec![
        format!("<MappedFolder><HostFolder>{}</HostFolder><SandboxFolder>C:\\XyloraqWorkspace</SandboxFolder><ReadOnly>false</ReadOnly></MappedFolder>", xml_escape(&canonical.to_string_lossy())),
        format!("<MappedFolder><HostFolder>{}</HostFolder><SandboxFolder>C:\\XyloraqBridge</SandboxFolder><ReadOnly>false</ReadOnly></MappedFolder>", xml_escape(&bridge.to_string_lossy())),
    ];
    for (index, path) in tool_dirs.iter().enumerate() {
        mapped.push(format!(
            "<MappedFolder><HostFolder>{}</HostFolder><SandboxFolder>C:\\XyloraqTools\\{index}</SandboxFolder><ReadOnly>true</ReadOnly></MappedFolder>",
            xml_escape(&path.to_string_lossy())
        ));
    }
    let config = format!(
        "<Configuration><vGPU>Disable</vGPU><Networking>Disable</Networking><ClipboardRedirection>Disable</ClipboardRedirection><PrinterRedirection>Disable</PrinterRedirection><AudioInput>Disable</AudioInput><VideoInput>Disable</VideoInput><ProtectedClient>Enable</ProtectedClient><MemoryInMB>4096</MemoryInMB><vCPU>2</vCPU><MappedFolders>{}</MappedFolders><LogonCommand><Command>powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File C:\\XyloraqBridge\\terminal-worker.ps1</Command></LogonCommand></Configuration>",
        mapped.join("")
    );
    fs::write(&config_path, config)
        .map_err(|error| format!("Could not write persistent terminal Sandbox configuration: {error}"))?;

    if let Err(error) = begin_task_sandbox(Some(task_id)) {
        let _ = fs::remove_dir_all(&session_root);
        return Err(error);
    }
    let child = match Command::new(executable).arg(&config_path).spawn() {
        Ok(child) => Arc::new(Mutex::new(child)),
        Err(error) => {
            finish_task_sandbox_start(Some(task_id));
            let _ = fs::remove_dir_all(&session_root);
            return Err(format!("Could not start persistent Windows Sandbox terminal: {error}"));
        }
    };
    if let Err(error) = register_task_sandbox(task_id, child.clone()) {
        stop_sandbox(&child);
        finish_task_sandbox_start(Some(task_id));
        let _ = fs::remove_dir_all(&session_root);
        return Err(error);
    }
    let session_id = Uuid::new_v4().to_string();
    let session = Arc::new(Mutex::new(SandboxTerminalSession {
        id: session_id.clone(),
        child: child.clone(),
        session_root: session_root.clone(),
        workspace: canonical.clone(),
        next_sequence: 1,
        active: None,
    }));
    sessions.lock().map_err(|_| "Sandbox terminal registry is unavailable.".to_string())?
        .insert(task_id.to_string(), session);

    let ready_path = bridge.join("ready.txt");
    let deadline = Instant::now() + Duration::from_secs(30);
    loop {
        if ready_path.is_file() {
            return Ok(json!({ "sessionId": session_id, "workspace": canonical, "status": "ready" }));
        }
        if Instant::now() >= deadline {
            let _ = close_terminal_session(task_id);
            return Err("Windows Sandbox started but its persistent terminal worker did not become ready within 30 seconds.".into());
        }
        if child.lock().map_err(|_| "Sandbox process handle is unavailable.".to_string())?
            .try_wait().map_err(|error| format!("Could not monitor terminal Sandbox startup: {error}"))?.is_some()
        {
            let _ = close_terminal_session(task_id);
            return Err("Windows Sandbox exited before the persistent terminal worker became ready.".into());
        }
        thread::sleep(Duration::from_millis(100));
    }
}

#[cfg(windows)]
pub(crate) fn run_terminal_command(
    task_id: &str,
    command: &str,
    timeout_seconds: u64,
) -> Result<Value, String> {
    if command.trim().is_empty() || command.len() > 8_192 || command.contains('\0') {
        return Err("Sandbox terminal command must contain 1 to 8,192 valid characters.".into());
    }
    if !(1..=600).contains(&timeout_seconds) {
        return Err("Sandbox terminal timeout must be between 1 and 600 seconds.".into());
    }
    let session = TERMINAL_SESSIONS.get_or_init(|| Mutex::new(HashMap::new()))
        .lock().map_err(|_| "Sandbox terminal registry is unavailable.".to_string())?
        .get(task_id).cloned()
        .ok_or_else(|| "No persistent Sandbox terminal is open for this Agent task.".to_string())?;
    let mut session = session.lock().map_err(|_| "Sandbox terminal session is unavailable.".to_string())?;
    if session.active.is_some() {
        return Err("A Sandbox terminal process is already running for this task. Poll or stop it before starting another command.".into());
    }
    let sequence = session.next_sequence;
    session.next_sequence = session.next_sequence.saturating_add(1);
    let run_id = format!("{}-{sequence}", session.id);
    let bridge = session.session_root.join("bridge");
    let stdout_path = bridge.join(format!("{run_id}.stdout"));
    let stderr_path = bridge.join(format!("{run_id}.stderr"));
    let result_path = bridge.join(format!("{run_id}.result.json"));
    let stop_path = bridge.join(format!("{run_id}.stop"));
    let request_path = bridge.join("request.json");
    if request_path.exists() {
        return Err("The persistent terminal request bridge is busy; no command was submitted.".into());
    }
    let command_base64 = base64::Engine::encode(&base64::engine::general_purpose::STANDARD, command.as_bytes());
    let request = json!({
        "runId": run_id,
        "commandBase64": command_base64,
        "timeoutSeconds": timeout_seconds
    });
    fs::write(&request_path, serde_json::to_vec(&request).map_err(|error| format!("Could not encode terminal request: {error}"))?)
        .map_err(|error| format!("Could not submit command to the isolated terminal: {error}"))?;
    session.active = Some(ActiveTerminalRun {
        id: run_id.clone(),
        command: command.to_string(),
        stdout_path,
        stderr_path,
        result_path,
        stop_path,
        started_at: Instant::now(),
    });
    Ok(json!({ "runId": run_id, "command": command, "status": "running" }))
}

#[cfg(windows)]
pub(crate) fn poll_terminal_command(task_id: &str, run_id: &str) -> Result<Value, String> {
    let session = TERMINAL_SESSIONS.get_or_init(|| Mutex::new(HashMap::new()))
        .lock().map_err(|_| "Sandbox terminal registry is unavailable.".to_string())?
        .get(task_id).cloned()
        .ok_or_else(|| "No persistent Sandbox terminal is open for this Agent task.".to_string())?;
    let mut session = session.lock().map_err(|_| "Sandbox terminal session is unavailable.".to_string())?;
    let active = session.active.as_ref()
        .filter(|active| active.id == run_id)
        .ok_or_else(|| "The requested Sandbox terminal run is not active.".to_string())?;
    let limit = MAX_OUTPUT_BYTES as usize;
    let (stdout, stdout_truncated) = read_limited_live(&active.stdout_path, limit)?;
    let (stderr, stderr_truncated) = read_limited_live(&active.stderr_path, limit.saturating_sub(stdout.len()))?;
    if active.result_path.is_file() {
        let raw = fs::read_to_string(&active.result_path).unwrap_or_default();
        let result: Value = serde_json::from_str(&raw)
            .map_err(|error| format!("Sandbox terminal result was invalid: {error}"))?;
        let completed = json!({
            "runId": active.id,
            "command": active.command,
            "status": "completed",
            "exitCode": result.get("exitCode").cloned().unwrap_or(Value::Null),
            "timedOut": result.get("timedOut").and_then(Value::as_bool).unwrap_or(false),
            "stopped": result.get("stopped").and_then(Value::as_bool).unwrap_or(false),
            "truncated": result.get("outputLimitReached").and_then(Value::as_bool).unwrap_or(false) || stdout_truncated || stderr_truncated,
            "stdout": stdout,
            "stderr": stderr,
            "durationMs": active.started_at.elapsed().as_millis().min(u64::MAX as u128) as u64,
            "currentDirectory": result.get("currentDirectory").cloned().unwrap_or(Value::Null)
        });
        session.active = None;
        return Ok(completed);
    }
    let child_exited = session.child.lock()
        .map_err(|_| "Sandbox process handle is unavailable.".to_string())?
        .try_wait().map_err(|error| format!("Could not inspect persistent Sandbox terminal: {error}"))?
        .is_some();
    if child_exited {
        return Ok(json!({
            "runId": active.id,
            "command": active.command,
            "status": "sandbox-exited",
            "exitCode": null,
            "timedOut": false,
            "stopped": false,
            "truncated": stdout_truncated || stderr_truncated,
            "stdout": stdout,
            "stderr": stderr,
            "durationMs": active.started_at.elapsed().as_millis().min(u64::MAX as u128) as u64,
            "currentDirectory": r"C:\XyloraqWorkspace"
        }));
    }
    Ok(json!({
        "runId": active.id,
        "command": active.command,
        "status": "running",
        "exitCode": null,
        "timedOut": false,
        "stopped": false,
        "truncated": stdout_truncated || stderr_truncated,
        "stdout": stdout,
        "stderr": stderr,
        "durationMs": active.started_at.elapsed().as_millis().min(u64::MAX as u128) as u64,
        "currentDirectory": r"C:\XyloraqWorkspace"
    }))
}

#[cfg(windows)]
pub(crate) fn stop_terminal_command(task_id: &str, run_id: &str) -> Result<(), String> {
    let session = TERMINAL_SESSIONS.get_or_init(|| Mutex::new(HashMap::new()))
        .lock().map_err(|_| "Sandbox terminal registry is unavailable.".to_string())?
        .get(task_id).cloned()
        .ok_or_else(|| "No persistent Sandbox terminal is open for this Agent task.".to_string())?;
    let session = session.lock().map_err(|_| "Sandbox terminal session is unavailable.".to_string())?;
    let active = session.active.as_ref()
        .filter(|active| active.id == run_id)
        .ok_or_else(|| "The requested Sandbox terminal run is not active.".to_string())?;
    fs::write(&active.stop_path, b"stop")
        .map_err(|error| format!("Could not send Stop to the isolated terminal process: {error}"))
}

#[cfg(windows)]
pub(crate) fn close_terminal_session(task_id: &str) -> Result<bool, String> {
    let session = TERMINAL_SESSIONS.get_or_init(|| Mutex::new(HashMap::new()))
        .lock().map_err(|_| "Sandbox terminal registry is unavailable.".to_string())?
        .remove(task_id);
    let Some(session) = session else { return Ok(false) };
    let session = session.lock().map_err(|_| "Sandbox terminal session is unavailable.".to_string())?;
    stop_sandbox(&session.child);
    unregister_task_sandbox(Some(task_id), &session.child);
    let _ = fs::remove_dir_all(&session.session_root);
    Ok(true)
}

#[cfg(windows)]
pub(crate) fn shutdown_all_terminal_sessions() {
    let sessions = TERMINAL_SESSIONS.get_or_init(|| Mutex::new(HashMap::new()));
    let task_ids = sessions.lock().map(|sessions| sessions.keys().cloned().collect::<Vec<_>>()).unwrap_or_default();
    for task_id in task_ids {
        let _ = close_terminal_session(&task_id);
    }
}

#[cfg(not(windows))]
pub(crate) fn start_terminal_session(_task_id: &str, _workspace: PathBuf) -> Result<Value, String> {
    Err("Persistent Sandbox terminals are available only on Windows.".into())
}
#[cfg(not(windows))]
pub(crate) fn run_terminal_command(_task_id: &str, _command: &str, _timeout_seconds: u64) -> Result<Value, String> {
    Err("Persistent Sandbox terminals are available only on Windows.".into())
}
#[cfg(not(windows))]
pub(crate) fn poll_terminal_command(_task_id: &str, _run_id: &str) -> Result<Value, String> {
    Err("Persistent Sandbox terminals are available only on Windows.".into())
}
#[cfg(not(windows))]
pub(crate) fn stop_terminal_command(_task_id: &str, _run_id: &str) -> Result<(), String> {
    Err("Persistent Sandbox terminals are available only on Windows.".into())
}
#[cfg(not(windows))]
pub(crate) fn close_terminal_session(_task_id: &str) -> Result<bool, String> { Ok(false) }
#[cfg(not(windows))]
pub(crate) fn shutdown_all_terminal_sessions() {}

#[cfg(not(windows))]
pub(crate) fn run_command(
    _workspace: PathBuf,
    _command: &str,
    _timeout_seconds: u64,
    _task_id: Option<&str>,
) -> Result<SandboxCommandResult, String> {
    Err("The Windows Sandbox provider is available only on Windows.".to_string())
}
