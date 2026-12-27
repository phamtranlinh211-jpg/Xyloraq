import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

function validate({ config, workflow, packagingScript }) {
  const failures = [];
  const requireCheck = (ok, message) => { if (!ok) failures.push(message); };
  let parsed;
  try { parsed = JSON.parse(config); } catch { return ['Tauri config is not valid JSON.']; }

  const targets = parsed.bundle?.targets;
  requireCheck(Array.isArray(targets) && targets.includes('nsis') && targets.includes('msi'),
    'Windows bundle must include both NSIS and MSI targets.');
  requireCheck(parsed.build?.windows?.staticVCRuntime === true,
    'Windows MSVC builds must statically link the Visual C++ runtime for a self-contained app install.');
  requireCheck(parsed.bundle?.windows?.nsis?.installMode === 'currentUser',
    'The recommended NSIS installer must remain current-user (non-admin) mode.');
  requireCheck(parsed.bundle?.windows?.webviewInstallMode?.type === 'downloadBootstrapper'
    && parsed.bundle?.windows?.webviewInstallMode?.silent === true,
    'WebView2 setup must use the silent Microsoft bootstrapper fallback.');
  requireCheck(parsed.plugins?.updater?.pubkey === '' && Array.isArray(parsed.plugins?.updater?.endpoints)
    && parsed.plugins.updater.endpoints.length === 0 && parsed.bundle?.createUpdaterArtifacts === false,
    'Preview installers must not activate an unconfigured updater feed.');

  requireCheck(/^on:\s*\n[\s\S]*?^  workflow_dispatch:\s*$/m.test(workflow),
    'Windows build workflow must support manual workflow_dispatch.');
  requireCheck(workflow.includes('npm run tauri:build'),
    'Windows build workflow must run the actual Tauri native build.');
  requireCheck(workflow.includes('scripts/package-windows-installers.ps1'),
    'Windows build workflow must package the setup executable and MSI for end users.');
  requireCheck(workflow.includes('name: Xyloraq-v1.0.0-Windows-Installers')
    && workflow.includes('dist/installer/Xyloraq-Windows-Installers/'),
    'Windows build workflow must upload the end-user installer folder as a named artifact.');

  for (const token of [
    'Expected exactly one NSIS', 'Expected exactly one MSI', 'Get-AuthenticodeSignature',
    'START-HERE.txt', 'SHA256SUMS.txt', 'WriteAllLines',
    'You do NOT need to install Rust, Cargo, Node.js, npm',
  ]) requireCheck(packagingScript.includes(token), `Installer packager is missing required behavior: ${token}.`);

  return failures;
}

const valid = {
  config: JSON.stringify({
    build: { windows: { staticVCRuntime: true } },
    bundle: { targets: ['nsis', 'msi'], windows: { nsis: { installMode: 'currentUser' }, webviewInstallMode: { type: 'downloadBootstrapper', silent: true } }, createUpdaterArtifacts: false },
    plugins: { updater: { pubkey: '', endpoints: [] } },
  }),
  workflow: 'on:\n  workflow_dispatch:\n\njobs:\n  build:\n    steps:\n      - run: npm run tauri:build\n      - run: ./scripts/package-windows-installers.ps1\n      - name: Xyloraq-v1.0.0-Windows-Installers\n        path: dist/installer/Xyloraq-Windows-Installers/\n',
  packagingScript: 'Expected exactly one NSIS Expected exactly one MSI Get-AuthenticodeSignature START-HERE.txt SHA256SUMS.txt WriteAllLines You do NOT need to install Rust, Cargo, Node.js, npm',
};

if (process.argv.includes('--self-test')) {
  const unsafe = [
    ['no NSIS', { ...valid, config: valid.config.replace('"nsis",', '') }],
    ['admin installer mode', { ...valid, config: valid.config.replace('currentUser', 'perMachine') }],
    ['dynamic VC runtime', { ...valid, config: valid.config.replace('staticVCRuntime\":true', 'staticVCRuntime\":false') }],
    ['skip WebView2', { ...valid, config: valid.config.replace('downloadBootstrapper', 'skip') }],
    ['no manual build', { ...valid, workflow: valid.workflow.replace('  workflow_dispatch:\n', '') }],
    ['no package stage', { ...valid, workflow: valid.workflow.replace('./scripts/package-windows-installers.ps1', './scripts/build-windows.ps1') }],
    ['no checksums', { ...valid, packagingScript: valid.packagingScript.replace('SHA256SUMS.txt', '') }],
    ['no user runtime guidance', { ...valid, packagingScript: valid.packagingScript.replace('You do NOT need to install Rust, Cargo, Node.js, npm', '') }],
  ];
  for (const [label, candidate] of unsafe) {
    if (validate(candidate).length === 0) throw new Error(`Unsafe Windows installer fixture accepted: ${label}`);
  }
  if (validate(valid).length) throw new Error(`Valid Windows installer fixture rejected: ${validate(valid).join('; ')}`);
  console.log(`Windows installer checks passed; ${unsafe.length} unsafe fixtures rejected.`);
  process.exit(0);
}

const failures = validate({
  config: read('src-tauri/tauri.conf.json'),
  workflow: read('.github/workflows/windows-build.yml'),
  packagingScript: read('scripts/package-windows-installers.ps1'),
});
if (failures.length) {
  console.error('Windows installer checks failed:');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log('Windows installer configuration and packaging checks passed.');
