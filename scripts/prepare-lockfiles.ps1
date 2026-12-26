param(
    [switch]$Refresh
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$NpmLock = Join-Path $Root 'package-lock.json'
$CargoLock = Join-Path $Root 'src-tauri/Cargo.lock'

foreach ($Command in @('node', 'npm', 'cargo', 'rustc')) {
    if (-not (Get-Command $Command -ErrorAction SilentlyContinue)) {
        throw "Required command '$Command' was not found. Install the pinned Node.js and Rust toolchains first."
    }
}

$NodeVersion = (& node --version).Trim().TrimStart('v')
$NpmVersion = (& npm --version).Trim()
$RustVersionOutput = (& rustc --version).Trim()
if ($NodeVersion -ne '22.16.0') {
    throw "Node.js 22.16.0 is required by .nvmrc; found $NodeVersion."
}
if ($NpmVersion -ne '10.9.2') {
    throw "npm 10.9.2 is required by package.json packageManager; found $NpmVersion."
}
if (-not $RustVersionOutput.StartsWith('rustc 1.94.0 ')) {
    throw "Rust 1.94.0 is required by rust-toolchain.toml; found $RustVersionOutput."
}

if ((Test-Path $NpmLock) -or (Test-Path $CargoLock)) {
    if (-not $Refresh) {
        throw 'A lockfile already exists. Inspect it first, or rerun with -Refresh to deliberately regenerate both lockfiles.'
    }
}

Push-Location $Root
try {
    Write-Host 'Generating npm lockfile without running package lifecycle scripts...'
    npm install --package-lock-only --ignore-scripts --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw "npm lockfile generation failed with exit code $LASTEXITCODE." }

    Write-Host 'Generating Cargo.lock with the pinned Rust toolchain...'
    cargo generate-lockfile --manifest-path 'src-tauri/Cargo.toml'
    if ($LASTEXITCODE -ne 0) { throw "Cargo.lock generation failed with exit code $LASTEXITCODE." }

    Write-Host 'Validating both lockfiles and resolving Cargo in locked mode...'
    node 'scripts/check-lockfiles.mjs'
    if ($LASTEXITCODE -ne 0) { throw "Lockfile validation failed with exit code $LASTEXITCODE." }

    Write-Host 'Downloading exact Cargo dependencies recorded by Cargo.lock...'
    cargo fetch --locked --manifest-path 'src-tauri/Cargo.toml'
    if ($LASTEXITCODE -ne 0) { throw "cargo fetch failed with exit code $LASTEXITCODE." }

    Write-Host 'Lockfiles generated and validated. Review and commit package-lock.json and src-tauri/Cargo.lock.'
}
finally {
    Pop-Location
}
