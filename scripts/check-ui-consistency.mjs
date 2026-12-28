import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

export function validateUiConsistency({ version, app, secondaryPage, titleBar, sidebar, chatWorkspace, styles, credentials, providers, readme }) {
  const errors = [];
  const requireCheck = (condition, message) => { if (!condition) errors.push(message); };

  requireCheck((app.match(/versionLabel=\{runtimeInfo\?\.appVersion \?\? "([^"]+)"\}/g) ?? []).length === 1
    && app.includes(`versionLabel={runtimeInfo?.appVersion ?? "${version}"}`),
  'The title-bar version fallback must match package.json.');
  requireCheck(app.includes(`appVersion={runtimeInfo?.appVersion ?? "${version}"}`),
    'The settings-page version fallback must match package.json.');
  requireCheck(/accounts:\s*"Accounts"/.test(app), 'The global Accounts page label must be “Accounts”.');
  requireCheck(/title:\s*"Accounts"/.test(secondaryPage), 'The Accounts page title must be “Accounts”.');
  requireCheck(!/List Account/i.test(`${app}\n${secondaryPage}\n${sidebar}\n${chatWorkspace}\n${credentials}\n${providers}\n${readme}`),
    'Current UI, credential and README copy must not use the obsolete “List Account” name.');
  requireCheck(!/Provider Hub\s*[·|•]\s*0\.7\.0/.test(secondaryPage),
    'The Accounts page must not display the obsolete Provider Hub 0.7.0 sub-version.');
  requireCheck(/Notifications are not available in this release\./.test(app),
    'The notification action must disclose that the notification center is unavailable.');
  requireCheck(!/notification-dot/.test(`${titleBar}\n${styles}`),
    'The notification button must not show a false unread indicator.');
  requireCheck(/description:\s*"Connect AI provider accounts, manage credentials and refresh the models available to each account\."/.test(secondaryPage),
    'The Accounts description must describe its current capabilities.');
  requireCheck(styles.includes('var(--focus-ring)') && styles.includes(':focus-visible'),
    'Shared controls must retain the semantic keyboard focus ring.');
  requireCheck(styles.includes('@media (forced-colors: active)'),
    'The shared UI styles must retain Windows forced-colors support.');
  requireCheck(styles.includes('@media (prefers-reduced-motion: reduce)'),
    'The shared UI styles must respect the operating-system reduced-motion preference.');
  requireCheck(/input:not\\(\\[type="checkbox"\\]\\):not\\(\\[type="radio"\\]\\):disabled/.test(styles)
    && styles.includes('textarea:disabled') && styles.includes('select:disabled'),
    'Editable disabled form controls must use shared disabled-state styling without replacing native checkbox/radio rendering.');
  const planMode = chatWorkspace.match(/\{[^{}]*name:\s*"Plan"[^{}]*\}/)?.[0] ?? "";
  const agentMode = chatWorkspace.match(/\{[^{}]*name:\s*"Agent"[^{}]*\}/)?.[0] ?? "";
  requireCheck(planMode.includes('actionPage: "tasks"'),
    'The Plan Work mode must navigate to the implemented Tasks planner.');
  requireCheck(agentMode.includes('actionPage: "tasks"'),
    'The Agent Work mode must navigate to the bounded Agent Tasks runtime.');
  requireCheck(!/Task planning runtime is not implemented yet|Agent execution is not implemented yet/i.test(chatWorkspace),
    'Chat Work mode copy must not describe the implemented Tasks features as unavailable.');
  return errors;
}

if (process.argv.includes('--self-test')) {
  const fixture = {
    version: '1.0.0',
    app: `const pageLabels = { accounts: "Accounts" };\n<TitleBar versionLabel={runtimeInfo?.appVersion ?? "1.0.0"} />\n<SecondaryPage appVersion={runtimeInfo?.appVersion ?? "1.0.0"} />\nonNotify={() => showToast("Notifications are not available in this release.")}`, 
    secondaryPage: `accounts: { title: "Accounts", description: "Connect AI provider accounts, manage credentials and refresh the models available to each account." }`,
    titleBar: '<button aria-label="Notifications"><Bell /></button>',
    sidebar: 'Accounts',
    chatWorkspace: `Connect an account in Accounts.
      { name: "Plan", description: "Create a task and plan", available: false, actionPage: "tasks" },
      { name: "Agent", description: "Run a bounded task", available: false, actionPage: "tasks" },`, 
    styles: '.notification-button { position: relative; }\\nbutton:focus-visible { outline: var(--focus-ring); }\\n@media (forced-colors: active) {}\\n@media (prefers-reduced-motion: reduce) {}\\ninput:not([type="checkbox"]):not([type="radio"]):disabled, textarea:disabled, select:disabled {}',
    credentials: 'Add one in Accounts.',
    providers: 'Refresh Accounts and try again.',
    readme: 'Open Accounts.',
  };
  const unsafe = [
    ['stale title-bar version', { ...fixture, app: fixture.app.replace('"1.0.0"', '"0.9.7"') }],
    ['stale global page name', { ...fixture, app: fixture.app.replace('accounts: "Accounts"', 'accounts: "List Account"') }],
    ['stale sidebar name', { ...fixture, sidebar: 'List Account' }],
    ['stale provider sub-version', { ...fixture, secondaryPage: fixture.secondaryPage.replace('title: "Accounts"', 'title: "Accounts", label: "Provider Hub · 0.7.0"') }],
    ['false unread indicator', { ...fixture, titleBar: `${fixture.titleBar}<span className="notification-dot" />` }],
    ['missing shared disabled field state', { ...fixture, styles: fixture.styles.replace('textarea:disabled', '') }],
    ['Plan mode not routed to Tasks', { ...fixture, chatWorkspace: fixture.chatWorkspace.replace('actionPage: "tasks"', 'available: false') }],
    ['Agent mode stale unavailable copy', { ...fixture, chatWorkspace: fixture.chatWorkspace.replace('Run a bounded task', 'Agent execution is not implemented yet') }],
  ];
  if (validateUiConsistency(fixture).length) throw new Error('Valid UI consistency fixture rejected.');
  for (const [label, candidate] of unsafe) {
    if (validateUiConsistency(candidate).length === 0) throw new Error(`Unsafe UI fixture accepted: ${label}`);
  }
  console.log(`UI consistency self-test passed (${unsafe.length} unsafe fixtures rejected).`);
  process.exit(0);
}

const pkg = JSON.parse(read('package.json'));
const errors = validateUiConsistency({
  version: pkg.version,
  app: read('src/App.tsx'),
  secondaryPage: read('src/components/SecondaryPage.tsx'),
  titleBar: read('src/components/TitleBar.tsx'),
  sidebar: read('src/components/Sidebar.tsx'),
  chatWorkspace: read('src/components/ChatWorkspace.tsx'),
  styles: read('src/styles/index.css'),
  credentials: read('src-tauri/src/credentials.rs'),
  providers: read('src-tauri/src/providers/mod.rs'),
  readme: read('README.md'),
});
if (errors.length) {
  console.error('UI/source consistency check failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}
console.log(`UI/source consistency check passed for Xyloraq ${pkg.version}.`);
