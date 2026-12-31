import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");

function validate(source) {
  const failures = [];
  const requireCheck = (condition, message) => {
    if (!condition) failures.push(message);
  };

  requireCheck(
    source.qemu.includes('.arg("-machine")')
      && source.qemu.includes('.arg("q35,accel=whpx")')
      && source.qemu.includes('.arg("-accel")')
      && source.qemu.includes('accelerator_output.to_ascii_lowercase().contains("whpx")')
      && source.qemu.includes('.arg("-qmp")')
      && source.qemu.includes('.arg("stdio")'),
    "The isolated desktop must run as a WHPX-backed QEMU VM with a private QMP stdio transport.",
  );
  requireCheck(
    source.qemu.includes('.arg("-nic")\n            .arg("none")')
      && !source.qemu.includes('.arg("user")')
      && !source.qemu.includes('.arg("-netdev")')
      && source.qemu.includes('.arg("-snapshot")'),
    "The guest must have no virtual network and must use non-persistent snapshot disk writes.",
  );
  requireCheck(
    !/\b(?:SendInput|SetCursorPos|mouse_event|keybd_event)\s*\(/.test(source.qemu)
      && source.qemu.includes('"input-send-event"')
      && source.qemu.includes('"screendump"'),
    "Guest input and capture must use QMP only; host input injection is forbidden in this provider.",
  );
  requireCheck(
    source.qemu.includes("if x >= frame.width || y >= frame.height")
      && source.qemu.includes("if x >= item.width || y >= item.height")
      && source.qemu.includes("ensure_observed_geometry(&frame, expected_width, expected_height)?")
      && source.qemu.includes("guest_input_rejects_resolution_changes_since_approved_observation")
      && source.qemu.includes("MAX_FRAME_PIXELS")
      && source.qemu.includes("MAX_FRAME_BYTES")
      && source.qemu.includes("parse_ppm("),
    "Guest coordinate bounds and screenshot allocation limits must be enforced before use.",
  );
  requireCheck(
    source.qemu.includes("memory_mib < 2048")
      && source.qemu.includes("memory_mib > 16384")
      && source.qemu.includes("2..=16")
      && source.qemu.includes("format=qcow2"),
    "The QEMU provider must validate resource limits and require a QCOW2 guest disk.",
  );
  requireCheck(
    source.lib.includes("mod qemu_desktop;")
      && source.lib.includes("QemuDesktopState::default()")
      && source.lib.includes("state.shutdown_for_exit()")
      && !source.lib.includes("qemu_desktop::computer_vm_click")
      && ["computer_vm_start", "computer_vm_capture", "computer_vm_stop", "computer_vm_status"]
        .every((name) => source.lib.includes("qemu_desktop::" + name)),
    "QEMU lifecycle, screen capture and guest input commands must be registered and shut down with the app.",
  );
  requireCheck(
    ["computer_vm_start", "computer_vm_capture", "computer_vm_stop", "computer_vm_status"]
      .every((name) => source.commands.includes(name + ":")),
    "The typed Tauri command map must mirror every registered isolated VM command.",
  );
  requireCheck(
    !source.qemu.includes("pub(crate) async fn computer_vm_click")
      && source.qemu.includes("pub(crate) async fn capture_for_vision")
      && source.qemu.includes("DesktopObservation")
      && source.qemu.includes("fn type_text(&mut self, value: &str)")
      && source.qemu.includes("pub(crate) async fn scroll_for_task")
      && source.agent.includes("qemu_state.scroll_for_task")
      && source.agent.includes('"name": "computer.guest_scroll"')
      && source.qemu.includes("fn press_key(&mut self, key: &str)")
      && source.qemu.includes("fn dispatch_input_events")
      && source.qemu.includes("let _ = session.child.kill();")
      && source.qemu.includes("Guest input may be uncertain after QMP dispatch")
      && source.qemu.includes("fn ascii_qcode")
      && source.agent.includes("qemu_state.is_running()")
      && source.agent.includes("qemu_state.capture_for_vision().await?")
      && source.agent.includes("qemu_state.issue_observation")
      && source.agent.includes('"provider": "isolated-qemu"')
      && source.chat.includes('payload.provider === "isolated-qemu"')
      && source.agent.includes("guestObservationId")
      && source.agent.includes("active isolated QEMU guest display"),
    "Approved Agent vision must analyze the isolated guest framebuffer whenever the VM is active.",
  );
  requireCheck(
    ["computer.guest_click", "computer.guest_type_text", "computer.guest_press_key"]
      .every((name) => source.agent.includes('"name": "' + name + '"') && source.agent.includes('"' + name + '" =>')),
    "The Agent must expose explicit guest click, text and key actions through its approved tool execution path.",
  );
  requireCheck(
    source.agent.includes("guestObservationId")
      && source.agent.includes("guestObservationCapturedAt")
      && source.agent.includes("qemu_state.issue_observation")
      && source.agent.includes("qemu_state.click_for_task")
      && !source.commands.includes("computer_vm_click:")
      && source.agent.includes("qemu_state.type_text_for_task")
      && source.agent.includes("qemu_state.press_key_for_task")
      && source.agent.includes("The isolated guest input outcome could not be confirmed")
      && source.qemu.includes("wheel-up")
      && source.qemu.includes("wheel-down"),
    "Guest actions must be bound to fresh task-scoped observations and routed only through QMP.",
  );
  requireCheck(
    source.qemu.includes("struct GuestObservation")
      && source.qemu.includes("item.task_id != task_id")
      && source.qemu.includes("item.desktop_id != desktop.id")
      && source.qemu.includes("Duration::from_secs(60)")
      && source.qemu.includes("observations.remove(observation_id)"),
    "Guest observation tokens must be task-bound, VM-instance-bound, expiring and single-use.",
  );
  requireCheck(
    source.agent.includes('"requiresApproval": true')
      && source.agent.includes('"hostInputFallback":false')
      && source.qemu.includes('self.execute("input-send-event"'),
    "Guest input must be approval-gated, report no host fallback, and dispatch through QMP.",
  );
  requireCheck(
    source.chat.includes("computer_vm_start")
      && source.chat.includes("computer_vm_capture")
      && source.chat.includes("computer_vm_stop")
      && source.chat.includes("Prepared QCOW2 guest disk")
      && source.chat.includes("Isolated VM desktop"),
    "The isolated VM lifecycle and preview must be exposed inside the Chat workspace, not as a separate destination.",
  );

  return failures;
}

const source = {
  qemu: read("src-tauri/src/qemu_desktop.rs"),
  lib: read("src-tauri/src/lib.rs"),
  commands: read("src/lib/tauriCommands.ts"),
  chat: read("src/components/AgentChatPanel.tsx"),
  agent: read("src-tauri/src/agent.rs"),
};

if (process.argv.includes("--self-test")) {
  const fixtures = [
    ["enable QEMU user networking", { ...source, qemu: source.qemu.replace('.arg("none")', '.arg("user")') }],
    ["persist guest disk writes", { ...source, qemu: source.qemu.replace('.arg("-snapshot")', '') }],
    ["route guest input through host SendInput", { ...source, qemu: source.qemu.replace('"input-send-event"', 'SendInput()') }],
    ["remove VM instance binding", { ...source, qemu: source.qemu.replace("item.desktop_id != desktop.id", "false") }],
    ["remove task-scoped guest observation", { ...source, qemu: source.qemu.replace("item.task_id != task_id", "false") }],
    ["remove guest coordinate bounds", { ...source, qemu: source.qemu.replaceAll("if x >= frame.width || y >= frame.height", "if false") }],
    ["allow guest input after the observed display resolution changes", { ...source, qemu: source.qemu.replaceAll("ensure_observed_geometry(&frame, expected_width, expected_height)?;", "") }],
    ["remove screenshot pixel limits", { ...source, qemu: source.qemu.replaceAll("MAX_FRAME_PIXELS", "UNBOUNDED_PIXELS") }],
    ["remove the typed VM start command", { ...source, commands: source.commands.replace("computer_vm_start:", "computer_vm_boot:") }],
    ["move VM controls out of Chat", { ...source, chat: source.chat.replace("Isolated VM desktop", "Standalone Computer Control") }],
  ];
  for (const [label, candidate] of fixtures) {
    if (validate(candidate).length === 0) {
      throw new Error("Unsafe isolated VM fixture was accepted: " + label);
    }
  }
  const failures = validate(source);
  if (failures.length) {
    throw new Error("Current isolated VM source rejected: " + failures.join(" | "));
  }
  console.log("QEMU isolation source contracts passed; " + fixtures.length + " unsafe fixtures were rejected.");
  process.exit(0);
}

const failures = validate(source);
if (failures.length) {
  console.error("QEMU isolation source checks failed:");
  for (const failure of failures) console.error("- " + failure);
  process.exit(1);
}
console.log("QEMU isolation source contracts passed.");
