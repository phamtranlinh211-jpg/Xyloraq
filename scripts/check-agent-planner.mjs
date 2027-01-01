import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

export function validateAgentPlanner({ agent, providerModule, openai, anthropic, gemini, compatible, lib, ui, app, appPageContent, readme, plan, task }) {
  const errors = [];
  const requireCheck = (condition, message) => { if (!condition) errors.push(message); };
  const start = agent.indexOf('pub async fn generate_agent_plan(');
  const end = agent.indexOf('\nasync fn load_agent_task_by_pool(', start);
  const planner = start >= 0 && end > start ? agent.slice(start, end) : '';
  const addStepStart = agent.indexOf('pub async fn add_agent_step(');
  const addStepEnd = agent.indexOf('\n#[tauri::command]', addStepStart);
  const addStep = addStepStart >= 0 && addStepEnd > addStepStart ? agent.slice(addStepStart, addStepEnd) : '';

  requireCheck(planner.length > 0, 'Rust Agent plan generation function is missing or has no clear boundary.');
  requireCheck(planner.includes("status = 'planning'") && planner.includes("status IN ('queued', 'ready')"),
    'Plan generation must atomically claim only queued/ready tasks.');
  requireCheck(planner.includes('NOT EXISTS (SELECT 1 FROM agent_steps')
    && planner.includes('NOT EXISTS (SELECT 1 FROM tool_executions')
    && planner.includes('NOT EXISTS (SELECT 1 FROM tool_approvals'),
  'Plan generation must refuse tasks with existing steps, executions or approvals.');
  requireCheck(planner.includes('complete_text_for_account') && planner.includes('parse_generated_plan'),
    'The planner must use the provider-neutral text completion contract and validate the response.');
  requireCheck(planner.includes('pool.begin()') && planner.includes("status = 'ready'")
    && planner.includes('INSERT INTO agent_steps'),
  'Generated plan steps and the planning-to-ready transition must commit transactionally.');
  requireCheck(planner.includes('transaction.rollback()') && planner.includes('reset_failed_plan_claim')
    && planner.includes('NOT EXISTS (SELECT 1 FROM agent_steps'),
  'A failed final persistence must roll back/reset safely, and concurrent task mutations must not create duplicate plans.');
  requireCheck(addStep.length > 0 && !addStep.includes("status IN ('queued', 'planning', 'ready'")
    && addStep.includes("status IN ('queued', 'ready', 'running', 'paused')"),
  'Manual step insertion must be blocked while AI plan generation owns the task.');
  requireCheck(agent.includes('MAX_PLAN_RESPONSE_BYTES: usize = 256 * 1024')
    && agent.includes('parsed.steps.len() > 20')
    && agent.includes('deny_unknown_fields'),
  'Generated plans must enforce response size, step-count and strict JSON-field bounds.');
  requireCheck(agent.includes('MAX_STEP_TITLE') && agent.includes('MAX_STEP_DESCRIPTION'),
    'Generated step titles and descriptions must use the shared Agent task limits.');
  requireCheck(!planner.includes('execute_project_tool(') && !planner.includes('Command::new(')
    && !planner.includes('prepare_mcp_tool_call('),
  'Plan generation must not execute workspace, process or MCP tools.');

  for (const [name, source] of [
    ['OpenAI', openai], ['Anthropic', anthropic], ['Gemini', gemini], ['OpenAI-compatible', compatible],
  ]) {
    requireCheck(source.includes('pub async fn complete_text_with_key('), `${name} must provide the bounded non-streaming planning adapter.`);
    requireCheck(source.includes('timeout(std::time::Duration::from_secs(120))') || source.includes('timeout(Duration::from_secs(120))'),
      `${name} planning adapter must enforce the 120-second request timeout.`);
    requireCheck(source.includes('fn extract_planning_text(') && source.includes('fn planning_parser_'),
      `${name} must isolate provider response parsing and include a parser unit test.`);
  }
  requireCheck(openai.includes('incomplete_planning_reason') && openai.includes('No partial plan was saved.'),
    'OpenAI incomplete Responses must not be persisted as a plan.');
  requireCheck(anthropic.includes('stop_reason'),
    'Anthropic plan generation must inspect the provider stop reason.');
  requireCheck(gemini.includes('candidates/0/content/parts') && gemini.includes('candidates/0/finishReason'),
    'Gemini planning must use one candidate and inspect its finish reason.');
  requireCheck(compatible.includes('/choices/0/finish_reason') && compatible.includes('Some("length")'),
    'OpenAI-compatible planning must reject length-truncated output.');
  requireCheck(providerModule.includes('complete_text_for_account')
    && providerModule.includes('openai::complete_text_with_key')
    && providerModule.includes('anthropic::complete_text_with_key')
    && providerModule.includes('gemini::complete_text_with_key')
    && providerModule.includes('compatible::complete_text_with_key'),
  'Provider-neutral planning dispatch must route to every supported provider family.');
  requireCheck(lib.includes('async fn generate_agent_plan(') && lib.includes('agent::generate_agent_plan(')
    && lib.includes('            generate_agent_plan,'),
  'The model-assisted plan command must be exposed through the Tauri invoke handler.');
  requireCheck(ui.includes('invokeTyped(invoke, "generate_agent_plan"')
    && ui.includes('provider: plannerModel.provider')
    && ui.includes('accountId: plannerModel.accountId')
    && ui.includes('model: plannerModel.id'),
  'Tasks UI must call the planner with the exact selected provider, account and model.');
  requireCheck(ui.includes('task goal and project instructions will be sent')
    && ui.includes('no files or tools will be changed'),
  'Tasks UI must disclose provider data transfer and the no-side-effect planning boundary.');
  requireCheck(ui.includes('planInFlight') && ui.includes('action !== "pause" && action !== "cancel"')
    && ui.includes('disabled={!!busyAction} onClick={() => void taskAction("pause")}')
    && ui.includes('disabled={!!busyAction} onClick={() => void taskAction("cancel")}'),
  'Pause and Cancel must remain available during generation while other task mutations stay locked.');
  const taskPropsStart = app.indexOf('const tasksPageProps: AppPageContentProps["tasks"] = {');
  const taskPropsEnd = app.indexOf("\n  };", taskPropsStart);
  const taskProps = taskPropsStart >= 0 && taskPropsEnd > taskPropsStart ? app.slice(taskPropsStart, taskPropsEnd) : "";
  requireCheck(taskProps.includes("models,")
    && taskProps.includes("selectedModel,")
    && app.includes("tasks={tasksPageProps}")
    && appPageContent.includes("<AgentTasksPage {...tasks} />"),
    'The selected model catalog must be passed into Agent Tasks through AppPageContent.');
  requireCheck(readme.includes('Generate an AI task plan') && readme.includes('does not read project files')
    && (plan.includes('bounded AI planning') || plan.includes('plan'))
    && (task.includes('Agent Runtime implementation — AI plan generation') || task.includes('Agent Harness')),
  'README, plan.md and task.md must document the current planner feature and its limits.');
  return errors;
}

const fixture = {
  agent: read('src-tauri/src/agent.rs'),
  providerModule: read('src-tauri/src/providers/mod.rs'),
  openai: read('src-tauri/src/providers/openai.rs'),
  anthropic: read('src-tauri/src/providers/anthropic.rs'),
  gemini: read('src-tauri/src/providers/gemini.rs'),
  compatible: read('src-tauri/src/providers/compatible.rs'),
  lib: read('src-tauri/src/lib.rs'),
  ui: read('src/components/AgentTasksPage.tsx'),
  app: read('src/App.tsx'),
  appPageContent: read('src/components/AppPageContent.tsx'),
  readme: read('README.md'),
  plan: read('plan.md'),
  task: read('task.md'),
};

if (process.argv.includes('--self-test')) {
  const unsafe = [
    ['missing transactional plan insert', { ...fixture, agent: fixture.agent.replace('pub async fn generate_agent_plan(', 'pub async fn generate_agent_plan(').replace(
      fixture.agent.slice(fixture.agent.indexOf('pub async fn generate_agent_plan('), fixture.agent.indexOf('\nasync fn load_agent_task_by_pool(', fixture.agent.indexOf('pub async fn generate_agent_plan('))),
      fixture.agent.slice(fixture.agent.indexOf('pub async fn generate_agent_plan('), fixture.agent.indexOf('\nasync fn load_agent_task_by_pool(', fixture.agent.indexOf('pub async fn generate_agent_plan('))).replaceAll('pool.begin()', 'pool.acquire()')
    ) }],
    ['missing plan-size cap', { ...fixture, agent: fixture.agent.replace('parsed.steps.len() > 20', 'parsed.steps.len() > 100') }],
    ['missing OpenAI adapter', { ...fixture, openai: fixture.openai.replace('pub async fn complete_text_with_key(', 'async fn missing_complete_text(') }],
    ['missing provider-account routing', { ...fixture, providerModule: fixture.providerModule.replace('compatible::complete_text_with_key', 'compatible::stream_chat') }],
    ['missing UI selected model identity', { ...fixture, ui: fixture.ui.replaceAll('accountId: plannerModel.accountId', 'accountId: "default"') }],
    ['missing provider transfer disclosure', { ...fixture, ui: fixture.ui.replace('task goal and project instructions will be sent', 'task data stays local') }],
    ['pause blocked during model plan', { ...fixture, ui: fixture.ui.replace('action !== \"pause\" && action !== \"cancel\"', 'true') }],
    ['missing Tauri command registration', { ...fixture, lib: fixture.lib.replace('            generate_agent_plan,', '            agent::create_agent_task,') }],
    ['manual step insertion races planner', { ...fixture, agent: fixture.agent.replace("status IN ('queued', 'ready', 'running', 'paused')", "status IN ('queued', 'planning', 'ready', 'running', 'paused')") }],
  ];
  const baselineErrors = validateAgentPlanner(fixture);
  if (baselineErrors.length) throw new Error(`Current Agent planner rejected: ${baselineErrors.join('; ')}`);
  for (const [label, candidate] of unsafe) {
    if (validateAgentPlanner(candidate).length === 0) throw new Error(`Unsafe Agent planner fixture accepted: ${label}`);
  }
  console.log(`Agent planner wiring self-test passed (${unsafe.length} unsafe fixtures rejected).`);
  process.exit(0);
}

const errors = validateAgentPlanner(fixture);
if (errors.length) {
  console.error('Agent planner source check failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}
console.log('Agent planner source check passed: provider routing, task claim, bounded JSON, atomic persistence, Tauri wiring and UI disclosure are present.');
