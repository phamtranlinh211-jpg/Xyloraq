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

  const desktopGuard = section(
    source.computer,
    "fn ensure_interactive_input_desktop()",
    "#[cfg(windows)]\nfn virtual_screen_bounds",
  );
  const desktopNameReader = section(
    source.computer,
    "fn read_windows_user_object_name(",
    "#[cfg(windows)]\nfn ensure_desktop_receives_user_input",
  );
  const desktopHandle = section(
    source.computer,
    "struct InputDesktopGuard(",
    "#[cfg(windows)]\nfn ensure_interactive_input_desktop",
  );
  const integrityHandle = section(
    source.computer,
    "struct OwnedWindowsHandle(",
    "#[cfg(windows)]\nfn token_integrity_level",
  );

  const runtimeStop = section(
    source.computer,
    "fn computer_control_is_inactive(",
    "struct PendingAction",
  );

  const shutdownEntry = section(
    source.computer,
    "pub fn shutdown_for_exit(",
    "fn set_enabled(",
  );

  const shutdownLatch = section(
    source.computer,
    "fn latch_application_shutdown(",
    "/// Invalidates Computer Control as soon as Tauri accepts an application exit.",
  );

  const queuedRuntimeJob = section(
    source.mouseRuntime,
    "pub fn execute<T, F>",
    "pub fn snapshot",
  );
  const runtimeWorker = section(
    source.mouseRuntime,
    "fn worker_loop(",
    "metrics.queued.store(0, Ordering::SeqCst);",
  );

  const tokenReader = section(
    source.computer,
    "fn token_integrity_level(",
    "#[cfg(windows)]\nfn ensure_target_integrity_not_higher",
  );
  const integrityGuard = section(
    source.computer,
    "fn ensure_target_integrity_not_higher(",
    "#[cfg(windows)]\nfn ensure_external_foreground_window",
  );
  const foregroundIdentity = section(
    source.computer,
    "struct VerifiedWindowTarget {",
    "#[cfg(windows)]\nfn ensure_external_foreground_window",
  );
  const foregroundCheck = section(
    source.computer,
    "fn ensure_same_foreground_window(",
    "#[cfg(windows)]\nfn ensure_external_target_at",
  );
  const pointerTarget = section(
    source.computer,
    "fn ensure_external_target_at(",
    "#[cfg(windows)]\nfn ensure_scroll_target_matches_foreground",
  );
  const scrollTarget = section(
    source.computer,
    "fn ensure_scroll_target_matches_foreground(",
    "fn reject_password_focus",
  );
  const capture = section(
    source.computer,
    "fn capture_screen_impl()",
    "#[cfg(windows)]\nfn inspect_ui_tree_impl",
  );
  const inspect = section(
    source.computer,
    "fn inspect_ui_tree_impl()",
    "#[cfg(windows)]\nfn collect_ui_items",
  );
  const observation = section(
    source.computer,
    "pub async fn computer_observe_desktop(",
    "#[tauri::command]\npub fn computer_prepare_action",
  );
  const action = section(
    source.computer,
    "fn execute_action_impl(",
    "#[cfg(test)]\nmod tests",
  );
  const click = section(action, '"click" => {', '"typeText" => {');
  const typeText = section(action, '"typeText" => {', '"pressKey" => {');
  const pressKey = section(action, '"pressKey" => {', '"scroll" => {');
  const scroll = section(action, '"scroll" => {', '_ => return Err');
  const normalizedScroll = scroll.replace(/\s+/g, " ");

  requireCheck(
    source.cargo.includes('"Win32_System_StationsAndDesktops"')
      && source.cargo.includes('"Win32_Security"')
      && source.cargo.includes('"Win32_System_Threading"'),
    "Windows Cargo features must include desktop-station, security and process/token APIs.",
  );
  requireCheck(
    desktopGuard.includes("OpenInputDesktop(0, 0, DESKTOP_READOBJECTS)")
      && desktopGuard.includes("GetUserObjectInformationW")
      && desktopNameReader.includes("GetUserObjectInformationW")
      && desktopNameReader.includes("UOI_NAME")
      && desktopGuard.includes("GetProcessWindowStation")
      && desktopGuard.includes("UOI_FLAGS")
      && desktopGuard.includes("USEROBJECTFLAGS")
      && desktopGuard.includes("window_station_is_interactive(station_flags.dwFlags)")
      && desktopGuard.includes("GetThreadDesktop(thread_id)")
      && desktopGuard.includes("read_windows_user_object_name(thread_desktop)")
      && desktopGuard.includes("if !is_default_input_desktop_name(&thread_desktop_name)")
      && desktopGuard.includes("if !is_default_input_desktop_name(&desktop_name)")
      && desktopGuard.includes("ensure_desktop_receives_user_input(thread_desktop)?")
      && desktopGuard.includes("ensure_desktop_receives_user_input(desktop)?")
      && !desktopGuard.includes("DF_ALLOWOTHERACCOUNTHOOK"),
    "Input-desktop inspection must use read-only access, read UOI_NAME and accept only the Default desktop.",
  );
  requireCheck(
    desktopHandle.includes("impl Drop for InputDesktopGuard")
      && desktopHandle.includes("CloseDesktop(self.0)"),
    "The OpenInputDesktop handle must be closed on every return path.",
  );
  requireCheck(
    source.computer.includes("fn is_default_input_desktop_name(name: &str)")
      && source.computer.includes('name.eq_ignore_ascii_case("Default")')
      && source.computer.includes("fn non_default_input_desktops_are_never_accepted")
      && source.computer.includes("fn ensure_desktop_receives_user_input(")
      && source.computer.includes("UOI_IO"),
    "The exact Default-desktop policy must have regression-test source.",
  );
  requireCheck(
    source.computer.includes("fn window_station_is_interactive(flags: u32)")
      && source.computer.includes("fn hidden_window_stations_are_not_treated_as_interactive"),
    "The visible-window-station policy must have regression-test source.",
  );
  requireCheck(
    capture.includes("ensure_interactive_input_desktop()?;")
      && capture.includes("Screenshot::capture_desktop()")
      && capture.lastIndexOf("ensure_interactive_input_desktop()?;") > capture.indexOf("encode_bmp_capture_as_png"),
    "Screen capture must check the input desktop before capture and again before publishing the encoded image.",
  );
  requireCheck(
    inspect.includes("ensure_interactive_input_desktop()?;")
      && inspect.lastIndexOf("ensure_interactive_input_desktop()?;") > inspect.indexOf("collect_ui_items"),
    "UI Automation inspection must check the input desktop before and after enumerating the UI tree.",
  );
  requireCheck(
    observation.includes("let ui_tree = inspect_ui_tree_impl()?;")
      && observation.indexOf("ensure_capture_topology_current(&screen)?;") > observation.indexOf("let ui_tree = inspect_ui_tree_impl()?;")
      && observation.indexOf("Ok::<DesktopObservation, String>") > observation.indexOf("ensure_capture_topology_current(&screen)?;"),
    "A paired observation must revalidate the desktop after UI Automation and before returning the screenshot/tree pair.",
  );
  requireCheck(
    integrityHandle.includes("impl Drop for OwnedWindowsHandle")
      && integrityHandle.includes("CloseHandle(self.0)"),
    "Owned process and token handles must be closed through RAII.",
  );
  requireCheck(
    tokenReader.includes("OpenProcessToken(process, TOKEN_QUERY")
      && tokenReader.includes("GetTokenInformation(")
      && tokenReader.includes("TokenIntegrityLevel")
      && tokenReader.includes("TOKEN_MANDATORY_LABEL")
      && tokenReader.includes("IsValidSid(sid)")
      && tokenReader.includes("GetSidSubAuthorityCount(sid)")
      && tokenReader.includes("GetSidSubAuthority(sid, u32::from(count - 1))")
      && tokenReader.includes("required > 16 * 1024"),
    "Token integrity extraction must be read-only, bounded and validate the SID before reading its final RID.",
  );
  requireCheck(
    integrityGuard.includes("OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, target_process_id)")
      && integrityGuard.includes("token_integrity_level(unsafe { GetCurrentProcess() })?")
      && integrityGuard.includes("token_integrity_level(target)?")
      && integrityGuard.includes("input_integrity_level_allows(current_integrity, target_integrity)"),
    "The target process must be opened query-only and rejected when its integrity exceeds Xyloraq's.",
  );
  requireCheck(
    pointerTarget.includes("target_process_id == 0 || target_process_id == current_process_id")
      && pointerTarget.includes("ensure_target_integrity_not_higher(target_process_id)?")
      && pointerTarget.includes("Ok(VerifiedWindowTarget")
      && pointerTarget.includes("if !window_target_identity_matches(")
      && pointerTarget.includes("window_target_identity_matches(")
      && pointerTarget.includes("expected_target.window")
      && pointerTarget.includes("current_target.window")
      && pointerTarget.includes("window under the pointer changed")
      && scrollTarget.includes("window_target_identity_matches(")
      && scrollTarget.includes("expected.window")
      && scrollTarget.includes("current_target.window")
      && source.computer.includes("fn pointer_handoff_requires_the_exact_window_and_nonzero_process")
      && scrollTarget.includes("expected_foreground.window")
      && scrollTarget.includes("foreground_process_matches(expected_foreground.process_id, target_process_id)")
      && scrollTarget.includes("ensure_target_integrity_not_higher(foreground_process_id)?")
      && scrollTarget.includes("expected_pointer_target")
      && scrollTarget.includes("window_target_identity_matches(")
      && scrollTarget.includes("current_target.window")
      && source.computer.includes("fn window_target_identity_matches(")
      && source.computer.includes("fn pointer_handoff_requires_the_exact_window_and_nonzero_process"),
    "Click and wheel targets must bind and revalidate the exact approved HWND+PID as well as process integrity.",
  );
  requireCheck(
    foregroundIdentity.includes("window: isize")
      && foregroundIdentity.includes("process_id: u32")
      && foregroundCheck.includes("GetWindowThreadProcessId(current, &mut process_id)")
      && foregroundCheck.includes("expected.window")
      && foregroundCheck.includes("foreground_process_matches(expected.process_id, process_id)")
      && foregroundCheck.includes("ensure_target_integrity_not_higher(process_id)")
      && foregroundCheck.includes("GetCurrentProcessId")
      && source.computer.includes("fn foreground_handoff_requires_the_exact_nonzero_process_id"),
    "Foreground handoff must bind the approved HWND to its exact nonzero PID and recheck that process integrity on each focus check.",
  );
  requireCheck(
    source.computer.includes("fn input_integrity_level_allows(current_integrity: u32, target_integrity: u32)")
      && source.computer.includes("fn input_integrity_policy_never_targets_a_higher_integrity_process"),
    "The integrity comparison policy must have regression-test source.",
  );

  requireCheck(
    shutdownLatch.includes("!shutting_down.swap(true, Ordering::SeqCst)")
      && shutdownEntry.includes("latch_application_shutdown(&state.shutting_down)")
      && shutdownEntry.includes("state.generation.fetch_add(1, Ordering::SeqCst)")
      && shutdownEntry.includes("state.stopped.store(true, Ordering::SeqCst)")
      && shutdownEntry.includes("state.enabled.store(false, Ordering::SeqCst)")
      && shutdownEntry.includes("state.pending.try_lock()")
      && shutdownEntry.includes("state.mouse_runtime.try_lock()")
      && shutdownEntry.indexOf("latch_application_shutdown(&state.shutting_down)") < shutdownEntry.indexOf("state.generation.fetch_add(1, Ordering::SeqCst)")
      && shutdownEntry.indexOf("state.generation.fetch_add(1, Ordering::SeqCst)") < shutdownEntry.indexOf("state.stopped.store(true, Ordering::SeqCst)")
      && shutdownEntry.indexOf("state.stopped.store(true, Ordering::SeqCst)") < shutdownEntry.indexOf("state.enabled.store(false, Ordering::SeqCst)")
      && shutdownEntry.indexOf("state.enabled.store(false, Ordering::SeqCst)") < shutdownEntry.indexOf("state.pending.try_lock()")
      && shutdownEntry.indexOf("state.pending.try_lock()") < shutdownEntry.indexOf("state.mouse_runtime.try_lock()")
      && source.computer.includes("fn shutdown_for_exit_latches_before_nonblocking_cleanup"),
    "Graceful exit must atomically latch, invalidate and disable Computer Control before non-blocking registry cleanup.",
  );  requireCheck(
    runtimeStop.includes("state.mouse_runtime.lock()")
      && runtimeStop.includes("fn computer_control_is_inactive(enabled: bool, stopped: bool, shutting_down: bool) -> bool")
      && runtimeStop.includes("!enabled || stopped || shutting_down")
      && runtimeStop.includes("if !computer_control_is_inactive(")
      && runtimeStop.includes("state.enabled.load(Ordering::SeqCst)")
      && runtimeStop.includes("state.stopped.load(Ordering::SeqCst)")
      && runtimeStop.includes("state.shutting_down.load(Ordering::SeqCst)")
      && runtimeStop.includes("runtime.shutdown()")
      && runtimeStop.indexOf("state.mouse_runtime.lock()") < runtimeStop.indexOf("if !computer_control_is_inactive(")
      && runtimeStop.indexOf("if !computer_control_is_inactive(") < runtimeStop.indexOf("runtime.shutdown()")
      && source.computer.includes("fn old_stop_only_retires_the_runtime_while_control_is_inactive"),
    "A delayed Stop must re-check that control remains inactive under the runtime registry lock before retiring the worker.",
  );

  requireCheck(
    click.includes("let pointer_target = ensure_external_target_at(x, y)?;")
      && click.includes("ensure_same_external_target_at(x, y, pointer_target)?;")
      && click.lastIndexOf("ensure_same_external_target_at(x, y, pointer_target)?;") > click.lastIndexOf("ensure_interactive_input_desktop()?;"),
    "Click dispatch must preserve the exact approved HWND+PID under the pointer after cursor movement and immediately before clicking.",
  );
  requireCheck(
    typeText.includes("for chunk in characters.chunks(32)")
      && typeText.includes("ensure_interactive_input_desktop()?;")
      && typeText.includes("ensure_same_foreground_window(target_window)?;")
      && typeText.includes("keyboard\n                    .send_text(&chunk)"),
    "Each text batch must recheck the input desktop, foreground process and integrity before sending.",
  );
  requireCheck(
    pressKey.includes("ensure_interactive_input_desktop()?;")
      && pressKey.includes("ensure_same_foreground_window(target_window)?;")
      && pressKey.includes(".send_keys(&format!(\"{{{token}}}\"))"),
    "A keypress must recheck the input desktop and foreground process immediately before dispatch.",
  );
  requireCheck(
    scroll.includes("ensure_interactive_input_desktop()?;")
      && scroll.includes("ensure_same_foreground_window(target_window)?;")
      && normalizedScroll.includes("let pointer_target = ensure_scroll_target_matches_foreground(x, y, target_window, None)?;")
      && normalizedScroll.includes("ensure_scroll_target_matches_foreground(x, y, target_window, Some(pointer_target))?;")
      && normalizedScroll.includes("SendInput(1, &input"),
    "Wheel input must recheck the input desktop, foreground process and pointer target before SendInput.",
  );
  requireCheck(
    queuedRuntimeJob.includes("Arc::clone(&self.shutdown_latch)")
      && queuedRuntimeJob.includes("shutdown_latch.load(Ordering::SeqCst)")
      && queuedRuntimeJob.includes("if !runtime_job_may_start(is_cancelled, is_shutting_down)")
      && queuedRuntimeJob.includes("runtime_job_may_start(is_cancelled, is_shutting_down)")
      && queuedRuntimeJob.indexOf("runtime_job_may_start(is_cancelled, is_shutting_down)") < queuedRuntimeJob.indexOf("catch_unwind(AssertUnwindSafe(operation))")
      && source.mouseRuntime.includes("fn queued_job_never_starts_after_shutdown_latch")
      && runtimeWorker.includes("shutdown_latch.load(Ordering::SeqCst)")
      && runtimeWorker.includes("drain_cancelled_jobs(&receiver, &metrics, &cancellations)"),
    "Queued mouse runtime jobs must re-check the application shutdown latch before the operation closure starts, even when registry cleanup cannot acquire its lock.",
  );

  requireCheck(
    source.security.includes("not transmitted automatically")
      && source.security.includes("AI Analyze action sends")
      && source.security.includes("non-default desktop")
      && source.security.includes("integrity level"),
    "The security policy must disclose explicit provider transfer and both new fail-closed isolation boundaries.",
  );
  requireCheck(
    (source.plan.includes("AI Analyze action") || source.plan.includes("observe/act/re-observe"))
      && (source.plan.includes("Default") || source.plan.includes("default"))
      && (source.plan.includes("integrity level") || source.plan.includes("integrity check")),
    "The architecture plan must describe explicit vision transfer, input-desktop checks and integrity policy.",
  );

  return failures;
}

const source = {
  computer: read("src-tauri/src/computer.rs"),
  mouseRuntime: read("src-tauri/src/mouse_runtime.rs"),
  cargo: read("src-tauri/Cargo.toml"),
  security: read("SECURITY.md"),
  plan: read("plan.md"),
};

if (process.argv.includes("--self-test")) {
  const fixtures = [
    ["allow capture from a non-default input desktop", {
      ...source,
      computer: source.computer.replace(
        "if !is_default_input_desktop_name(&desktop_name)",
        "if false && !is_default_input_desktop_name(&desktop_name)",
      ),
    }],
    ["skip reading the input desktop name", {
      ...source,
      computer: source.computer.replaceAll("UOI_NAME", "UOI_FLAGS"),
    }],
    ["open the input desktop with cross-account hooks enabled", {
      ...source,
      computer: source.computer.replace(
        "OpenInputDesktop(0, 0, DESKTOP_READOBJECTS)",
        "OpenInputDesktop(DF_ALLOWOTHERACCOUNTHOOK, 0, DESKTOP_READOBJECTS)",
      ),
    }],
    ["allow a hidden process window station", {
      ...source,
      computer: source.computer.replace(
        "!window_station_is_interactive(station_flags.dwFlags)",
        "false",
      ),
    }],
    ["skip the active-input desktop identity query", {
      ...source,
      computer: source.computer.replace(
        "ensure_desktop_receives_user_input(desktop)?;",
        "Ok(())?;",
      ),
    }],
    ["leak the desktop handle", {
      ...source,
      computer: source.computer.replace("CloseDesktop(self.0)", "CloseHandle(self.0)"),
    }],
    ["remove process-token integrity inspection", {
      ...source,
      computer: source.computer.replaceAll("GetTokenInformation(", "GetTokenStatistics("),
    }],
    ["accept a target with higher integrity", {
      ...source,
      computer: source.computer.replace(
        "input_integrity_level_allows(current_integrity, target_integrity)",
        "true",
      ),
    }],
    ["skip pointer-target integrity checks", {
      ...source,
      computer: source.computer.replace(
        "ensure_target_integrity_not_higher(target_process_id)?;",
        "Ok(())?;",
      ),
    }],
    ["skip foreground integrity revalidation", {
      ...source,
      computer: source.computer.replace(
        "ensure_target_integrity_not_higher(process_id)",
        "Ok(())",
      ),
    }],
    ["allow a different process to reuse the approved foreground window", {
      ...source,
      computer: source.computer.replace(
        "foreground_process_matches(expected.process_id, process_id)",
        "true",
      ),
    }],
    ["allow a different window from the same process to receive an approved click", {
      ...source,
      computer: source.computer.replace(
        "if !window_target_identity_matches(\n        expected_target.window,",
        "if false && !window_target_identity_matches(\n        expected_target.window,",
      ),
    }],
    ["remove the wheel pointer-target recheck", {
      ...source,
      computer: source.computer.replaceAll(
        "ensure_scroll_target_matches_foreground(x, y, target_window, Some(pointer_target))?;",
        "Ok(())?;",
      ),
    }],
    ["send a text batch without checking its input desktop", {
      ...source,
      computer: source.computer.replace(
        "                ensure_interactive_input_desktop()?;\n                ensure_same_foreground_window(target_window)?;\n                let chunk = chunk.iter().collect::<String>();",
        "                ensure_same_foreground_window(target_window)?;\n                let chunk = chunk.iter().collect::<String>();",
      ),
    }],
    ["remove the idempotent shutdown latch before nonblocking cleanup", {
      ...source,
      computer: source.computer.replace(
        "latch_application_shutdown(&state.shutting_down)",
        "true",
      ),
    }],
    ["replace the atomic shutdown latch with a non-latching read", {
      ...source,
      computer: source.computer.replace(
        "!shutting_down.swap(true, Ordering::SeqCst)",
        "!shutting_down.load(Ordering::SeqCst)",
      ),
    }],
    ["allow pending registry cleanup before shutdown latch and generation invalidation", {
      ...source,
      computer: source.computer.replace(
        "if !latch_application_shutdown(&state.shutting_down) {\n        return;\n    }\n    state.generation.fetch_add(1, Ordering::SeqCst);",
        "state.generation.fetch_add(1, Ordering::SeqCst);\n    if let Ok(mut pending) = state.pending.try_lock() { pending.clear(); }\n    if !latch_application_shutdown(&state.shutting_down) { return; }",
      ),
    }],
    ["allow a stale Stop to retire a newly enabled mouse runtime", {
      ...source,
      computer: source.computer.replace(
        "if !computer_control_is_inactive(",
        "if true || !computer_control_is_inactive(",
      ),
    }],
    ["treat active Computer Control as inactive during Stop", {
      ...source,
      computer: source.computer.replace(
        "!enabled || stopped || shutting_down",
        "true",
      ),
    }],
    ["allow queued mouse runtime work after application shutdown", {
      ...source,
      mouseRuntime: source.mouseRuntime.replace(
        "if !runtime_job_may_start(is_cancelled, is_shutting_down)",
        "if true || !runtime_job_may_start(is_cancelled, is_shutting_down)",
      ),
    }],
    ["reintroduce an incorrect claim that captures never reach the provider", {
      ...source,
      security: source.security.replace(
        "not transmitted automatically",
        "never transmitted to an AI provider",
      ),
    }],
  ];
  for (const [label, candidate] of fixtures) {
    if (validate(candidate).length === 0) {
      throw new Error(`Unsafe Computer Control security fixture was accepted: ${label}`);
    }
  }
  const failures = validate(source);
  if (failures.length) {
    throw new Error(`Current Computer Control security source rejected: ${failures.join(" | ")}`);
  }
  console.log(`Computer Control security source contracts passed; ${fixtures.length} unsafe fixtures were rejected.`);
  process.exit(0);
}

const failures = validate(source);
if (failures.length) {
  console.error("Computer Control security source checks failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log("Computer Control security source contracts passed.");
