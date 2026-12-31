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

function replaceInSection(source, startMarker, endMarker, oldValue, newValue) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  if (start < 0 || end <= start) return source;
  const current = source.slice(start, end);
  const updated = current.replace(oldValue, newValue);
  return updated === current ? source : source.slice(0, start) + updated + source.slice(end);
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
  const observeTool = catalog.slice(catalog.indexOf('"name": "computer.observe"'));
  const guestToolsAreApprovalGated = ["computer.guest_click", "computer.guest_scroll", "computer.guest_type_text", "computer.guest_press_key"].every((name) => {
    const start = catalog.indexOf('"name": "' + name + '"');
    if (start < 0) return false;
    const next = catalog.indexOf('"name":', start + 1);
    return catalog.slice(start, next < 0 ? undefined : next).includes('"requiresApproval": true');
  });
  const manualApproval = section(source.computer, "pub async fn computer_approve_action(", "#[cfg(windows)]\nfn validate_action_coordinates");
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
  const observationExposure = section(
    source.computer,
    "fn agent_observation_item_is_exposable(",
    "fn validate_agent_click(",
  );
  const clickRole = section(
    source.computer,
    "fn agent_click_role_is_allowlisted(",
    "fn clipped_click_center(",
  );
  const clickCenter = section(
    source.computer,
    "fn clipped_click_center(",
    "fn validate_observed_agent_click(",
  );
  const proposal = section(
    source.agent,
    "async fn generate_agent_tool_proposal_inner(",
    "pub(crate) async fn generate_agent_tool_proposal_cancellable(",
  );
  const catalogCapture = section(
    proposal,
    "let computer_catalog_generation =",
    "if computer_catalog_generation.is_some()",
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
  const claimProjectTool = section(
    source.agent,
    "async fn claim_project_tool_execution(",
    "fn tool_error_outcome_status(",
  );
  const projectPermissionGuard = section(
    execution,
    "if !is_mcp_call",
    "if execution.status != \"approved\"",
  );
  const historyHelper = section(
    source.agent,
    "fn agent_history_arguments(",
    "fn compact_agent_history_json(",
  );
  const observeDisclosure = section(
    source.frontend,
    'if (approval.toolName === "computer.observe") {',
    'if (approval.toolName === "computer.analyze_screen") {',
  );

  requireCheck(
    catalog.includes('"name": "computer.observe"')
      && catalog.includes('"name": "computer.invoke_control"')
      && catalog.includes('"name": "computer.set_value"')
      && catalog.includes('"name": "computer.analyze_screen"')
      && !catalog.includes('"name": "computer.click"')
      && (catalog.match(/"requiresApproval": true/g) || []).length === 8
      && catalog.includes('"name": "computer.guest_click"')
      && catalog.includes('"name": "computer.guest_scroll"')
      && catalog.includes('"name": "computer.guest_type_text"')
      && catalog.includes('"name": "computer.guest_press_key"')
      && catalog.includes("single-use and expires after 60 seconds")
      && catalog.includes("Copy guestObservationId from the latest approved computer.analyze_screen result into observationId")
      && catalog.includes("guestObservationCapturedAt into observationCapturedAt")
      && guestToolsAreApprovalGated
      && catalog.includes('"additionalProperties":false')
      && catalog.includes('does not move the user\'s pointer')
      && catalog.includes('does not inject mouse or keyboard input'),
    "The Agent may expose only approval-gated observation, vision, pointer-free UI Automation and isolated guest input tools; raw host mouse/keyboard input remains unavailable.",
  );
  requireCheck(
    source.computer.includes("fn ensure_isolated_input_ready(_state: &ComputerState)")
      && source.computer.includes("Deliberately unconditional for this milestone")
      && source.computer.includes("no isolated desktop provider currently owns both screen capture and input dispatch")
      && clickBroker.includes("ensure_isolated_input_ready(state)?;")
      && clickBroker.indexOf("ensure_isolated_input_ready(state)?;") < clickBroker.indexOf("runtime.execute(")
      && manualApproval.includes("ensure_isolated_input_ready(&state)?;")
      && manualApproval.indexOf("ensure_isolated_input_ready(&state)?;") < manualApproval.indexOf("take_pending_action"),
    "Agent clicks and legacy manual approvals must remain blocked before consuming approval or dispatching input until a real isolated provider owns both capture and dispatch.",
  );
  requireCheck(
    proposal.includes("let computer_catalog_generation =")
      && catalogCapture.includes("computer_state.and_then(crate::computer::agent_control_generation)")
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
      && proposalPersistence.includes("validate_agent_click(")
      && proposalPersistence.includes("parsed.observation_id")
      && proposalPersistence.includes("&parsed.target"),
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
      && execution.includes("computer.guest_click")
      && execution.includes("computer.guest_scroll")
      && execution.includes("computer.guest_type_text")
      && execution.includes("computer.guest_press_key")
      && execution.includes("qemu_state.click_for_task")
      && execution.includes("qemu_state.scroll_for_task")
      && execution.includes("qemu_state.type_text_for_task")
      && execution.includes("qemu_state.press_key_for_task")
      && execution.includes("emit_isolated_guest_preview")
      && execution.includes("The isolated guest input outcome could not be confirmed")
      && execution.includes("if uncertain {")
      && execution.includes('"unknown".to_string()')
      && projectPermissionGuard.includes("if !is_mcp_call")
      && projectPermissionGuard.includes("&& !is_computer_call")
      && execution.includes("execution.task_id")
      && execution.includes("&args.observation_id")
      && execution.includes("args.target")
      && execution.includes("will not retry it automatically"),
    "Execution must recheck the generation, whitelist only observe/click and mark uncertain clicks without automatic retry.",
  );
  requireCheck(
    claimProjectTool.includes("tool_executions.tool_name IN ('computer.observe', 'computer.click', 'computer.guest_click', 'computer.guest_scroll', 'computer.guest_type_text', 'computer.guest_press_key')")
      && claimProjectTool.includes("tool_executions.tool_name NOT IN ('workspace.create_file'"),
    "The atomic claim may bypass project read permission only for the globally enabled Computer Control and guest input tools.",
  );
  requireCheck(
    observeBroker.includes("validate_control_generation(state, expected_generation)?")
      && observeBroker.includes("capture_screen_impl()?")
      && observeBroker.includes("inspect_ui_tree_impl()?")
      && observeBroker.includes("ensure_capture_topology_current(&screen)?")
      && observeBroker.includes(".take(MAX_AGENT_OBSERVED_CONTROLS)")
      && observeBroker.includes("agent_observation_item_is_exposable(item, &screen)")
      && source.computer.includes("fn agent_observation_item_is_exposable(")
      && observationExposure.includes("!item.password")
      && observationExposure.includes("!item.value_hidden")
      && observeBroker.includes("agent_click_role_is_allowlisted(&control_type)")
      && observeBroker.includes('"invokeTarget": invoke_target')
      && !observeBroker.includes('"clickTarget":')
      && !observeBroker.includes('"x": click_x')
      && !observeBroker.includes('"y": click_y')
      && observeBroker.includes("let observation_id = Uuid::new_v4().to_string()")
      && observeBroker.includes("observation_id: observation_id.clone()")
      && observeBroker.includes('"observationId": observation_id')
      && observeBroker.includes('"screenshotIncluded": false')
      && observeBroker.includes("MAX_AGENT_OBSERVATIONS")
      && observeBroker.includes('"dataUrl": screen.data_url.clone()')
      && observeBroker.includes('"transferNotice": "Visible UI labels, bounds and supported pointer-free UI Automation targets are included.'),
    "Observe must return bounded metadata only and store a task-scoped unique observation token without screenshot pixels or sensitive fields.",
  );
  requireCheck(
    clickBroker.includes("validate_agent_click(")
      && clickBroker.includes("observation_id")
      && clickBroker.includes("consume_agent_observation_for_click(")
      && clickBroker.includes("get_mouse_runtime(state)?")
      && clickBroker.includes("runtime.execute(")
      && clickBroker.includes("execute_action_impl(")
      && clickBroker.includes("Some(&target)")
      && clickRole.includes("control_type.trim().to_ascii_lowercase()")
      && clickRole.includes('"checkbox"')
      && clickRole.includes('"check box"')
      && clickRole.includes('"radiobutton"')
      && clickRole.includes('"radio button"')
      && clickRole.includes('"menuitem"')
      && clickRole.includes('"menu item"')
      && clickRole.includes('"tabitem"')
      && clickRole.includes('"tab item"')
      && !clickRole.includes('"text"')
      && source.computer.includes("automation_control_type")
      && source.computer.includes("get_control_type()")
      && source.computer.includes("ControlType::Edit")
      && source.computer.includes('"checkbox" | "check box" =>')
      && source.computer.includes('"radiobutton" | "radio button" | "tabitem"')
      && source.computer.includes('"localizedControlType": localized_control_type')
      && source.frontend.includes('"checkbox"')
      && source.frontend.includes('"radiobutton"')
      && source.computer.includes("fn agent_click_button_is_supported(")
      && source.computer.includes('matches!(button, "left" | "right")')
      && source.computer.includes("fn validate_observed_agent_click(")
      && source.computer.includes("snapshot.observation_id != observation_id")
      && source.computer.includes("AGENT_OBSERVATION_TTL")
      && source.computer.includes("fn agent_target_matches_current_item(")
      && source.computer.includes("let current_tree = inspect_ui_tree_impl()?;")
      && source.computer.includes("agent_target_matches_current_item(item, target, x, y, desktop)")
      && source.computer.includes("observations.remove(task_id);")
      && clickCenter.includes("((left + right - 1).div_euclid(2))")
      && clickCenter.includes("((top + bottom - 1).div_euclid(2))")
      && source.computer.includes("fn agent_click_center_matches_floor_rounding_for_negative_virtual_coordinates")
      && source.computer.includes("fn agent_click_must_match_the_current_task_observation_and_center")
      && source.computer.includes("fn current_ui_automation_must_still_match_the_approved_control"),
    "Click must consume one fresh task observation and revalidate the exact allowlisted UI control inside the native dispatch gate.",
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
      && source.frontend.includes("function isComputerApprovalEnvelopeValid(")
      && (source.frontend.match(/\|\| !isComputerApprovalEnvelopeValid\(approval\)/g) || []).length === 2
      && source.frontend.includes("function isWin32Coordinate(")
      && source.frontend.includes("function isAgentComputerUiaTarget(")
      && source.frontend.includes("function isComputerApprovalEnvelopeValid(")
      && source.frontend.includes("computer.invoke_control")
      && source.frontend.includes("computer.set_value")
      && source.frontend.includes("computer.analyze_screen")
      && source.frontend.includes("computer.guest_click")
      && source.frontend.includes("computer.guest_scroll")
      && source.frontend.includes("computer.guest_type_text")
      && source.frontend.includes("computer.guest_press_key")
      && source.frontend.includes("This clicks only inside the isolated QEMU guest")
      && source.frontend.includes("does not type into Windows")
      && source.frontend.includes("isAgentComputerUiaTarget(args.target, false)")
      && source.frontend.includes("isAgentComputerUiaTarget(args.target, true)")
      && source.frontend.includes("target.right > target.left")
      && source.frontend.includes("target.bottom > target.top")
      && source.frontend.includes("getComputerApprovalDisclosure(approval)")
      && observeDisclosure.includes("Mouse coordinates, screenshot pixels and password/hidden-field values are excluded.")
      && observeDisclosure.includes("Visible UI metadata may be sent to the selected model on a later Agent turn.")
      && source.frontend.includes("does not move the physical pointer or inject mouse/keyboard input")
      && source.frontend.includes("Private content visible on screen may be exposed.")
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
    ["remove the vision-to-input observation field mapping", {
      ...source,
      agent: source.agent.replaceAll("guestObservationId from the latest approved computer.analyze_screen result into observationId", "guestObservationId is not mapped"),
    }],
    ["remove explicit approval from guest input tools", {
      ...source,
      agent: source.agent.replace(
        /("name": "computer.guest_type_text",[\s\S]*?"requiresApproval": )true/,
        "$1false",
      ),
    }],
    ["remove approval from the observation tool", {
      ...source,
      agent: replaceInSection(
        source.agent,
        "fn computer_agent_tool_catalog()",
        "async fn propose_project_tool_with_pool(",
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
      agent: source.agent.replaceAll(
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
      frontend: replaceInSection(
        source.frontend,
        'if (approval.toolName === "computer.observe") {',
        'if (approval.toolName === "computer.analyze_screen") {',
        "Visible UI metadata may be sent to the selected model on a later Agent turn.",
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
    ["re-expose host click before an isolated backend is registered", {
      ...source,
      agent: source.agent.replace(
        '"name": "computer.observe",',
        '"name": "computer.observe", "name": "computer.click",',
      ),
    }],
    ["allow Agent click without isolated input readiness", {
      ...source,
      computer: source.computer.replace("ensure_isolated_input_ready(state)?;", ""),
    }],
    ["allow legacy manual approval without isolated input readiness", {
      ...source,
      computer: replaceInSection(
        source.computer,
        "pub async fn computer_approve_action(",
        "#[cfg(windows)]\nfn validate_action_coordinates",
        "ensure_isolated_input_ready(&state)?;",
        "",
      ),
    }],
    ["leak raw mouse coordinates in an Agent observation", {
      ...source,
      computer: source.computer.replace(
        '"invokeTarget": invoke_target',
        '"clickTarget": { "x": click_x, "y": click_y }, "invokeTarget": invoke_target',
      ),
    }],
    ["accept a replayed observation ID", {
      ...source,
      computer: source.computer.replaceAll(
        "snapshot.observation_id != observation_id",
        "false",
      ),
    }],
    ["accept a click on a control that no longer matches current UI Automation", {
      ...source,
      computer: source.computer.replace(
        "agent_target_matches_current_item(item, target, x, y, desktop)",
        "true",
      ),
    }],
    ["approve a non-interactive UIA role", {
      ...source,
      computer: replaceInSection(
        source.computer,
        "fn agent_click_role_is_allowlisted(",
        "fn clipped_click_center(",
        '"hyperlink"',
        '"hyperlink" | "text"',
      ),
    }],
    ["use localized control labels as UIA authorization identifiers", {
      ...source,
      computer: source.computer.replaceAll("get_control_type()", "get_localized_control_type()"),
    }],
    ["approve UIA invoke arguments without target and observation-token checks in the UI", {
      ...source,
      frontend: source.frontend.replace(
        "isAgentComputerUiaTarget(args.target, false)",
        "true",
      ),
    }],
    ["approve UIA value entry without an observed Edit target in the UI", {
      ...source,
      frontend: source.frontend.replace(
        "isAgentComputerUiaTarget(args.target, true)",
        "true",
      ),
    }],
    ["round a negative virtual-desktop center toward zero", {
      ...source,
      computer: replaceInSection(
        source.computer,
        "fn clipped_click_center(",
        "fn validate_observed_agent_click(",
        "((left + right - 1).div_euclid(2))",
        "((left + right - 1) / 2)",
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
