import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const config = JSON.parse(read('src-tauri/tauri.conf.json'));
const rust = read('src-tauri/src/lib.rs');
const build = read('src-tauri/build.rs');
const ui = read('src/components/SettingsPage.tsx');
const release = read('scripts/build-release.ps1');
const workflow = read('.github/workflows/release-windows.yml');
const artifactVerifier = read('scripts/verify-release-artifacts.mjs');
const readiness = read('scripts/check-release-readiness.mjs');

const failures = [];
function requireCheck(condition, message) {
  if (!condition) failures.push(message);
}

// A normal/local build must never silently enable a production update feed.
requireCheck(config.plugins?.updater?.pubkey === '', 'Base Tauri config must keep updater.pubkey empty.');
requireCheck(Array.isArray(config.plugins?.updater?.endpoints) && config.plugins.updater.endpoints.length === 0,
  'Base Tauri config must keep updater endpoints empty.');
requireCheck(config.plugins?.updater?.requireSignedVersion === true, 'Signed updater verification must remain mandatory.');
requireCheck(config.plugins?.updater?.allowDowngrades === false, 'Updater downgrades must remain disabled.');
requireCheck(config.bundle?.createUpdaterArtifacts === false, 'Base builds must not create updater artifacts.');

// Runtime-info, JavaScript check() and Rust installer must resolve the same compiled target.
requireCheck(rust.includes('option_env!("XYLORAQ_UPDATER_TARGET")'), 'Rust updater target must be compile-time pinned.');
const normalizedRust = rust.replace(/\s+/g, " ");
requireCheck(normalizedRust.includes('.updater_builder() .target(updater_target())'),
  'Rust signed installer must use the compiled updater target.');
requireCheck(normalizedRust.includes('tauri_plugin_updater::Builder::new() .target(updater_target())'),
  'Tauri plugin builder must use the same updater target as the Rust installer.');
requireCheck(rust.includes('.on_before_exit(move || shutdown_native_resources(&shutdown_handle))'),
  'Updater install must run native shutdown cleanup before Windows exits.');
requireCheck(rust.includes('update.version.to_string() != expected_version'),
  'Rust installer must recheck the selected version before installation.');
requireCheck(build.includes('cargo:rerun-if-env-changed=XYLORAQ_UPDATER_TARGET'),
  'Cargo build script must rebuild when the flavor-specific updater target changes.');
requireCheck(build.includes('cargo:rerun-if-env-changed=XYLORAQ_UPDATER_PUBLIC_KEY')
  && build.includes('cargo:rerun-if-env-changed=XYLORAQ_UPDATER_ENDPOINT'),
  'Cargo build script must rebuild when updater key or endpoint changes.');

// Frontend may check availability, but installation is routed through the native version recheck.
requireCheck(ui.includes('import { check, type Update } from "@tauri-apps/plugin-updater"'),
  'Settings UI must use the official updater plugin check API.');
requireCheck(ui.includes('const update = await check();'), 'Settings UI must check the signed update feed.');
requireCheck(ui.includes('invokeTyped(invoke, "install_signed_update", { expectedVersion: availableUpdate.version })'),
  'Settings UI must send the exact selected version to the Rust installer.');
requireCheck(ui.includes('window.confirm('), 'Update installation must require explicit user confirmation.');

// NSIS and MSI must be separate builds and separate manifest targets.
requireCheck(release.includes('$env:XYLORAQ_UPDATER_TARGET = "windows-x86_64-nsis"'),
  'Release script must build the NSIS updater with its own target.');
requireCheck(release.includes('$env:XYLORAQ_UPDATER_TARGET = "windows-x86_64-msi"'),
  'Release script must build the MSI updater with its own target.');
requireCheck(release.includes('"windows-x86_64-nsis" = [ordered]@{')
  && release.includes('"windows-x86_64-msi" = [ordered]@{'),
  'Release manifest must contain both exact installer targets.');
requireCheck(release.includes('signCommand') && release.includes('cmd = "relic"')
  && release.includes('Get-AuthenticodeSignature') && release.includes('Copy-UpdaterPayload'),
  'Release script must use the remote Relic signing command and verify Authenticode installers/updater payloads.');
requireCheck(release.includes('WINDOWS_AZURE_KEY_VAULT_CERTIFICATE_URL')
  && release.includes('WINDOWS_SIGNING_CERT_THUMBPRINT')
  && release.includes('$relicConfigTemp')
  && release.includes('timestamp: true')
  && !release.includes('Import-PfxCertificate')
  && !release.includes('WINDOWS_CERTIFICATE_PFX_BASE64'),
  'Release script must use the Azure Key Vault certificate remotely without importing or storing an exportable PFX.');
requireCheck(release.includes('package-lock.json is required') && release.includes('src-tauri/Cargo.lock is required'),
  'Signed release must refuse to build without reviewed lockfiles.');
requireCheck(release.includes('check:release-readiness') && release.includes('[string]$package.version -eq "1.0.0"')
  && release.includes('check:release-readiness", "--", "--strict"')
  && release.includes('verify:v1-source", "--", "--strict"'),
  'Signed release must report readiness for pre-releases and enforce strict readiness for v1.0.0.');
requireCheck(release.includes('$script:expectedSignerThumbprint = $expectedThumbprint')
  && release.includes('Unexpected Authenticode signer')
  && release.includes('Authenticode verification failed'),
  'Remote signing must reject an invalid Authenticode status or unexpected certificate thumbprint.');
requireCheck(release.includes('${releaseDir}.previous')
  && release.includes('A prior release-artifacts.previous directory was found')
  && release.includes('.xyloraq-release-publish-')
  && release.includes('ReparsePoint'),
  'Release publication must preserve/recover the previous artifact directory and stage on the same volume.');
requireCheck(artifactVerifier.includes('expectedAssetBase.origin')
  && artifactVerifier.includes('expectedAssetBase.pathname')
  && artifactVerifier.includes('RFC 3339')
  && artifactVerifier.includes('expectedAssetPattern')
  && artifactVerifier.includes('SHA256SUMS.txt')
  && artifactVerifier.includes('SHA-256 mismatch')
  && artifactVerifier.includes('SHA256SUMS.txt is required'),
  'Release manifest verification must pin exact release origin/tag and artifact filenames.');
requireCheck(readiness.includes('checkCommittedLockfile')
  && readiness.includes('ls-files')
  && readiness.includes('package-lock.json')
  && readiness.includes('src-tauri/Cargo.lock')
  && readiness.includes('--strict'),
  'Release-readiness report must require regular committed lockfiles and expose unresolved acceptance blockers.');

requireCheck(workflow.includes('environment:\n      name: signed-release') && workflow.includes('draft: true'),
  'Signed release workflow must use the protected environment and create a draft release.');
requireCheck(workflow.includes('tags: [\"v1.0.0\"]') && !/^\s*workflow_dispatch\s*:/m.test(workflow),
  'Signed release workflow must trigger only for the exact stable v1.0.0 tag.');
requireCheck((workflow.match(/^    if: github\.ref == 'refs\/tags\/v1\.0\.0'\s*$/gm) ?? []).length === 2,
  'Both signed release jobs must independently require the exact v1.0.0 tag.');
requireCheck(workflow.includes('git merge-base --is-ancestor') && workflow.includes('origin/main'),
  'Signed release workflow must require the tag commit to be reachable from main.');
const buildJob = workflow.match(/  build-signed-artifacts:([\s\S]*?)(?=\n  publish-draft-release:)/)?.[1] ?? '';
const publishJob = workflow.match(/  publish-draft-release:([\s\S]*)$/)?.[1] ?? '';
requireCheck(buildJob.includes('contents: read') && !buildJob.includes('contents: write'),
  'The signing/build job must use read-only repository permissions.');
requireCheck(publishJob.includes('contents: write') && publishJob.includes('needs: build-signed-artifacts'),
  'Only the dependent release-publishing job may receive contents: write.');
requireCheck(!/^    env:/m.test(buildJob) && /- name: Build, sign and verify release artifacts[\s\S]*?\n        env:/m.test(buildJob),
  'Signing secrets must be scoped to the single build step, not the whole job or setup actions.');
requireCheck(workflow.includes('actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9') && workflow.includes('actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333'),
  'The signing job must hand off artifacts without exposing signing secrets to the release-publishing job.');
requireCheck(buildJob.includes('id-token: write')
  && buildJob.includes('Azure/login@a457da9ea143d694b1b9c7c869ebb04ebe844ef5')
  && buildJob.includes('go install github.com/sassoftware/relic/v8@v8.2.0')
  && !buildJob.includes('WINDOWS_CERTIFICATE_PFX_BASE64'),
  'The signing job must authenticate to Azure using OIDC and the pinned Relic client, without PFX secrets.');

if (failures.length) {
  console.error('Updater wiring checks failed:');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log('Updater wiring checks passed (safe base config, NSIS/MSI target parity, exact release manifest, safe publication, certificate cleanup and protected draft release).');
