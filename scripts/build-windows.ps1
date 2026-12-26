$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

& "$PSScriptRoot/check-env.ps1"
npm install
npm run build
npm run tauri:build

Write-Host "Build completed. Check src-tauri/target/release/bundle for installers." -ForegroundColor Green
