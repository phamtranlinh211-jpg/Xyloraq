import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const workflowPath = path.join(root, '.github/workflows/release-windows.yml');
const workflow = fs.readFileSync(workflowPath, 'utf8');

function validate(source) {
  const failures = [];
  const requireCheck = (condition, message) => {
    if (!condition) failures.push(message);
  };

  const triggerBlock = source.match(/^on:\r?\n([\s\S]*?)(?=^# No token permissions)/m)?.[1]?.replace(/\r/g, '').trim() ?? '';
  requireCheck(triggerBlock === 'push:\n    tags: ["v1.0.0"]',
    'The signed release workflow must have exactly one trigger: push tag v1.0.0.');
  requireCheck(/^permissions:\s*\{\s*\}\s*$/m.test(source),
    'Workflow-level token permissions must default to none.');
  requireCheck(/^concurrency:\r?\n  group:\s*xyloraq-stable-release\r?\n  cancel-in-progress:\s*false\s*$/m.test(source),
    'Stable release runs must share a non-cancelling concurrency group.');

  const buildJob = source.match(/^  build-signed-artifacts:([\s\S]*?)(?=^  publish-draft-release:)/m)?.[1] ?? '';
  const publishJob = source.match(/^  publish-draft-release:([\s\S]*)$/m)?.[1] ?? '';
  requireCheck((source.match(/^    if:\s*github\.ref == 'refs\/tags\/v1\.0\.0'\s*$/gm) ?? []).length === 2,
    'Both release jobs must independently require refs/tags/v1.0.0.');
  requireCheck(buildJob.includes('environment:\n      name: signed-release'),
    'The signing job must use the protected signed-release environment.');
  requireCheck(/^    permissions:\r?\n      contents:\s*read\s*$/m.test(buildJob),
    'The signing job must have contents: read only.');
  requireCheck(/^    permissions:\r?\n      contents:\s*write\s*$/m.test(publishJob),
    'Only the publishing job may have contents: write.');
  requireCheck(publishJob.includes('needs: build-signed-artifacts'),
    'Draft publishing must depend on successful signed artifact generation.');
  requireCheck(!/^    env:/m.test(buildJob) && !/^    env:/m.test(publishJob)
    && /- name: Build, sign and verify release artifacts[\s\S]*?\n        env:/m.test(buildJob)
    && !publishJob.includes('TAURI_SIGNING_PRIVATE_KEY')
    && !publishJob.includes('WINDOWS_CERTIFICATE_PFX_BASE64'),
    'Signing secrets must be scoped to the single build/sign step and absent from draft publishing.');
  requireCheck(buildJob.includes('git merge-base --is-ancestor') && buildJob.includes('origin/main'),
    'The signed tag must point to a commit reachable from main.');
  requireCheck(publishJob.includes('draft: true'),
    'The workflow must publish a draft for human review, not a public release.');
  requireCheck(buildJob.includes('XYLORAQ_RELEASE_CHANNEL: stable'),
    'The signed release build must explicitly carry the stable release channel.');
  requireCheck(source.includes('actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9') && source.includes('actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333'),
    'Only artifact handoff may cross from the signing job to publishing.');

  return failures;
}

const failures = validate(workflow);
if (process.argv.includes('--self-test')) {
  const fixtures = [
    ['wildcard tag', workflow.replace('tags: ["v1.0.0"]', 'tags: ["v*"]')],
    ['manual dispatch', workflow.replace('  push:', '  workflow_dispatch:\n  push:')],
    ['additional schedule trigger', workflow.replace('  push:', '  schedule:\n    - cron: \"0 0 * * *\"\n  push:')],
    ['build job broad condition', workflow.replace("if: github.ref == 'refs/tags/v1.0.0'", "if: startsWith(github.ref, 'refs/tags/v')")],
    ['publishing job broad condition', workflow.replace("  publish-draft-release:\n    if: github.ref == 'refs/tags/v1.0.0'", "  publish-draft-release:\n    if: startsWith(github.ref, 'refs/tags/v')")],
    ['workflow token permissions', workflow.replace('permissions: {}', 'permissions:\n  contents: write')],
    ['cancellable release', workflow.replace('cancel-in-progress: false', 'cancel-in-progress: true')],
    ['job-scoped signing secrets', workflow.replace('      - name: Build, sign and verify release artifacts\n        shell: pwsh\n        env:', '    env:\n      TAURI_SIGNING_PRIVATE_KEY: ${{ secrets.TAURI_SIGNING_PRIVATE_KEY }}\n    steps:\n      - name: Build, sign and verify release artifacts\n        shell: pwsh\n        env:')],
    ['publish-job signing secret', workflow.replace('  publish-draft-release:\n    if:', '  publish-draft-release:\n    env:\n      WINDOWS_CERTIFICATE_PFX_BASE64: ${{ secrets.WINDOWS_CERTIFICATE_PFX_BASE64 }}\n    if:')],
    ['stable channel removed', workflow.replace('          XYLORAQ_RELEASE_CHANNEL: stable\n', '')],
  ];
  for (const [label, fixture] of fixtures) {
    if (validate(fixture).length === 0) throw new Error(`Unsafe release workflow fixture accepted: ${label}`);
  }
  if (failures.length) throw new Error(`Current release workflow invalid: ${failures.join('; ')}`);
  console.log(`Release workflow policy checks passed; ${fixtures.length} unsafe workflow fixtures were rejected.`);
} else if (failures.length) {
  console.error('Release workflow policy checks failed:');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
} else {
  console.log('Release workflow policy checks passed (exact v1.0.0 tag, no alternate trigger, least privilege, protected signing and draft publishing).');
}
