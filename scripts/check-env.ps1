$ErrorActionPreference = "Stop"

function Require-Command([string]$Name, [string]$InstallHint) {
    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        throw "$Name was not found. $InstallHint"
    }
}

Require-Command "node" "Install Node.js LTS, then reopen PowerShell."
Require-Command "npm" "Install Node.js LTS, then reopen PowerShell."
Require-Command "rustc" "Install Rust from https://rustup.rs and select the stable MSVC toolchain."
Require-Command "cargo" "Install Rust from https://rustup.rs and select the stable MSVC toolchain."

$nodeVersion = (& node --version).Trim()
$nodeMatch = [regex]::Match($nodeVersion, "v?(\d+)\.(\d+)")
if (-not $nodeMatch.Success) {
    throw "Could not parse Node.js version: $nodeVersion"
}
$nodeMajor = [int]$nodeMatch.Groups[1].Value
$nodeMinor = [int]$nodeMatch.Groups[2].Value
if ($nodeMajor -lt 22 -or ($nodeMajor -eq 22 -and $nodeMinor -lt 12)) {
    throw "Xyloraq uses Vite 8 and requires Node.js 22.12 or later. Current version: $nodeVersion"
}

$rustVersion = (& rustc --version).Trim()
$rustMatch = [regex]::Match($rustVersion, "rustc (\d+)\.(\d+)\.(\d+)")
if (-not $rustMatch.Success) {
    throw "Could not parse Rust version: $rustVersion"
}
$rustMajor = [int]$rustMatch.Groups[1].Value
$rustMinor = [int]$rustMatch.Groups[2].Value
if ($rustMajor -lt 1 -or ($rustMajor -eq 1 -and $rustMinor -lt 94)) {
    throw "Pinned Tauri 2.13.1 requires Rust 1.94 or later. Run: rustup update stable"
}

$rustInfo = (& rustc -vV | Out-String)
if ($rustInfo -notmatch "host: .*windows-msvc") {
    throw "Rust is not using the Windows MSVC target. Run: rustup default stable-msvc"
}

Write-Host "Xyloraq development prerequisites found." -ForegroundColor Green
Write-Host "Node: $nodeVersion"
Write-Host $rustVersion
Write-Host "If the native build fails, confirm that Microsoft C++ Build Tools (Desktop development with C++) and WebView2 Runtime are installed."
