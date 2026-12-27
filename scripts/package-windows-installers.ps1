$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

if ($env:OS -ne "Windows_NT") {
    throw "Windows installer packaging must run on a Windows host."
}

$bundleRoot = Join-Path $root "src-tauri/target/release/bundle"
$nsisRoot = Join-Path $bundleRoot "nsis"
$msiRoot = Join-Path $bundleRoot "msi"
$nsisInstallers = @(Get-ChildItem -LiteralPath $nsisRoot -Filter "*-setup.exe" -File -ErrorAction SilentlyContinue)
$msiInstallers = @(Get-ChildItem -LiteralPath $msiRoot -Filter "*.msi" -File -ErrorAction SilentlyContinue)

if ($nsisInstallers.Count -ne 1) {
    throw "Expected exactly one NSIS *-setup.exe in '$nsisRoot'; found $($nsisInstallers.Count)."
}
if ($msiInstallers.Count -ne 1) {
    throw "Expected exactly one MSI in '$msiRoot'; found $($msiInstallers.Count)."
}

$packageRoot = Join-Path $root "dist/installer"
$stage = Join-Path $packageRoot "Xyloraq-Windows-Installers"
New-Item -ItemType Directory -Path $packageRoot -Force | Out-Null
if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
New-Item -ItemType Directory -Path $stage -Force | Out-Null

Copy-Item -LiteralPath $nsisInstallers[0].FullName -Destination $stage
Copy-Item -LiteralPath $msiInstallers[0].FullName -Destination $stage

$nsisSignature = (Get-AuthenticodeSignature -LiteralPath (Join-Path $stage $nsisInstallers[0].Name)).Status.ToString()
$msiSignature = (Get-AuthenticodeSignature -LiteralPath (Join-Path $stage $msiInstallers[0].Name)).Status.ToString()
$startHere = @"
XYLORAQ 1.0.0 - WINDOWS INSTALLERS
==================================

RECOMMENDED: double-click the file ending in -setup.exe.
Follow the installer screens. Xyloraq is configured for installation for
the current Windows user. After setup, open Xyloraq from the Start Menu.

The .msi file is an alternative package for managed Windows installation.
Most individual users should use the -setup.exe installer.

RUNTIME REQUIREMENTS
--------------------
You do NOT need to install Rust, Cargo, Node.js, npm, Visual Studio or build
tools to run an already-built Xyloraq installer.

Xyloraq uses the Windows WebView2 runtime. Windows 11 and supported Windows 10
releases normally include WebView2. If it is missing, the installer is
configured to download and run Microsoft's WebView2 bootstrapper silently;
Internet access is then required.

FIRST START
-----------
1. Launch Xyloraq from the Start Menu.
2. Open Accounts and add your own AI provider/API key.
3. Create a Project before testing workspace or Agent tools.
4. Start with read-only Project access. Approve write/MCP actions only after
   reviewing the exact operation shown in the app.

PACKAGE AND SIGNATURE STATUS
----------------------------
This is an unsigned Windows testing build, not an officially signed public
release. NSIS signature status: $nsisSignature
MSI signature status: $msiSignature

Windows may show an unknown-publisher or SmartScreen warning. Do not ignore a
security warning for a file obtained from an untrusted source. Verify the
SHA256SUMS.txt entry against the installer before use.

Xyloraq stores local app data in your Windows user profile. Back up important
application data before uninstalling or testing restore/recovery features.
"@
$startHere = $startHere -replace "\r?\n", "`r`n"
[System.IO.File]::WriteAllText((Join-Path $stage "START-HERE.txt"), $startHere, [System.Text.UTF8Encoding]::new($false))

$sumLines = @()
foreach ($file in (Get-ChildItem -LiteralPath $stage -File | Sort-Object Name)) {
    $hash = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    $sumLines += "$hash  $($file.Name)"
}
[System.IO.File]::WriteAllLines((Join-Path $stage "SHA256SUMS.txt"), $sumLines, [System.Text.UTF8Encoding]::new($false))

Write-Host "Windows installer folder prepared for GitHub Actions artifact:" -ForegroundColor Green
Write-Host $stage
