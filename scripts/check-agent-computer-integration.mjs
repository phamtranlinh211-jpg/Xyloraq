import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");

function section(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  return start >= 0 && end > start ? source.slice(start, end) : "";
}

function validate(source) {
  const failures = [];
  const requireCheck = (condition, message) => {
    if (!condition) failures.push(message);
  };

  const catalog = section(
    source.agent,
    "fn computer_agent_tool_catalog()",
    "async fn propose_project_tool_with_pool(",
  );
  const observeBroker = section(
    source.computer,
    "pub(crate) async fn agent_observe_desktop(",
    "pub(crate) async fn agent_click(",
  );
  const clickBroker = section(
    source.computer,
    "pub(crate) async fn agent_click(",
    "#[tauri::command]\npub fn computer_prepare_action",
  );
  const proposal = section(
    source.agent,
    "async fn generate_agent_tool_proposal_inner(",
    "pub async fn generate_agent_tool_proposal_cancellable(",
  );
  const proposalPersistence = section(
    source.agent,
    "async fn propose_project_tool_with_pool(",
    "pub async fn propose_project_tool(",
  );
  const manualProposal = section(
    source.agent,
    "pub async fn propose_project_tool(",
    "pub async fn execute_project_tool(",
  );
  const execution = section(
    source.agent,
    "pub(crate) async fn execute_project_tool_for_database(",
    "pub(crate) async fn run_agent_batch(",
  );
  const historyHelper = section(
    source.agent,
    "fn agent_history_arguments(",
    "fn compact_agent_history_json(",
  );

  requireCheck(
    catalog.includes('"name": "computer.observe"')
      && catalog.includes('"name": "computer.click"')
      && (catalog.match(/"requiresApproval": true/g) || []).length === 2
      && catalog.includes('"additionalProperties":false')
      && catalog.includes('"button":{"type":"string","enum":["left","right"]}'),
    "The restricted Computer Control catalog must contain exactly observe/click schemas and require approval.",
  );
  requireCheck(
    catalog.includes('"x":{"type":"integer","minimum":-2147483648,"maximum":2147483647}')
      && catalog.includes('"y":{"type":"integer","minimum":-2147483648,"maximum":2147483647}'),
    "Click coordinates must support the full signed Windows virtual-desktop coordinate range.",
  );
  requireCheck(
    proposal.includes("let computer_catalog_generation =")
      && proposal.includes("computer_state.and_then(crate::computer::agent_control_generation)")
      && proposal.includes("if computer_catalog_generation.is_some()")
      && proposal.includes("tools.extend(computer_agent_tool_catalog())"),
    "The Agent may only advertise Computer Control tools when the live native control state is enabled.",
  );
  requireCheck(
    proposal.includes("computer_catalog_generation")
      && proposal.includes("catalog_generation == current_generation")
      && proposal.includes('"controlGeneration": control_generation')
      && proposal.includes('"arguments": arguments'),
    "Computer Control proposals must bind their exact arguments to the live control generation.",
  );
  requireCheck(
    proposalPersistence.includes("AgentComputerToolEnvelope")
      && proposalPersistence.includes("envelope.arguments")
      && proposalPersistence.includes("if !computer_control_generation_matches(")
      && proposalPersistence.includes("validate_agent_click(state, generation"),
    "Proposal persistence must unwrap and validate the original strict arguments against the approved generation.",
  );
  requireCheck(
    manualProposal.includes('tool_name.starts_with("computer.")')
      && manualProposal.includes("only be proposed by the Agent Runtime"),
    "The direct/manual project-tool proposal command must not forge Computer Control proposals.",
  );
  requireCheck(
    execution.includes("AgentComputerToolEnvelope")
      && execution.includes("if !computer_control_generation_matches(")
      && execution.includes("computer.observe")
      && execution.includes("computer.click")
      && execution.includes("!is_computer_call")
      && execution.includes("will not retry it automatically"),
    "Execution must recheck the generation, whitelist only observe/click and mark uncertain clicks without automatic retry.",
  );
  requireCheck(
    execution.includes("tool_executions.tool_name IN ('computer.observe', 'computer.click')")
      && execution.includes("tool_executions.tool_name NOT IN ('workspace.create_file'"),
    "The atomic claim may bypass project read permission only for the two globally enabled Computer Control tools.",
  );
  requireCheck(
    observeBroker.includes("validate_control_generation(state, expected_generation)?")
      && observeBroker.includes("capture_screen_impl()?")
      && observeBroker.includes("inspect_ui_tree_impl()?")
      && observeBroker.includes("ensure_capture_topology_current(&screen)?")
      && observeBroker.includes(".take(80)")
      && observeBroker.includes("agent_observation_item_is_exposable(item, &screen)")
      && source.computer.includes("fn agent_observation_item_is_exposable(")
      && source.computer.includes("!item.password")
      && source.computer.includes("!item.value_hidden")
      && source.computer.includes("fn agent_observation_excludes_sensitive_offscreen_and_outside_bounds")
      && observeBroker.includes('"screenshotIncluded": false')
      && !observeBroker.includes("screen.data_url"),
    "Observe must capture one paired snapshot but return only bounded UI metadata with sensitive elements and screenshot pixels excluded.",
  );
  requireCheck(
    clickBroker.includes("validate_agent_click(state, expected_generation, x, y, button)?")
      && source.computer.includes('fn agent_click_button_is_supported(button: &str) -> bool')
      && source.computer.includes('matches!(button, "left" | "right")')
      && source.computer.includes("fn agent_click_accepts_only_one_left_or_right_click")
      && clickBroker.includes("get_mouse_runtime(state)?")
      && clickBroker.includes("runtime.execute(")
      && clickBroker.includes("execute_action_impl(")
      && clickBroker.includes("expected_generation"),
    "Click must use the shared MouseRuntime, generation gate and native Computer Control safety checks.",
  );
  requireCheck(
    source.computer.includes("fn agent_control_state_is_active(")
      && source.computer.includes("windows_supported && enabled && !stopped && !shutting_down")
      && source.computer.includes("fn agent_capability_is_available_only_for_live_windows_control"),
    "The global Computer Control capability must be Windows-only, enabled, not stopped and not shutting down.",
  );
  requireCheck(
    historyHelper.includes("from_str::<AgentComputerToolEnvelope>")
      && historyHelper.includes("to_string(&envelope.arguments)")
      && historyHelper.includes("invalidComputerEnvelope"),
    "The internal control-generation envelope must be stripped from later model history.",
  );
  requireCheck(
    source.frontend.includes("formatApprovalArguments(approval)")
      && source.frontend.includes("function isComputerApprovalEnvelopeValid(approval)")
      && (source.frontend.match(/\\|\\| !isComputerApprovalEnvelopeValid\\(approval\\)/g) || []).length === 2
      && source.frontend.includes("parsed.controlGeneration")
      && source.frontend.includes("getComputerApprovalDisclosure(approval)")
      && source.frontend.includes("Screenshot pixels and password/hidden-field values are excluded")
      && source.frontend.includes("An uncertain click is never retried automatically")
      && source.frontend.includes("approval envelope is invalid"),
    "The approval UI must show original arguments, hide generation and disclose observation/click effects.",
  );
  requireCheck(
    source.css.includes(".computer-agent-approval-note")
      && source.package.includes('"check:agent-computer-integration"')
      && source.package.includes('"test:agent-computer-integration"'),
    "The approval disclosure style and source-check commands must be registered.",
  );

  return failures;
}

const source = {
  agent: read("src-tauri/src/agent.rs"),
  computer: read("src-tauri/src/computer.rs"),
  frontend: read("src/components/AgentTasksPage.tsx"),
  css: read("src/styles/feature-styles.css"),
  package: read("package.json"),
};

if (process.argv.includes("--self-test")) {
  const fixtures = [
    ["advertise Computer Control while disabled", {
      ...source,
      agent: source.agent.replace(
        "computer_state.and_then(crate::computer::agent_control_generation)",
        "Some(0)",
      ),
    }],
    ["remove approval from the observation tool", {
      ...source,
      agent: source.agent.replace(
        '"requiresApproval": true',
        '"requiresApproval": false',
      ),
    }],
    ["include screenshot pixels in an Agent observation", {
      ...source,
      computer: source.computer.replace(
        '"screenshotIncluded": false',
        '"screenshotIncluded": true',
      ),
    }],
    ["include hidden or password UI elements in Agent history", {
      ...source,
      computer: source.computer.replace(
        "!item.password",
        "true",
      ),
    }],
    ["allow arbitrary mouse buttons", {
      ...source,
      computer: source.computer.replace(
        'matches!(button, "left" | "right")',
        "true",
      ),
    }],
    ["accept a click approval from a different control generation", {
      ...source,
      agent: source.agent.replace(
        "!computer_control_generation_matches(",
        "computer_control_generation_matches(",
      ),
    }],
    ["allow Computer Control tools through the direct project proposal endpoint", {
      ...source,
      agent: source.agent.replace(
        'if tool_name.starts_with("computer.") {\n        return Err(\n            "Computer Control tools can only be proposed by the Agent Runtime',
        'if false {\n        return Err(\n            "Computer Control tools can only be proposed by the Agent Runtime',
      ),
    }],
    ["reapply project read permissions to global Computer Control", {
      ...source,
      agent: source.agent.replace(
        "&& !is_computer_call",
        "&& true",
      ),
    }],
    ["automatically retry a click with uncertain outcome", {
      ...source,
      agent: source.agent.replace(
        "will not retry it automatically",
        "will retry it automatically",
      ),
    }],
    ["leak the internal generation into model history", {
      ...source,
      agent: source.agent.replace(
        "to_string(&envelope.arguments)",
        "to_string(&serde_json::json!({\"controlGeneration\": envelope.control_generation, \"arguments\": envelope.arguments}))",
      ),
    }],
    ["allow approval of a malformed Computer Control envelope", {
      ...source,
      frontend: source.frontend.replaceAll(
        "!isComputerApprovalEnvelopeValid(approval)",
        "false",
      ),
    }],
    ["hide the data-transfer disclosure from observation approval", {
      ...source,
      frontend: source.frontend.replace(
        "Visible labels and coordinates may be sent to the selected model on a later Agent turn.",
        "",
      ),
    }],
    ["omit the explicit generation check from native observe", {
      ...source,
      computer: source.computer.replaceAll(
        "validate_control_generation(state, expected_generation)?;",
        "ensure_enabled(state)?;",
      ),
    }],
    ["accept a generation that changed while the model request was in flight", {
      ...source,
      agent: source.agent.replace(
        "catalog_generation == current_generation",
        "true",
      ),
    }],
    ["accept a stale generation while creating an approved proposal", {
      ...source,
      agent: source.agent.replace(
        "!computer_control_generation_matches(",
        "computer_control_generation_matches(",
      ),
    }],
  ];

  for (const [label, candidate] of fixtures) {
    if (validate(candidate).length === 0) {
      throw new Error("Unsafe Agent Computer Control fixture was accepted: " + label);
    }
  }
  const failures = validate(source);
  if (failures.length) {
    throw new Error("Current Agent Computer Control source rejected: " + failures.join(" | "));
  }
  console.log("Agent Computer Control source contracts passed; " + fixtures.length + " unsafe fixtures were rejected.");
  process.exit(0);
}

const failures = validate(source);
if (failures.length) {
  console.error("Agent Computer Control source checks failed:");
  for (const failure of failures) console.error("- " + failure);
  process.exit(1);
}
console.log("Agent Computer Control source contracts passed.");
