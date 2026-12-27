import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const has = (source, expected) => {
  if (Array.isArray(source)) return Array.prototype.includes.call(source, expected);
  const actual = String(source ?? "");
  const needle = String(expected ?? "");
  const normalize = (value) => value
    .replace(/\\s+/g, " ")
    .replace(/\\s*([.,;(){}[\\]])\\s*/g, "$1")
    .trim();
  return String.prototype.includes.call(actual, needle)
    || String.prototype.includes.call(normalize(actual), normalize(needle));
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'src-tauri/src/providers/mod.rs'), 'utf8');

export function validateCredentialFlow(text) {
  const errors = [];
  const removeStart = text.indexOf('pub async fn remove_account(');
  const removeEnd = text.indexOf('\nasync fn load_key(', removeStart);
  const saveStart = text.indexOf('pub async fn save_account(');
  const saveEnd = text.indexOf('\npub async fn set_default_account(', saveStart);
  if (removeStart < 0 || removeEnd < 0) return ['Provider account removal function is missing or has no clear boundary.'];
  if (saveStart < 0 || saveEnd < 0) return ['Provider account save function is missing or has no clear boundary.'];

  const remove = text.slice(removeStart, removeEnd);
  const save = text.slice(saveStart, saveEnd);
  const requireCheck = (condition, message) => { if (!condition) errors.push(message); };

  const previousRead = remove.indexOf('let previous_key =');
  const credentialDelete = remove.indexOf('credentials::remove_provider_key(&provider_key, &account_key)');
  const metadataTransaction = remove.indexOf('let metadata_result: Result<(), String>');
  const restoreBlock = remove.indexOf('if let Err(metadata_error) = metadata_result');
  requireCheck(previousRead >= 0 && credentialDelete > previousRead,
    'Provider removal must capture the existing credential before deleting it.');
  requireCheck(metadataTransaction > credentialDelete,
    'Provider metadata deletion must follow the credential delete step so it can compensate on failure.');
  requireCheck(restoreBlock > metadataTransaction && /Some\(previous\)\s*=>\s*\{?\s*credentials::save_provider_key/.test(remove),
    'Provider removal must restore the previous credential when metadata deletion/commit fails.');
  requireCheck(has(remove, 'None => credentials::remove_provider_key'),
    'Provider removal rollback must preserve the original no-credential state.');
  requireCheck(has(remove, 'if deleted.rows_affected() != 1'),
    'Provider removal must verify exactly one metadata row was deleted.');
  requireCheck(/\.map_err\(\|error\|\s*\{?\s*format!\("Could not inspect a remaining provider credential: \{error\}"\)\s*\}?\)\?;/.test(remove),
    'Fallback credential inspection errors must stop removal instead of being silently treated as missing keys.');
  requireCheck(!has(remove, '.unwrap_or(false)'),
    'Provider removal must not silently ignore credential-store inspection errors.');

  requireCheck(has(save, 'let previous_key ='),
    'Provider save must capture the previous credential before replacing it.');
  requireCheck(has(save, 'if let Err(commit_error) = transaction.commit().await'),
    'Provider save must handle metadata commit failure.');
  requireCheck(/Some\(previous\)\s*=>\s*\{?\s*credentials::save_provider_key/.test(save)
    && has(save, 'None => credentials::remove_provider_key'),
  'Provider save must restore the old credential or remove a newly created credential after commit failure.');
  return errors;
}

if (has(process.argv, '--self-test')) {
  const fixtures = [
    ['missing removal credential restoration', (text) => {
      const marker = 'if let Err(metadata_error) = metadata_result {';
      const index = text.indexOf(marker);
      return index < 0 ? text : text.slice(0, index) + text.slice(index).replace(/Some\(previous\)\s*=>\s*\{?\s*credentials::save_provider_key/, 'Some(previous) => credentials::remove_provider_key');
    }],
    ['missing affected-row guard', (text) => text.replace('if deleted.rows_affected() != 1 {', 'if false {')],
    ['ignored fallback credential errors', (text) => text.replace(/\.map_err\(\|error\|\s*\{?\s*format!\("Could not inspect a remaining provider credential: \{error\}"\)\s*\}?\)\?;/, '.unwrap_or(false);')],
    ['missing save rollback', (text) => text.replace('if let Err(commit_error) = transaction.commit().await {', 'if let Err(commit_error) = Ok(()) {')],
  ];
  if (validateCredentialFlow(source).length) throw new Error(`Current credential flow rejected: ${validateCredentialFlow(source).join('; ')}`);
  for (const [label, mutate] of fixtures) {
    if (validateCredentialFlow(mutate(source)).length === 0) throw new Error(`Unsafe credential-flow fixture accepted: ${label}`);
  }
  console.log(`Provider credential-flow checks passed (${fixtures.length} unsafe fixtures rejected).`);
  process.exit(0);
}

const errors = validateCredentialFlow(source);
if (errors.length) {
  console.error('Provider credential-flow check failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}
console.log('Provider credential-flow check passed: both save and removal restore credential state after metadata failure.');
