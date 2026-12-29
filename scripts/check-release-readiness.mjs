import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const packageJson = JSON.parse(read('package.json'));
const tauriConfig = JSON.parse(read('src-tauri/tauri.conf.json'));
const cargoManifest = read('src-tauri/Cargo.toml');
const task = read('task.md');
const workflow = read('.github/workflows/release-windows.yml');
const syftConfig = read('.syft.yaml');
const releaseScript = read('scripts/build-release.ps1');

const errors = [];
const blockers = [];
const cargoVersion = cargoManifest.match(/^version\s*=\s*"([^"]+)"/m)?.[1];
if (packageJson.version !== '1.0.0') errors.push(`Stable source version must be exactly 1.0.0; found ${packageJson.version}.`);
if (packageJson.version !== tauriConfig.version || packageJson.version !== cargoVersion) {
  errors.push(`Version mismatch: package=${packageJson.version}, Tauri=${tauriConfig.version}, Cargo=${cargoVersion ?? 'missing'}.`);
}
if (packageJson.packageManager !== 'npm@10.9.2') errors.push('packageManager must remain npm@10.9.2.');
if (read('.nvmrc').trim() !== '22.16.0') errors.push('.nvmrc must pin Node.js 22.16.0.');
if (!read('rust-toolchain.toml').includes('channel = "1.94.0"')) errors.push('rust-toolchain.toml must pin Rust 1.94.0.');
if (!workflow.includes('name: signed-release') || !workflow.includes('draft: true')) {
  errors.push('Signed release workflow must use the protected environment and draft publication.');
}
if (!workflow.includes('tags: [\"v1.0.0\"]') || /^\s*workflow_dispatch\s*:/m.test(workflow)
  || (workflow.match(/^    if: github\.ref == 'refs\/tags\/v1\.0\.0'\s*$/gm) ?? []).length !== 2) {
  errors.push('Signed release workflow must be gated exclusively to the exact v1.0.0 stable tag.');
}
if (!workflow.includes('XYLORAQ_RELEASE_CHANNEL: stable') || !releaseScript.includes('$env:XYLORAQ_RELEASE_CHANNEL = "stable"')) {
  errors.push('Signed release builds must be explicitly labelled stable.');
}
if (!workflow.includes('Azure/login@a457da9ea143d694b1b9c7c869ebb04ebe844ef5')
  || !workflow.includes('go install github.com/sassoftware/relic/v8@v8.2.0')
  || !releaseScript.includes('signCommand')
  || !releaseScript.includes('WINDOWS_AZURE_KEY_VAULT_CERTIFICATE_URL')
  || !releaseScript.includes('WINDOWS_SIGNING_CERT_THUMBPRINT')
  || releaseScript.includes('WINDOWS_CERTIFICATE_PFX_BASE64')
  || workflow.includes('WINDOWS_CERTIFICATE_PFX_BASE64')) {
  errors.push('Windows Authenticode signing must use the pinned Relic/Azure Key Vault remote signer, not an exportable PFX.');
}
if (!fs.existsSync(path.join(root, 'scripts/check-diagnostics-logging.mjs'))) {
  errors.push('The consolidated diagnostics/release source guard is missing.');
}
if (!workflow.includes('anchore/sbom-action@66cbf4bc1f1c0d2edc94016e65bc221b6bb0ad6c')
  || !workflow.includes('actions/attest-build-provenance@4d101475d8b20a2381f78447822ac1eab6504dd8')
  || !workflow.includes('actions/attest@1e69f48acb82d1966a394da916b4c1698aa569d6')
  || !workflow.includes('gh attestation verify')
  || !fs.existsSync(path.join(root, '.syft.yaml'))
  || !fs.existsSync(path.join(root, 'scripts/finalize-installer-checksums.mjs'))) {
  errors.push('Stable release must generate an SPDX SBOM, attest the signed files and verify provenance before draft publication.');
}
const syftSupplier = syftConfig.match(/^\s*supplier:\s*(.*?)\s*$/m)?.[1] ?? '';
const syftSupplierQuoted = (syftSupplier.startsWith('"') && syftSupplier.endsWith('"'))
  || (syftSupplier.startsWith("'") && syftSupplier.endsWith("'"));
if (!syftSupplierQuoted) {
  errors.push('Syft SPDX supplier must be a quoted YAML scalar so the Organization: prefix parses correctly.');
}
if (!releaseScript.includes('check:release-readiness') || !releaseScript.includes('--strict')) {
  errors.push('The signed release helper must enforce strict release-readiness checks.');
}

const gitProbe = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: root, encoding: 'utf8' });
const insideGitWorktree = gitProbe.status === 0 && gitProbe.stdout.trim() === 'true';
function checkCommittedLockfile(relative, label) {
  const fullPath = path.join(root, relative);
  let stat;
  try { stat = fs.lstatSync(fullPath); } catch { stat = null; }
  if (!stat) {
    blockers.push(`${label} is missing; generate, review and commit it before a signed release.`);
    return;
  }
  if (!stat.isFile() || stat.isSymbolicLink()) {
    blockers.push(`${label} must be a regular non-symlink file.`);
    return;
  }
  if (insideGitWorktree) {
    const tracked = spawnSync('git', ['ls-files', '--error-unmatch', '--', relative], {
      cwd: root, encoding: 'utf8',
    });
    if (tracked.status !== 0) blockers.push(`${label} exists but is not committed/tracked by Git; review and commit it before a signed release.`);
  }
}
checkCommittedLockfile('package-lock.json', 'package-lock.json');
checkCommittedLockfile('src-tauri/Cargo.lock', 'src-tauri/Cargo.lock');
if (task.includes('0.8.x Computer Control Windows acceptance remains open.')) {
  blockers.push('0.8.x Computer Control Windows acceptance is still open.');
}
if (/^- \[ \] Execute the PowerShell release script on Windows/m.test(task)) {
  blockers.push('The signed NSIS/MSI Windows release workflow has not been executed and reviewed.');
}
if (/^- \[ \] Configure the GitHub `signed-release` environment/m.test(task)) {
  blockers.push('The protected GitHub signed-release environment, reviewer rules and owner-held signing material are not configured/verified.');
}
if (/^- \[ \] Install both NSIS and MSI variants/m.test(task)) {
  blockers.push('Clean-VM NSIS/MSI install and matching updater-channel tests are still pending.');
}
if (/^- \[ \] Test update download\/install/m.test(task)) {
  blockers.push('Updater install, interruption and recovery tests are still pending.');
}

const report = {
  project: 'Xyloraq',
  version: packageJson.version,
  status: errors.length ? 'invalid-source-configuration' : blockers.length ? 'blocked' : 'ready-for-release-review',
  sourceConfigurationValid: errors.length === 0,
  readyForReleaseReview: errors.length === 0 && blockers.length === 0,
  errors,
  blockers,
};

console.log(JSON.stringify(report, null, 2));
if (errors.length) process.exit(1);
if (process.argv.includes('--strict') && blockers.length) process.exit(2);
