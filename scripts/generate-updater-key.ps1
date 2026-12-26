$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$nodeVersion = (node --version).Trim()
if ($nodeVersion -ne "v22.16.0") {
    throw "Node.js v22.16.0 is required. Found $nodeVersion."
}

$tauriCli = Join-Path $root "node_modules/.bin/tauri.cmd"
if (-not (Test-Path -LiteralPath $tauriCli -PathType Leaf)) {
    throw "Tauri CLI is not installed. Run npm ci after a reviewed package-lock.json is available."
}

$keyDirectory = Join-Path $HOME ".tauri"
$keyPath = Join-Path $keyDirectory "xyloraq-updater.key"
$publicKeyPath = "$keyPath.pub"
New-Item -ItemType Directory -Path $keyDirectory -Force | Out-Null
if ((Test-Path -LiteralPath $keyPath) -or (Test-Path -LiteralPath $publicKeyPath)) {
    throw "An updater key file already exists under '$keyDirectory'. Refusing to overwrite either key. Back it up securely before rotating."
}

Write-Host "Generating a new updater signing key outside the repository..." -ForegroundColor Cyan
Write-Host "Private key path: $keyPath" -ForegroundColor Yellow
Write-Host "Public key path:  $publicKeyPath" -ForegroundColor Yellow
Write-Host "Tauri will prompt for a passphrase. Store the private key and passphrase in a protected secret manager. Never commit or upload them."
& $tauriCli signer generate -w $keyPath
if ($LASTEXITCODE -ne 0) {
    foreach ($partialPath in @($keyPath, $publicKeyPath)) {
        if (Test-Path -LiteralPath $partialPath) { Remove-Item -LiteralPath $partialPath -Force }
    }
    throw "Tauri updater key generation failed."
}
if (-not (Test-Path -LiteralPath $keyPath -PathType Leaf) -or -not (Test-Path -LiteralPath $publicKeyPath -PathType Leaf)) {
    throw "Tauri CLI reported success but the private/public updater key files were not both created."
}
Write-Host "Updater key pair generated. Set the contents of '$publicKeyPath' as XYLORAQ_UPDATER_PUBLIC_KEY. Store the contents of '$keyPath' as TAURI_SIGNING_PRIVATE_KEY and its passphrase as TAURI_SIGNING_PRIVATE_KEY_PASSWORD." -ForegroundColor Green
