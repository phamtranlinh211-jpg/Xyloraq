$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

& "$PSScriptRoot/check-env.ps1"
if (-not (Test-Path "node_modules")) {
    npm install
}
npm run tauri:dev
