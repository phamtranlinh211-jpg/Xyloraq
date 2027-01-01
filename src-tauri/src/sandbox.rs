//! Windows Sandbox-backed execution for untrusted project commands.
//!
//! Workspace access is limited to one explicitly mapped project directory.
//! Networking, clipboard, printers, audio and video redirection are disabled.
//! The guest VM is closed after each command, so descendants cannot outlive a run.

use std::{
    fs,
    path::{Path, PathBuf},
    process::{Child, Command},
    thread,
    time::{Duration, Instant},
};
use serde::Deserialize;
use uuid::Uuid;

const MAX_OUTPUT_BYTES: u64 = 1_500_000;
const MAX_TREE_ENTRIES: usize = 250_000;
const MAX_TREE_DEPTH: usize = 64;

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
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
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
        let entries = fs::read_dir(&directory)
            .map_err(|error| format!("Could not inspect workspace before sandboxing: {error}"))?;
        for entry in entries {
            let entry = entry.map_err(|error| format!("Could not inspect a workspace entry: {error}"))?;
            let path = entry.path();
            let metadata = fs::symlink_metadata(&path)
                .map_err(|error| format!("Could not inspect workspace entry {}: {error}", path.display()))?;
            visited += 1;
            if visited > MAX_TREE_ENTRIES {
                return Err("The workspace contains too many entries to verify safely for Windows Sandbox sharing.".to_string());
            }
            if metadata.file_attributes() & 0x400 != 0 {
                return Err(format!(
                    "Windows Sandbox refused to share a workspace containing a reparse point: {}",
                    path.display()
                ));
            }
            if metadata.is_dir() {
                pending.push((path, depth + 1));
            }
        }
    }
    Ok(())
}

#[cfg(not(windows))]
fn reject_reparse_points(_root: &Path) -> Result<(), String> {
    Err("Windows Sandbox execution is available only on Windows.".to_string())
}

fn read_limited(path: &Path, limit: usize) -> Result<(String, bool), String> {
    if !path.exists() {
        return Ok((String::new(), false));
    }
    let bytes = fs::read(path)
        .map_err(|error| format!("Could not read sandbox output: {error}"))?;
    let truncated = bytes.len() > limit;
    let kept = &bytes[..bytes.len().min(limit)];
    Ok((String::from_utf8_lossy(kept).into_owned(), truncated))
}

#[cfg(windows)]
fn sandbox_executable() -> Result<PathBuf, String> {
    let root = std::env::var_os("WINDIR")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(r"C:\Windows"));
    let executable = root.join(r"System32\WindowsSandbox.exe");
    if !executable.is_file() {
        return Err(
            "Windows Sandbox is not installed or enabled. Enable the Windows Sandbox optional feature on a supported Windows edition, restart Windows, then retry. Xyloraq will not fall back to running commands on the host.".to_string()
        );
    }
    Ok(executable)
}

#[cfg(windows)]
fn create_guest_bootstrap(bridge: &Path, workspace: &Path, command: &str) -> Result<(), String> {
    let command_b64 = base64::Engine::encode(
        &base64::engine::general_purpose::STANDARD,
        command.as_bytes(),
    );
    fs::write(bridge.join("command.b64"), command_b64)
        .map_err(|error| format!("Could not prepare sandbox command: {error}"))?;

    let bootstrap = r#"
$ErrorActionPreference = 'Stop'
$bridge = 'C:\XyloraqBridge'
$workspace = 'C:\XyloraqWorkspace'
$stdout = Join-Path $bridge 'stdout.txt'
$stderr = Join-Path $bridge 'stderr.txt'
$resultPath = Join-Path $bridge 'result.json'
$exitCode = -1
$outputLimitReached = $false
try {
    $commandBytes = [Convert]::FromBase64String(([IO.File]::ReadAllText((Join-Path $bridge 'command.b64'))).Trim())
    $commandText = [Text.Encoding]::UTF8.GetString($commandBytes)
    $encodedCommand = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($commandText))
    $psi = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $proc = Start-Process -FilePath $psi -ArgumentList @('-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',$encodedCommand) -WorkingDirectory $workspace -PassThru -RedirectStandardOutput $stdout -RedirectStandardError $stderr
    while (-not $proc.HasExited) {
        $proc.Refresh()
        $outSize = if (Test-Path $stdout) { (Get-Item $stdout).Length } else { 0 }
        $errSize = if (Test-Path $stderr) { (Get-Item $stderr).Length } else { 0 }
        if (($outSize + $errSize) -gt 1500000) {
            Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
            $outputLimitReached = $true
            break
        }
        Start-Sleep -Milliseconds 100
    }
    try { $proc.WaitForExit() } catch {}
    $proc.Refresh()
    if (-not $outputLimitReached) { $exitCode = $proc.ExitCode }
} catch {
    [IO.File]::WriteAllText($stderr, $_.Exception.ToString(), [Text.UTF8Encoding]::new($false))
}
$payload = @{ exitCode = $exitCode; outputLimitReached = $outputLimitReached } | ConvertTo-Json -Compress
[IO.File]::WriteAllText($resultPath, $payload, [Text.UTF8Encoding]::new($false))
Start-Process -FilePath (Join-Path $env:WINDIR 'System32\shutdown.exe') -ArgumentList @('/s','/t','0','/f') -WindowStyle Hidden
"#;
    fs::write(bridge.join("bootstrap.ps1"), bootstrap)
        .map_err(|error| format!("Could not prepare sandbox bootstrap: {error}"))?;

    let workspace = xml_escape(&workspace.to_string_lossy());
    let bridge = xml_escape(&bridge.to_string_lossy());
    let config = format!(
        r#"<Configuration>
  <vGPU>Disable</vGPU>
  <Networking>Disable</Networking>
  <ClipboardRedirection>Disable</ClipboardRedirection>
  <PrinterRedirection>Disable</PrinterRedirection>
  <AudioInput>Disable</AudioInput>
  <VideoInput>Disable</VideoInput>
  <ProtectedClient>Enable</ProtectedClient>
  <MappedFolders>
    <MappedFolder><HostFolder>{workspace}</HostFolder><SandboxFolder>C:\XyloraqWorkspace</SandboxFolder><ReadOnly>false</ReadOnly></MappedFolder>
    <MappedFolder><HostFolder>{bridge}</HostFolder><SandboxFolder>C:\XyloraqBridge</SandboxFolder><ReadOnly>false</ReadOnly></MappedFolder>
  </MappedFolders>
  <LogonCommand><Command>powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File C:\XyloraqBridge\bootstrap.ps1</Command></LogonCommand>
</Configuration>"#
    );
    fs::write(bridge_path_from_config_placeholder(), config).ok();
    Ok(())
}

#[cfg(windows)]
fn bridge_path_from_config_placeholder() -> PathBuf {
    PathBuf::new()
}

#[cfg(windows)]
fn stop_sandbox(child: &mut Child) {
    let _ = child.kill();
    let _ = child.wait();
}

#[cfg(windows)]
pub(crate) fn run_command(
    workspace: PathBuf,
    command: &str,
    timeout_seconds: u64,
) -> Result<SandboxCommandResult, String> {
    if command.trim().is_empty() || command.len() > 8_192 || command.contains('\0') {
        return Err("Sandbox command must contain 1 to 8,192 valid characters.".to_string());
    }
    if !(1..=600).contains(&timeout_seconds) {
        return Err("Sandbox command timeout must be between 1 and 600 seconds.".to_string());
    }
    let started = Instant::now();
    let canonical = workspace
        .canonicalize()
        .map_err(|error| format!("Workspace is unavailable: {error}"))?;
    if canonical != workspace || !canonical.is_dir() {
        return Err("Workspace changed or is not a directory; sandbox execution was refused.".to_string());
    }
    reject_reparse_points(&canonical)?;

    let executable = sandbox_executable()?;
    let local = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .ok_or_else(|| "LOCALAPPDATA is unavailable; cannot create an isolated sandbox session.".to_string())?;
    let session = local.join("Xyloraq").join("sandbox").join(Uuid::new_v4().to_string());
    let bridge = session.join("bridge");
    fs::create_dir_all(&bridge)
        .map_err(|error| format!("Could not create sandbox session folder: {error}"))?;
    let config_path = session.join("command.wsb");

    let command_b64 = base64::Engine::encode(
        &base64::engine::general_purpose::STANDARD,
        command.as_bytes(),
    );
    fs::write(bridge.join("command.b64"), command_b64)
        .map_err(|error| format!("Could not stage sandbox command: {error}"))?;
    let bootstrap = r#"
$ErrorActionPreference = 'Stop'
$bridge = 'C:\XyloraqBridge'
$workspace = 'C:\XyloraqWorkspace'
$stdout = Join-Path $bridge 'stdout.txt'
$stderr = Join-Path $bridge 'stderr.txt'
$resultPath = Join-Path $bridge 'result.json'
$exitCode = -1
$outputLimitReached = $false
try {
    $commandBytes = [Convert]::FromBase64String(([IO.File]::ReadAllText((Join-Path $bridge 'command.b64'))).Trim())
    $commandText = [Text.Encoding]::UTF8.GetString($commandBytes)
    $encodedCommand = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($commandText))
    $powershell = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $proc = Start-Process -FilePath $powershell -ArgumentList @('-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',$encodedCommand) -WorkingDirectory $workspace -PassThru -RedirectStandardOutput $stdout -RedirectStandardError $stderr
    while (-not $proc.HasExited) {
        $proc.Refresh()
        $outSize = if (Test-Path $stdout) { (Get-Item $stdout).Length } else { 0 }
        $errSize = if (Test-Path $stderr) { (Get-Item $stderr).Length } else { 0 }
        if (($outSize + $errSize) -gt 1500000) {
            Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
            $outputLimitReached = $true
            break
        }
        Start-Sleep -Milliseconds 100
    }
    try { $proc.WaitForExit() } catch {}
    $proc.Refresh()
    if (-not $outputLimitReached) { $exitCode = $proc.ExitCode }
} catch {
    [IO.File]::WriteAllText($stderr, $_.Exception.ToString(), [Text.UTF8Encoding]::new($false))
}
$payload = @{ exitCode = $exitCode; outputLimitReached = $outputLimitReached } | ConvertTo-Json -Compress
[IO.File]::WriteAllText($resultPath, $payload, [Text.UTF8Encoding]::new($false))
Start-Process -FilePath (Join-Path $env:WINDIR 'System32\shutdown.exe') -ArgumentList @('/s','/t','0','/f') -WindowStyle Hidden
"#;
    fs::write(bridge.join("bootstrap.ps1"), bootstrap)
        .map_err(|error| format!("Could not prepare sandbox bootstrap: {error}"))?;

    let config = format!(
        r#"<Configuration><vGPU>Disable</vGPU><Networking>Disable</Networking><ClipboardRedirection>Disable</ClipboardRedirection><PrinterRedirection>Disable</PrinterRedirection><AudioInput>Disable</AudioInput><VideoInput>Disable</VideoInput><ProtectedClient>Enable</ProtectedClient><MappedFolders><MappedFolder><HostFolder>{}</HostFolder><SandboxFolder>C:\XyloraqWorkspace</SandboxFolder><ReadOnly>false</ReadOnly></MappedFolder><MappedFolder><HostFolder>{}</HostFolder><SandboxFolder>C:\XyloraqBridge</SandboxFolder><ReadOnly>false</ReadOnly></MappedFolder></MappedFolders><LogonCommand><Command>powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File C:\XyloraqBridge\bootstrap.ps1</Command></LogonCommand></Configuration>"#,
        xml_escape(&canonical.to_string_lossy()),
        xml_escape(&bridge.to_string_lossy())
    );
    fs::write(&config_path, config)
        .map_err(|error| format!("Could not write Windows Sandbox configuration: {error}"))?;

    let mut child = Command::new(executable)
        .arg(&config_path)
        .spawn()
        .map_err(|error| format!("Could not start Windows Sandbox: {error}. Verify the optional feature and virtualization support."))?;

    let result_path = bridge.join("result.json");
    let stdout_path = bridge.join("stdout.txt");
    let stderr_path = bridge.join("stderr.txt");
    let deadline = started + Duration::from_secs(timeout_seconds);
    let guest = loop {
        if result_path.is_file() {
            let raw = fs::read_to_string(&result_path).unwrap_or_default();
            if let Ok(parsed) = serde_json::from_str::<GuestResult>(&raw) {
                break Some(parsed);
            }
        }
        if Instant::now() >= deadline {
            stop_sandbox(&mut child);
            break None;
        }
        if let Some(status) = child.try_wait().map_err(|error| format!("Could not monitor Windows Sandbox: {error}"))? {
            if !result_path.is_file() {
                let _ = fs::remove_dir_all(&session);
                return Err(format!("Windows Sandbox exited ({status}) before returning a command result. The command was not retried."));
            }
        }
        thread::sleep(Duration::from_millis(100));
    };

    let Some(guest) = guest else {
        let _ = fs::remove_dir_all(&session);
        return Ok(SandboxCommandResult {
            exit_code: None,
            timed_out: true,
            truncated: false,
            stdout: String::new(),
            stderr: format!("Windows Sandbox command exceeded the {timeout_seconds}-second time budget; the guest session was terminated."),
            duration_ms: started.elapsed().as_millis().min(u64::MAX as u128) as u64,
        });
    };

    let limit = MAX_OUTPUT_BYTES as usize;
    let (stdout, stdout_truncated) = read_limited(&stdout_path, limit)?;
    let (stderr, stderr_truncated) = read_limited(&stderr_path, limit.saturating_sub(stdout.len()))?;
    let truncated = guest.output_limit_reached || stdout_truncated || stderr_truncated;
    let mut stderr = stderr;
    if truncated {
        stderr.push_str("\n[Output truncated at the Xyloraq sandbox limit.]");
    }
    let _ = child.try_wait();
    let _ = fs::remove_dir_all(&session);
    Ok(SandboxCommandResult {
        exit_code: Some(guest.exit_code),
        timed_out: false,
        truncated,
        stdout,
        stderr,
        duration_ms: started.elapsed().as_millis().min(u64::MAX as u128) as u64,
    })
}

#[cfg(not(windows))]
pub(crate) fn run_command(
    _workspace: PathBuf,
    _command: &str,
    _timeout_seconds: u64,
) -> Result<SandboxCommandResult, String> {
    Err("The Windows Sandbox provider is available only on Windows.".to_string())
}
