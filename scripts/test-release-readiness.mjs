import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = 'scripts/check-release-readiness.mjs';

function runNode(cwd, args) {
  return spawnSync(process.execPath, [path.join(cwd, script), ...args], {
    cwd, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024,
  });
}

const normal = runNode(root, []);
if (normal.status !== 0) throw new Error(`Readiness report failed: ${normal.stderr || normal.stdout}`);
const report = JSON.parse(normal.stdout);
if (!report.sourceConfigurationValid || !Array.isArray(report.blockers) || typeof report.readyForReleaseReview !== 'boolean') {
  throw new Error('Readiness report schema or source configuration is invalid.');
}
const strict = runNode(root, ['--strict']);
const expectedStrictStatus = report.blockers.length ? 2 : 0;
if (strict.status !== expectedStrictStatus) {
  throw new Error(`Strict readiness exit status ${strict.status} did not match expected ${expectedStrictStatus}.`);
}

// A lockfile created by npm install in CI is not release evidence until it is committed.
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'xyloraq-readiness-test-'));
try {
  for (const relative of [
    'package.json', '.nvmrc', 'rust-toolchain.toml', 'task.md',
    'src-tauri/tauri.conf.json', 'src-tauri/Cargo.toml',
    '.github/workflows/release-windows.yml', 'scripts/build-release.ps1', script,
    'scripts/check-diagnostics-logging.mjs', '.syft.yaml', 'scripts/finalize-installer-checksums.mjs',
  ]) {
    const source = path.join(root, relative);
    const destination = path.join(temp, relative);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(source, destination);
  }
  fs.mkdirSync(path.join(temp, 'src-tauri'), { recursive: true });
  fs.writeFileSync(path.join(temp, 'package-lock.json'), '{"name":"xyloraq","version":"1.0.0"}\n');
  fs.writeFileSync(path.join(temp, 'src-tauri/Cargo.lock'), 'version = 4\n');

  const init = spawnSync('git', ['init', '--quiet'], { cwd: temp, encoding: 'utf8' });
  if (init.status !== 0) throw new Error(`Unable to initialize readiness fixture repository: ${init.stderr || init.stdout}`);
  const untracked = runNode(temp, []);
  if (untracked.status !== 0) throw new Error(`Untracked-lock readiness fixture failed: ${untracked.stderr || untracked.stdout}`);
  const untrackedReport = JSON.parse(untracked.stdout);
  if (!untrackedReport.blockers.some((item) => item.includes('package-lock.json exists but is not committed/tracked'))
    || !untrackedReport.blockers.some((item) => item.includes('src-tauri/Cargo.lock exists but is not committed/tracked'))) {
    throw new Error('Readiness accepted generated-but-untracked lockfiles.');
  }

  const add = spawnSync('git', ['add', 'package-lock.json', 'src-tauri/Cargo.lock'], { cwd: temp, encoding: 'utf8' });
  const configName = spawnSync('git', ['config', 'user.name', 'Xyloraq Readiness Test'], { cwd: temp, encoding: 'utf8' });
  const configEmail = spawnSync('git', ['config', 'user.email', 'readiness-test@example.invalid'], { cwd: temp, encoding: 'utf8' });
  const commit = spawnSync('git', ['commit', '--quiet', '-m', 'test: commit lockfile fixtures'], { cwd: temp, encoding: 'utf8' });
  if ([add, configName, configEmail, commit].some((result) => result.status !== 0)) {
    throw new Error(`Unable to commit lockfile readiness fixtures: ${commit.stderr || add.stderr || configName.stderr || configEmail.stderr}`);
  }
  const tracked = runNode(temp, []);
  if (tracked.status !== 0) throw new Error(`Tracked-lock readiness fixture failed: ${tracked.stderr || tracked.stdout}`);
  const trackedReport = JSON.parse(tracked.stdout);
  if (trackedReport.blockers.some((item) => item.includes('package-lock.json') || item.includes('src-tauri/Cargo.lock'))) {
    throw new Error('Readiness still reports committed lockfiles as missing/untracked.');
  }

  const syftConfigPath = path.join(temp, '.syft.yaml');
  const validSyftConfig = fs.readFileSync(syftConfigPath, 'utf8');
  const invalidSyftConfig = validSyftConfig.replace(
    /^(\s*supplier:\s*)"Organization: phamtranlinh211-jpg"\s*$/m,
    '$1Organization: phamtranlinh211-jpg',
  );
  if (invalidSyftConfig === validSyftConfig) {
    throw new Error('Syft supplier negative fixture did not mutate the quoted YAML scalar.');
  }
  fs.writeFileSync(syftConfigPath, invalidSyftConfig);
  const invalidSupplier = runNode(temp, []);
  if (invalidSupplier.status !== 1
    || !invalidSupplier.stdout.includes('Syft SPDX supplier must be a quoted YAML scalar')) {
    throw new Error('Release readiness accepted an unquoted SPDX supplier containing a YAML mapping colon.');
  }
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}

console.log(`Release-readiness tests passed (${report.blockers.length} current blocker(s)); strict mode gates release, generated-but-untracked lockfiles are rejected, and malformed Syft supplier YAML is caught.`);
