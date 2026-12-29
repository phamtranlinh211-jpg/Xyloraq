$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

function Invoke-Checked {
    param(
        [Parameter(Mandatory = $true)][string]$FilePath,
        [Parameter(ValueFromRemainingArguments = $true)][string[]]$Arguments
    )
    & $FilePath @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "Command failed ($LASTEXITCODE): $FilePath $($Arguments -join ' ')"
    }
}

function Require-Env {
    param([Parameter(Mandatory = $true)][string]$Name)
    $value = [Environment]::GetEnvironmentVariable($Name)
    if ([string]::IsNullOrWhiteSpace($value)) {
        throw "Required environment variable '$Name' is not set."
    }
    return $value
}

function Get-SingleFile {
    param(
        [Parameter(Mandatory = $true)][string]$Directory,
        [Parameter(Mandatory = $true)][string]$Filter,
        [Parameter(Mandatory = $true)][string]$Description
    )
    if (-not (Test-Path -LiteralPath $Directory -PathType Container)) {
        throw "Missing $Description output directory: $Directory"
    }
    $matches = @(Get-ChildItem -LiteralPath $Directory -Filter $Filter -File)
    if ($matches.Count -ne 1) {
        throw "Expected exactly one $Description matching '$Filter'; found $($matches.Count)."
    }
    if ($matches[0].Length -le 0) {
        throw "$Description is empty: $($matches[0].Name)"
    }
    return $matches[0]
}

function New-ReleaseOverlay {
    param(
        [Parameter(Mandatory = $true)][string]$BundleTarget,
        [Parameter(Mandatory = $true)][string]$PublicKey,
        [Parameter(Mandatory = $true)][string]$Endpoint,
        [Parameter(Mandatory = $true)][string]$Thumbprint,
        [Parameter(Mandatory = $true)][string]$RelicConfigPath
    )
    return [ordered]@{
        bundle = [ordered]@{
            targets = @($BundleTarget)
            createUpdaterArtifacts = $true
            windows = [ordered]@{
                certificateThumbprint = $Thumbprint
                digestAlgorithm = "sha256"
                signCommand = [ordered]@{
                    cmd = "relic"
                    args = @("sign", "--file", "%1", "--key", "azure", "--config", $RelicConfigPath)
                }
            }
        }
        plugins = [ordered]@{
            updater = [ordered]@{
                pubkey = $PublicKey
                endpoints = @($Endpoint)
                requireSignedVersion = $true
                allowDowngrades = $false
                windows = [ordered]@{ installMode = "passive" }
            }
        }
    }
}

function Copy-And-VerifyInstaller {
    param(
        [Parameter(Mandatory = $true)][System.IO.FileInfo]$Installer,
        [Parameter(Mandatory = $true)][string]$Destination
    )
    $signature = Get-AuthenticodeSignature -LiteralPath $Installer.FullName
    if ($signature.Status -ne "Valid") {
        throw "Authenticode verification failed for $($Installer.Name): $($signature.Status)"
    }
    $signerThumbprint = ($signature.SignerCertificate.Thumbprint -replace "\s", "").ToUpperInvariant()
    if ($signerThumbprint -ne $script:expectedSignerThumbprint) {
        throw "Unexpected Authenticode signer for $($Installer.Name)."
    }
    Copy-Item -LiteralPath $Installer.FullName -Destination $Destination
}

function Copy-UpdaterPayload {
    param(
        [Parameter(Mandatory = $true)][System.IO.FileInfo]$Payload,
        [Parameter(Mandatory = $true)][string]$Destination
    )
    $signaturePath = "$($Payload.FullName).sig"
    if (-not (Test-Path -LiteralPath $signaturePath -PathType Leaf)) {
        throw "Missing Tauri updater signature: $signaturePath"
    }
    $signatureText = (Get-Content -LiteralPath $signaturePath -Raw).Trim()
    if ([string]::IsNullOrWhiteSpace($signatureText)) {
        throw "Tauri updater signature is empty: $signaturePath"
    }
    Copy-Item -LiteralPath $Payload.FullName -Destination $Destination
    Copy-Item -LiteralPath $signaturePath -Destination "$Destination.sig"
    return $signatureText
}

$package = Get-Content -LiteralPath (Join-Path $root "package.json") -Raw | ConvertFrom-Json
$expectedTag = "v$($package.version)"
$tag = $env:GITHUB_REF_NAME
if ([string]::IsNullOrWhiteSpace($tag)) { $tag = $expectedTag }
if ($tag -ne $expectedTag) { throw "Release tag '$tag' must exactly match package version '$expectedTag'." }

if ((node --version).Trim() -ne "v22.16.0") { throw "Node.js v22.16.0 is required." }
if ((npm --version).Trim() -ne "10.9.2") { throw "npm 10.9.2 is required." }
$rustVersion = (rustc --version).Trim()
if (-not $rustVersion.StartsWith("rustc 1.94.0 ")) { throw "Rust 1.94.0 is required. Found $rustVersion." }

$packageLock = Join-Path $root "package-lock.json"
$cargoLock = Join-Path $root "src-tauri/Cargo.lock"
if (-not (Test-Path -LiteralPath $packageLock -PathType Leaf)) { throw "package-lock.json is required. Generate, review and commit the lockfile before release." }
if (-not (Test-Path -LiteralPath $cargoLock -PathType Leaf)) { throw "src-tauri/Cargo.lock is required. Generate, review and commit the lockfile before release." }

$updaterPublicKey = Require-Env "XYLORAQ_UPDATER_PUBLIC_KEY"
$updaterEndpoint = Require-Env "XYLORAQ_UPDATER_ENDPOINT"
$assetBaseUrl = Require-Env "XYLORAQ_RELEASE_ASSET_BASE_URL"
$tauriSigningKey = Require-Env "TAURI_SIGNING_PRIVATE_KEY"
$certificateUrl = Require-Env "WINDOWS_AZURE_KEY_VAULT_CERTIFICATE_URL"
$expectedThumbprint = ((Require-Env "WINDOWS_SIGNING_CERT_THUMBPRINT") -replace "\s", "").ToUpperInvariant()
if ($expectedThumbprint -notmatch "^[A-F0-9]{40}$") {
    throw "WINDOWS_SIGNING_CERT_THUMBPRINT must be a 40-character SHA-1 certificate thumbprint."
}
$parsedCertificateUrl = [uri]$certificateUrl
if (-not $parsedCertificateUrl.IsAbsoluteUri -or $parsedCertificateUrl.Scheme -ne "https"
    -or $parsedCertificateUrl.Host -notmatch "\.vault\.azure\.net$"
    -or $parsedCertificateUrl.AbsolutePath -notmatch "^/certificates/[^/]+(?:/[^/]+)?$"
    -or $parsedCertificateUrl.UserInfo -or $parsedCertificateUrl.Query -or $parsedCertificateUrl.Fragment) {
    throw "WINDOWS_AZURE_KEY_VAULT_CERTIFICATE_URL must be an HTTPS Azure Key Vault certificate URL."
}
$timestampUrl = $env:WINDOWS_TIMESTAMP_URL
if ([string]::IsNullOrWhiteSpace($timestampUrl)) { $timestampUrl = "http://timestamp.digicert.com" }
$parsedTimestampUrl = [uri]$timestampUrl
if (-not $parsedTimestampUrl.IsAbsoluteUri -or $parsedTimestampUrl.Scheme -notin @("http", "https")
    -or $parsedTimestampUrl.UserInfo -or $parsedTimestampUrl.Query -or $parsedTimestampUrl.Fragment) {
    throw "WINDOWS_TIMESTAMP_URL must be an absolute HTTP(S) timestamp URL."
}

foreach ($urlValue in @($updaterEndpoint, $assetBaseUrl)) {
    $parsed = [uri]$urlValue
    if (-not $parsed.IsAbsoluteUri -or $parsed.Scheme -ne "https" -or $parsed.UserInfo -or $parsed.Query -or $parsed.Fragment) {
        throw "Updater endpoint and release asset base URL must be HTTPS URLs without credentials, query strings or fragments."
    }
}
if ($updaterPublicKey -notmatch "BEGIN PUBLIC KEY|untrusted comment:") { throw "XYLORAQ_UPDATER_PUBLIC_KEY does not look like a Tauri updater public key." }
if ([string]::IsNullOrWhiteSpace($tauriSigningKey)) { throw "TAURI_SIGNING_PRIVATE_KEY is empty." }

$environmentNames = @(
    "TAURI_SIGNING_PRIVATE_KEY",
    "TAURI_SIGNING_PRIVATE_KEY_PASSWORD",
    "XYLORAQ_UPDATER_PUBLIC_KEY",
    "XYLORAQ_UPDATER_ENDPOINT",
    "XYLORAQ_UPDATER_TARGET",
    "XYLORAQ_RELEASE_CHANNEL",
    "XYLORAQ_RELEASE_ASSET_BASE_URL",
    "WINDOWS_AZURE_KEY_VAULT_CERTIFICATE_URL",
    "WINDOWS_SIGNING_CERT_THUMBPRINT",
    "WINDOWS_TIMESTAMP_URL"
)
$originalEnvironment = @{}
foreach ($name in $environmentNames) {
    $originalEnvironment[$name] = [Environment]::GetEnvironmentVariable($name)
}

$tempRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("xyloraq-release-" + [guid]::NewGuid().ToString("N"))
$configNsisTemp = Join-Path $tempRoot "tauri-nsis.json"
$configMsiTemp = Join-Path $tempRoot "tauri-msi.json"
$relicConfigTemp = Join-Path $tempRoot "relic.yml"
$stagingDir = Join-Path $tempRoot "release-artifacts"
$releaseDir = Join-Path $root "release-artifacts"
$publishTempDir = $null

try {
    New-Item -ItemType Directory -Path $tempRoot -Force | Out-Null
    New-Item -ItemType Directory -Path $stagingDir -Force | Out-Null

    if ([string]$package.version -eq "1.0.0") {
        Invoke-Checked -FilePath "npm" -Arguments @("run", "check:release-readiness", "--", "--strict")
    } else {
        Invoke-Checked -FilePath "npm" -Arguments @("run", "check:release-readiness")
    }
    Invoke-Checked -FilePath "npm" -Arguments @("run", "check:lockfiles")
    Invoke-Checked -FilePath "npm" -Arguments @("run", "check:security-config")
    Invoke-Checked -FilePath "npm" -Arguments @("run", "check:updater-wiring")
    Invoke-Checked -FilePath "npm" -Arguments @("run", "check:github-actions")
    Invoke-Checked -FilePath "npm" -Arguments @("run", "check:release-workflow")
    Invoke-Checked -FilePath "npm" -Arguments @("ci", "--no-audit", "--no-fund")
    Invoke-Checked -FilePath "npm" -Arguments @("run", "verify:v1-source", "--", "--strict")
    Invoke-Checked -FilePath "npm" -Arguments @("run", "test:release-artifacts")
    Invoke-Checked -FilePath "npm" -Arguments @("audit", "--audit-level=high")
    Invoke-Checked -FilePath "cargo" -Arguments @("fetch", "--locked", "--manifest-path", "src-tauri/Cargo.toml")
    Invoke-Checked -FilePath "cargo" -Arguments @("fmt", "--manifest-path", "src-tauri/Cargo.toml", "--all", "--", "--check")
    Invoke-Checked -FilePath "cargo" -Arguments @("test", "--locked", "--manifest-path", "src-tauri/Cargo.toml", "--all-targets")
    Invoke-Checked -FilePath "cargo" -Arguments @("clippy", "--locked", "--manifest-path", "src-tauri/Cargo.toml", "--all-targets", "--", "-D", "warnings")
    Invoke-Checked -FilePath "cargo" -Arguments @("install", "cargo-audit", "--version", "0.23.0", "--locked")
    Push-Location (Join-Path $root "src-tauri")
    try {
        Invoke-Checked -FilePath "cargo" -Arguments @("audit")
    } finally {
        Pop-Location
    }
    Invoke-Checked -FilePath "npm" -Arguments @("run", "build")

    if (-not (Get-Command relic -ErrorAction SilentlyContinue)) {
        throw "The pinned Relic signing client is not installed or is not available on PATH."
    }
    if (-not (Get-Command az -ErrorAction SilentlyContinue)) {
        throw "Azure CLI is not installed; the signed-release workflow must authenticate with Azure OIDC first."
    }
    $azureAccount = & az account show --output json 2>$null
    if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace(($azureAccount -join ""))) {
        throw "Azure CLI has no authenticated session. Configure the GitHub OIDC federated credential and Azure/login step."
    }

    $relicConfig = @"
tokens:
  azure:
    type: azure
    pin: ""
keys:
  azure:
    token: azure
    id: "$certificateUrl"
    timestamp: true
timestamp:
  urls:
    - "$timestampUrl"
"@
    [System.IO.File]::WriteAllText($relicConfigTemp, $relicConfig, [System.Text.UTF8Encoding]::new($false))
    $script:expectedSignerThumbprint = $expectedThumbprint

    # Avoid reusing stale bundles from a prior failed build.
    foreach ($bundlePath in @("src-tauri/target/release/bundle/nsis", "src-tauri/target/release/bundle/msi")) {
        if (Test-Path -LiteralPath $bundlePath) { Remove-Item -LiteralPath $bundlePath -Recurse -Force }
    }

    $env:XYLORAQ_RELEASE_CHANNEL = "stable"
    $env:XYLORAQ_UPDATER_PUBLIC_KEY = $updaterPublicKey
    $env:XYLORAQ_UPDATER_ENDPOINT = $updaterEndpoint
    $env:TAURI_SIGNING_PRIVATE_KEY = $tauriSigningKey

    # Build NSIS as its own updater target so NSIS installs never download an MSI package.
    $env:XYLORAQ_UPDATER_TARGET = "windows-x86_64-nsis"
    $nsisOverlay = New-ReleaseOverlay -BundleTarget "nsis" -PublicKey $updaterPublicKey -Endpoint $updaterEndpoint -Thumbprint $expectedThumbprint -RelicConfigPath $relicConfigTemp
    [System.IO.File]::WriteAllText($configNsisTemp, ($nsisOverlay | ConvertTo-Json -Depth 20), [System.Text.UTF8Encoding]::new($false))
    Invoke-Checked -FilePath "npm" -Arguments @("run", "tauri:build", "--", "--config", $configNsisTemp)

    $nsisDir = Join-Path $root "src-tauri/target/release/bundle/nsis"
    $nsisInstaller = Get-SingleFile -Directory $nsisDir -Filter "*.exe" -Description "NSIS installer"
    $nsisUpdater = Get-SingleFile -Directory $nsisDir -Filter "*.nsis.zip" -Description "NSIS updater payload"
    Copy-And-VerifyInstaller -Installer $nsisInstaller -Destination $stagingDir
    $nsisSignature = Copy-UpdaterPayload -Payload $nsisUpdater -Destination (Join-Path $stagingDir $nsisUpdater.Name)

    # Build MSI with a distinct custom updater target and only the MSI bundle enabled.
    $env:XYLORAQ_UPDATER_TARGET = "windows-x86_64-msi"
    $msiOverlay = New-ReleaseOverlay -BundleTarget "msi" -PublicKey $updaterPublicKey -Endpoint $updaterEndpoint -Thumbprint $expectedThumbprint -RelicConfigPath $relicConfigTemp
    [System.IO.File]::WriteAllText($configMsiTemp, ($msiOverlay | ConvertTo-Json -Depth 20), [System.Text.UTF8Encoding]::new($false))
    Invoke-Checked -FilePath "npm" -Arguments @("run", "tauri:build", "--", "--config", $configMsiTemp)

    $msiDir = Join-Path $root "src-tauri/target/release/bundle/msi"
    $msiInstaller = Get-SingleFile -Directory $msiDir -Filter "*.msi" -Description "MSI installer"
    $msiUpdater = Get-SingleFile -Directory $msiDir -Filter "*.msi.zip" -Description "MSI updater payload"
    Copy-And-VerifyInstaller -Installer $msiInstaller -Destination $stagingDir
    $msiSignature = Copy-UpdaterPayload -Payload $msiUpdater -Destination (Join-Path $stagingDir $msiUpdater.Name)

    $manifest = [ordered]@{
        version = [string]$package.version
        notes = "Xyloraq $($package.version) signed Windows update. The installer format is matched to the installed distribution."
        pub_date = (Get-Date).ToUniversalTime().ToString("o")
        platforms = [ordered]@{
            "windows-x86_64-nsis" = [ordered]@{
                url = "$($assetBaseUrl.TrimEnd('/'))/$([uri]::EscapeDataString($nsisUpdater.Name))"
                signature = $nsisSignature
            }
            "windows-x86_64-msi" = [ordered]@{
                url = "$($assetBaseUrl.TrimEnd('/'))/$([uri]::EscapeDataString($msiUpdater.Name))"
                signature = $msiSignature
            }
        }
    }
    $manifestPath = Join-Path $stagingDir "latest.json"
    [System.IO.File]::WriteAllText($manifestPath, ($manifest | ConvertTo-Json -Depth 10), [System.Text.UTF8Encoding]::new($false))

    $hashLines = Get-ChildItem -LiteralPath $stagingDir -File | Sort-Object Name | ForEach-Object {
        $hash = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
        "$hash  $($_.Name)"
    }
    [System.IO.File]::WriteAllLines((Join-Path $stagingDir "SHA256SUMS.txt"), $hashLines, [System.Text.UTF8Encoding]::new($false))
    Invoke-Checked -FilePath "node" -Arguments @("scripts/verify-release-artifacts.mjs", $stagingDir, $assetBaseUrl.TrimEnd("/"))

    # Copy the verified set beside the final output so the final directory moves stay on one volume.
    $publishTempDir = Join-Path $root (".xyloraq-release-publish-" + [guid]::NewGuid().ToString("N"))
    $publishStagingDir = Join-Path $publishTempDir "release-artifacts"
    New-Item -ItemType Directory -Path $publishStagingDir -Force | Out-Null
    Copy-Item -Path (Join-Path $stagingDir "*") -Destination $publishStagingDir -Recurse -Force
    Invoke-Checked -FilePath "node" -Arguments @("scripts/verify-release-artifacts.mjs", $publishStagingDir, $assetBaseUrl.TrimEnd("/"))

    # Recover a prior interrupted directory swap rather than deleting its backup.
    $oldReleaseDir = "${releaseDir}.previous"
    if (Test-Path -LiteralPath $oldReleaseDir) {
        $previousItem = Get-Item -LiteralPath $oldReleaseDir -Force
        if (-not $previousItem.PSIsContainer -or (($previousItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0)) {
            throw "The previous release-artifacts recovery path is not a regular directory. It has been preserved for manual inspection."
        }
        if (-not (Test-Path -LiteralPath $releaseDir)) {
            Move-Item -LiteralPath $oldReleaseDir -Destination $releaseDir
        }
        throw "A prior release-artifacts.previous directory was found. It has been preserved; inspect it before retrying publication."
    }

    # Publish only after both staging copies have passed validation. A previous output is preserved on failure.
    if (Test-Path -LiteralPath $releaseDir) {
        $currentReleaseItem = Get-Item -LiteralPath $releaseDir -Force
        if (-not $currentReleaseItem.PSIsContainer -or (($currentReleaseItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0)) {
            throw "The current release-artifacts output is not a regular directory. It has been left unchanged."
        }
        Move-Item -LiteralPath $releaseDir -Destination $oldReleaseDir
    }
    try {
        Move-Item -LiteralPath $publishStagingDir -Destination $releaseDir
        if (Test-Path -LiteralPath $oldReleaseDir) { Remove-Item -LiteralPath $oldReleaseDir -Recurse -Force }
    } catch {
        if (-not (Test-Path -LiteralPath $releaseDir) -and (Test-Path -LiteralPath $oldReleaseDir)) {
            Move-Item -LiteralPath $oldReleaseDir -Destination $releaseDir
        }
        throw
    }

    Write-Host "Signed NSIS and MSI release artifacts are ready in $releaseDir" -ForegroundColor Green
} finally {
    if (Test-Path -LiteralPath $tempRoot) { Remove-Item -LiteralPath $tempRoot -Recurse -Force -ErrorAction SilentlyContinue }
    if ($publishTempDir -and (Test-Path -LiteralPath $publishTempDir)) { Remove-Item -LiteralPath $publishTempDir -Recurse -Force -ErrorAction SilentlyContinue }
    foreach ($name in $environmentNames) {
        [Environment]::SetEnvironmentVariable($name, $originalEnvironment[$name])
    }
    $tauriSigningKey = $null
    $certificateUrl = $null
    $relicConfig = $null
    $azureAccount = $null
}
