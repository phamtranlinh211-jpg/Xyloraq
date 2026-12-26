import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

function fail(message) {
  console.error(`Release artifact verification failed: ${message}`);
  process.exitCode = 1;
}

const outputDir = path.resolve(process.argv[2] ?? 'release-artifacts');
const expectedAssetBaseInput = process.argv[3];
const packageJson = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const manifestPath = path.join(outputDir, 'latest.json');

if (!expectedAssetBaseInput) {
  fail('Expected release asset base URL is required as the third argument.');
  process.exit(1);
}

let expectedAssetBase;
try {
  expectedAssetBase = new URL(expectedAssetBaseInput);
} catch {
  fail('Expected release asset base URL is invalid.');
  process.exit(1);
}
if (expectedAssetBase.protocol !== 'https:' || expectedAssetBase.username || expectedAssetBase.password
  || expectedAssetBase.search || expectedAssetBase.hash) {
  fail('Expected release asset base URL must be HTTPS without credentials, query strings or fragments.');
  process.exit(1);
}
expectedAssetBase.pathname = expectedAssetBase.pathname.replace(/\/+$/, '');
if (expectedAssetBase.pathname.split('/').at(-1) !== `v${packageJson.version}`) {
  fail(`Expected asset base URL must point to this exact release tag (v${packageJson.version}).`);
  process.exit(1);
}
if (!fs.existsSync(manifestPath)) {
  fail(`Missing ${manifestPath}`);
  process.exit(1);
}
const outputStat = fs.lstatSync(outputDir);
const manifestStat = fs.lstatSync(manifestPath);
if (!outputStat.isDirectory() || outputStat.isSymbolicLink()) {
  fail('Release output path must be a real directory, not a symlink.');
  process.exit(1);
}
if (!manifestStat.isFile() || manifestStat.isSymbolicLink() || manifestStat.size === 0) {
  fail('latest.json must be a non-empty regular file, not a symlink.');
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
if (manifest.version !== packageJson.version) fail(`latest.json version ${manifest.version} does not match package.json ${packageJson.version}`);
if (typeof manifest.version !== 'string' || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(manifest.version)) {
  fail('latest.json version must be a valid numeric release version.');
}
if (typeof manifest.pub_date !== 'string'
  || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(manifest.pub_date)
  || Number.isNaN(Date.parse(manifest.pub_date))) {
  fail('pub_date must be a valid RFC 3339 timestamp with an explicit timezone.');
}
if (typeof manifest.notes !== 'string' || !manifest.notes.trim() || manifest.notes.length > 16_000) {
  fail('release notes must be present and no longer than 16,000 characters.');
}

const expectedFiles = new Set(['latest.json']);

const targets = [
  { key: 'windows-x86_64-nsis', suffix: '.nsis.zip' },
  { key: 'windows-x86_64-msi', suffix: '.msi.zip' },
];

for (const { key, suffix } of targets) {
  const platform = manifest.platforms?.[key];
  if (!platform || typeof platform.url !== 'string' || typeof platform.signature !== 'string') {
    fail(`platforms.${key} must contain url and signature`);
    continue;
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(platform.url);
  } catch {
    fail(`platforms.${key} URL is invalid`);
    continue;
  }
  if (parsedUrl.protocol !== 'https:') fail(`platforms.${key} URL must use HTTPS`);
  if (parsedUrl.username || parsedUrl.password || parsedUrl.search || parsedUrl.hash) {
    fail(`platforms.${key} URL must not contain credentials, query strings or fragments`);
  }
  if (parsedUrl.origin !== expectedAssetBase.origin
    || !parsedUrl.pathname.startsWith(`${expectedAssetBase.pathname}/`)) {
    fail(`platforms.${key} URL must be under the exact expected release asset base URL.`);
  }

  const encodedAssetName = parsedUrl.pathname.startsWith(`${expectedAssetBase.pathname}/`)
    ? parsedUrl.pathname.slice(expectedAssetBase.pathname.length + 1)
    : '';
  if (!encodedAssetName || encodedAssetName.includes('/')) {
    fail(`platforms.${key} URL must contain exactly one asset filename after the release base URL.`);
    continue;
  }

  let assetName;
  try {
    assetName = decodeURIComponent(encodedAssetName);
  } catch {
    fail(`platforms.${key} URL has invalid percent-encoding`);
    continue;
  }
  if (!assetName || assetName !== path.basename(assetName) || assetName !== path.win32.basename(assetName)
    || assetName.includes('\\') || assetName.includes('/') || assetName === '.' || assetName === '..') {
    fail(`platforms.${key} URL must end with a simple asset filename`);
    continue;
  }
  if (!assetName.toLowerCase().endsWith(suffix)) fail(`platforms.${key} must point to a ${suffix} updater payload`);
  const expectedAssetPattern = key === 'windows-x86_64-nsis'
    ? new RegExp(`^Xyloraq_${escapeRegExp(packageJson.version)}_x64-setup\\.nsis\\.zip$`, 'i')
    : new RegExp(`^Xyloraq_${escapeRegExp(packageJson.version)}_x64\\.msi\\.zip$`, 'i');
  if (!expectedAssetPattern.test(assetName)) fail(`platforms.${key} filename does not match the expected Xyloraq ${packageJson.version} artifact.`);
  expectedFiles.add(assetName);
  expectedFiles.add(`${assetName}.sig`);

  const assetPath = path.join(outputDir, assetName);
  const signaturePath = `${assetPath}.sig`;
  for (const candidate of [assetPath, signaturePath]) {
    if (!fs.existsSync(candidate)) {
      fail(`required updater artifact is missing: ${path.basename(candidate)}`);
      continue;
    }
    const stat = fs.lstatSync(candidate);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size === 0) {
      fail(`updater artifact is empty, not a regular file, or a symlink: ${path.basename(candidate)}`);
    }
  }
  if (fs.existsSync(signaturePath)) {
    const actualSignature = fs.readFileSync(signaturePath, 'utf8').trim();
    if (!actualSignature) fail(`updater signature sidecar is empty: ${path.basename(signaturePath)}`);
    if (actualSignature !== platform.signature.trim()) {
      fail(`latest.json signature for ${key} does not exactly match its updater .sig sidecar`);
    }
  }
}

if (!manifest.platforms || Object.keys(manifest.platforms).length !== targets.length
  || targets.some(({ key }) => !Object.hasOwn(manifest.platforms, key))
  || Object.keys(manifest.platforms).some((key) => !targets.some((target) => target.key === key))) {
  fail('latest.json must contain exactly the NSIS and MSI platform targets.');
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

for (const { suffix } of targets) {
  const updaterAssets = fs.readdirSync(outputDir).filter((name) => name.toLowerCase().endsWith(suffix));
  if (updaterAssets.length !== 1) fail(`expected exactly one ${suffix} updater payload, found ${updaterAssets.length}`);
}

for (const [extension, expectedName] of [
  ['.exe', new RegExp(`^Xyloraq_${escapeRegExp(packageJson.version)}_x64-setup\\.exe$`, 'i')],
  ['.msi', new RegExp(`^Xyloraq_${escapeRegExp(packageJson.version)}_x64\\.msi$`, 'i')],
]) {
  const installers = fs.readdirSync(outputDir).filter((name) => name.toLowerCase().endsWith(extension));
  if (installers.length !== 1) fail(`expected exactly one ${extension} installer, found ${installers.length}`);
  for (const name of installers) {
    if (!expectedName.test(name)) fail(`installer filename does not match the expected Xyloraq ${packageJson.version} artifact: ${name}`);
    expectedFiles.add(name);
    const installerPath = path.join(outputDir, name);
    const stat = fs.lstatSync(installerPath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size === 0) fail(`installer is empty, not a regular file, or a symlink: ${name}`);
  }
}

const checksumFileName = 'SHA256SUMS.txt';
const checksumPath = path.join(outputDir, checksumFileName);
const actualNames = fs.readdirSync(outputDir);
const allowedNames = new Set([...expectedFiles, checksumFileName]);
for (const name of actualNames) {
  if (!allowedNames.has(name)) fail(`unexpected file in release output: ${name}`);
}
for (const name of expectedFiles) {
  if (!fs.existsSync(path.join(outputDir, name))) fail(`expected release file is missing: ${name}`);
}

async function sha256File(filePath) {
  const hash = createHash('sha256');
  await new Promise((resolve, reject) => {
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', resolve);
  });
  return hash.digest('hex');
}

if (!fs.existsSync(checksumPath)) {
  fail('SHA256SUMS.txt is required for every signed release artifact set.');
} else {
  const checksumStat = fs.lstatSync(checksumPath);
  if (!checksumStat.isFile() || checksumStat.isSymbolicLink() || checksumStat.size === 0) {
    fail('SHA256SUMS.txt must be a non-empty regular file, not a symlink.');
  } else {
    const lines = fs.readFileSync(checksumPath, 'utf8').trimEnd().split(/\r?\n/);
    const checksums = new Map();
    for (const line of lines) {
      const match = line.match(/^([a-f0-9]{64})  ([^\r\n]+)$/i);
      if (!match) {
        fail('SHA256SUMS.txt contains an invalid line.');
        continue;
      }
      const [, digest, name] = match;
      if (name !== path.basename(name) || name !== path.win32.basename(name)
        || name.includes('\\') || name === checksumFileName || checksums.has(name)) {
        fail(`SHA256SUMS.txt contains an unsafe or duplicate filename: ${name}`);
        continue;
      }
      checksums.set(name, digest.toLowerCase());
    }
    if (checksums.size !== expectedFiles.size || [...expectedFiles].some((name) => !checksums.has(name))) {
      fail('SHA256SUMS.txt must contain exactly one checksum for every release artifact except itself.');
    }
    for (const [name, expectedDigest] of checksums) {
      const candidate = path.join(outputDir, name);
      if (!fs.existsSync(candidate)) {
        fail(`SHA256SUMS.txt references a missing file: ${name}`);
        continue;
      }
      const stat = fs.lstatSync(candidate);
      if (!stat.isFile() || stat.isSymbolicLink()) {
        fail(`SHA256SUMS.txt references a non-regular file: ${name}`);
        continue;
      }
      const actualDigest = await sha256File(candidate);
      if (actualDigest !== expectedDigest) fail(`SHA-256 mismatch for ${name}.`);
    }
  }
}

if (process.exitCode) process.exit(process.exitCode);
console.log(`Release artifacts verified for Xyloraq ${manifest.version} (exact release URL, NSIS/MSI targets and SHA-256 manifest when present).`);
