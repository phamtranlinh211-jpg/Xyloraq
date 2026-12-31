import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

function validateSnapshot({ packageVersion, cargoVersion, tauriVersion, npmVersion, nodeVersion, rustVersion, csp, devCsp, updater, workflow }) {
  const errors = [];
  const requireCheck = (condition, message) => { if (!condition) errors.push(message); };

  requireCheck(packageVersion === '1.0.0' && cargoVersion === '1.0.0' && tauriVersion === '1.0.0',
    'package.json, Cargo.toml and tauri.conf.json must all be exactly 1.0.0.');
  requireCheck(npmVersion === '10.9.2', 'npm must remain pinned to 10.9.2.');
  requireCheck(nodeVersion === '22.16.0', 'Node.js must remain pinned to 22.16.0.');
  requireCheck(rustVersion === '1.94.0', 'Rust must remain pinned to 1.94.0.');

  const productionConnect = csp.match(/(?:^|;\s*)connect-src\s+([^;]+)/)?.[1]?.trim() ?? '';
  const developmentConnect = devCsp.match(/(?:^|;\s*)connect-src\s+([^;]+)/)?.[1]?.trim() ?? '';
  requireCheck(productionConnect === 'ipc: http://ipc.localhost',
    'Production connect-src must allow only Tauri IPC origins.');
  requireCheck(developmentConnect === 'ipc: http://ipc.localhost http://127.0.0.1:1420 ws://127.0.0.1:1420',
    'devCsp must retain only the required Vite development HTTP/WebSocket origins in addition to IPC.');
  requireCheck(updater?.pubkey === '' && Array.isArray(updater?.endpoints) && updater.endpoints.length === 0
    && updater?.requireSignedVersion === true && updater?.allowDowngrades === false,
  'The checked-in updater config must remain disabled and must require signatures/no downgrades.');

  const trigger = workflow.match(/^on:\r?\n([\s\S]*?)(?=^# No token permissions)/m)?.[1]?.replace(/\r/g, '').trim() ?? '';
  requireCheck(trigger === 'push:\n    tags: ["v1.0.0"]',
    'The signed release workflow must expose only the exact v1.0.0 tag trigger.');
  requireCheck((workflow.match(/^    if: github\.ref == 'refs\/tags\/v1\.0\.0'\s*$/gm) ?? []).length === 2,
    'Both signed release jobs must independently gate on refs/tags/v1.0.0.');
  requireCheck(/^permissions:\s*\{\s*\}\s*$/m.test(workflow),
    'Workflow token permissions must default to none.');
  requireCheck(workflow.includes('draft: true'), 'Stable publication must remain draft-only.');
  requireCheck(workflow.includes('XYLORAQ_RELEASE_CHANNEL: stable'),
    'Signed release builds must be labelled stable.');

  return errors;
}

const fixture = {
  packageVersion: '1.0.0',
  cargoVersion: '1.0.0',
  tauriVersion: '1.0.0',
  npmVersion: '10.9.2',
  nodeVersion: '22.16.0',
  rustVersion: '1.94.0',
  csp: "default-src 'self'; script-src 'self'; connect-src ipc: http://ipc.localhost",
  devCsp: "default-src 'self'; script-src 'self'; connect-src ipc: http://ipc.localhost http://127.0.0.1:1420 ws://127.0.0.1:1420",
  updater: { pubkey: '', endpoints: [], requireSignedVersion: true, allowDowngrades: false },
  workflow: `on:\n  push:\n    tags: ["v1.0.0"]\n\n# No token permissions\npermissions: {}\n    if: github.ref == 'refs/tags/v1.0.0'\n    if: github.ref == 'refs/tags/v1.0.0'\n        env:\n          XYLORAQ_RELEASE_CHANNEL: stable\n          draft: true\n`,
};

if (process.argv.includes('--self-test')) {
  const unsafe = [
    ['package version drift', { ...fixture, cargoVersion: '0.9.11' }],
    ['production loopback CSP', { ...fixture, csp: fixture.csp.replace('ipc: http://ipc.localhost', 'ipc: http://ipc.localhost http://127.0.0.1:1420') }],
    ['wildcard release tag', { ...fixture, workflow: fixture.workflow.replace('tags: ["v1.0.0"]', 'tags: ["v*"]') }],
    ['alternate workflow trigger', { ...fixture, workflow: fixture.workflow.replace('  push:', '  workflow_dispatch:\n  push:') }],
    ['updater enabled in base config', { ...fixture, updater: { ...fixture.updater, pubkey: 'unexpected-key' } }],
    ['missing signature requirement', { ...fixture, updater: { ...fixture.updater, requireSignedVersion: false } }],
    ['wrong Node pin', { ...fixture, nodeVersion: '22' }],
  ];
  for (const [label, candidate] of unsafe) {
    if (validateSnapshot(candidate).length === 0) throw new Error(`Unsafe source fixture accepted: ${label}`);
  }
  if (validateSnapshot(fixture).length !== 0) throw new Error('Valid source fixture rejected.');
  console.log(`v1.0.0 source verifier self-test passed (${unsafe.length} unsafe fixtures rejected).`);
  process.exit(0);
}

const pkg = JSON.parse(read('package.json'));
const tauri = JSON.parse(read('src-tauri/tauri.conf.json'));
const cargoText = read('src-tauri/Cargo.toml');
const cargoVersion = cargoText.match(/^version\s*=\s*"([^"]+)"/m)?.[1] ?? '';
const toolchainText = read('rust-toolchain.toml');
const rustVersion = toolchainText.match(/^channel\s*=\s*"([^"]+)"/m)?.[1] ?? '';
const workflow = read('.github/workflows/release-windows.yml');
const errors = validateSnapshot({
  packageVersion: pkg.version,
  cargoVersion,
  tauriVersion: tauri.version,
  npmVersion: pkg.packageManager?.replace(/^npm@/, ''),
  nodeVersion: read('.nvmrc').trim(),
  rustVersion,
  csp: tauri.app?.security?.csp ?? '',
  devCsp: tauri.app?.security?.devCsp ?? '',
  updater: tauri.plugins?.updater,
  workflow,
});

for (const required of [
  'README.md', 'plan.md', 'task.md', 'SECURITY.md',
  'scripts/check-lockfiles.mjs', 'scripts/check-release-readiness.mjs',
  'scripts/check-ui-consistency.mjs', 'scripts/check-conversation-management.mjs', 'scripts/check-provider-credential-flow.mjs', 'scripts/check-agent-planner.mjs', 'scripts/check-agent-tool-calling.mjs', 'scripts/check-tool-gateway.mjs', 'scripts/check-skill-runtime.mjs',
  'scripts/check-skill-reference-runtime.mjs', 'scripts/check-agent-evaluations.mjs', 'scripts/check-computer-security.mjs', 'scripts/check-agent-computer-integration.mjs', 'scripts/check-qemu-isolation.mjs', 'tests/agent-evaluation-cases.json', 'scripts/check-github-actions-pinning.mjs', 'scripts/verify-release-artifacts.mjs',
  'scripts/build-release.ps1', 'scripts/package-windows-installers.ps1', 'scripts/check-windows-installer.mjs',
  'src-tauri/src/diagnostics.rs', '.syft.yaml', 'scripts/finalize-installer-checksums.mjs', 'scripts/check-diagnostics-logging.mjs',
]) {
  if (!fs.existsSync(path.join(root, required))) errors.push(`Required source/release file is missing: ${required}.`);
}

if (errors.length) {
  console.error('v1.0.0 source configuration failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

// The Windows workflow runs every individual source guard below as its own
// named step. Keep its pre-bootstrap gate fast while retaining the complete
// verifier for the quality workflow and local release checks.
if (process.argv.includes('--configuration-only')) {
  for (const relative of ['package-lock.json', 'src-tauri/Cargo.lock']) {
    if (!fs.existsSync(path.join(root, relative))) {
      console.error(`Required dependency lockfile is missing: ${relative}`);
      process.exit(1);
    }
  }
  const lockResult = spawnSync(process.execPath, [path.join(root, 'scripts/check-lockfiles.mjs')], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
  });
  if (lockResult.status !== 0 || lockResult.error) {
    process.stderr.write(lockResult.stderr ?? '');
    process.stdout.write(lockResult.stdout ?? '');
    process.exit(lockResult.status ?? 1);
  }
  console.log('v1.0.0 source configuration and dependency lockfiles verified.');
  process.exit(0);
}

const checks = [
  'check-diagnostics-logging.mjs',
  'check-diagnostics-logging.mjs --self-test',
  'check-github-actions-pinning.mjs',
  'check-security-config.mjs',
  'check-ui-consistency.mjs',
  'check-ui-consistency.mjs --self-test',
  'check-conversation-management.mjs',
  'check-conversation-management.mjs --self-test',

  'check-provider-credential-flow.mjs',
  'check-provider-credential-flow.mjs --self-test',
  'check-agent-planner.mjs',
  'check-agent-planner.mjs --self-test',
  'check-agent-tool-calling.mjs',
  'check-agent-tool-calling.mjs --self-test',
  'check-tool-gateway.mjs',
  'check-tool-gateway.mjs --self-test',
  'check-computer-security.mjs',
  'check-computer-security.mjs --self-test',
  'check-agent-computer-integration.mjs',
  'check-agent-computer-integration.mjs --self-test',
  'check-qemu-isolation.mjs',
  'check-qemu-isolation.mjs --self-test',
  'check-skill-runtime.mjs',
  'check-skill-runtime.mjs --self-test',
  'check-skill-reference-runtime.mjs',
  'check-skill-reference-runtime.mjs --self-test',
  'check-agent-evaluations.mjs',
  'check-agent-evaluations.mjs --self-test',
  'check-updater-wiring.mjs',
  'check-windows-installer.mjs',
  'check-windows-installer.mjs --self-test',
  'check-release-workflow.mjs',
  'check-release-workflow.mjs --self-test',
  'test-release-artifacts.mjs',
  'check-release-readiness.mjs',
  'test-release-readiness.mjs',
  'check-github-actions-pinning.mjs --self-test',
];
const checkResults = [];
let checkFailed = false;
let readiness = null;

for (const item of checks) {
  const [script, ...args] = item.split(' ');
  const result = spawnSync(process.execPath, [path.join(root, 'scripts', script), ...args], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
  });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim();
  checkResults.push({ check: item, passed: result.status === 0, output: output.slice(-1200) });
  if (item === 'check-release-readiness.mjs' && result.status === 0) {
    try { readiness = JSON.parse(result.stdout); } catch { checkFailed = true; }
  }
  if (result.status !== 0 || result.error) checkFailed = true;
}

const blockers = [...(readiness?.blockers ?? [])];
const npmLockExists = fs.existsSync(path.join(root, 'package-lock.json'));
const cargoLockExists = fs.existsSync(path.join(root, 'src-tauri/Cargo.lock'));
if (!npmLockExists && !blockers.some((x) => x.includes('package-lock.json'))) {
  blockers.push('package-lock.json is missing.');
}
if (!cargoLockExists && !blockers.some((x) => x.includes('Cargo.lock'))) {
  blockers.push('src-tauri/Cargo.lock is missing.');
}
if (npmLockExists && cargoLockExists) {
  const lockResult = spawnSync(process.execPath, [path.join(root, 'scripts/check-lockfiles.mjs')], {
    cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
  });
  checkResults.push({
    check: 'check-lockfiles.mjs',
    passed: lockResult.status === 0,
    output: `${lockResult.stdout ?? ''}${lockResult.stderr ?? ''}`.trim().slice(-1200),
  });
  if (lockResult.status !== 0 || lockResult.error) checkFailed = true;
} else {
  checkResults.push({
    check: 'check-lockfiles.mjs',
    passed: false,
    blocked: true,
    output: 'Skipped: both reviewed lockfiles are not present; readiness report contains the lockfile blockers.',
  });
}
const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const npmResult = spawnSync(npmCommand, ['--version'], {
  cwd: root,
  encoding: 'utf8',
  // Windows package managers expose npm as a .cmd shim; Node must invoke it through cmd.exe.
  shell: process.platform === 'win32',
});
const rustResult = spawnSync('rustc', ['--version'], { cwd: root, encoding: 'utf8' });
const cargoResult = spawnSync('cargo', ['--version'], { cwd: root, encoding: 'utf8' });
const powershellResult = spawnSync('pwsh', ['--version'], { cwd: root, encoding: 'utf8' });
const environment = {
  node: process.version,
  npm: npmResult.stdout?.trim() ?? 'unavailable',
  rustc: rustResult.stdout?.trim() || 'unavailable',
  cargo: cargoResult.status === 0,
  powershell: powershellResult.status === 0,
  windowsHost: process.platform === 'win32',
  frontendTypeDependencies: fs.existsSync(path.join(root, 'node_modules/@types/node'))
    && fs.existsSync(path.join(root, 'node_modules/vite/client.d.ts')),
  packageLockPresent: npmLockExists,
  cargoLockPresent: cargoLockExists,
};
if (environment.node !== 'v22.16.0') blockers.push(`Runtime Node.js must be v22.16.0; found ${environment.node}.`);
if (environment.npm !== '10.9.2') blockers.push(`Runtime npm must be 10.9.2; found ${environment.npm}.`);
if (!environment.rustc.startsWith('rustc 1.94.0 ')) blockers.push(`Rust 1.94.0 is unavailable; found ${environment.rustc}.`);
if (!environment.cargo) blockers.push('Cargo is unavailable; Rust locked-mode verification cannot run.');
if (!environment.powershell) blockers.push('PowerShell 7 (pwsh) is unavailable; release-script verification cannot run.');
if (!environment.windowsHost) blockers.push('The current host is not Windows; native release acceptance cannot run.');
// This verifier intentionally runs before npm ci in the Windows workflow.
 // The following workflow step performs the authoritative production type-check/build.

const report = {
  project: 'Xyloraq',
  version: pkg.version,
  milestone: '1.0.0 source candidate',
  sourceConfigurationValid: true,
  status: checkFailed ? 'invalid-source-checks' : blockers.length ? 'blocked' : 'ready-for-release-review',
  strictReleaseReady: !checkFailed && blockers.length === 0,
  environment,
  checks: checkResults,
  blockers,
};
console.log(JSON.stringify(report, null, 2));
if (checkFailed) process.exit(1);
if (process.argv.includes('--strict') && blockers.length) process.exit(2);
