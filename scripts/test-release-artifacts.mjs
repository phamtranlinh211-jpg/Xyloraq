import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const verifier = path.join(root, 'scripts/verify-release-artifacts.mjs');
const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'xyloraq-release-check-'));

function writeFixture(name, options = {}) {
  const directory = path.join(temporaryRoot, name);
  fs.mkdirSync(directory, { recursive: true });
  const nsis = `Xyloraq_${packageJson.version}_x64-setup.nsis.zip`;
  const msi = `Xyloraq_${packageJson.version}_x64.msi.zip`;
  fs.writeFileSync(path.join(directory, nsis), 'fake updater package');
  fs.writeFileSync(path.join(directory, `${nsis}.sig`), 'signed-nsis-payload\n');
  fs.writeFileSync(path.join(directory, msi), 'fake msi updater package');
  fs.writeFileSync(path.join(directory, `${msi}.sig`), 'signed-msi-payload\n');
  fs.writeFileSync(path.join(directory, `Xyloraq_${packageJson.version}_x64-setup.exe`), 'fake installer');
  fs.writeFileSync(path.join(directory, `Xyloraq_${packageJson.version}_x64.msi`), 'fake installer');
  const manifest = {
    version: packageJson.version,
    notes: 'Test release notes',
    pub_date: options.pubDate ?? '2026-12-26T00:00:00.000Z',
    platforms: {
      'windows-x86_64-nsis': {
        url: `${options.protocol ?? 'https'}://${options.host ?? 'github.com'}/example/xyloraq/releases/download/${options.releaseTag ?? `v${packageJson.version}`}/${options.nsisPathPrefix ? `${options.nsisPathPrefix}/` : ''}${options.nsisName ?? nsis}`,
        signature: options.nsisSignature ?? 'signed-nsis-payload',
      },
      'windows-x86_64-msi': {
        url: `https://github.com/example/xyloraq/releases/download/v${packageJson.version}/${msi}`,
        signature: options.msiSignature ?? 'signed-msi-payload',
      },
    },
  };
  if (options.traversal) manifest.platforms['windows-x86_64-nsis'].url = `https://github.com/example/${options.traversal}`;
  fs.writeFileSync(path.join(directory, 'latest.json'), JSON.stringify(manifest, null, 2));
  if (options.removeMsiSignature) fs.rmSync(path.join(directory, `${msi}.sig`));
  if (options.extraTarget) {
    manifest.platforms[options.extraTarget] = { url: 'https://example.invalid/extra.zip', signature: 'extra' };
    fs.writeFileSync(path.join(directory, 'latest.json'), JSON.stringify(manifest, null, 2));
  }
  if (!options.omitChecksums) {
    const names = fs.readdirSync(directory).sort();
    const lines = names.map((fileName) => {
      const digest = createHash('sha256').update(fs.readFileSync(path.join(directory, fileName))).digest('hex');
      return `${digest}  ${fileName}`;
    });
    if (options.corruptChecksum) lines[0] = `${'0'.repeat(64)}  ${names[0]}`;
    fs.writeFileSync(path.join(directory, 'SHA256SUMS.txt'), `${lines.join('\n')}\n`);
  }
  return directory;
}

function run(directory, assetBase = `https://github.com/example/xyloraq/releases/download/v${packageJson.version}`) {
  return spawnSync(process.execPath, [verifier, directory, assetBase], { cwd: root, encoding: 'utf8' });
}

function expectRejected(directory, label, assetBase = `https://github.com/example/xyloraq/releases/download/v${packageJson.version}`) {
  const result = run(directory, assetBase);
  if (result.status === 0) throw new Error(`${label} fixture was accepted.`);
}

try {
  const valid = run(writeFixture('valid'));
  if (valid.status !== 0) throw new Error(`Valid fixture rejected: ${valid.stderr || valid.stdout}`);

  expectRejected(writeFixture('nsis-signature-mismatch', { nsisSignature: 'tampered-signature' }), 'NSIS signature mismatch');
  expectRejected(writeFixture('msi-signature-mismatch', { msiSignature: 'tampered-signature' }), 'MSI signature mismatch');
  expectRejected(writeFixture('http-endpoint', { protocol: 'http' }), 'HTTP updater endpoint');
  expectRejected(writeFixture('path-traversal', { traversal: '%2e%2e%2foutside.nsis.zip' }), 'Path traversal');
  expectRejected(writeFixture('missing-msi-signature', { removeMsiSignature: true }), 'Missing MSI signature');
  expectRejected(writeFixture('bad-pub-date', { pubDate: '2026-12-26 00:00:00' }), 'Invalid RFC 3339 timestamp');
  expectRejected(writeFixture('extra-platform', { extraTarget: 'darwin-aarch64' }), 'Unexpected platform target');
  expectRejected(writeFixture('wrong-release-host', { host: 'attacker.invalid' }), 'Wrong release host');
  expectRejected(writeFixture('wrong-release-tag', { releaseTag: 'v0.0.1' }), 'Wrong release tag');
  expectRejected(writeFixture('wrong-version-filename', { nsisName: 'Xyloraq_0.0.1_x64-setup.nsis.zip' }), 'Wrong artifact filename');
  expectRejected(writeFixture('nested-filename', { nsisPathPrefix: 'nested' }), 'Nested asset path');
  const validChecksums = run(writeFixture('valid-checksums'));
  if (validChecksums.status !== 0) throw new Error(`Valid SHA256SUMS fixture rejected: ${validChecksums.stderr || validChecksums.stdout}`);
  expectRejected(writeFixture('tampered-checksums', { corruptChecksum: true }), 'Tampered SHA256SUMS');
  expectRejected(writeFixture('missing-checksums', { omitChecksums: true }), 'Missing SHA256SUMS');
  expectRejected(writeFixture('wrong-expected-base'), 'Wrong expected release base', 'https://attacker.invalid/example/xyloraq/releases/download/v' + packageJson.version);

  if (process.platform !== 'win32') {
    const symlinkManifest = writeFixture('symlink-manifest');
    fs.renameSync(path.join(symlinkManifest, 'latest.json'), path.join(symlinkManifest, 'latest.real.json'));
    fs.symlinkSync('latest.real.json', path.join(symlinkManifest, 'latest.json'));
    expectRejected(symlinkManifest, 'Symlink manifest');

    const symlinkSignature = writeFixture('symlink-signature');
    fs.renameSync(path.join(symlinkSignature, `${`Xyloraq_${packageJson.version}_x64-setup.nsis.zip`}.sig`), path.join(symlinkSignature, 'nsis.sig.real'));
    fs.symlinkSync('nsis.sig.real', path.join(symlinkSignature, `Xyloraq_${packageJson.version}_x64-setup.nsis.zip.sig`));
    expectRejected(symlinkSignature, 'Symlink signature');
  }

  console.log('Release artifact verifier self-tests passed (NSIS/MSI, signatures, HTTPS, exact host/tag, artifact names, nested-path and symlink rejection, RFC 3339 date, platform allowlist and SHA256SUMS verification).');
} finally {
  fs.rmSync(temporaryRoot, { recursive: true, force: true });
}
