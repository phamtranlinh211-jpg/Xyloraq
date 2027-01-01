import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const workflowsDir = path.join(root, '.github/workflows');

// Approved immutable action revisions. Keep the upstream version in the YAML comment.
const APPROVED = new Map([
  ['actions/checkout', {
    sha: 'de0fac2e4500dabe0009e67214ff5f5447ce83dd',
    version: 'v6.0.2',
  }],
  ['actions/setup-node', {
    sha: '8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce',
    version: 'v7.2.0',
  }],
  ['actions/upload-artifact', {
    sha: 'cf430e030ddbb5b0abf93d22962f4752f3646cd9',
    version: 'v7.0.2',
  }],
  ['actions/download-artifact', {
    sha: '9000827ccba6bdab643e8b6fd33ac0654aef8333',
    version: 'v8.0.2',
  }],
  ['softprops/action-gh-release', {
    sha: '4b16ca36ffa01f3b44351ceb81325d21f48602d5',
    version: 'v3.1.1',
  }],
  ['dtolnay/rust-toolchain', {
    sha: 'd915a31d3cb64096b97269d1c7dd6373c82e7d31',
    version: 'master',
  }],
  ['anchore/sbom-action', {
    sha: '66cbf4bc1f1c0d2edc94016e65bc221b6bb0ad6c',
    version: 'v0.24.3',
  }],
  ['actions/attest-build-provenance', {
    sha: '4d101475d8b20a2381f78447822ac1eab6504dd8',
    version: 'v4.2.2',
  }],
  ['actions/attest', {
    sha: '1e69f48acb82d1966a394da916b4c1698aa569d6',
    version: 'v4.2.2',
  }],
]);

function parseUseLine(line) {
  const match = line.match(/^\s*(?:-\s*)?uses:\s*([^\s#]+)(?:\s+#\s*(.*?))?\s*$/);
  if (!match) return null;
  return { reference: match[1], comment: (match[2] ?? '').trim() };
}

function validateWorkflow(source, fileLabel = 'workflow') {
  const failures = [];
  const seen = new Set();
  const lines = source.split(/\r?\n/);

  for (let index = 0; index < lines.length; index += 1) {
    if (!/^\s*(?:-\s*)?uses:/.test(lines[index])) continue;
    const parsed = parseUseLine(lines[index]);
    const location = `${fileLabel}:${index + 1}`;
    if (!parsed) {
      failures.push(`${location}: malformed or dynamic uses reference.`);
      continue;
    }

    // Local composite actions are source-controlled. External references must use the allowlist.
    if (parsed.reference.startsWith('./')) {
      if (parsed.reference.split('/').includes('..')) {
        failures.push(`${location}: local action path traversal is not allowed.`);
      }
      continue;
    }

    const match = parsed.reference.match(/^([^@]+)@([0-9a-fA-F]{40})$/);
    if (!match) {
      failures.push(`${location}: external action must use a full 40-character commit SHA.`);
      continue;
    }

    const [, repository, sha] = match;
    const approved = APPROVED.get(repository);
    if (!approved) {
      failures.push(`${location}: unapproved external action repository '${repository}'.`);
      continue;
    }
    if (sha.toLowerCase() !== approved.sha) {
      failures.push(`${location}: ${repository} SHA does not match the reviewed ${approved.version} pin.`);
      continue;
    }
    if (parsed.comment !== approved.version) {
      failures.push(`${location}: ${repository} must include the exact '# ${approved.version}' comment.`);
      continue;
    }
    seen.add(repository);
  }

  return failures;
}

function validateSetupNodeCache(source, fileLabel = 'workflow') {
  const failures = [];
  const lines = source.split(/\r?\n/);

  for (let index = 0; index < lines.length; index += 1) {
    if (!/^\s*(?:-\s*)?uses:\s*actions\/setup-node@/.test(lines[index])) continue;

    const actionIndent = lines[index].match(/^\s*/)?.[0].length ?? 0;
    let stepIndent = actionIndent;
    if (!/^\s*-\s*uses:/.test(lines[index])) {
      for (let previous = index - 1; previous >= 0; previous -= 1) {
        const match = lines[previous].match(/^(\s*)-\s+/);
        if (match) {
          stepIndent = match[1].length;
          break;
        }
      }
    }

    let withSeen = false;
    let cacheDisabled = false;
    for (let cursor = index + 1; cursor < lines.length; cursor += 1) {
      const line = lines[cursor];
      const stepMatch = line.match(/^(\s*)-\s+/);
      if (stepMatch && stepMatch[1].length === stepIndent) break;
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const indent = line.match(/^\s*/)?.[0].length ?? 0;
      if (indent <= actionIndent && withSeen) break;
      if (indent > stepIndent && trimmed === 'with:') {
        withSeen = true;
        continue;
      }
      if (withSeen && /^package-manager-cache:\s*false\s*(?:#.*)?$/.test(trimmed)) {
        cacheDisabled = true;
        break;
      }
    }

    if (!cacheDisabled) {
      failures.push(`${fileLabel}:${index + 1}: actions/setup-node must explicitly set package-manager-cache: false under the repository CI cache policy.`);
    }
  }
  return failures;
}

function validateWindowsVerifierOrder(source, fileLabel = 'windows-build.yml') {
  const verifierIndex = Math.max(
    source.indexOf('npm run verify:v1-source'),
    source.indexOf('node scripts/verify-v1-source.mjs --configuration-only'),
  );
  if (verifierIndex < 0) return [`${fileLabel}: source configuration verifier is missing.`];
  const lateOperations = ['cargo fmt', 'cargo test', 'cargo clippy', 'npm install'];
  const failures = [];
  for (const operation of lateOperations) {
    const index = source.indexOf(operation);
    if (index >= 0 && verifierIndex > index) {
      failures.push(`${fileLabel}: run npm run verify:v1-source before '${operation.trim()}' can generate untracked lockfiles.`);
    }
  }
  return failures;
}

function readWorkflowFiles() {
  if (!fs.existsSync(workflowsDir)) throw new Error('Missing .github/workflows directory.');
  return fs.readdirSync(workflowsDir)
    .filter((name) => name.endsWith('.yml') || name.endsWith('.yaml'))
    .sort()
    .map((name) => ({ name, source: fs.readFileSync(path.join(workflowsDir, name), 'utf8') }));
}

const workflowFiles = readWorkflowFiles();
const allFailures = workflowFiles.flatMap(({ name, source }) => [
  ...validateWorkflow(source, `.github/workflows/${name}`),
  ...validateSetupNodeCache(source, `.github/workflows/${name}`),
  ...(name === 'windows-build.yml' ? validateWindowsVerifierOrder(source, `.github/workflows/${name}`) : []),
]);
const referencedRepositories = new Set();
for (const { source } of workflowFiles) {
  for (const line of source.split(/\r?\n/)) {
    const parsed = parseUseLine(line);
    const match = parsed?.reference.match(/^([^@]+)@[0-9a-fA-F]{40}$/);
    if (match) referencedRepositories.add(match[1]);
  }
}
for (const repository of APPROVED.keys()) {
  if (!referencedRepositories.has(repository)) allFailures.push(`Approved action '${repository}' is not referenced by any workflow.`);
}

if (process.argv.includes('--self-test')) {
  const fixtureBase = `steps:\n  - uses: actions/checkout@${APPROVED.get('actions/checkout').sha} # v6.0.2\n  - uses: actions/setup-node@${APPROVED.get('actions/setup-node').sha} # v7.2.0\n    with:\n      node-version-file: .nvmrc\n      package-manager-cache: false\n  - uses: actions/upload-artifact@${APPROVED.get('actions/upload-artifact').sha} # v7.0.2\n  - uses: actions/download-artifact@${APPROVED.get('actions/download-artifact').sha} # v8.0.2\n  - uses: softprops/action-gh-release@${APPROVED.get('softprops/action-gh-release').sha} # v3.1.1\n  - uses: dtolnay/rust-toolchain@${APPROVED.get('dtolnay/rust-toolchain').sha} # master\n`;
  const fixtures = [
    ['floating version tag', fixtureBase.replace(/actions\/checkout@[0-9a-f]{40}/, 'actions/checkout@v6')],
    ['short commit SHA', fixtureBase.replace(APPROVED.get('actions/checkout').sha, 'de0fac2')],
    ['unknown external action', fixtureBase.replace('actions/checkout@', 'attacker/unknown-action@')],
    ['wrong full SHA', fixtureBase.replace(APPROVED.get('actions/checkout').sha, '0'.repeat(40))],
    ['missing version comment', fixtureBase.replace(' # v6.0.2', '')],
    ['wrong version comment', fixtureBase.replace('# v7.2.0', '# v7')],
    ['local action path traversal', fixtureBase.replace('actions/checkout@' + APPROVED.get('actions/checkout').sha + ' # v6.0.2', './../outside/action')],
  ];
  for (const [label, fixture] of fixtures) {
    if (validateWorkflow(fixture, `fixture:${label}`).length === 0) {
      throw new Error(`Unsafe action pin fixture was accepted: ${label}`);
    }
  }
  const cacheFixture = fixtureBase.replace('      package-manager-cache: false\n', '');
  if (validateSetupNodeCache(cacheFixture, 'fixture:missing-setup-node-cache').length === 0) {
    throw new Error('Unsafe setup-node automatic cache fixture was accepted.');
  }
  const lateVerifierFixture = `- name: Run Cargo tests\n  run: cargo test\n- name: Install npm dependencies\n  run: npm install\n- name: Verify source\n  run: npm run verify:v1-source\n`;
  if (validateWindowsVerifierOrder(lateVerifierFixture, 'fixture:late-verifier').length === 0) {
    throw new Error('Unsafe Windows verifier ordering fixture was accepted.');
  }
  const fastVerifierFixture = `- name: Verify source configuration
  run: node scripts/verify-v1-source.mjs --configuration-only
- name: Install npm dependencies
  run: npm ci
- name: Run Cargo tests
  run: cargo test
`;
  if (validateWindowsVerifierOrder(fastVerifierFixture, 'fixture:fast-verifier').length !== 0) {
    throw new Error('Valid fast Windows source configuration gate was rejected.');
  }
  if (allFailures.length) {
    console.error('GitHub Actions pinning checks failed:');
    for (const failure of allFailures) console.error(`- ${failure}`);
    process.exit(1);
  }
  console.log(`GitHub Actions pinning and setup-node cache checks passed across ${workflowFiles.length} workflows; ${fixtures.length + 2} unsafe fixtures were rejected.`);
} else if (allFailures.length) {
  console.error('GitHub Actions pinning checks failed:');
  for (const failure of allFailures) console.error(`- ${failure}`);
  process.exit(1);
} else {
  console.log(`GitHub Actions pinning and setup-node cache checks passed across ${workflowFiles.length} workflows; all third-party actions use approved full commit SHAs and automatic npm caching remains explicitly disabled by repository policy.`);
}
