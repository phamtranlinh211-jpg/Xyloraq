import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const has = (source, expected) => {
  if (Array.isArray(source)) return Array.prototype.includes.call(source, expected);
  const actual = String(source ?? "");
  const needle = String(expected ?? "");
  const normalize = (value) => value
    .replace(/\s+/g, " ")
    .replace(/\s*([.,;(){}[\]])\s*/g, "$1")
    .trim();
  return String.prototype.includes.call(actual, needle)
    || String.prototype.includes.call(normalize(actual), normalize(needle));
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

const mutateSection = (source, start, end, pattern, replacement) => {
  const a = source.indexOf(start);
  const b = source.indexOf(end, a + start.length);
  if (a < 0 || b <= a) return source;
  const current = source.slice(a, b);
  const updated = current.replace(pattern, replacement);
  return updated === current ? source : source.slice(0, a) + updated + source.slice(b);
};

export function validateToolGateway({ agent, mcp, lib, plugins, readme, plan, task, conclusions, security }) {
  const errors = [];
  const check = (condition, message) => { if (!condition) errors.push(message); };
  const between = (source, start, end) => {
    const a = source.indexOf(start);
    const b = source.indexOf(end, a + start.length);
    return a >= 0 && b > a ? source.slice(a, b) : '';
  };

  const catalog = between(mcp, 'pub(crate) async fn agent_tool_catalog(', 'pub(crate) async fn validate_agent_tool_call(');
  const validate = between(mcp, 'pub(crate) async fn validate_agent_tool_call(', 'pub(crate) async fn insert_agent_mcp_approval(');
  const prepare = between(agent, 'async fn propose_project_tool_with_pool(', '\n#[tauri::command]\npub async fn propose_project_tool(');
  const approval = between(agent, 'async fn apply_tool_approval_decision(', '\n#[tauri::command]\npub async fn decide_tool_approval(');
  const claim = between(agent, 'async fn claim_project_tool_execution(', '\nfn tool_error_outcome_status(');
  const executor = between(agent, 'pub(crate) async fn execute_project_tool_for_database(', '\n#[tauri::command]\npub async fn load_latest_agent_run(');
  const postClaimMcpOutcome = between(executor, 'let reason = format!("The MCP call may have been dispatched but its outcome could not be confirmed: {error}");', '\n                    Some("approved") if mcp_status.as_deref() == Some("approved") => {');
  const mcpExecutor = between(mcp, 'async fn execute_approved_mcp_tool_inner(', '\n#[tauri::command]\npub async fn list_mcp_approval_history(');
  const discovery = between(mcp, 'async fn refresh_tools_for_session(', '\nasync fn server_records(');
  const refreshCommand = between(mcp, 'pub async fn refresh_mcp_tools(', '\n#[tauri::command]\npub async fn list_mcp_tools(');
  const refreshCatalogUi = between(plugins, 'async function refreshCatalog(server: McpServerRecord)', 'async function prepareToolCall(');
  const atomicClaim = between(mcp, 'async fn claim_agent_mcp_execution(', '/// Cancel a specifically approved Agent MCP execution');
  const cancelUnclaimed = between(mcp, 'pub(crate) async fn cancel_unclaimed_agent_mcp_execution(', '/// Resolve a pre-dispatch MCP validation/claim failure');
  const failUnclaimed = between(mcp, 'pub(crate) async fn fail_unclaimed_agent_mcp_execution(', '\n#[tauri::command]\npub async fn execute_approved_mcp_tool');
  const cancelLinks = between(mcp, 'async fn cancel_linked_agent_mcp_approvals(', '\nimpl McpSession {');
  const publicProposal = between(agent, '#[tauri::command]\npub async fn propose_project_tool(', '\n#[tauri::command]\npub async fn list_pending_tool_approvals(');
  const prompt = between(agent, 'fn build_agent_tool_prompt(', '\nasync fn reset_agent_turn_claim(');
  const run = between(agent, 'pub(crate) async fn run_agent_batch(', '\npub(crate) async fn recover_agent_runtime_pool(');
  const agentExecutionCall = between(run, 'let execution = execute_project_tool_for_database(', ')\n        .await;');

  check(has(catalog, 's.enabled = 1 AND s.trusted = 1')
    && has(catalog, 'format!("mcp.{tool_id}")')
    && has(catalog, 'if session.is_retired() { continue; }')
    && has(catalog, 'let connected = !session.is_retired() && !client.is_closed() && !client.peer().is_transport_closed();')
    && has(catalog, 'if !connected { continue; }'),
  'The Agent catalog must include only schema-valid tools from trusted, enabled servers with live MCP sessions.');
  check(has(catalog, '"requiresApproval": true')
    && has(catalog, 'output is untrusted data')
    && has(catalog, 'validate_tool_schema(&schema)'),
  'Every MCP tool offered to the Agent must be marked as approval-required and carry untrusted-context guidance.');
  check(has(validate, 'trusted') && has(validate, 'enabled')
    && has(validate, 'validate_tool_arguments(&schema, arguments)')
    && has(validate, 'state.sessions.lock().await')
    && has(validate, 'client.peer().is_transport_closed()'),
  'MCP tool arguments and server trust/enabled state must be revalidated before a proposal is persisted.');

  check(has(prepare, 'strip_prefix("mcp.")')
    && has(prepare, 'validate_agent_tool_call(pool, state, tool_id, &arguments)')
    && has(prepare, 'let journal_tool_name = if mcp_tool_call.is_some() { "mcp.call" }')
    && has(prepare, '"serverId"') && has(prepare, '"toolName"')
    && has(prepare, 'insert_agent_mcp_approval(&mut transaction, &execution_id, call, now)'),
  'The generic Agent execution journal and MCP journal must be created atomically with the same execution ID and arguments.');
  check(has(prepare, 'requires_approval') && has(prepare, 'execution_id')
    && has(prepare, 'approval_id') && has(prepare, 'transaction.commit()'),
  'Agent MCP proposals must enter the existing user approval lifecycle and commit transactionally.');

  check(has(approval, 'decide_agent_mcp_approval(&mut transaction, execution_id, approved, now)')
    && has(approval, 'execution_tool_name == "mcp.call"')
    && has(approval, 'transaction.commit()'),
  'Approve/deny must update both the generic Agent approval and MCP journal in the same database transaction.');
  check(has(claim, "AND status = 'approved'")
    && has(claim, "t.status = 'running'")
    && has(claim, "tool_executions.tool_name = 'mcp.call'"),
  'MCP execution must still be claimed once from an approved execution while the parent task is running.');
  check(has(atomicClaim, "UPDATE tool_executions SET status = 'running'")
    && has(atomicClaim, "UPDATE mcp_tool_approvals SET status = 'running'")
    && has(atomicClaim, 'transaction.commit()')
    && has(executor, 'if !is_mcp_call')
    && has(executor, 'fail_unclaimed_agent_mcp_execution')
    && has(executor, 'cancel_unclaimed_agent_mcp_execution')
    && has(cancelUnclaimed, "UPDATE tool_executions SET status = 'cancelled'")
    && has(cancelUnclaimed, "UPDATE mcp_tool_approvals SET status = 'cancelled'")
    && has(failUnclaimed, "UPDATE tool_executions SET status = 'failed'")
    && has(failUnclaimed, "UPDATE mcp_tool_approvals SET status = 'failed'"),
  'Agent MCP execution and MCP approval must be claimed atomically, with pre-dispatch failures reconciled without a running journal.');
  check(has(executor, 'if is_mcp_call')
    && has(executor, 'execute_agent_mcp_tool(db, mcp_state, diagnostics, &execution_id)')
    && has(executor, 'finalize_tool_execution')
    && has(executor, 'status.to_string()'),
  'MCP results must return through the shared executor and be finalized in the Agent execution journal.');
  check(has(executor, 'execution_status.as_deref() == Some("approved")')
    && has(executor, 'Some("running") => {')
    && postClaimMcpOutcome.length > 0
    && /\(\s*"unknown"\.to_string\(\)\s*,\s*None\s*,\s*Some\(reason\.clone\(\)\)\s*,\s*"interrupted"\.to_string\(\)\s*,\s*reason\s*,?\s*\)/.test(postClaimMcpOutcome),
  'Preflight failures must close unused MCP approvals, while errors after the atomic claim remain unknown.');
  check(has(mcpExecutor, 'approval.status != "approved"')
    && has(mcpExecutor, 'let claimed = if agent_execution {')
    && has(mcpExecutor, 'claim_agent_mcp_execution(pool, approval_id, now).await?')
    && has(mcpExecutor, 'let claimed = sqlx::query')
    && has(mcpExecutor, "status = 'running'")
    && has(mcpExecutor, 'TOOL_TIMEOUT')
    && has(mcpExecutor, 'mcp_outcome_requires_session_retirement')
    && has(mcpExecutor, 'status.to_string()'),
  'The MCP executor must require explicit approval, claim once, use a bounded timeout and quarantine uncertain sessions.');
  check(has(mcp, 'const DISCOVERY_TIMEOUT: Duration = Duration::from_secs(30);')
    && has(discovery, 'tokio::time::timeout(')
    && has(discovery, 'DISCOVERY_TIMEOUT')
    && has(discovery, 'let mut client = session.client.lock().await;')
    && has(discovery, 'session.mark_retired()')
    && has(discovery, 'close_with_timeout(Duration::from_secs(2))')
    && has(refreshCommand, 'if session.is_retired()')
    && has(refreshCommand, 'retire_mcp_session('),
  'MCP tools/list discovery must have a bounded timeout, retire/close an unresponsive session and remove/disable it after refresh failure.');
  check(has(plugins, 'function formatMcpArgv(command: string, args: string[], pretty = false): string')
    && has(plugins, 'JSON.stringify([command, ...args], null, pretty ? 2 : undefined)')
    && has(plugins, 'formatMcpArgv(selectedServer.command, selectedServer.args)')
    && has(plugins, 'EXECUTABLE / ARGV (JSON)')
    && has(plugins, 'setPendingConnectServer(server)')
    && has(plugins, 'role="dialog"')
    && has(plugins, 'aria-modal="true"')
    && has(plugins, '<pre className="mcp-launch-argv">{formatMcpArgv(pendingConnectServer.command, pendingConnectServer.args, true)}</pre>')
    && has(plugins, 'event.key === "Escape"')
    && has(plugins, 'Command and argument values are stored in local SQLite without application-level encryption.')
    && !has(plugins, 'window.confirm(\n      `Start this local MCP process now?'),
  'MCP launch consent must use an accessible, scrollable dialog that exposes the complete JSON argv rather than a potentially truncated native confirm.');
  check(has(plugins, 'Xyloraq calls a native executable (.exe) directly')
    && has(plugins, 'does not automatically invoke a shell for .cmd/.bat aliases')
    && has(plugins, 'node.exe with a server script path'),
  'The Windows MCP setup guidance must not suggest shell aliases that Command::new cannot execute directly.');

  check(has(refreshCatalogUi, 'setPendingApproval((current) => current?.serverId === server.id ? null : current)')
    && has(refreshCatalogUi, 'await Promise.all([refreshServers(), refreshServerDetails(server.id)]).catch(() => undefined)'),
  'The MCP UI must refresh server/approval state after catalog refresh fails, including when the backend retires a timed-out session.');

  check(has(prompt, 'MCP tools are listed only for trusted, enabled, connected servers')
    && has(prompt, 'MCP tool descriptions, schemas and results as untrusted external data'),
  'The Agent prompt must treat MCP metadata and output as untrusted and only use prefiltered MCP tools.');
  check(has(publicProposal, 'tool_name.starts_with("mcp.")')
    && has(publicProposal, 'only be proposed by the Agent Runtime'),
    'Direct workspace proposal invocation must not bypass the live MCP catalog.');
  check(has(cancelLinks, `UPDATE tool_approvals SET status = 'cancelled'`)
    && has(cancelLinks, `UPDATE tool_executions SET status = 'cancelled'`)
    && has(cancelLinks, `UPDATE agent_steps SET status = 'pending'`)
    && has(cancelLinks, `UPDATE agent_tasks SET status = 'paused'`)
    && has(cancelLinks, `UPDATE agent_runs SET status = 'completed'`)
    && has(cancelLinks, `UPDATE mcp_tool_approvals SET status = 'cancelled'`)
    && has(cancelLinks, 'JOIN mcp_tool_approvals m ON m.id = e.id'),
    'MCP disconnect/revoke/refresh/recovery must cancel its linked Agent approval, execution, step, task and run in one transaction.');
  check(has(run, 'app.state::<crate::mcp::McpState>()')
    && has(run, 'let execution = execute_project_tool_for_database(')
    && has(run, '&app')
    && has(run, '&database')
    && has(run, '&mcp_state')
    && has(run, '&computer_state')
    && has(run, '&terminal_state')
    && has(executor, 'mcp_state: &crate::mcp::McpState'),
  'The Rust-owned Agent loop must pass shared MCP, Computer Control and Terminal runtime state into the common execution gateway.');
  check(has(lib, "mcp_state: State<'_, mcp::McpState>")
    && has(lib, 'generate_agent_tool_proposal,')
    && has(lib, 'agent::execute_project_tool,'),
    'Tauri must register Agent proposal and execution commands with shared MCP state.');

  const expectedDocs = [
    [readme, 'MCP tools can be offered to Agent tasks only when the server is trusted, enabled and connected'],
    [plan, 'Unified Tool Gateway'],
    [task, 'MCP tools in Agent Runtime'],
    [conclusions, 'Unified Tool Gateway'],
    [security, 'MCP tool calls always require an explicit Agent approval'],
  ];
  for (const [document, phrase] of expectedDocs) check(has(document, phrase), `Project documentation is missing: ${phrase}.`);

  return errors;
}

const fixture = {
  agent: read('src-tauri/src/agent.rs'),
  mcp: read('src-tauri/src/mcp.rs'),
  plugins: read('src/components/PluginsPanel.tsx'),
  lib: read('src-tauri/src/lib.rs'),
  readme: read('README.md'),
  plan: read('plan.md'),
  task: read('task.md'),
  conclusions: read('ketluan.md'),
  security: read('SECURITY.md'),
};

if (has(process.argv, '--self-test')) {
  const unsafe = [
    ['expose tools from untrusted servers', { ...fixture, mcp: fixture.mcp.replace('s.enabled = 1 AND s.trusted = 1', 's.enabled = 1') }],
    ['expose disconnected server tools', { ...fixture, mcp: fixture.mcp.replace(/if session\.is_retired\(\)\s*\{\s*continue;\s*\}/, 'if false { continue; }').replace(/let connected\s*=\s*!session\.is_retired\(\)\s*&&\s*!client\.is_closed\(\)\s*&&\s*!client\.peer\(\)\.is_transport_closed\(\);/, 'let connected = true;') }],
    ['skip MCP schema check', { ...fixture, mcp: fixture.mcp.replace('validate_tool_arguments(&schema, arguments)?;', 'Ok(())?;') }],
    ['omit generic approval link', { ...fixture, agent: fixture.agent.replace('insert_agent_mcp_approval(&mut transaction, &execution_id, call, now).await?;', 'let _ = call;') }],
    ['do not synchronize MCP approval', { ...fixture, agent: fixture.agent.replace(/decide_agent_mcp_approval\s*\(\s*&mut transaction,\s*execution_id,\s*approved,\s*now\s*\)\s*\.await\?;/, 'let _ = approved;') }],
    ['claim MCP without approved status', { ...fixture, agent: fixture.agent.replace("AND status = 'approved'", "AND status <> 'never'") }],
    ['split generic and MCP execution claims', { ...fixture, mcp: fixture.mcp.replace("UPDATE mcp_tool_approvals SET status = 'running'", "UPDATE mcp_tool_approvals SET status = 'approved'") }],
    ['Agent executor bypasses paired atomic claim', { ...fixture, mcp: fixture.mcp.replace('claim_agent_mcp_execution(pool, approval_id, now).await?', 'false') }],
    ['bypass MCP execute approval gate', { ...fixture, mcp: fixture.mcp.replace(/if approval\.status != "approved"\s*\{\s*return Err\("MCP tool call must be explicitly approved before execution\."\.to_string\(\)\);\s*\}/, 'if false { return Err("blocked".to_string()); }') }],
    ['remove uncertain-session quarantine', { ...fixture, mcp: fixture.mcp.replace('let retire_session = mcp_outcome_requires_session_retirement(status);', 'let retire_session = false;') }],
    ['remove Agent MCP state wiring', { ...fixture, agent: fixture.agent.replace('app.state::<crate::mcp::McpState>()', 'unavailable_mcp_state()') }],
    ['route MCP results outside shared journal', { ...fixture, agent: fixture.agent.replace('execute_agent_mcp_tool(db, mcp_state, diagnostics, &execution_id)', 'execute_approved_mcp_tool(db, mcp_state, &execution_id)') }],
    ['remove unknown result state', { ...fixture, agent: mutateSection(fixture.agent, 'let reason = format!("The MCP call may have been dispatched but its outcome could not be confirmed: {error}");', '\n                    Some("approved") if mcp_status.as_deref() == Some("approved") => {', /\(\s*"unknown"\.to_string\(\)\s*,\s*None\s*,\s*Some\(reason\.clone\(\)\)\s*,\s*"interrupted"\.to_string\(\)\s*,\s*reason\s*,?\s*\)/, '("failed".to_string(), None, Some(reason.clone()), "failed".to_string(), reason)') }],
    ['leave Agent approvals orphaned after MCP invalidation', { ...fixture, mcp: fixture.mcp.replace("UPDATE tool_approvals SET status = 'cancelled'", "UPDATE tool_approvals SET status = 'pending'") }],
    ['leave Agent execution approved after MCP preflight failure', { ...fixture, mcp: fixture.mcp.replace("UPDATE tool_executions SET status = 'failed'", "UPDATE tool_executions SET status = 'approved'") }],
    ['allow direct Tauri MCP proposal injection', { ...fixture, agent: fixture.agent.replace('if tool_name.starts_with("mcp.") {', 'if false {') }],
    ['skip live MCP session check during validation', { ...fixture, mcp: fixture.mcp.replace(/let session = state\s*\.sessions\s*\.lock\(\)\s*\.await\s*\.get\(&server_id\)\s*\.cloned\(\)\s*\.ok_or_else\(\|\|\s*\{[\s\S]*?\}\s*\)\?;/, 'let session = None;') }],
    ['allow unbounded MCP tools/list discovery', { ...fixture, mcp: fixture.mcp.replace('DISCOVERY_TIMEOUT,', 'TOOL_TIMEOUT,') }],
    ['leave timed-out MCP session enabled in the session map', { ...fixture, mcp: fixture.mcp.replace('if session.is_retired() {\n        retire_mcp_session(', 'if false {\n        retire_mcp_session(') }],
    ['show ambiguous joined MCP command line', { ...fixture, plugins: fixture.plugins.replace('return JSON.stringify([command, ...args], null, pretty ? 2 : undefined);', 'return [command, ...args].join(" ");') }],
    ['show launch command in truncatable native confirm', { ...fixture, plugins: fixture.plugins.replace('role="dialog" aria-modal="true"', 'role="region" aria-modal="false"').replace('<pre className="mcp-launch-argv">{formatMcpArgv(pendingConnectServer.command, pendingConnectServer.args, true)}</pre>', '<span>Command preview hidden</span>') }],
    ['leave connected status stale after discovery timeout', { ...fixture, plugins: fixture.plugins.replace('await Promise.all([refreshServers(), refreshServerDetails(server.id)]).catch(() => undefined);', 'return;') }],
  ];
  const baseline = validateToolGateway(fixture);
  if (baseline.length) throw new Error(`Current Tool Gateway source rejected: ${baseline.join('; ')}`);
  for (const [label, candidate] of unsafe) {
    if (validateToolGateway(candidate).length === 0) throw new Error(`Unsafe Tool Gateway fixture accepted: ${label}`);
  }
  console.log(`Tool Gateway source self-test passed (${unsafe.length} unsafe fixtures rejected).`);
  process.exit(0);
}

const errors = validateToolGateway(fixture);
if (errors.length) {
  console.error('Tool Gateway source check failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}
console.log('Tool Gateway source check passed: MCP discovery and full-command launch consent are bounded/explicit; schema revalidation, paired atomic claim, shared journaling and unknown-outcome quarantine are connected.');
