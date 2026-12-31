use std::{
    collections::HashMap,
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Arc, Mutex, RwLock, RwLockReadGuard,
    },
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, State};
use uuid::Uuid;

use crate::diagnostics::DiagnosticsLogState;

const PREPARED_ACTION_TTL: Duration = Duration::from_secs(60);
const INPUT_FOCUS_HANDOFF: Duration = Duration::from_millis(2500);
const MAX_PENDING_ACTIONS: usize = 8;
const MAX_TEXT_BYTES: usize = 4096;
const MAX_TREE_ITEMS: usize = 180;
const MAX_TREE_DEPTH: usize = 4;
const MAX_SCREEN_PIXELS: u64 = 10_000_000;
const MAX_AGENT_OBSERVATIONS: usize = 16;
const MAX_AGENT_OBSERVED_CONTROLS: usize = 80;
const AGENT_OBSERVATION_TTL: Duration = Duration::from_secs(60);

#[derive(Default)]
pub struct ComputerState {
    enabled: Arc<AtomicBool>,
    stopped: Arc<AtomicBool>,
    // Monotonic process-lifetime latch. Once the app begins exiting, no
    // queued command or worker may reactivate Computer Control.
    shutting_down: Arc<AtomicBool>,
    pending: Arc<Mutex<HashMap<String, PendingAction>>>,
    // Agent observations are in-memory, task-scoped capabilities. They are
    // invalidated on control transitions. Host input dispatch stays fail-closed
    // until a real isolated provider owns both capture and input execution.
    agent_observations: Arc<Mutex<HashMap<String, AgentObservationSnapshot>>>,
    mouse_runtime: Mutex<Option<Arc<crate::mouse_runtime::MouseRuntime>>>,
    // A read guard protects every native computer operation (input dispatch,
    // screenshot capture and UI inspection). Stop takes the write guard, so it
    // waits for an already-running operation and prevents later ones from starting.
    dispatch_gate: Arc<RwLock<()>>,
    // Serialize explicit Enable/Disable/Stop transitions. The generation sent
    // by the UI prevents an older queued Enable from undoing a newer Stop.
    control_transition: Mutex<()>,
    generation: Arc<AtomicU64>,
}

fn get_mouse_runtime(
    state: &ComputerState,
) -> Result<Arc<crate::mouse_runtime::MouseRuntime>, String> {
    let mut runtime = state
        .mouse_runtime
        .lock()
        .map_err(|_| "The mouse runtime registry is unavailable.".to_string())?;
    // Recheck while holding the runtime registry lock. This prevents a queued
    // approval racing Stop from starting a fresh worker after Stop has closed it.
    ensure_enabled(state)?;
    if let Some(runtime) = runtime.as_ref() {
        if runtime.snapshot().running {
            return Ok(Arc::clone(runtime));
        }
    }
    if state.shutting_down.load(Ordering::SeqCst) {
        return Err("The desktop is shutting down; the mouse runtime cannot start.".to_string());
    }
    let started = Arc::new(crate::mouse_runtime::MouseRuntime::start(Arc::clone(
        &state.shutting_down,
    ))?);
    *runtime = Some(Arc::clone(&started));
    Ok(started)
}

fn computer_control_is_inactive(enabled: bool, stopped: bool, shutting_down: bool) -> bool {
    !enabled || stopped || shutting_down
}

fn ensure_isolated_input_ready(_state: &ComputerState) -> Result<(), String> {
    // Deliberately unconditional for this milestone. A boolean flag is not proof
    // of isolation, and enabling it would route execute_action_impl through
    // Windows SendInput on the user's interactive desktop.
    Err("AI mouse and keyboard dispatch is disabled: no isolated desktop provider currently owns both screen capture and input dispatch. The user's interactive desktop will not receive synthetic input.".to_string())
}

fn stop_mouse_runtime(state: &ComputerState) {
    if let Ok(runtime) = state.mouse_runtime.lock() {
        // A Disable/Stop command can be delayed after its state transition while
        // another fresh Enable arrives. Recheck state while holding the runtime
        // registry lock: a newer Enable either makes us skip shutdown or waits
        // for this lock and starts a fresh worker after the old one is retired.
        if !computer_control_is_inactive(
            state.enabled.load(Ordering::SeqCst),
            state.stopped.load(Ordering::SeqCst),
            state.shutting_down.load(Ordering::SeqCst),
        ) {
            return;
        }
        if let Some(runtime) = runtime.as_ref() {
            runtime.shutdown();
        }
    }
}

struct PendingAction {
    action: ComputerAction,
    expires_at: Instant,
    generation: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct AgentClickTarget {
    pub name: String,
    pub control_type: String,
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
}

#[derive(Debug, Clone)]
struct AgentObservedControl {
    target: AgentClickTarget,
    click_x: i32,
    click_y: i32,
}

#[derive(Debug, Clone)]
struct AgentObservationSnapshot {
    observation_id: String,
    captured_at: i64,
    generation: u64,
    controls: Vec<AgentObservedControl>,
}

fn agent_click_role_is_allowlisted(control_type: &str) -> bool {
    matches!(
        control_type.trim().to_ascii_lowercase().as_str(),
        "button"
            | "checkbox"
            | "check box"
            | "radiobutton"
            | "radio button"
            | "menuitem"
            | "menu item"
            | "tabitem"
            | "tab item"
            | "hyperlink"
    )
}

fn clipped_click_center(bounds: [i32; 4], desktop: (i32, i32, i32, i32)) -> Option<(i32, i32)> {
    let (origin_x, origin_y, width, height) = desktop;
    if width <= 0 || height <= 0 || bounds[2] <= bounds[0] || bounds[3] <= bounds[1] {
        return None;
    }
    let left = i64::from(bounds[0]).max(i64::from(origin_x));
    let top = i64::from(bounds[1]).max(i64::from(origin_y));
    let right = i64::from(bounds[2]).min(i64::from(origin_x) + i64::from(width));
    let bottom = i64::from(bounds[3]).min(i64::from(origin_y) + i64::from(height));
    if right <= left || bottom <= top {
        return None;
    }
    // Use Euclidean division so negative virtual-desktop coordinates round
    // down exactly like the React viewer's Math.floor conversion.
    Some((
        ((left + right - 1).div_euclid(2)) as i32,
        ((top + bottom - 1).div_euclid(2)) as i32,
    ))
}

fn validate_observed_agent_click(
    snapshot: &AgentObservationSnapshot,
    expected_generation: u64,
    observation_id: &str,
    observation_captured_at: i64,
    target: &AgentClickTarget,
    x: i32,
    y: i32,
) -> Result<(), String> {
    let observation_age_ms = now_ms().saturating_sub(snapshot.captured_at);
    if snapshot.generation != expected_generation
        || snapshot.observation_id != observation_id
        || snapshot.captured_at != observation_captured_at
        || observation_id.len() != 36
        || observation_age_ms < 0
        || observation_age_ms > AGENT_OBSERVATION_TTL.as_millis() as i64
    {
        return Err("The Agent desktop observation is stale or no longer valid. Request a fresh approved observation before proposing a click.".to_string());
    }
    let observed = snapshot.controls.iter().find(|control| control.target == *target)
        .ok_or_else(|| "The click target was not one of the enabled interactive controls in the approved Agent observation.".to_string())?;
    if observed.click_x != x || observed.click_y != y {
        return Err(
            "The Agent click coordinates must match the observed control's approved center point."
                .to_string(),
        );
    }
    Ok(())
}

fn agent_target_matches_current_item(
    item: &UiElementSummary,
    target: &AgentClickTarget,
    x: i32,
    y: i32,
    desktop: (i32, i32, i32, i32),
) -> bool {
    if item.offscreen
        || item.password
        || item.value_hidden
        || !item.enabled
        || !agent_click_role_is_allowlisted(&item.automation_control_type)
        || item.name.chars().take(160).collect::<String>() != target.name
        || item
            .automation_control_type
            .chars()
            .take(120)
            .collect::<String>()
            != target.control_type
        || [item.left, item.top, item.right, item.bottom]
            != [target.left, target.top, target.right, target.bottom]
    {
        return false;
    }
    clipped_click_center([item.left, item.top, item.right, item.bottom], desktop) == Some((x, y))
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ComputerAction {
    pub kind: String,
    pub x: Option<i32>,
    pub y: Option<i32>,
    pub button: Option<String>,
    pub text: Option<String>,
    pub key: Option<String>,
    pub delta: Option<i32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ComputerStatus {
    pub supported: bool,
    pub enabled: bool,
    pub stopped: bool,
    pub pending_actions: usize,
    pub generation: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreparedComputerAction {
    pub id: String,
    pub summary: String,
    pub preview: Option<String>,
    pub expires_at: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DisplayMonitor {
    pub id: String,
    pub name: String,
    pub left: i32,
    pub top: i32,
    pub width: u32,
    pub height: u32,
    pub primary: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScreenCapture {
    pub data_url: String,
    pub width: u32,
    pub height: u32,
    pub origin_x: i32,
    pub origin_y: i32,
    pub captured_at: i64,
    pub format: &'static str,
    pub monitors: Vec<DisplayMonitor>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiElementSummary {
    pub depth: usize,
    pub name: String,
    pub control_type: String,
    pub automation_control_type: String,
    pub class_name: String,
    pub automation_id: String,
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
    pub enabled: bool,
    pub offscreen: bool,
    pub password: bool,
    pub value_hidden: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiTreeSnapshot {
    pub captured_at: i64,
    pub item_count: usize,
    pub truncated: bool,
    pub items: Vec<UiElementSummary>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopObservation {
    pub captured_at: i64,
    pub screen: ScreenCapture,
    pub ui_tree: UiTreeSnapshot,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ComputerActionResult {
    pub message: String,
    pub dispatched: bool,
    pub verification: String,
    pub cursor_x: i32,
    pub cursor_y: i32,
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
        .min(i64::MAX as u128) as i64
}

fn disable_and_clear_under_transition(
    state: &ComputerState,
    emergency_stop: bool,
) -> Result<(), String> {
    // Close the state gate first. An action that has not entered its native
    // injection section will fail its generation/state check immediately.
    // An injection already inside the read guard may finish, but Stop waits
    // for it before returning and prevents all subsequent batches.
    state.generation.fetch_add(1, Ordering::SeqCst);
    if emergency_stop {
        state.stopped.store(true, Ordering::SeqCst);
    }
    state.enabled.store(false, Ordering::SeqCst);
    let _dispatch_guard = state
        .dispatch_gate
        .write()
        .map_err(|_| "Computer input gate is unavailable.".to_string())?;
    // The caller holds control_transition, so no Enable can overtake this Stop.
    if emergency_stop {
        state.stopped.store(true, Ordering::SeqCst);
    }
    state.enabled.store(false, Ordering::SeqCst);
    state
        .pending
        .lock()
        .map_err(|_| "Computer action registry is unavailable.".to_string())?
        .clear();
    state
        .agent_observations
        .lock()
        .map_err(|_| "The Agent desktop observation registry is unavailable.".to_string())?
        .clear();
    Ok(())
}

fn disable_and_clear(state: &ComputerState, emergency_stop: bool) -> Result<(), String> {
    let _transition = state
        .control_transition
        .lock()
        .map_err(|_| "Computer control transition lock is unavailable.".to_string())?;
    disable_and_clear_under_transition(state, emergency_stop)
}

// Returns true only for the first caller; the shutdown latch never resets.
fn latch_application_shutdown(shutting_down: &AtomicBool) -> bool {
    !shutting_down.swap(true, Ordering::SeqCst)
}

/// Invalidates Computer Control as soon as Tauri accepts an application exit.
///
/// This callback is intentionally non-blocking: UI Automation or screen capture
/// may be waiting on the OS, and shutdown must not hang while trying to acquire
/// the native-operation gate. An already-entered OS input call cannot be recalled,
/// but the monotonic latch and generation prevent subsequent batches or requests.
pub fn shutdown_for_exit(state: &ComputerState) {
    if !latch_application_shutdown(&state.shutting_down) {
        return;
    }
    state.generation.fetch_add(1, Ordering::SeqCst);
    state.stopped.store(true, Ordering::SeqCst);
    state.enabled.store(false, Ordering::SeqCst);
    if let Ok(mut pending) = state.pending.try_lock() {
        pending.clear();
    }
    if let Ok(mut observations) = state.agent_observations.try_lock() {
        observations.clear();
    }
    if let Ok(runtime) = state.mouse_runtime.try_lock() {
        if let Some(runtime) = runtime.as_ref() {
            runtime.shutdown();
        }
    }
}

fn set_enabled(
    state: &ComputerState,
    enabled: bool,
    expected_generation: u64,
) -> Result<(), String> {
    let _transition = state
        .control_transition
        .lock()
        .map_err(|_| "Computer control transition lock is unavailable.".to_string())?;
    if state.shutting_down.load(Ordering::SeqCst) {
        return Err("Computer Control is shutting down and cannot be enabled.".to_string());
    }
    if state.generation.load(Ordering::SeqCst) != expected_generation {
        return Err("Computer Control changed state before this request was applied. Refresh its status and try again.".to_string());
    }

    if !enabled {
        return disable_and_clear_under_transition(state, false);
    }

    let _dispatch_guard = state
        .dispatch_gate
        .write()
        .map_err(|_| "Computer input gate is unavailable.".to_string())?;
    if state.shutting_down.load(Ordering::SeqCst)
        || state.generation.load(Ordering::SeqCst) != expected_generation
    {
        return Err(
            "Computer Control changed state or is shutting down. Refresh its status and try again."
                .to_string(),
        );
    }
    let was_active = state.enabled.load(Ordering::SeqCst) && !state.stopped.load(Ordering::SeqCst);
    if !was_active {
        state.generation.fetch_add(1, Ordering::SeqCst);
        state
            .pending
            .lock()
            .map_err(|_| "Computer action registry is unavailable.".to_string())?
            .clear();
        state
            .agent_observations
            .lock()
            .map_err(|_| "The Agent desktop observation registry is unavailable.".to_string())?
            .clear();
        state.stopped.store(false, Ordering::SeqCst);
        state.enabled.store(true, Ordering::SeqCst);
    }

    // Exit cleanup deliberately does not take control_transition or the
    // dispatch gate. It can therefore set the shutdown latch while this
    // transition is waiting for the pending registry above. Re-check after
    // the last potentially blocking step and restore the terminal state if
    // shutdown won that race. If shutdown begins after this check, its own
    // stores run later and leave the state disabled/stopped.
    if state.shutting_down.load(Ordering::SeqCst) {
        state.stopped.store(true, Ordering::SeqCst);
        state.enabled.store(false, Ordering::SeqCst);
        return Err("Computer Control is shutting down and cannot be enabled.".to_string());
    }
    Ok(())
}

fn ensure_enabled(state: &ComputerState) -> Result<(), String> {
    if state.shutting_down.load(Ordering::SeqCst) {
        return Err("Computer Control is shutting down.".to_string());
    }
    if state.stopped.load(Ordering::SeqCst) {
        return Err(
            "Computer control is emergency-stopped. Resume it explicitly before continuing."
                .to_string(),
        );
    }
    if !state.enabled.load(Ordering::SeqCst) {
        return Err(
            "Computer control is disabled. Enable it explicitly before continuing.".to_string(),
        );
    }
    Ok(())
}

fn ensure_active(
    enabled: &AtomicBool,
    stopped: &AtomicBool,
    shutting_down: &AtomicBool,
    generation: &AtomicU64,
    expected_generation: u64,
) -> Result<(), String> {
    if shutting_down.load(Ordering::SeqCst)
        || stopped.load(Ordering::SeqCst)
        || !enabled.load(Ordering::SeqCst)
        || generation.load(Ordering::SeqCst) != expected_generation
    {
        return Err("Computer Control was stopped before this input was dispatched.".to_string());
    }
    Ok(())
}

fn acquire_dispatch_guard<'a>(
    gate: &'a RwLock<()>,
    enabled: &AtomicBool,
    stopped: &AtomicBool,
    shutting_down: &AtomicBool,
    generation: &AtomicU64,
    expected_generation: u64,
) -> Result<RwLockReadGuard<'a, ()>, String> {
    let guard = gate
        .read()
        .map_err(|_| "Computer input gate is unavailable.".to_string())?;
    ensure_active(
        enabled,
        stopped,
        shutting_down,
        generation,
        expected_generation,
    )?;
    Ok(guard)
}

fn action_summary(action: &ComputerAction) -> Result<String, String> {
    validate_action_fields(action)?;
    match action.kind.as_str() {
        "click" => {
            let x = action.x.ok_or("A click requires an X coordinate.")?;
            let y = action.y.ok_or("A click requires a Y coordinate.")?;
            let button = action.button.as_deref().unwrap_or("left");
            if !agent_click_button_is_supported(button) {
                return Err("Only left and right mouse clicks are supported.".to_string());
            }
            Ok(format!(
                "{} click at ({x}, {y})",
                if button == "left" { "Left" } else { "Right" }
            ))
        }
        "typeText" => {
            let value = action.text.as_deref().ok_or("Typing requires text.")?;
            if value.is_empty()
                || value.len() > MAX_TEXT_BYTES
                || value.chars().any(|ch| ch == '\0')
            {
                return Err(
                    "Text must be 1–4,096 UTF-8 bytes and cannot contain a null character."
                        .to_string(),
                );
            }
            Ok(format!("Type text ({} characters)", value.chars().count()))
        }
        "pressKey" => {
            let key = action.key.as_deref().ok_or("A key press requires a key.")?;
            let normalized = key.to_ascii_uppercase();
            if !allowed_key(&normalized) {
                return Err("This key is not in the safe key allowlist.".to_string());
            }
            Ok(format!("Press key: {normalized}"))
        }
        "scroll" => {
            let x = action.x.ok_or("Scroll requires an X coordinate.")?;
            let y = action.y.ok_or("Scroll requires a Y coordinate.")?;
            let delta = action.delta.ok_or("Scroll requires a wheel delta.")?;
            if delta == 0 || delta.unsigned_abs() > 1200 || delta % 120 != 0 {
                return Err(
                    "Scroll delta must be a non-zero multiple of 120 within ±1,200.".to_string(),
                );
            }
            Ok(format!("Scroll at ({x}, {y}) with wheel delta {delta}"))
        }
        _ => Err("Unsupported computer action.".to_string()),
    }
}

fn validate_action_fields(action: &ComputerAction) -> Result<(), String> {
    let unexpected = match action.kind.as_str() {
        "click" => action.text.is_some() || action.key.is_some() || action.delta.is_some(),
        "typeText" => {
            action.x.is_some()
                || action.y.is_some()
                || action.button.is_some()
                || action.key.is_some()
                || action.delta.is_some()
        }
        "pressKey" => {
            action.x.is_some()
                || action.y.is_some()
                || action.button.is_some()
                || action.text.is_some()
                || action.delta.is_some()
        }
        "scroll" => action.button.is_some() || action.text.is_some() || action.key.is_some(),
        _ => false,
    };
    if unexpected {
        return Err(
            "The action contains fields that do not apply to its selected action type.".to_string(),
        );
    }
    Ok(())
}

fn action_preview(action: &ComputerAction) -> Option<String> {
    if action.kind == "typeText" {
        action.text.clone()
    } else {
        None
    }
}

fn should_hide_ui_value(control_type: &str, class_name: &str) -> bool {
    let control = control_type.to_ascii_lowercase();
    let class = class_name.to_ascii_lowercase();
    let explicitly_sensitive = [
        "edit",
        "document",
        "combo",
        "text box",
        "text field",
        "text editor",
        "password",
    ]
    .iter()
    .any(|marker| control.contains(*marker) || class.contains(*marker))
        || ["richedit", "textbox", "combobox"]
            .iter()
            .any(|marker| class.contains(*marker));
    // UIA Name can contain visible document, chat, list or status text, not
    // merely a control label. Expose names only for a small set of action-like
    // roles; unknown/localized roles fail closed and retain structural metadata.
    let name_role_is_allowlisted = [
        "button",
        "check box",
        "radio button",
        "menu item",
        "menu bar",
        "tab item",
    ]
    .iter()
    .any(|role| control == *role);
    explicitly_sensitive || !name_role_is_allowlisted
}

fn allowed_key(key: &str) -> bool {
    matches!(
        key,
        "ENTER"
            | "ESCAPE"
            | "TAB"
            | "BACKSPACE"
            | "DELETE"
            | "HOME"
            | "END"
            | "PAGE_UP"
            | "PAGE_DOWN"
            | "LEFT"
            | "RIGHT"
            | "UP"
            | "DOWN"
            | "SPACE"
            | "INSERT"
            | "F1"
            | "F2"
            | "F3"
            | "F4"
            | "F5"
            | "F6"
            | "F7"
            | "F8"
            | "F9"
            | "F10"
            | "F11"
    )
}

fn take_pending_action(
    pending: &mut HashMap<String, PendingAction>,
    action_id: &str,
    expected_generation: u64,
) -> Result<ComputerAction, String> {
    let item = pending
        .remove(action_id)
        .ok_or("This action is no longer pending. Prepare it again after checking the target.")?;
    if item.expires_at <= Instant::now() {
        return Err(
            "This approval expired. Prepare the action again after checking the target."
                .to_string(),
        );
    }
    if item.generation != expected_generation {
        return Err(
            "Computer Control changed state after this action was prepared. Prepare it again."
                .to_string(),
        );
    }
    Ok(item.action)
}

fn validate_control_generation(
    state: &ComputerState,
    expected_generation: u64,
) -> Result<(), String> {
    let _transition = state
        .control_transition
        .lock()
        .map_err(|_| "Computer control transition lock is unavailable.".to_string())?;
    if state.generation.load(Ordering::SeqCst) != expected_generation {
        return Err("Computer Control changed state before this request started. Refresh its status and try again.".to_string());
    }
    ensure_enabled(state)
}

fn store_pending_action(
    state: &ComputerState,
    action_id: String,
    action: ComputerAction,
    expires_at: Instant,
    expected_generation: u64,
) -> Result<PreparedComputerAction, String> {
    // The transition lock makes the active-state check and pending insertion
    // atomic with respect to Disable/Emergency Stop. A request originating in
    // an older UI session cannot be inserted after a later Stop or re-enable.
    let _transition = state
        .control_transition
        .lock()
        .map_err(|_| "Computer control transition lock is unavailable.".to_string())?;
    let current_generation = state.generation.load(Ordering::SeqCst);
    if current_generation != expected_generation {
        return Err("Computer Control changed state before this action was prepared. Refresh and prepare it again.".to_string());
    }
    ensure_enabled(state)?;

    let summary = action_summary(&action)?;
    let preview = action_preview(&action);
    let expires_at_ms = now_ms().saturating_add(
        expires_at
            .saturating_duration_since(Instant::now())
            .as_millis()
            .min(i64::MAX as u128) as i64,
    );
    let mut pending = state
        .pending
        .lock()
        .map_err(|_| "Computer action registry is unavailable.".to_string())?;
    pending.retain(|_, item| item.expires_at > Instant::now());
    if pending.len() >= MAX_PENDING_ACTIONS {
        return Err(
            "Too many pending computer actions. Approve or discard one before preparing another."
                .to_string(),
        );
    }
    pending.insert(
        action_id.clone(),
        PendingAction {
            action,
            expires_at,
            generation: current_generation,
        },
    );
    Ok(PreparedComputerAction {
        id: action_id,
        summary,
        preview,
        expires_at: expires_at_ms,
    })
}

#[tauri::command]
pub fn computer_get_mouse_runtime_status(
    state: State<'_, ComputerState>,
) -> crate::mouse_runtime::MouseRuntimeSnapshot {
    state
        .mouse_runtime
        .lock()
        .ok()
        .and_then(|runtime| runtime.as_ref().map(|runtime| runtime.snapshot()))
        .unwrap_or_else(crate::mouse_runtime::MouseRuntimeSnapshot::idle)
}

#[tauri::command]
pub fn computer_cancel_mouse_job(
    state: State<'_, ComputerState>,
    job_id: u64,
) -> Result<bool, String> {
    if job_id == 0 {
        return Err("Invalid mouse runtime job ID.".to_string());
    }
    let runtime = state
        .mouse_runtime
        .lock()
        .map_err(|_| "The mouse runtime registry is unavailable.".to_string())?;
    Ok(runtime
        .as_ref()
        .map(|runtime| runtime.cancel_job(job_id))
        .unwrap_or(false))
}

#[tauri::command]
pub fn computer_get_status(state: State<'_, ComputerState>) -> Result<ComputerStatus, String> {
    // Read a consistent state/generation tuple. An Enable command uses this
    // generation as a compare-and-set token, so mixed snapshots would create
    // avoidable stale-command rejections or misleading status.
    let _transition = state
        .control_transition
        .lock()
        .map_err(|_| "Computer control transition lock is unavailable.".to_string())?;
    let mut pending = state
        .pending
        .lock()
        .map_err(|_| "Computer action registry is unavailable.".to_string())?;
    pending.retain(|_, item| item.expires_at > Instant::now());
    let pending_actions = pending.len();
    Ok(ComputerStatus {
        supported: cfg!(windows),
        enabled: state.enabled.load(Ordering::SeqCst)
            && !state.shutting_down.load(Ordering::SeqCst),
        stopped: state.stopped.load(Ordering::SeqCst) || state.shutting_down.load(Ordering::SeqCst),
        pending_actions,
        generation: state.generation.load(Ordering::SeqCst),
    })
}

#[tauri::command]
pub fn computer_set_enabled(
    state: State<'_, ComputerState>,
    diagnostics: State<'_, DiagnosticsLogState>,
    enabled: bool,
    expected_generation: u64,
) -> Result<ComputerStatus, String> {
    diagnostics.track_sync("computer", "control_toggle", || {
        set_enabled(&state, enabled, expected_generation)?;
        #[cfg(windows)]
        if enabled {
            if let Err(error) = get_mouse_runtime(&state) {
                let _ = disable_and_clear(&state, false);
                return Err(error);
            }
        } else {
            stop_mouse_runtime(&state);
        }
        computer_get_status(state)
    })
}

#[tauri::command]
pub fn computer_emergency_stop(
    state: State<'_, ComputerState>,
    diagnostics: State<'_, DiagnosticsLogState>,
) -> Result<ComputerStatus, String> {
    diagnostics.track_sync("computer", "emergency_stop", || {
        disable_and_clear(&state, true)?;
        stop_mouse_runtime(&state);
        computer_get_status(state)
    })
}

#[tauri::command]
pub fn computer_discard_action(
    state: State<'_, ComputerState>,
    diagnostics: State<'_, DiagnosticsLogState>,
    action_id: String,
) -> Result<ComputerStatus, String> {
    diagnostics.track_sync("computer", "prepared_action_discard", || {
        if action_id.is_empty() || action_id.len() > 64 {
            return Err("Invalid prepared action ID.".to_string());
        }
        state
            .pending
            .lock()
            .map_err(|_| "Computer action registry is unavailable.".to_string())?
            .remove(&action_id);
        computer_get_status(state)
    })
}

#[tauri::command]
pub async fn computer_capture_screen(
    state: State<'_, ComputerState>,
    diagnostics: State<'_, DiagnosticsLogState>,
    expected_generation: u64,
) -> Result<ScreenCapture, String> {
    diagnostics
        .track_async("computer", "screen_capture", async {
            validate_control_generation(&state, expected_generation)?;
            let enabled = state.enabled.clone();
            let stopped = state.stopped.clone();
            let shutting_down = state.shutting_down.clone();
            let generation = state.generation.clone();
            #[cfg(windows)]
            {
                let dispatch_gate = state.dispatch_gate.clone();
                let capture = tauri::async_runtime::spawn_blocking(move || {
                    // Share the same native-operation gate as input dispatch. Stop now
                    // waits for an active capture and prevents a capture from starting
                    // after the stop transition has completed.
                    let _operation_guard = acquire_dispatch_guard(
                        &dispatch_gate,
                        &enabled,
                        &stopped,
                        &shutting_down,
                        &generation,
                        expected_generation,
                    )?;
                    let result = capture_screen_impl()?;
                    ensure_active(
                        &enabled,
                        &stopped,
                        &shutting_down,
                        &generation,
                        expected_generation,
                    )?;
                    Ok::<ScreenCapture, String>(result)
                })
                .await
                .map_err(|error| format!("Screen capture worker failed: {error}"))??;
                Ok(capture)
            }
            #[cfg(not(windows))]
            {
                let _ = (
                    enabled,
                    stopped,
                    shutting_down,
                    generation,
                    expected_generation,
                );
                Err("Computer control is supported only in the Windows desktop build.".to_string())
            }
        })
        .await
}

#[tauri::command]
pub async fn computer_inspect_ui_tree(
    state: State<'_, ComputerState>,
    diagnostics: State<'_, DiagnosticsLogState>,
    expected_generation: u64,
) -> Result<UiTreeSnapshot, String> {
    diagnostics
        .track_async("computer", "ui_inspect", async {
            validate_control_generation(&state, expected_generation)?;
            let enabled = state.enabled.clone();
            let stopped = state.stopped.clone();
            let shutting_down = state.shutting_down.clone();
            let generation = state.generation.clone();
            #[cfg(windows)]
            {
                let dispatch_gate = state.dispatch_gate.clone();
                let snapshot = tauri::async_runtime::spawn_blocking(move || {
                    // UI inspection is a native desktop read just like screenshot
                    // capture; serialize its lifetime with Stop to avoid late reads.
                    let _operation_guard = acquire_dispatch_guard(
                        &dispatch_gate,
                        &enabled,
                        &stopped,
                        &shutting_down,
                        &generation,
                        expected_generation,
                    )?;
                    let result = inspect_ui_tree_impl()?;
                    ensure_active(
                        &enabled,
                        &stopped,
                        &shutting_down,
                        &generation,
                        expected_generation,
                    )?;
                    Ok::<UiTreeSnapshot, String>(result)
                })
                .await
                .map_err(|error| format!("UI inspection worker failed: {error}"))??;
                Ok(snapshot)
            }
            #[cfg(not(windows))]
            {
                let _ = (
                    enabled,
                    stopped,
                    shutting_down,
                    generation,
                    expected_generation,
                );
                Err(
                    "Windows UI Automation is available only in the Windows desktop build."
                        .to_string(),
                )
            }
        })
        .await
}

/// Captures the screen and accessibility tree under one operation lease.
/// Stop/Disable waits for the complete observation, and a stale generation
/// cannot return a partial desktop snapshot.
#[tauri::command]
pub async fn computer_observe_desktop(
    state: State<'_, ComputerState>,
    diagnostics: State<'_, DiagnosticsLogState>,
    expected_generation: u64,
) -> Result<DesktopObservation, String> {
    diagnostics
        .track_async("computer", "desktop_observation", async {
            validate_control_generation(&state, expected_generation)?;
            let enabled = state.enabled.clone();
            let stopped = state.stopped.clone();
            let shutting_down = state.shutting_down.clone();
            let generation = state.generation.clone();
            #[cfg(windows)]
            {
                let dispatch_gate = state.dispatch_gate.clone();
                let observation = tauri::async_runtime::spawn_blocking(move || {
                    let _operation_guard = acquire_dispatch_guard(
                        &dispatch_gate,
                        &enabled,
                        &stopped,
                        &shutting_down,
                        &generation,
                        expected_generation,
                    )?;
                    let screen = capture_screen_impl()?;
                    ensure_active(
                        &enabled,
                        &stopped,
                        &shutting_down,
                        &generation,
                        expected_generation,
                    )?;
                    let ui_tree = inspect_ui_tree_impl()?;
                    ensure_active(
                        &enabled,
                        &stopped,
                        &shutting_down,
                        &generation,
                        expected_generation,
                    )?;
                    // The monitor topology must still match the captured image
                    // after UI Automation returns, otherwise the paired bounds
                    // could refer to a different display arrangement.
                    ensure_capture_topology_current(&screen)?;
                    Ok::<DesktopObservation, String>(DesktopObservation {
                        captured_at: now_ms(),
                        screen,
                        ui_tree,
                    })
                })
                .await
                .map_err(|error| format!("Desktop observation worker failed: {error}"))??;
                Ok(observation)
            }
            #[cfg(not(windows))]
            {
                let _ = (
                    enabled,
                    stopped,
                    shutting_down,
                    generation,
                    expected_generation,
                );
                Err(
                    "Desktop observation is available only in the Windows desktop build."
                        .to_string(),
                )
            }
        })
        .await
}

/// Returns whether the Agent may currently see the restricted Computer Control tools.
/// The native command rechecks this state again when each approved tool executes.
fn agent_control_state_is_active(
    windows_supported: bool,
    enabled: bool,
    stopped: bool,
    shutting_down: bool,
) -> bool {
    windows_supported && enabled && !stopped && !shutting_down
}

pub(crate) fn agent_control_generation(state: &ComputerState) -> Option<u64> {
    if !agent_control_state_is_active(
        cfg!(windows),
        state.enabled.load(Ordering::SeqCst),
        state.stopped.load(Ordering::SeqCst),
        state.shutting_down.load(Ordering::SeqCst),
    ) {
        return None;
    }
    Some(state.generation.load(Ordering::SeqCst))
}

pub(crate) fn agent_control_is_enabled(state: &ComputerState) -> bool {
    agent_control_generation(state).is_some()
}

fn agent_click_button_is_supported(button: &str) -> bool {
    matches!(button, "left" | "right")
}

fn agent_observation_item_is_exposable(item: &UiElementSummary, screen: &ScreenCapture) -> bool {
    !item.offscreen
        && !item.password
        && !item.value_hidden
        && item.right > screen.origin_x
        && item.bottom > screen.origin_y
        && item.left < screen.origin_x.saturating_add(screen.width as i32)
        && item.top < screen.origin_y.saturating_add(screen.height as i32)
}

pub(crate) fn validate_agent_click(
    state: &ComputerState,
    expected_generation: u64,
    task_id: &str,
    observation_id: &str,
    observation_captured_at: i64,
    x: i32,
    y: i32,
    button: &str,
    target: &AgentClickTarget,
) -> Result<(), String> {
    validate_control_generation(state, expected_generation)?;
    if !agent_click_button_is_supported(button) {
        return Err("Agent Computer Control supports only left or right click.".to_string());
    }
    if task_id.trim().is_empty()
        || task_id.len() > 80
        || !task_id
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_'))
    {
        return Err("Invalid Agent task ID for Computer Control.".to_string());
    }
    if target.name.trim().is_empty()
        || target.name.chars().count() > 160
        || target.control_type.trim().is_empty()
        || target.control_type.chars().count() > 120
        || !agent_click_role_is_allowlisted(&target.control_type)
        || target.right <= target.left
        || target.bottom <= target.top
    {
        return Err(
            "The Agent click target is empty, unsupported or has invalid bounds.".to_string(),
        );
    }
    {
        let observations = state
            .agent_observations
            .lock()
            .map_err(|_| "The Agent desktop observation registry is unavailable.".to_string())?;
        let snapshot = observations.get(task_id)
            .ok_or_else(|| "No approved desktop observation is available for this Agent task. Request computer.observe first.".to_string())?;
        validate_observed_agent_click(
            snapshot,
            expected_generation,
            observation_id,
            observation_captured_at,
            target,
            x,
            y,
        )?;
    }
    let action = ComputerAction {
        kind: "click".to_string(),
        x: Some(x),
        y: Some(y),
        button: Some(button.to_string()),
        text: None,
        key: None,
        delta: None,
    };
    action_summary(&action)?;
    #[cfg(windows)]
    validate_action_coordinates(&action)?;
    #[cfg(not(windows))]
    return Err(
        "Agent Computer Control is available only in the Windows desktop build.".to_string(),
    );
    #[cfg(windows)]
    Ok(())
}

fn validate_observed_agent_invoke(
    snapshot: &AgentObservationSnapshot,
    expected_generation: u64,
    observation_id: &str,
    observation_captured_at: i64,
    target: &AgentClickTarget,
) -> Result<(), String> {
    let age_ms = now_ms().saturating_sub(snapshot.captured_at);
    if snapshot.generation != expected_generation
        || snapshot.observation_id != observation_id
        || snapshot.captured_at != observation_captured_at
        || observation_id.len() != 36
        || age_ms < 0
        || age_ms > AGENT_OBSERVATION_TTL.as_millis() as i64
    {
        return Err("The Agent UI observation is stale or no longer valid. Observe the desktop again before invoking a control.".to_string());
    }
    let matches = snapshot
        .controls
        .iter()
        .filter(|control| control.target == *target)
        .count();
    if matches != 1 {
        return Err(
            "The requested UI Automation target is not unique in the latest Agent observation."
                .to_string(),
        );
    }
    if !agent_click_role_is_allowlisted(&target.control_type)
        || target.name.trim().is_empty()
        || target.right <= target.left
        || target.bottom <= target.top
    {
        return Err(
            "The requested UI Automation target is empty, unsupported or has invalid bounds."
                .to_string(),
        );
    }
    Ok(())
}

#[cfg(windows)]
fn invoke_ui_automation_control_impl(target: &AgentClickTarget) -> Result<(), String> {
    use uiautomation::{
        patterns::{UIInvokePattern, UISelectionItemPattern, UITogglePattern},
        UIAutomation,
    };
    ensure_interactive_input_desktop()?;
    let automation = UIAutomation::new()
        .map_err(|error| format!("Could not initialize Windows UI Automation: {error}"))?;
    let root = automation.get_root_element().map_err(|error| {
        format!("Could not inspect the desktop for the approved control: {error}")
    })?;
    let walker = automation
        .get_control_view_walker()
        .map_err(|error| format!("Could not create the UI Automation walker: {error}"))?;
    let mut matches = Vec::new();
    fn collect_matches(
        walker: &uiautomation::UITreeWalker,
        element: &uiautomation::UIElement,
        target: &AgentClickTarget,
        depth: usize,
        matches: &mut Vec<uiautomation::UIElement>,
    ) -> Result<(), String> {
        if depth > MAX_TREE_DEPTH || matches.len() > 1 {
            return Ok(());
        }
        let password = element.is_password().unwrap_or(true);
        let offscreen = element.is_offscreen().unwrap_or(true);
        let enabled = element.is_enabled().unwrap_or(false);
        let name = element
            .get_name()
            .unwrap_or_default()
            .chars()
            .take(160)
            .collect::<String>();
        let control_type = element
            .get_control_type()
            .map(|value| format!("{value:?}"))
            .unwrap_or_default();
        let bounds = element.get_bounding_rectangle().ok().map(|rect| {
            [
                rect.get_left(),
                rect.get_top(),
                rect.get_right(),
                rect.get_bottom(),
            ]
        });
        if !password
            && !offscreen
            && enabled
            && name == target.name
            && control_type.eq_ignore_ascii_case(&target.control_type)
            && bounds == Some([target.left, target.top, target.right, target.bottom])
        {
            matches.push(element.clone());
            if matches.len() > 1 {
                return Ok(());
            }
        }
        for child in walker.get_children(element).unwrap_or_default() {
            collect_matches(walker, &child, target, depth + 1, matches)?;
            if matches.len() > 1 {
                break;
            }
        }
        Ok(())
    }
    collect_matches(&walker, &root, target, 0, &mut matches)?;
    if matches.len() != 1 {
        return Err("The approved UI Automation control changed, disappeared or is ambiguous. Observe the desktop again.".to_string());
    }
    let element = &matches[0];
    match target.control_type.trim().to_ascii_lowercase().as_str() {
        "button" | "menuitem" | "menu item" | "hyperlink" => element
            .get_pattern::<UIInvokePattern>()
            .and_then(|pattern| pattern.invoke())
            .map_err(|error| {
                format!("The control does not expose a usable Invoke pattern: {error}")
            })?,
        "checkbox" | "check box" => element
            .get_pattern::<UITogglePattern>()
            .and_then(|pattern| pattern.toggle())
            .map_err(|error| {
                format!("The checkbox does not expose a usable Toggle pattern: {error}")
            })?,
        "radiobutton" | "radio button" | "tabitem" | "tab item" => element
            .get_pattern::<UISelectionItemPattern>()
            .and_then(|pattern| pattern.select())
            .map_err(|error| {
                format!("The control does not expose a usable SelectionItem pattern: {error}")
            })?,
        _ => {
            return Err(
                "This UI Automation control type is not supported for independent invocation."
                    .to_string(),
            )
        }
    }
    Ok(())
}

#[cfg(not(windows))]
fn invoke_ui_automation_control_impl(_target: &AgentClickTarget) -> Result<(), String> {
    Err(
        "Independent UI Automation actions are available only in the Windows desktop build."
            .to_string(),
    )
}

/// Invokes an observed UI Automation control without moving the user's pointer
/// or injecting mouse/keyboard input into the interactive desktop.
pub(crate) fn validate_agent_invoke_control(
    state: &ComputerState,
    expected_generation: u64,
    task_id: &str,
    observation_id: &str,
    observation_captured_at: i64,
    target: &AgentClickTarget,
) -> Result<(), String> {
    validate_control_generation(state, expected_generation)?;
    if task_id.trim().is_empty()
        || task_id.len() > 80
        || !task_id
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_'))
    {
        return Err("Invalid Agent task ID for independent UI Automation.".to_string());
    }
    let observations = state
        .agent_observations
        .lock()
        .map_err(|_| "The Agent desktop observation registry is unavailable.".to_string())?;
    let snapshot = observations.get(task_id).ok_or_else(|| {
        "No fresh Agent observation is available. Request computer.observe first.".to_string()
    })?;
    validate_observed_agent_invoke(
        snapshot,
        expected_generation,
        observation_id,
        observation_captured_at,
        target,
    )
}

fn validate_observed_agent_value(
    snapshot: &AgentObservationSnapshot,
    expected_generation: u64,
    observation_id: &str,
    observation_captured_at: i64,
    target: &AgentClickTarget,
) -> Result<(), String> {
    let age_ms = now_ms().saturating_sub(snapshot.captured_at);
    if snapshot.generation != expected_generation
        || snapshot.observation_id != observation_id
        || snapshot.captured_at != observation_captured_at
        || observation_id.len() != 36
        || age_ms < 0
        || age_ms > AGENT_OBSERVATION_TTL.as_millis() as i64
    {
        return Err("The Agent edit-control observation is stale. Observe the desktop again before setting a value.".to_string());
    }
    if !target.control_type.eq_ignore_ascii_case("edit")
        || target.name.trim().is_empty()
        || target.right <= target.left
        || target.bottom <= target.top
        || snapshot
            .controls
            .iter()
            .filter(|control| control.target == *target)
            .count()
            != 1
    {
        return Err("The requested edit control is not a unique, supported target in the latest observation.".to_string());
    }
    Ok(())
}

#[cfg(windows)]
fn set_ui_automation_value_impl(target: &AgentClickTarget, value: &str) -> Result<(), String> {
    use uiautomation::{patterns::UIValuePattern, types::ControlType, UIAutomation};
    ensure_interactive_input_desktop()?;
    let automation = UIAutomation::new()
        .map_err(|error| format!("Could not initialize Windows UI Automation: {error}"))?;
    let root = automation.get_root_element().map_err(|error| {
        format!("Could not inspect the desktop for the approved edit control: {error}")
    })?;
    let walker = automation
        .get_control_view_walker()
        .map_err(|error| format!("Could not create the UI Automation walker: {error}"))?;
    fn find_matches(
        walker: &uiautomation::UITreeWalker,
        element: &uiautomation::UIElement,
        target: &AgentClickTarget,
        depth: usize,
        matches: &mut Vec<uiautomation::UIElement>,
    ) -> Result<(), String> {
        if depth > MAX_TREE_DEPTH || matches.len() > 1 {
            return Ok(());
        }
        let name = element
            .get_name()
            .unwrap_or_default()
            .chars()
            .take(160)
            .collect::<String>();
        let bounds = element.get_bounding_rectangle().ok().map(|rect| {
            [
                rect.get_left(),
                rect.get_top(),
                rect.get_right(),
                rect.get_bottom(),
            ]
        });
        if !element.is_password().unwrap_or(true)
            && !element.is_offscreen().unwrap_or(true)
            && element.is_enabled().unwrap_or(false)
            && name == target.name
            && element
                .get_control_type()
                .is_ok_and(|value| value == ControlType::Edit)
            && bounds == Some([target.left, target.top, target.right, target.bottom])
        {
            matches.push(element.clone());
            if matches.len() > 1 {
                return Ok(());
            }
        }
        for child in walker.get_children(element).unwrap_or_default() {
            find_matches(walker, &child, target, depth + 1, matches)?;
            if matches.len() > 1 {
                break;
            }
        }
        Ok(())
    }
    let mut matches = Vec::new();
    find_matches(&walker, &root, target, 0, &mut matches)?;
    if matches.len() != 1 {
        return Err("The approved edit control changed, disappeared or is ambiguous. Observe the desktop again.".to_string());
    }
    let pattern = matches[0]
        .get_pattern::<UIValuePattern>()
        .map_err(|error| format!("The edit control does not expose a Value pattern: {error}"))?;
    if pattern.is_readonly().unwrap_or(true) {
        return Err("The selected edit control is read-only; no value was changed.".to_string());
    }
    pattern.set_value(value).map_err(|error| {
        format!("Windows UI Automation could not set the approved value: {error}")
    })?;
    Ok(())
}

#[cfg(not(windows))]
fn set_ui_automation_value_impl(_target: &AgentClickTarget, _value: &str) -> Result<(), String> {
    Err(
        "Independent UI Automation value entry is available only in the Windows desktop build."
            .to_string(),
    )
}

pub(crate) fn validate_agent_set_value(
    state: &ComputerState,
    expected_generation: u64,
    task_id: &str,
    observation_id: &str,
    observation_captured_at: i64,
    target: &AgentClickTarget,
    value: &str,
) -> Result<(), String> {
    validate_control_generation(state, expected_generation)?;
    if task_id.trim().is_empty()
        || task_id.len() > 80
        || !task_id
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_'))
    {
        return Err("Invalid Agent task ID for UI Automation value entry.".to_string());
    }
    if value.len() > 8_192 || value.contains('\0') {
        return Err("The approved UI Automation value exceeds the 8 KiB limit or contains invalid characters.".to_string());
    }
    let observations = state
        .agent_observations
        .lock()
        .map_err(|_| "The Agent desktop observation registry is unavailable.".to_string())?;
    let snapshot = observations.get(task_id).ok_or_else(|| {
        "No fresh Agent observation is available. Request computer.observe first.".to_string()
    })?;
    validate_observed_agent_value(
        snapshot,
        expected_generation,
        observation_id,
        observation_captured_at,
        target,
    )
}

pub(crate) async fn agent_set_value(
    state: &ComputerState,
    diagnostics: &DiagnosticsLogState,
    expected_generation: u64,
    task_id: &str,
    observation_id: &str,
    observation_captured_at: i64,
    target: AgentClickTarget,
    value: String,
) -> Result<serde_json::Value, String> {
    validate_agent_set_value(
        state,
        expected_generation,
        task_id,
        observation_id,
        observation_captured_at,
        &target,
        &value,
    )?;
    {
        let mut observations = state
            .agent_observations
            .lock()
            .map_err(|_| "The Agent desktop observation registry is unavailable.".to_string())?;
        let snapshot = observations.get(task_id).ok_or_else(|| {
            "The approved Agent observation is no longer available. Observe the desktop again."
                .to_string()
        })?;
        validate_observed_agent_value(
            snapshot,
            expected_generation,
            observation_id,
            observation_captured_at,
            &target,
        )?;
        observations.remove(task_id);
    }
    diagnostics.track_async("computer", "agent_uia_set_value", async {
        let enabled = state.enabled.clone();
        let stopped = state.stopped.clone();
        let shutting_down = state.shutting_down.clone();
        let generation = state.generation.clone();
        let dispatch_gate = state.dispatch_gate.clone();
        let action_target = target.clone();
        let action_value = value.clone();
        tauri::async_runtime::spawn_blocking(move || {
            let _operation_guard = acquire_dispatch_guard(
                &dispatch_gate, &enabled, &stopped, &shutting_down, &generation, expected_generation,
            )?;
            set_ui_automation_value_impl(&action_target, &action_value)?;
            ensure_active(&enabled, &stopped, &shutting_down, &generation, expected_generation)?;
            Ok::<(), String>(())
        }).await.map_err(|error| format!("UI Automation value-entry worker failed: {error}"))??;
        Ok(serde_json::json!({
            "message": format!("Set the value of the observed edit control '{}'.", target.name),
            "controlType": target.control_type,
            "valueLength": value.chars().count(),
            "pointerMoved": false,
            "syntheticInputDispatched": false,
            "verification": "Windows UI Automation ValuePattern set the value; no mouse or keyboard input was injected."
        }))
    }).await
}

pub(crate) async fn agent_invoke_control(
    state: &ComputerState,
    diagnostics: &DiagnosticsLogState,
    expected_generation: u64,
    task_id: &str,
    observation_id: &str,
    observation_captured_at: i64,
    target: AgentClickTarget,
) -> Result<serde_json::Value, String> {
    if task_id.trim().is_empty()
        || task_id.len() > 80
        || !task_id
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_'))
    {
        return Err("Invalid Agent task ID for independent UI Automation.".to_string());
    }
    validate_control_generation(state, expected_generation)?;
    {
        let mut observations = state
            .agent_observations
            .lock()
            .map_err(|_| "The Agent desktop observation registry is unavailable.".to_string())?;
        let snapshot = observations.get(task_id).ok_or_else(|| {
            "No fresh Agent observation is available. Request computer.observe first.".to_string()
        })?;
        validate_observed_agent_invoke(
            snapshot,
            expected_generation,
            observation_id,
            observation_captured_at,
            &target,
        )?;
        observations.remove(task_id);
    }
    diagnostics.track_async("computer", "agent_uia_invoke", async {
        let enabled = state.enabled.clone();
        let stopped = state.stopped.clone();
        let shutting_down = state.shutting_down.clone();
        let generation = state.generation.clone();
        let dispatch_gate = state.dispatch_gate.clone();
        let result_target = target.clone();
        let result = tauri::async_runtime::spawn_blocking(move || {
            let _operation_guard = acquire_dispatch_guard(
                &dispatch_gate, &enabled, &stopped, &shutting_down, &generation, expected_generation,
            )?;
            invoke_ui_automation_control_impl(&result_target)?;
            ensure_active(&enabled, &stopped, &shutting_down, &generation, expected_generation)?;
            Ok::<(), String>(())
        }).await.map_err(|error| format!("Independent UI Automation worker failed: {error}"))??;
        let _ = result;
        Ok(serde_json::json!({
            "message": format!("Invoked {} using Windows UI Automation.", target.name),
            "controlType": target.control_type,
            "pointerMoved": false,
            "syntheticInputDispatched": false,
            "verification": "UI Automation pattern invoked; no mouse or keyboard input was injected."
        }))
    }).await
}

fn consume_agent_observation_for_click(
    state: &ComputerState,
    expected_generation: u64,
    task_id: &str,
    observation_id: &str,
    observation_captured_at: i64,
    target: &AgentClickTarget,
    x: i32,
    y: i32,
) -> Result<(), String> {
    let mut observations = state
        .agent_observations
        .lock()
        .map_err(|_| "The Agent desktop observation registry is unavailable.".to_string())?;
    let snapshot = observations.get(task_id).ok_or_else(|| {
        "The approved Agent observation is no longer available. Observe the desktop again."
            .to_string()
    })?;
    validate_observed_agent_click(
        snapshot,
        expected_generation,
        observation_id,
        observation_captured_at,
        target,
        x,
        y,
    )?;
    observations.remove(task_id);
    Ok(())
}

/// Captures a fresh screen image and UI tree for an explicitly approved Agent vision request.
/// The caller must send the image to the selected provider only after the approval gate.
pub(crate) async fn agent_capture_desktop_for_vision(
    state: &ComputerState,
    diagnostics: &DiagnosticsLogState,
    task_id: &str,
    expected_generation: u64,
) -> Result<DesktopObservation, String> {
    if task_id.trim().is_empty()
        || task_id.len() > 80
        || !task_id
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_'))
    {
        return Err("Invalid Agent task ID for desktop vision capture.".to_string());
    }
    validate_control_generation(state, expected_generation)?;
    diagnostics
        .track_async("computer", "agent_vision_capture", async {
            let enabled = state.enabled.clone();
            let stopped = state.stopped.clone();
            let shutting_down = state.shutting_down.clone();
            let generation = state.generation.clone();
            let dispatch_gate = state.dispatch_gate.clone();
            #[cfg(windows)]
            {
                let observation = tauri::async_runtime::spawn_blocking(move || {
                    let _operation_guard = acquire_dispatch_guard(
                        &dispatch_gate,
                        &enabled,
                        &stopped,
                        &shutting_down,
                        &generation,
                        expected_generation,
                    )?;
                    let screen = capture_screen_impl()?;
                    ensure_active(
                        &enabled,
                        &stopped,
                        &shutting_down,
                        &generation,
                        expected_generation,
                    )?;
                    let ui_tree = inspect_ui_tree_impl()?;
                    ensure_active(
                        &enabled,
                        &stopped,
                        &shutting_down,
                        &generation,
                        expected_generation,
                    )?;
                    ensure_capture_topology_current(&screen)?;
                    Ok::<DesktopObservation, String>(DesktopObservation {
                        captured_at: now_ms(),
                        screen,
                        ui_tree,
                    })
                })
                .await
                .map_err(|error| format!("Agent vision capture worker failed: {error}"))??;
                Ok(observation)
            }
            #[cfg(not(windows))]
            {
                let _ = (
                    enabled,
                    stopped,
                    shutting_down,
                    generation,
                    dispatch_gate,
                    expected_generation,
                );
                Err(
                    "Agent desktop vision capture is available only in the Windows desktop build."
                        .to_string(),
                )
            }
        })
        .await
}

/// Captures one paired Windows observation for the Agent, but deliberately
/// returns only bounded UI metadata. The screenshot data URL is never serialized
/// into the Agent tool result or its execution journal.
pub(crate) async fn agent_observe_desktop(
    app: &AppHandle,
    state: &ComputerState,
    diagnostics: &DiagnosticsLogState,
    task_id: &str,
    expected_generation: u64,
) -> Result<serde_json::Value, String> {
    if task_id.trim().is_empty()
        || task_id.len() > 80
        || !task_id
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_'))
    {
        return Err("Invalid Agent task ID for Computer Control.".to_string());
    }
    validate_control_generation(state, expected_generation)?;
    // A failed refresh must not leave a previous task observation usable.
    state
        .agent_observations
        .lock()
        .map_err(|_| "The Agent desktop observation registry is unavailable.".to_string())?
        .remove(task_id);

    diagnostics
        .track_async("computer", "agent_observe", async {
            let enabled = state.enabled.clone();
            let stopped = state.stopped.clone();
            let shutting_down = state.shutting_down.clone();
            let generation = state.generation.clone();
            let dispatch_gate = state.dispatch_gate.clone();
            let agent_observations = Arc::clone(&state.agent_observations);
            let task_id = task_id.to_string();
            let app_handle = app.clone();
            #[cfg(windows)]
            {
                let observation = tauri::async_runtime::spawn_blocking(move || {
                    let _operation_guard = acquire_dispatch_guard(
                        &dispatch_gate,
                        &enabled,
                        &stopped,
                        &shutting_down,
                        &generation,
                        expected_generation,
                    )?;
                    let screen = capture_screen_impl()?;
                    ensure_active(
                        &enabled,
                        &stopped,
                        &shutting_down,
                        &generation,
                        expected_generation,
                    )?;
                    let ui_tree = inspect_ui_tree_impl()?;
                    ensure_active(
                        &enabled,
                        &stopped,
                        &shutting_down,
                        &generation,
                        expected_generation,
                    )?;
                    ensure_capture_topology_current(&screen)?;
                    let _ = app_handle.emit("xyloraq-agent-screen-preview", serde_json::json!({
                        "taskId": task_id.clone(),
                        "dataUrl": screen.data_url.clone(),
                        "capturedAt": screen.captured_at,
                        "width": screen.width,
                        "height": screen.height,
                        "originX": screen.origin_x,
                        "originY": screen.origin_y,
                        "privacyNotice": "Captured locally after approval for Agent observation; screenshot pixels were not sent to the AI provider."
                    }));

                    let desktop = (
                        screen.origin_x,
                        screen.origin_y,
                        i32::try_from(screen.width).unwrap_or(i32::MAX),
                        i32::try_from(screen.height).unwrap_or(i32::MAX),
                    );
                    let mut visible_items = Vec::new();
                    let mut observed_controls = Vec::new();
                    for item in ui_tree.items.iter()
                        .filter(|item| agent_observation_item_is_exposable(item, &screen))
                        .take(MAX_AGENT_OBSERVED_CONTROLS)
                    {
                        let name = item.name.chars().take(160).collect::<String>();
                        let control_type = item.automation_control_type.chars().take(120).collect::<String>();
                        let localized_control_type = item.control_type.chars().take(120).collect::<String>();
                        let bounds = [item.left, item.top, item.right, item.bottom];
                        let click_point = if item.enabled && !name.trim().is_empty()
                            && agent_click_role_is_allowlisted(&control_type)
                        {
                            clipped_click_center(bounds, desktop)
                        } else {
                            None
                        };
                        if let Some((click_x, click_y)) = click_point {
                            let target = AgentClickTarget {
                                name: name.clone(),
                                control_type: control_type.clone(),
                                left: item.left,
                                top: item.top,
                                right: item.right,
                                bottom: item.bottom,
                            };
                            observed_controls.push(AgentObservedControl {
                                target,
                                click_x,
                                click_y,
                            });
                        }
                        let value_target = if item.enabled
                            && !name.trim().is_empty()
                            && control_type.eq_ignore_ascii_case("edit")
                            && item.right > item.left
                            && item.bottom > item.top
                        {
                            let target = AgentClickTarget {
                                name: name.clone(),
                                control_type: control_type.clone(),
                                left: item.left,
                                top: item.top,
                                right: item.right,
                                bottom: item.bottom,
                            };
                            observed_controls.push(AgentObservedControl {
                                target: target.clone(),
                                click_x: 0,
                                click_y: 0,
                            });
                            Some(serde_json::json!({
                                "name": target.name,
                                "controlType": target.control_type,
                                "left": target.left,
                                "top": target.top,
                                "right": target.right,
                                "bottom": target.bottom
                            }))
                        } else {
                            None
                        };
                        let invoke_target = click_point.map(|_| serde_json::json!({
                            "name": name.clone(),
                            "controlType": control_type.clone(),
                            "left": item.left,
                            "top": item.top,
                            "right": item.right,
                            "bottom": item.bottom
                        }));
                        visible_items.push(serde_json::json!({
                            "depth": item.depth,
                            "name": name,
                            "controlType": control_type,
                            "localizedControlType": localized_control_type,
                            "bounds": {
                                "left": item.left,
                                "top": item.top,
                                "right": item.right,
                                "bottom": item.bottom
                            },
                            "enabled": item.enabled,
                            "invokeTarget": invoke_target,
                            "valueTarget": value_target
                        }));
                    }

                    let captured_at = ui_tree.captured_at;
                    let observation_id = Uuid::new_v4().to_string();
                    let snapshot = AgentObservationSnapshot {
                        observation_id: observation_id.clone(),
                        captured_at,
                        generation: expected_generation,
                        controls: observed_controls,
                    };
                    {
                        let mut observations = agent_observations.lock()
                            .map_err(|_| "The Agent desktop observation registry is unavailable.".to_string())?;
                        if !observations.contains_key(&task_id) && observations.len() >= MAX_AGENT_OBSERVATIONS {
                            if let Some(oldest_task) = observations.iter()
                                .min_by_key(|(_, snapshot)| snapshot.captured_at)
                                .map(|(id, _)| id.clone())
                            {
                                observations.remove(&oldest_task);
                            }
                        }
                        observations.insert(task_id.clone(), snapshot);
                    }
                    Ok::<serde_json::Value, String>(serde_json::json!({
                        "observationId": observation_id,
                        "capturedAt": captured_at,
                        "desktop": {
                            "width": screen.width,
                            "height": screen.height,
                            "originX": screen.origin_x,
                            "originY": screen.origin_y,
                            "monitors": screen.monitors.iter().map(|monitor| serde_json::json!({
                                "name": monitor.name,
                                "left": monitor.left,
                                "top": monitor.top,
                                "width": monitor.width,
                                "height": monitor.height,
                                "primary": monitor.primary
                            })).collect::<Vec<_>>()
                        },
                        "itemCount": ui_tree.item_count,
                        "visibleItems": visible_items,
                        "truncated": ui_tree.truncated || ui_tree.items.iter().filter(|item| {
                            !item.offscreen && !item.password && !item.value_hidden
                        }).count() > MAX_AGENT_OBSERVED_CONTROLS,
                        "sensitiveValuesIncluded": false,
                        "screenshotIncluded": false,
                        "transferNotice": "Visible UI labels, bounds and supported pointer-free UI Automation targets are included. No mouse coordinates or synthetic input instructions are returned. Password/hidden-value controls and screenshot pixels are excluded. This metadata is part of the Agent result and may be sent to the selected model on a later Agent turn."
                    }))
                })
                .await
                .map_err(|error| format!("Agent desktop observation worker failed: {error}"))??;
                Ok(observation)
            }
            #[cfg(not(windows))]
            {
                let _ = (
                    enabled,
                    stopped,
                    shutting_down,
                    generation,
                    dispatch_gate,
                    agent_observations,
                    task_id,
                    app_handle,
                    expected_generation,
                );
                Err("Agent Computer Control is available only in the Windows desktop build.".to_string())
            }
        })
        .await
}

/// Executes only one approved click on a control from the task's latest Agent
/// observation. The observation is consumed once, then UI Automation verifies
/// the exact control again inside the native dispatch gate.
pub(crate) async fn agent_click(
    state: &ComputerState,
    diagnostics: &DiagnosticsLogState,
    expected_generation: u64,
    task_id: &str,
    observation_id: &str,
    observation_captured_at: i64,
    x: i32,
    y: i32,
    button: &str,
    target: AgentClickTarget,
) -> Result<serde_json::Value, String> {
    diagnostics
        .track_async("computer", "agent_approved_click", async {
            ensure_isolated_input_ready(state)?;
            validate_agent_click(
                state,
                expected_generation,
                task_id,
                observation_id,
                observation_captured_at,
                x,
                y,
                button,
                &target,
            )?;
            consume_agent_observation_for_click(
                state,
                expected_generation,
                task_id,
                observation_id,
                observation_captured_at,
                &target,
                x,
                y,
            )?;
            let action = ComputerAction {
                kind: "click".to_string(),
                x: Some(x),
                y: Some(y),
                button: Some(button.to_string()),
                text: None,
                key: None,
                delta: None,
            };
            let enabled = state.enabled.clone();
            let stopped = state.stopped.clone();
            let shutting_down = state.shutting_down.clone();
            let generation = state.generation.clone();
            let dispatch_gate = state.dispatch_gate.clone();
            #[cfg(windows)]
            {
                let runtime = get_mouse_runtime(state)?;
                let deadline = Instant::now() + Duration::from_secs(10);
                let result = tauri::async_runtime::spawn_blocking(move || {
                    runtime.execute(move || {
                        if Instant::now() > deadline {
                            return Err("The approved Agent click expired while waiting in MouseRuntime. Observe the desktop again and review a fresh approval.".to_string());
                        }
                        ensure_active(
                            &enabled,
                            &stopped,
                            &shutting_down,
                            &generation,
                            expected_generation,
                        )?;
                        execute_action_impl(
                            action,
                            &enabled,
                            &stopped,
                            &shutting_down,
                            &generation,
                            expected_generation,
                            &dispatch_gate,
                            Some(&target),
                        )
                    })
                })
                .await
                .map_err(|error| format!("Agent click worker failed: {error}"))??;
                serde_json::to_value(result)
                    .map_err(|error| format!("Could not encode the Agent click result: {error}"))
            }
            #[cfg(not(windows))]
            {
                let _ = (
                    enabled,
                    stopped,
                    shutting_down,
                    generation,
                    dispatch_gate,
                    expected_generation,
                    action,
                    target,
                );
                Err("Agent Computer Control is available only in the Windows desktop build.".to_string())
            }
        })
        .await
}
#[tauri::command]
pub fn computer_prepare_action(
    state: State<'_, ComputerState>,
    diagnostics: State<'_, DiagnosticsLogState>,
    action: ComputerAction,
    expected_generation: u64,
) -> Result<PreparedComputerAction, String> {
    diagnostics.track_sync("computer", "action_prepare", || {
        // Reject stale UI requests before performing even the native preflight.
        validate_control_generation(&state, expected_generation)?;
        action_summary(&action)?;
        #[cfg(windows)]
        validate_action_coordinates(&action)?;
        #[cfg(not(windows))]
        return Err("Computer control is supported only in the Windows desktop build.".to_string());

        let action_id = Uuid::new_v4().to_string();
        store_pending_action(
            &state,
            action_id,
            action,
            Instant::now() + PREPARED_ACTION_TTL,
            expected_generation,
        )
    })
}

#[tauri::command]
pub async fn computer_approve_action(
    state: State<'_, ComputerState>,
    diagnostics: State<'_, DiagnosticsLogState>,
    action_id: String,
) -> Result<ComputerActionResult, String> {
    diagnostics
        .track_async("computer", "approved_input", async {
            ensure_isolated_input_ready(&state)?;
            ensure_enabled(&state)?;
            if action_id.is_empty() || action_id.len() > 64 {
                return Err("Invalid prepared action ID.".to_string());
            }
            let (prepared, expected_generation) = {
                let mut pending = state
                    .pending
                    .lock()
                    .map_err(|_| "Computer action registry is unavailable.".to_string())?;
                ensure_enabled(&state)?;
                let expected_generation = state.generation.load(Ordering::SeqCst);
                let action = take_pending_action(&mut pending, &action_id, expected_generation)?;
                (action, expected_generation)
            };
            #[cfg(windows)]
            {
                let enabled = state.enabled.clone();
                let stopped = state.stopped.clone();
                let shutting_down = state.shutting_down.clone();
                let generation = state.generation.clone();
                let dispatch_gate = state.dispatch_gate.clone();
                let runtime = get_mouse_runtime(&state)?;
                // A queued approval must not execute much later just because the
                // single-consumer runtime was busy with earlier native input.
                let runtime_deadline = Instant::now() + Duration::from_secs(10);
                tauri::async_runtime::spawn_blocking(move || {
                    runtime.execute(move || {
                        if Instant::now() > runtime_deadline {
                            return Err("The approved action expired while waiting in the mouse runtime queue. Prepare and approve it again.".to_string());
                        }
                        ensure_active(
                            &enabled,
                            &stopped,
                            &shutting_down,
                            &generation,
                            expected_generation,
                        )?;
                        execute_action_impl(
                            prepared,
                            &enabled,
                            &stopped,
                            &shutting_down,
                            &generation,
                            expected_generation,
                            &dispatch_gate,
                            None,
                        )
                    })
                })
                .await
                .map_err(|error| format!("Mouse runtime submission worker failed: {error}"))??
            }
            #[cfg(not(windows))]
            {
                let _ = (prepared, expected_generation);
                Err("Computer control is supported only in the Windows desktop build.".to_string())
            }
        })
        .await
}

#[cfg(windows)]
fn validate_action_coordinates(action: &ComputerAction) -> Result<(), String> {
    if matches!(action.kind.as_str(), "click" | "scroll") {
        let x = action.x.ok_or("An X coordinate is required.")?;
        let y = action.y.ok_or("A Y coordinate is required.")?;
        let (left, top, width, height) = virtual_screen_bounds()?;
        let right = left.saturating_add(width);
        let bottom = top.saturating_add(height);
        if x < left || y < top || x >= right || y >= bottom {
            return Err(format!("Coordinates must be inside the virtual desktop ({left}, {top}) to ({right}, {bottom})."));
        }
    }
    Ok(())
}

#[cfg(windows)]
pub fn desktop_bounds_contain(rect: [i32; 4]) -> bool {
    let Ok((left, top, width, height)) = virtual_screen_bounds() else {
        return false;
    };
    let right = left.saturating_add(width);
    let bottom = top.saturating_add(height);
    rect[0] >= left
        && rect[1] >= top
        && rect[2] <= right
        && rect[3] <= bottom
        && rect[2] > rect[0]
        && rect[3] > rect[1]
}

#[cfg(not(windows))]
pub fn desktop_bounds_contain(_rect: [i32; 4]) -> bool {
    false
}

#[cfg(windows)]
struct InputDesktopGuard(windows_sys::Win32::System::StationsAndDesktops::HDESK);

#[cfg(windows)]
impl Drop for InputDesktopGuard {
    fn drop(&mut self) {
        use windows_sys::Win32::System::StationsAndDesktops::CloseDesktop;
        // SAFETY: OpenInputDesktop returned this uniquely-owned handle and this
        // guard closes it exactly once after the input desktop name was read.
        unsafe { CloseDesktop(self.0) };
    }
}

#[cfg(windows)]
fn read_windows_user_object_name(
    handle: windows_sys::Win32::System::StationsAndDesktops::HDESK,
) -> Result<String, String> {
    use windows_sys::Win32::System::StationsAndDesktops::{GetUserObjectInformationW, UOI_NAME};

    let mut name = [0u16; 128];
    let mut required = 0u32;
    // SAFETY: name is a writable fixed-size UTF-16 buffer and its byte
    // capacity is passed exactly to GetUserObjectInformationW.
    let read = unsafe {
        GetUserObjectInformationW(
            handle,
            UOI_NAME,
            name.as_mut_ptr().cast(),
            (name.len() * std::mem::size_of::<u16>()) as u32,
            &mut required,
        )
    };
    if read == 0 || required == 0 || required as usize > name.len() * 2 {
        return Err("Computer Control could not read a Windows desktop name. Capture and input are blocked.".to_string());
    }
    let end = name
        .iter()
        .position(|unit| *unit == 0)
        .unwrap_or(name.len());
    Ok(String::from_utf16_lossy(&name[..end]))
}

#[cfg(windows)]
fn ensure_desktop_receives_user_input(
    desktop: windows_sys::Win32::System::StationsAndDesktops::HDESK,
) -> Result<(), String> {
    use std::mem::size_of;
    use windows_sys::Win32::System::StationsAndDesktops::{GetUserObjectInformationW, UOI_IO};

    let mut receives_input = 0i32;
    let mut required = 0u32;
    // SAFETY: receives_input is a writable BOOL-sized output buffer and
    // required receives the number of bytes written by GetUserObjectInformationW.
    let read = unsafe {
        GetUserObjectInformationW(
            desktop,
            UOI_IO,
            (&mut receives_input as *mut i32).cast(),
            size_of::<i32>() as u32,
            &mut required,
        )
    };
    if read == 0 || required < size_of::<i32>() as u32 {
        return Err(
            "Computer Control could not verify whether the desktop currently receives user input."
                .to_string(),
        );
    }
    if receives_input == 0 {
        return Err("Computer Control is attached to a desktop that is not currently receiving user input. Capture and input are blocked.".to_string());
    }
    Ok(())
}

#[cfg(windows)]
fn ensure_interactive_input_desktop() -> Result<(), String> {
    use std::mem::{size_of, zeroed};
    use windows_sys::Win32::System::StationsAndDesktops::{
        GetProcessWindowStation, GetThreadDesktop, GetUserObjectInformationW, OpenInputDesktop,
        DESKTOP_READOBJECTS, UOI_FLAGS, USEROBJECTFLAGS,
    };
    use windows_sys::Win32::System::Threading::GetCurrentThreadId;

    // A visible process window station is required for an interactive user
    // desktop. GetProcessWindowStation returns a borrowed process-owned handle.
    let station = unsafe { GetProcessWindowStation() };
    if station.is_null() {
        return Err("Computer Control cannot identify the process window station. Capture and input are blocked.".to_string());
    }
    // SAFETY: USEROBJECTFLAGS is an output structure and cb size is its exact
    // size; the station handle is borrowed from GetProcessWindowStation.
    let mut station_flags: USEROBJECTFLAGS = unsafe { zeroed() };
    let mut station_bytes = 0u32;
    let station_read = unsafe {
        GetUserObjectInformationW(
            station,
            UOI_FLAGS,
            (&mut station_flags as *mut USEROBJECTFLAGS).cast(),
            size_of::<USEROBJECTFLAGS>() as u32,
            &mut station_bytes,
        )
    };
    if station_read == 0
        || station_bytes < size_of::<USEROBJECTFLAGS>() as u32
        || !window_station_is_interactive(station_flags.dwFlags)
    {
        return Err("Computer Control is not attached to a visible interactive Windows window station. Capture and input are blocked.".to_string());
    }

    // GetThreadDesktop returns a borrowed handle; Windows says this handle does
    // not need CloseDesktop. Confirm the native worker thread is on Default too.
    let thread_id = unsafe { GetCurrentThreadId() };
    let thread_desktop = unsafe { GetThreadDesktop(thread_id) };
    if thread_desktop.is_null() {
        return Err("Computer Control cannot identify the native worker thread desktop. Capture and input are blocked.".to_string());
    }
    let thread_desktop_name = read_windows_user_object_name(thread_desktop)?;
    if !is_default_input_desktop_name(&thread_desktop_name) {
        return Err(format!(
            "Computer Control worker thread is attached to the '{}' desktop, not Default. Capture and input are blocked.",
            thread_desktop_name
        ));
    }
    ensure_desktop_receives_user_input(thread_desktop)?;

    // Open the active input desktop read-only. No cross-account hooks are
    // enabled, and the unique handle is closed by InputDesktopGuard.
    // SAFETY: the returned handle is owned by InputDesktopGuard and closed on
    // every return path, including failed name checks.
    let desktop = unsafe { OpenInputDesktop(0, 0, DESKTOP_READOBJECTS) };
    if desktop.is_null() {
        return Err("Computer Control cannot verify the active input desktop. Capture and input are blocked until the normal interactive desktop is available.".to_string());
    }
    let _desktop_guard = InputDesktopGuard(desktop);
    let desktop_name = read_windows_user_object_name(desktop)?;
    if !is_default_input_desktop_name(&desktop_name) {
        return Err(format!(
            "Computer Control is isolated from the '{}' input desktop. UAC, lock-screen and other non-default desktops cannot be captured or controlled.",
            desktop_name
        ));
    }
    ensure_desktop_receives_user_input(desktop)?;
    Ok(())
}

#[cfg(windows)]
fn virtual_screen_bounds() -> Result<(i32, i32, i32, i32), String> {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetSystemMetrics, SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN, SM_XVIRTUALSCREEN,
        SM_YVIRTUALSCREEN,
    };
    let x = unsafe { GetSystemMetrics(SM_XVIRTUALSCREEN) };
    let y = unsafe { GetSystemMetrics(SM_YVIRTUALSCREEN) };
    let width = unsafe { GetSystemMetrics(SM_CXVIRTUALSCREEN) };
    let height = unsafe { GetSystemMetrics(SM_CYVIRTUALSCREEN) };
    if width <= 0 || height <= 0 {
        return Err("Windows did not report a usable virtual desktop.".to_string());
    }
    Ok((x, y, width, height))
}

#[cfg(windows)]
fn encode_bmp_capture_as_png(
    bytes: &[u8],
    expected_width: u32,
    expected_height: u32,
) -> Result<Vec<u8>, String> {
    if bytes.len() < 54 || &bytes[0..2] != b"BM" {
        return Err("Windows returned an invalid BMP desktop capture.".to_string());
    }
    let read_u16 = |offset: usize| -> Result<u16, String> {
        let slice = bytes
            .get(offset..offset + 2)
            .ok_or_else(|| "Truncated BMP header.".to_string())?;
        Ok(u16::from_le_bytes([slice[0], slice[1]]))
    };
    let read_u32 = |offset: usize| -> Result<u32, String> {
        let slice = bytes
            .get(offset..offset + 4)
            .ok_or_else(|| "Truncated BMP header.".to_string())?;
        Ok(u32::from_le_bytes([slice[0], slice[1], slice[2], slice[3]]))
    };
    let declared_file_size = read_u32(2)? as usize;
    let pixel_offset = read_u32(10)? as usize;
    let dib_size = read_u32(14)?;
    let dib_end = 14_usize
        .checked_add(dib_size as usize)
        .ok_or_else(|| "BMP header size overflow.".to_string())?;
    let width = i32::from_le_bytes(read_u32(18)?.to_le_bytes());
    let signed_height = i32::from_le_bytes(read_u32(22)?.to_le_bytes());
    let planes = read_u16(26)?;
    let bits_per_pixel = read_u16(28)?;
    let compression = read_u32(30)?;
    if dib_size < 40
        || dib_end > bytes.len()
        || pixel_offset < dib_end
        || pixel_offset > bytes.len()
        || width <= 0
        || signed_height == 0
        || planes != 1
        || !matches!(bits_per_pixel, 24 | 32)
        || compression != 0
        || width as u32 != expected_width
        || signed_height.unsigned_abs() != expected_height
    {
        return Err(
            "The Windows BMP capture uses an unsupported or inconsistent pixel layout.".to_string(),
        );
    }
    let bytes_per_pixel = usize::from(bits_per_pixel / 8);
    let row_bytes = (expected_width as usize)
        .checked_mul(bytes_per_pixel)
        .ok_or_else(|| "Desktop capture row size overflow.".to_string())?;
    let row_stride = row_bytes
        .checked_add(3)
        .map(|value| value & !3)
        .ok_or_else(|| "Desktop capture stride overflow.".to_string())?;
    let pixel_bytes = row_stride
        .checked_mul(expected_height as usize)
        .ok_or_else(|| "Desktop capture pixel size overflow.".to_string())?;
    let pixel_end = pixel_offset
        .checked_add(pixel_bytes)
        .filter(|end| *end <= bytes.len())
        .ok_or_else(|| "The Windows BMP capture pixel data is truncated.".to_string())?;
    // Some capture libraries leave the BMP file-size field at zero. When it is
    // populated, require it to cover the complete pixel array and stay in-bounds.
    if declared_file_size != 0
        && (declared_file_size < pixel_end || declared_file_size > bytes.len())
    {
        return Err("The Windows BMP capture declares an inconsistent file size.".to_string());
    }
    // Keep provider payloads bounded: vision gets a 1920px-long-edge preview.
    let scale = (expected_width.max(expected_height) as f64 / 1920.0).max(1.0);
    let output_width = ((expected_width as f64 / scale).round() as u32).max(1);
    let output_height = ((expected_height as f64 / scale).round() as u32).max(1);
    let output_len = (output_width as usize)
        .checked_mul(output_height as usize)
        .and_then(|pixels| pixels.checked_mul(3))
        .filter(|length| *length <= 12 * 1024 * 1024)
        .ok_or_else(|| {
            "The resized desktop capture exceeds the PNG conversion memory limit.".to_string()
        })?;
    let mut rgb = vec![0_u8; output_len];
    let top_down = signed_height < 0;
    for y in 0..output_height as usize {
        let source_y = ((y as u64 * expected_height as u64) / output_height as u64) as usize;
        let source_y = if top_down {
            source_y
        } else {
            expected_height as usize - 1 - source_y
        };
        let source_start = pixel_offset + source_y * row_stride;
        let target_start = y * output_width as usize * 3;
        for x in 0..output_width as usize {
            let source_x = ((x as u64 * expected_width as u64) / output_width as u64) as usize;
            let source = source_start + source_x * bytes_per_pixel;
            let target = target_start + x * 3;
            rgb[target] = bytes[source + 2];
            rgb[target + 1] = bytes[source + 1];
            rgb[target + 2] = bytes[source];
        }
    }
    let mut png_bytes = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut png_bytes, output_width, output_height);
        encoder.set_color(png::ColorType::Rgb);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder
            .write_header()
            .map_err(|error| format!("Could not encode desktop PNG header: {error}"))?;
        writer
            .write_image_data(&rgb)
            .map_err(|error| format!("Could not encode desktop PNG pixels: {error}"))?;
    }
    Ok(png_bytes)
}

#[cfg(windows)]
#[derive(Debug, Clone, Copy)]
struct RawDisplayMonitor {
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
    primary: bool,
}

#[cfg(windows)]
fn enumerate_display_monitors(
    virtual_bounds: (i32, i32, i32, i32),
) -> Result<Vec<DisplayMonitor>, String> {
    use std::mem::{size_of, zeroed};
    use std::ptr::{null, null_mut};
    use windows_sys::core::BOOL;
    use windows_sys::Win32::Foundation::{LPARAM, RECT};
    use windows_sys::Win32::Graphics::Gdi::{
        EnumDisplayMonitors, GetMonitorInfoW, HDC, HMONITOR, MONITORINFO,
    };

    const MONITORINFOF_PRIMARY_FLAG: u32 = 0x0000_0001;

    unsafe extern "system" fn collect_monitor(
        monitor: HMONITOR,
        _dc: HDC,
        _clip: *mut RECT,
        data: LPARAM,
    ) -> BOOL {
        // SAFETY: data points to the vector owned by enumerate_display_monitors.
        // EnumDisplayMonitors invokes this callback synchronously before returning.
        let output = unsafe { &mut *(data as *mut Vec<RawDisplayMonitor>) };
        // SAFETY: MONITORINFO is a plain Win32 output structure and cbSize is set
        // to its exact size before GetMonitorInfoW writes into it.
        let mut info: MONITORINFO = unsafe { zeroed() };
        info.cbSize = size_of::<MONITORINFO>() as u32;
        // SAFETY: the monitor handle is supplied by EnumDisplayMonitors and the
        // output pointer refers to the initialized local structure above.
        if unsafe { GetMonitorInfoW(monitor, &mut info) } != 0 {
            let rect = info.rcMonitor;
            if rect.right > rect.left && rect.bottom > rect.top {
                output.push(RawDisplayMonitor {
                    left: rect.left,
                    top: rect.top,
                    right: rect.right,
                    bottom: rect.bottom,
                    primary: info.dwFlags & MONITORINFOF_PRIMARY_FLAG != 0,
                });
            }
        }
        1
    }

    let mut raw = Vec::<RawDisplayMonitor>::new();
    // SAFETY: null HDC and clip rectangle request the visible virtual screen;
    // raw remains alive and exclusively borrowed for the synchronous callback.
    let enumerated = unsafe {
        EnumDisplayMonitors(
            null_mut(),
            null(),
            Some(collect_monitor),
            &mut raw as *mut Vec<RawDisplayMonitor> as LPARAM,
        )
    };
    if enumerated == 0 {
        return Err("Windows could not enumerate the connected display monitors.".to_string());
    }

    let (virtual_left, virtual_top, virtual_width, virtual_height) = virtual_bounds;
    let virtual_right = virtual_left.saturating_add(virtual_width);
    let virtual_bottom = virtual_top.saturating_add(virtual_height);
    raw.retain(|monitor| {
        monitor.left >= virtual_left
            && monitor.top >= virtual_top
            && monitor.right <= virtual_right
            && monitor.bottom <= virtual_bottom
    });
    raw.sort_by_key(|monitor| (!monitor.primary, monitor.top, monitor.left));
    // EnumDisplayMonitors may surface duplicate mirror-driver rectangles; keep
    // one stable entry per physical virtual-desktop rectangle.
    raw.dedup_by_key(|monitor| (monitor.left, monitor.top, monitor.right, monitor.bottom));
    if raw.is_empty() {
        return Err("Windows returned no usable monitors inside the virtual desktop.".to_string());
    }

    Ok(raw
        .into_iter()
        .enumerate()
        .map(|(index, monitor)| {
            let width = monitor.right.saturating_sub(monitor.left) as u32;
            let height = monitor.bottom.saturating_sub(monitor.top) as u32;
            DisplayMonitor {
                id: format!("{}:{}:{}:{}", monitor.left, monitor.top, width, height),
                name: format!("Display {}", index + 1),
                left: monitor.left,
                top: monitor.top,
                width,
                height,
                primary: monitor.primary,
            }
        })
        .collect())
}

#[cfg(windows)]
fn ensure_capture_topology_current(capture: &ScreenCapture) -> Result<(), String> {
    ensure_interactive_input_desktop()?;
    let width = i32::try_from(capture.width).map_err(|_| {
        "The captured virtual desktop width is outside the supported coordinate range.".to_string()
    })?;
    let height = i32::try_from(capture.height).map_err(|_| {
        "The captured virtual desktop height is outside the supported coordinate range.".to_string()
    })?;
    let expected_bounds = (capture.origin_x, capture.origin_y, width, height);
    let current_bounds = virtual_screen_bounds()?;
    if current_bounds != expected_bounds {
        return Err("The virtual desktop geometry changed while UI Automation was being inspected. Observe the desktop again.".to_string());
    }
    let current_monitors = enumerate_display_monitors(current_bounds)?;
    if current_monitors != capture.monitors {
        return Err("The monitor layout changed while UI Automation was being inspected. Observe the desktop again.".to_string());
    }
    Ok(())
}

#[cfg(windows)]
fn capture_screen_impl() -> Result<ScreenCapture, String> {
    use uiautomation::screenshots::Screenshot;
    ensure_interactive_input_desktop()?;
    // Record the monitor topology before capture. If Windows changes display
    // geometry while the image is being taken, reject the snapshot instead of
    // attaching monitor coordinates that may not describe its pixels.
    let initial_bounds = virtual_screen_bounds()?;
    let monitors = enumerate_display_monitors(initial_bounds)?;
    let (_, _, virtual_width, virtual_height) = initial_bounds;
    let virtual_pixels = (virtual_width as u64).saturating_mul(virtual_height as u64);
    if virtual_pixels > MAX_SCREEN_PIXELS {
        return Err(
            "The virtual desktop exceeds the configured 10-million-pixel capture limit."
                .to_string(),
        );
    }
    let screenshot = Screenshot::capture_desktop()
        .map_err(|error| format!("Could not capture the desktop: {error}"))?;
    ensure_interactive_input_desktop()?;
    let width = screenshot.width();
    let height = screenshot.height();
    let pixels = (width as u64).saturating_mul(height as u64);
    if width == 0 || height == 0 || pixels > MAX_SCREEN_PIXELS {
        return Err("The desktop capture exceeded the configured image size limit.".to_string());
    }
    if width != virtual_width as u32 || height != virtual_height as u32 {
        return Err(format!(
            "Windows returned a {width}×{height} capture for a {virtual_width}×{virtual_height} virtual desktop. The viewer cannot safely align UI Automation coordinates with this image."
        ));
    }
    let final_bounds = virtual_screen_bounds()?;
    let final_monitors = enumerate_display_monitors(final_bounds)?;
    if final_bounds != initial_bounds || final_monitors != monitors {
        return Err("Display geometry changed while the desktop was captured. Observe the desktop again after the monitor layout settles.".to_string());
    }
    let bmp_bytes = screenshot.to_bmp_bytes();
    if bmp_bytes.len() > 40 * 1024 * 1024 {
        return Err(
            "The desktop capture is too large to convert safely (40 MiB BMP limit).".to_string(),
        );
    }
    let bytes = encode_bmp_capture_as_png(&bmp_bytes, width, height)?;
    ensure_interactive_input_desktop()?;
    let final_bounds = virtual_screen_bounds()?;
    let final_monitors = enumerate_display_monitors(final_bounds)?;
    if final_bounds != initial_bounds || final_monitors != monitors {
        return Err("Display geometry changed while the desktop image was being encoded. Capture again after the monitor layout settles.".to_string());
    }
    let (origin_x, origin_y, _, _) = initial_bounds;
    Ok(ScreenCapture {
        data_url: format!("data:image/png;base64,{}", STANDARD.encode(bytes)),
        width,
        height,
        origin_x,
        origin_y,
        captured_at: now_ms(),
        format: "png",
        monitors,
    })
}

#[cfg(windows)]
fn inspect_ui_tree_impl() -> Result<UiTreeSnapshot, String> {
    use uiautomation::UIAutomation;
    ensure_interactive_input_desktop()?;
    let automation = UIAutomation::new()
        .map_err(|error| format!("Could not initialize Windows UI Automation: {error}"))?;
    let root = automation
        .get_root_element()
        .map_err(|error| format!("Could not inspect the desktop: {error}"))?;
    let walker = automation
        .get_control_view_walker()
        .map_err(|error| format!("Could not create the UI tree walker: {error}"))?;
    let mut items = Vec::new();
    collect_ui_items(&walker, &root, 0, &mut items)?;
    ensure_interactive_input_desktop()?;
    let truncated = items.len() >= MAX_TREE_ITEMS;
    Ok(UiTreeSnapshot {
        captured_at: now_ms(),
        item_count: items.len(),
        truncated,
        items,
    })
}

#[cfg(windows)]
fn collect_ui_items(
    walker: &uiautomation::UITreeWalker,
    element: &uiautomation::UIElement,
    depth: usize,
    items: &mut Vec<UiElementSummary>,
) -> Result<(), String> {
    if depth > MAX_TREE_DEPTH || items.len() >= MAX_TREE_ITEMS {
        return Ok(());
    }
    let password_state = element.is_password();
    let password = password_state.as_ref().map(|value| *value).unwrap_or(false);
    let password_unknown = password_state.is_err();
    let rectangle = element.get_bounding_rectangle().ok();
    let (left, top, right, bottom) = rectangle
        .map(|r| (r.get_left(), r.get_top(), r.get_right(), r.get_bottom()))
        .unwrap_or((0, 0, 0, 0));
    let control_type = element
        .get_localized_control_type()
        .unwrap_or_else(|_| "Unknown".to_string());
    let automation_control_type = element
        .get_control_type()
        .map(|value| format!("{value:?}"))
        .unwrap_or_else(|_| "Unknown".to_string());
    let class_name: String = element
        .get_classname()
        .unwrap_or_default()
        .chars()
        .take(100)
        .collect();
    let value_hidden =
        password || password_unknown || should_hide_ui_value(&control_type, &class_name);
    items.push(UiElementSummary {
        depth,
        name: if value_hidden {
            if password {
                "[password field — value hidden]".to_string()
            } else if password_unknown {
                "[value hidden — password status unavailable]".to_string()
            } else {
                "[input value hidden]".to_string()
            }
        } else {
            element
                .get_name()
                .unwrap_or_default()
                .chars()
                .take(180)
                .collect()
        },
        control_type,
        automation_control_type,
        class_name,
        automation_id: element
            .get_automation_id()
            .unwrap_or_default()
            .chars()
            .take(100)
            .collect(),
        left,
        top,
        right,
        bottom,
        enabled: element.is_enabled().unwrap_or(false),
        // Fail closed: an unavailable visibility state must never make an AI click proposal eligible.
        offscreen: element.is_offscreen().unwrap_or(true),
        password,
        value_hidden,
    });
    if depth == MAX_TREE_DEPTH || items.len() >= MAX_TREE_ITEMS {
        return Ok(());
    }
    for child in walker.get_children(element).unwrap_or_default() {
        collect_ui_items(walker, &child, depth + 1, items)?;
        if items.len() >= MAX_TREE_ITEMS {
            break;
        }
    }
    Ok(())
}

#[cfg(windows)]
struct OwnedWindowsHandle(windows_sys::Win32::Foundation::HANDLE);

#[cfg(windows)]
impl Drop for OwnedWindowsHandle {
    fn drop(&mut self) {
        use windows_sys::Win32::Foundation::CloseHandle;
        // SAFETY: this wrapper is only constructed from a successful API call
        // that transfers ownership of a unique process or token handle.
        unsafe { CloseHandle(self.0) };
    }
}

#[cfg(windows)]
fn token_integrity_level(process: windows_sys::Win32::Foundation::HANDLE) -> Result<u32, String> {
    use windows_sys::Win32::Security::{
        GetSidSubAuthority, GetSidSubAuthorityCount, GetTokenInformation, IsValidSid,
        TokenIntegrityLevel, TOKEN_MANDATORY_LABEL, TOKEN_QUERY,
    };
    use windows_sys::Win32::System::Threading::OpenProcessToken;

    let mut token = std::ptr::null_mut();
    // SAFETY: process is either the current-process pseudo handle or an owned
    // process handle opened with query access. token is a valid output pointer.
    if unsafe { OpenProcessToken(process, TOKEN_QUERY, &mut token) } == 0 || token.is_null() {
        return Err("Windows denied access to the target process token; input is blocked because its integrity level cannot be verified.".to_string());
    }
    let _token_guard = OwnedWindowsHandle(token);

    let mut required = 0u32;
    // SAFETY: the null buffer and zero length are the documented size-query
    // form for GetTokenInformation; required is a writable output parameter.
    unsafe {
        GetTokenInformation(
            token,
            TokenIntegrityLevel,
            std::ptr::null_mut(),
            0,
            &mut required,
        )
    };
    let minimum = std::mem::size_of::<TOKEN_MANDATORY_LABEL>() as u32;
    if required < minimum || required > 16 * 1024 {
        return Err(
            "Windows returned an invalid token-integrity buffer size; input is blocked."
                .to_string(),
        );
    }

    // Use u64 storage so the raw TOKEN_MANDATORY_LABEL view is correctly
    // aligned on both 32-bit and 64-bit Windows targets.
    let word_count =
        (required as usize + std::mem::size_of::<u64>() - 1) / std::mem::size_of::<u64>();
    let mut buffer = vec![0u64; word_count];
    let buffer_bytes = (buffer.len() * std::mem::size_of::<u64>()) as u32;
    let mut returned = 0u32;
    // SAFETY: the buffer is aligned, writable and at least the required byte
    // count; GetTokenInformation writes the structure and returned byte count.
    if unsafe {
        GetTokenInformation(
            token,
            TokenIntegrityLevel,
            buffer.as_mut_ptr().cast(),
            buffer_bytes,
            &mut returned,
        )
    } == 0
        || returned < minimum
        || returned > buffer_bytes
    {
        return Err(
            "Windows could not retrieve the target token integrity level; input is blocked."
                .to_string(),
        );
    }

    // SAFETY: successful GetTokenInformation initialized a buffer large enough
    // for TOKEN_MANDATORY_LABEL; the allocation above guarantees alignment.
    let label = unsafe { &*buffer.as_ptr().cast::<TOKEN_MANDATORY_LABEL>() };
    let sid = label.Label.Sid;
    if sid.is_null() || unsafe { IsValidSid(sid) } == 0 {
        return Err("Windows returned an invalid integrity SID; input is blocked.".to_string());
    }
    // SAFETY: IsValidSid accepted the SID returned inside the token buffer.
    let count_ptr = unsafe { GetSidSubAuthorityCount(sid) };
    if count_ptr.is_null() {
        return Err(
            "Windows could not read the token integrity SID; input is blocked.".to_string(),
        );
    }
    // SAFETY: count_ptr refers to the sub-authority count of the validated SID.
    let count = unsafe { *count_ptr };
    if count == 0 || count > 15 {
        return Err(
            "Windows returned an invalid integrity SID structure; input is blocked.".to_string(),
        );
    }
    // SAFETY: the validated SID contains count sub-authorities, so count - 1
    // is a valid final index for GetSidSubAuthority.
    let rid_ptr = unsafe { GetSidSubAuthority(sid, u32::from(count - 1)) };
    if rid_ptr.is_null() {
        return Err(
            "Windows could not read the token integrity RID; input is blocked.".to_string(),
        );
    }
    // SAFETY: rid_ptr is the final u32 sub-authority of the validated SID.
    Ok(unsafe { *rid_ptr })
}

#[cfg(windows)]
fn ensure_target_integrity_not_higher(target_process_id: u32) -> Result<(), String> {
    use windows_sys::Win32::System::Threading::{
        GetCurrentProcess, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION,
    };

    if target_process_id == 0 {
        return Err("Windows did not identify the target process; input is blocked.".to_string());
    }
    // SAFETY: GetCurrentProcess returns a pseudo handle owned by the OS; it is
    // borrowed by token_integrity_level and is not wrapped or closed.
    let current_integrity = token_integrity_level(unsafe { GetCurrentProcess() })?;
    // SAFETY: requesting query-only access cannot mutate the target process.
    let target = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, target_process_id) };
    if target.is_null() {
        return Err("Windows would not open the target process for a read-only integrity check; input is blocked.".to_string());
    }
    let _target_guard = OwnedWindowsHandle(target);
    let target_integrity = token_integrity_level(target)?;
    if !input_integrity_level_allows(current_integrity, target_integrity) {
        return Err("Input to a higher-integrity Windows process is blocked. Keep Xyloraq at the same or higher integrity level; Computer Control will not request elevation or bypass UAC.".to_string());
    }
    Ok(())
}

#[cfg(windows)]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct VerifiedWindowTarget {
    window: isize,
    process_id: u32,
}

#[cfg(windows)]
fn ensure_external_foreground_window() -> Result<VerifiedWindowTarget, String> {
    use windows_sys::Win32::{
        System::Threading::GetCurrentProcessId,
        UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId},
    };

    let foreground = unsafe { GetForegroundWindow() };
    if foreground.is_null() {
        return Err(
            "No active foreground window was available; no keyboard input was sent.".to_string(),
        );
    }
    let mut foreground_process_id = 0u32;
    unsafe { GetWindowThreadProcessId(foreground, &mut foreground_process_id) };
    let current_process_id = unsafe { GetCurrentProcessId() };
    if foreground_process_id == 0 || foreground_process_id == current_process_id {
        return Err("No input was sent: focus is still on Xyloraq or Windows could not identify the target process. Switch to the target application during the short handoff period, then prepare and approve again.".to_string());
    }
    ensure_target_integrity_not_higher(foreground_process_id)?;
    Ok(VerifiedWindowTarget {
        window: foreground as isize,
        process_id: foreground_process_id,
    })
}

#[cfg(windows)]
fn ensure_same_foreground_window(expected: VerifiedWindowTarget) -> Result<(), String> {
    use windows_sys::Win32::{
        System::Threading::GetCurrentProcessId,
        UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId},
    };
    let current = unsafe { GetForegroundWindow() };
    if current.is_null() || current as isize != expected.window {
        return Err("The target window changed during input dispatch. Remaining input was stopped; inspect the target before retrying.".to_string());
    }
    let mut process_id = 0u32;
    unsafe { GetWindowThreadProcessId(current, &mut process_id) };
    if !foreground_process_matches(expected.process_id, process_id)
        || process_id == unsafe { GetCurrentProcessId() }
    {
        return Err("The foreground window no longer belongs to the approved target process. No further input was sent.".to_string());
    }
    // Re-read the foreground process token for each focus check, including
    // every text batch, so a stale pre-handoff integrity result is not reused.
    ensure_target_integrity_not_higher(process_id)
}

#[cfg(windows)]
fn ensure_external_target_at(x: i32, y: i32) -> Result<VerifiedWindowTarget, String> {
    use windows_sys::Win32::{
        Foundation::POINT,
        System::Threading::GetCurrentProcessId,
        UI::WindowsAndMessaging::{GetWindowThreadProcessId, WindowFromPoint},
    };
    let target = unsafe { WindowFromPoint(POINT { x, y }) };
    if target.is_null() {
        return Err(
            "No target window exists at these coordinates; no pointer input was sent.".to_string(),
        );
    }
    let mut target_process_id = 0u32;
    unsafe { GetWindowThreadProcessId(target, &mut target_process_id) };
    let current_process_id = unsafe { GetCurrentProcessId() };
    if target_process_id == 0 || target_process_id == current_process_id {
        return Err("Pointer input inside Xyloraq or an unidentified process is blocked. Choose a point in the external target application.".to_string());
    }
    ensure_target_integrity_not_higher(target_process_id)?;
    Ok(VerifiedWindowTarget {
        window: target as isize,
        process_id: target_process_id,
    })
}

#[cfg(windows)]
fn ensure_same_external_target_at(
    x: i32,
    y: i32,
    expected_target: VerifiedWindowTarget,
) -> Result<(), String> {
    let current_target = ensure_external_target_at(x, y)?;
    if !window_target_identity_matches(
        expected_target.window,
        expected_target.process_id,
        current_target.window,
        current_target.process_id,
    ) {
        return Err(
            "The window under the pointer changed after approval. No pointer input was sent."
                .to_string(),
        );
    }
    Ok(())
}

#[cfg(windows)]
fn ensure_scroll_target_matches_foreground(
    x: i32,
    y: i32,
    expected_foreground: VerifiedWindowTarget,
    expected_pointer_target: Option<VerifiedWindowTarget>,
) -> Result<VerifiedWindowTarget, String> {
    use windows_sys::Win32::{
        Foundation::POINT,
        System::Threading::GetCurrentProcessId,
        UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId, WindowFromPoint},
    };
    let foreground = unsafe { GetForegroundWindow() };
    if foreground.is_null() || foreground as isize != expected_foreground.window {
        return Err(
            "The active target window changed before scrolling. No wheel input was sent."
                .to_string(),
        );
    }
    let target = unsafe { WindowFromPoint(POINT { x, y }) };
    if target.is_null() {
        return Err("No target window exists at the scroll coordinates.".to_string());
    }
    let mut foreground_process_id = 0u32;
    let mut target_process_id = 0u32;
    unsafe { GetWindowThreadProcessId(foreground, &mut foreground_process_id) };
    unsafe { GetWindowThreadProcessId(target, &mut target_process_id) };
    let current_process_id = unsafe { GetCurrentProcessId() };
    if foreground_process_id == current_process_id
        || !foreground_process_matches(expected_foreground.process_id, foreground_process_id)
        || !foreground_process_matches(expected_foreground.process_id, target_process_id)
    {
        return Err("Scroll was blocked because the pointer target is not in the active external application.".to_string());
    }
    ensure_target_integrity_not_higher(foreground_process_id)?;
    let current_target = VerifiedWindowTarget {
        window: target as isize,
        process_id: target_process_id,
    };
    if let Some(expected) = expected_pointer_target {
        if !window_target_identity_matches(
            expected.window,
            expected.process_id,
            current_target.window,
            current_target.process_id,
        ) {
            return Err("The window under the scroll pointer changed after approval. No wheel input was sent.".to_string());
        }
    }
    Ok(current_target)
}

fn is_default_input_desktop_name(name: &str) -> bool {
    name.eq_ignore_ascii_case("Default")
}

fn window_station_is_interactive(flags: u32) -> bool {
    flags & 0x0001 != 0
}

fn input_integrity_level_allows(current_integrity: u32, target_integrity: u32) -> bool {
    target_integrity <= current_integrity
}

fn foreground_process_matches(expected_process_id: u32, actual_process_id: u32) -> bool {
    expected_process_id != 0 && expected_process_id == actual_process_id
}

fn window_target_identity_matches(
    expected_window: isize,
    expected_process_id: u32,
    actual_window: isize,
    actual_process_id: u32,
) -> bool {
    expected_window != 0
        && foreground_process_matches(expected_process_id, actual_process_id)
        && expected_window == actual_window
}

fn reject_password_focus(is_password: bool) -> Result<(), String> {
    if is_password {
        Err("Input into a password field is blocked by Computer Control.".to_string())
    } else {
        Ok(())
    }
}

#[cfg(windows)]
fn ensure_focused_control_is_not_password(
    automation: &uiautomation::UIAutomation,
) -> Result<(), String> {
    let focus = automation
        .get_focused_element()
        .map_err(|error| format!("Could not verify the focused control before input: {error}"))?;
    let is_password = focus.is_password().map_err(|error| {
        format!("Could not determine whether the focused control is a password field: {error}")
    })?;
    reject_password_focus(is_password)
}

#[cfg(windows)]
fn execute_action_impl(
    action: ComputerAction,
    enabled: &AtomicBool,
    stopped: &AtomicBool,
    shutting_down: &AtomicBool,
    generation: &AtomicU64,
    expected_generation: u64,
    dispatch_gate: &RwLock<()>,
    agent_click_target: Option<&AgentClickTarget>,
) -> Result<ComputerActionResult, String> {
    if agent_click_target.is_some() && action.kind != "click" {
        return Err("An Agent UI target can only authorize a single click.".to_string());
    }
    use uiautomation::{
        inputs::{Keyboard, Mouse, MouseButton},
        types::Point,
    };
    ensure_interactive_input_desktop()?;
    match action.kind.as_str() {
        "click" => {
            let x = action.x.ok_or("Missing X coordinate.")?;
            let y = action.y.ok_or("Missing Y coordinate.")?;
            let (left, top, width, height) = virtual_screen_bounds()?;
            if x < left
                || y < top
                || x >= left.saturating_add(width)
                || y >= top.saturating_add(height)
            {
                return Err(
                    "The desktop layout changed after approval. Prepare the click again."
                        .to_string(),
                );
            }
            let _dispatch_guard = acquire_dispatch_guard(
                dispatch_gate,
                enabled,
                stopped,
                shutting_down,
                generation,
                expected_generation,
            )?;
            if let Some(target) = agent_click_target {
                let current_tree = inspect_ui_tree_impl()?;
                ensure_active(
                    enabled,
                    stopped,
                    shutting_down,
                    generation,
                    expected_generation,
                )?;
                let (desktop_x, desktop_y, desktop_width, desktop_height) =
                    virtual_screen_bounds()?;
                let desktop = (desktop_x, desktop_y, desktop_width, desktop_height);
                let still_matches = current_tree
                    .items
                    .iter()
                    .any(|item| agent_target_matches_current_item(item, target, x, y, desktop));
                if !still_matches {
                    return Err("The observed UI control changed or is no longer enabled and visible. Observe the desktop again before requesting another click.".to_string());
                }
                ensure_interactive_input_desktop()?;
            }
            let pointer_target = ensure_external_target_at(x, y)?;
            ensure_active(
                enabled,
                stopped,
                shutting_down,
                generation,
                expected_generation,
            )?;
            ensure_interactive_input_desktop()?;
            Mouse::set_cursor_pos(&Point::new(x, y))
                .map_err(|error| format!("Could not move the pointer: {error}"))?;
            ensure_same_external_target_at(x, y, pointer_target)?;
            ensure_active(
                enabled,
                stopped,
                shutting_down,
                generation,
                expected_generation,
            )?;
            ensure_interactive_input_desktop()?;
            ensure_same_external_target_at(x, y, pointer_target)?;
            let mouse = Mouse::new().interval(1);
            let button = action.button.as_deref().unwrap_or("left");
            mouse
                .click_button(if button == "right" {
                    MouseButton::RIGHT
                } else {
                    MouseButton::LEFT
                })
                .map_err(|error| format!("Mouse click was not completed: {error}"))?;
        }
        "typeText" => {
            std::thread::sleep(INPUT_FOCUS_HANDOFF);
            let target_window = ensure_external_foreground_window()?;
            let automation = uiautomation::UIAutomation::new()
                .map_err(|error| format!("Could not initialize Windows UI Automation: {error}"))?;
            ensure_focused_control_is_not_password(&automation)?;
            let text = action.text.as_deref().ok_or("Missing text.")?;
            let characters = text.chars().collect::<Vec<_>>();
            let keyboard = Keyboard::new().interval(1);
            // Keep each native input batch short so Stop can prevent the next
            // batch. Windows cannot retract characters already submitted.
            for chunk in characters.chunks(32) {
                let _dispatch_guard = acquire_dispatch_guard(
                    dispatch_gate,
                    enabled,
                    stopped,
                    shutting_down,
                    generation,
                    expected_generation,
                )?;
                ensure_same_foreground_window(target_window)?;
                // Focus can move to a password field while the same application
                // remains foreground. Re-check immediately before every batch.
                ensure_focused_control_is_not_password(&automation)?;
                // UI Automation is a separate OS call; re-check the target
                // window after it so a focus switch during the password query
                // cannot redirect this batch to another application.
                ensure_same_foreground_window(target_window)?;
                ensure_active(
                    enabled,
                    stopped,
                    shutting_down,
                    generation,
                    expected_generation,
                )?;
                ensure_interactive_input_desktop()?;
                ensure_same_foreground_window(target_window)?;
                let chunk = chunk.iter().collect::<String>();
                keyboard
                    .send_text(&chunk)
                    .map_err(|error| format!("Text input may be partially dispatched: {error}"))?;
            }
        }
        "pressKey" => {
            std::thread::sleep(INPUT_FOCUS_HANDOFF);
            let target_window = ensure_external_foreground_window()?;
            let automation = uiautomation::UIAutomation::new()
                .map_err(|error| format!("Could not initialize Windows UI Automation: {error}"))?;
            ensure_focused_control_is_not_password(&automation)?;
            let key = action
                .key
                .as_deref()
                .ok_or("Missing key.")?
                .to_ascii_uppercase();
            if !allowed_key(&key) {
                return Err("This key is not in the safe key allowlist.".to_string());
            }
            let token = match key.as_str() {
                "PAGE_UP" => "PGUP",
                "PAGE_DOWN" => "PGDN",
                other => other,
            };
            let _dispatch_guard = acquire_dispatch_guard(
                dispatch_gate,
                enabled,
                stopped,
                shutting_down,
                generation,
                expected_generation,
            )?;
            ensure_same_foreground_window(target_window)?;
            ensure_focused_control_is_not_password(&automation)?;
            ensure_same_foreground_window(target_window)?;
            ensure_active(
                enabled,
                stopped,
                shutting_down,
                generation,
                expected_generation,
            )?;
            ensure_interactive_input_desktop()?;
            ensure_same_foreground_window(target_window)?;
            Keyboard::new()
                .interval(0)
                .send_keys(&format!("{{{token}}}"))
                .map_err(|error| format!("Key input could not be dispatched: {error}"))?;
        }
        "scroll" => {
            use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
                SendInput, INPUT, INPUT_0, INPUT_MOUSE, MOUSEEVENTF_WHEEL, MOUSEINPUT,
            };
            let x = action.x.ok_or("Missing X coordinate.")?;
            let y = action.y.ok_or("Missing Y coordinate.")?;
            let delta = action.delta.ok_or("Missing scroll delta.")?;
            let (left, top, width, height) = virtual_screen_bounds()?;
            if x < left
                || y < top
                || x >= left.saturating_add(width)
                || y >= top.saturating_add(height)
            {
                return Err(
                    "The desktop layout changed after approval. Prepare the scroll again."
                        .to_string(),
                );
            }
            // WM_MOUSEWHEEL is delivered to the focus window, not simply the
            // window beneath the pointer. Require the pointer target and active
            // external application to belong to the same process.
            std::thread::sleep(INPUT_FOCUS_HANDOFF);
            let target_window = ensure_external_foreground_window()?;
            let _dispatch_guard = acquire_dispatch_guard(
                dispatch_gate,
                enabled,
                stopped,
                shutting_down,
                generation,
                expected_generation,
            )?;
            ensure_same_foreground_window(target_window)?;
            let pointer_target =
                ensure_scroll_target_matches_foreground(x, y, target_window, None)?;
            ensure_active(
                enabled,
                stopped,
                shutting_down,
                generation,
                expected_generation,
            )?;
            ensure_interactive_input_desktop()?;
            Mouse::set_cursor_pos(&Point::new(x, y))
                .map_err(|error| format!("Could not move the pointer: {error}"))?;
            ensure_same_foreground_window(target_window)?;
            ensure_scroll_target_matches_foreground(x, y, target_window, Some(pointer_target))?;
            ensure_active(
                enabled,
                stopped,
                shutting_down,
                generation,
                expected_generation,
            )?;
            ensure_interactive_input_desktop()?;
            ensure_same_foreground_window(target_window)?;
            ensure_scroll_target_matches_foreground(x, y, target_window, Some(pointer_target))?;
            let input = INPUT {
                r#type: INPUT_MOUSE,
                Anonymous: INPUT_0 {
                    mi: MOUSEINPUT {
                        dx: 0,
                        dy: 0,
                        mouseData: delta as u32,
                        dwFlags: MOUSEEVENTF_WHEEL,
                        time: 0,
                        dwExtraInfo: 0,
                    },
                },
            };
            let sent = unsafe { SendInput(1, &input, std::mem::size_of::<INPUT>() as i32) };
            if sent != 1 {
                return Err(format!("Windows did not confirm the scroll input (SendInput returned {sent}). Check the target before retrying."));
            }
        }
        _ => return Err("Unsupported computer action.".to_string()),
    }
    std::thread::sleep(Duration::from_millis(120));
    let cursor = Mouse::get_cursor_pos().ok();
    let (cursor_x, cursor_y, verification) = match cursor {
        Some(point) => (
            point.get_x(),
            point.get_y(),
            "Input dispatch completed and pointer position was read back. Application-level success is not inferred.".to_string(),
        ),
        None => (
            -1,
            -1,
            "Input was dispatched, but pointer readback failed. Check the target application before retrying.".to_string(),
        ),
    };
    Ok(ComputerActionResult {
        message:
            "Input was dispatched to Windows. Check the target application to confirm its result."
                .to_string(),
        dispatched: true,
        verification,
        cursor_x,
        cursor_y,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn independent_uia_invoke_requires_the_exact_fresh_unique_observed_control() {
        let target = AgentClickTarget {
            name: "Save".to_string(),
            control_type: "Button".to_string(),
            left: -100,
            top: 20,
            right: -40,
            bottom: 60,
        };
        let snapshot = AgentObservationSnapshot {
            observation_id: "01234567-89ab-cdef-0123-456789abcdef".to_string(),
            captured_at: now_ms(),
            generation: 7,
            controls: vec![AgentObservedControl {
                target: target.clone(),
                click_x: -70,
                click_y: 40,
            }],
        };
        assert!(validate_observed_agent_invoke(
            &snapshot,
            7,
            &snapshot.observation_id,
            snapshot.captured_at,
            &target
        )
        .is_ok());
        assert!(validate_observed_agent_invoke(
            &snapshot,
            8,
            &snapshot.observation_id,
            snapshot.captured_at,
            &target
        )
        .is_err());
        let duplicate = AgentObservationSnapshot {
            controls: vec![snapshot.controls[0].clone(), snapshot.controls[0].clone()],
            ..snapshot.clone()
        };
        assert!(validate_observed_agent_invoke(
            &duplicate,
            7,
            &duplicate.observation_id,
            duplicate.captured_at,
            &target
        )
        .is_err());
    }

    #[test]
    fn independent_uia_value_entry_requires_a_fresh_unique_edit_target() {
        let target = AgentClickTarget {
            name: "Search".to_string(),
            control_type: "Edit".to_string(),
            left: 10,
            top: 20,
            right: 210,
            bottom: 52,
        };
        let snapshot = AgentObservationSnapshot {
            observation_id: "01234567-89ab-cdef-0123-456789abcdef".to_string(),
            captured_at: now_ms(),
            generation: 4,
            controls: vec![AgentObservedControl {
                target: target.clone(),
                click_x: 0,
                click_y: 0,
            }],
        };
        assert!(validate_observed_agent_value(
            &snapshot,
            4,
            &snapshot.observation_id,
            snapshot.captured_at,
            &target
        )
        .is_ok());
        let mut unsupported = target.clone();
        unsupported.control_type = "Button".to_string();
        assert!(validate_observed_agent_value(
            &snapshot,
            4,
            &snapshot.observation_id,
            snapshot.captured_at,
            &unsupported
        )
        .is_err());
        let duplicate = AgentObservationSnapshot {
            controls: vec![snapshot.controls[0].clone(), snapshot.controls[0].clone()],
            ..snapshot.clone()
        };
        assert!(validate_observed_agent_value(
            &duplicate,
            4,
            &duplicate.observation_id,
            duplicate.captured_at,
            &target
        )
        .is_err());
    }

    #[test]
    fn agent_click_center_matches_floor_rounding_for_negative_virtual_coordinates() {
        assert_eq!(
            clipped_click_center([-150, 0, -90, 20], (-100, 0, 100, 80)),
            Some((-96, 9))
        );
        assert_eq!(
            clipped_click_center([-95, 5, -85, 15], (-100, 0, 100, 80)),
            Some((-91, 9))
        );
        assert_eq!(
            clipped_click_center([200, 5, 220, 15], (-100, 0, 100, 80)),
            None
        );
    }

    #[test]
    fn agent_click_target_allows_only_named_interactive_controls() {
        assert!(agent_click_role_is_allowlisted("Button"));
        assert!(agent_click_role_is_allowlisted("CheckBox"));
        assert!(agent_click_role_is_allowlisted("RadioButton"));
        assert!(agent_click_role_is_allowlisted("MenuItem"));
        assert!(agent_click_role_is_allowlisted("TabItem"));
        assert!(agent_click_role_is_allowlisted("Check Box"));
        assert!(agent_click_role_is_allowlisted("Hyperlink"));
        assert!(!agent_click_role_is_allowlisted("Text"));
        assert!(!agent_click_role_is_allowlisted("Edit"));
        assert!(!agent_click_role_is_allowlisted("Window"));
    }

    #[test]
    fn agent_click_must_match_the_current_task_observation_and_center() {
        let target = AgentClickTarget {
            name: "Save".to_string(),
            control_type: "Button".to_string(),
            left: -150,
            top: 0,
            right: -90,
            bottom: 20,
        };
        let captured_at = now_ms();
        let snapshot = AgentObservationSnapshot {
            observation_id: "01234567-89ab-cdef-0123-456789abcdef".to_string(),
            captured_at,
            generation: 7,
            controls: vec![AgentObservedControl {
                target: target.clone(),
                click_x: -96,
                click_y: 9,
            }],
        };

        assert!(validate_observed_agent_click(
            &snapshot,
            7,
            "01234567-89ab-cdef-0123-456789abcdef",
            captured_at,
            &target,
            -96,
            9,
        )
        .is_ok());
        assert!(validate_observed_agent_click(
            &snapshot,
            8,
            "01234567-89ab-cdef-0123-456789abcdef",
            captured_at,
            &target,
            -96,
            9,
        )
        .is_err());
        assert!(validate_observed_agent_click(
            &snapshot,
            7,
            "11234567-89ab-cdef-0123-456789abcdef",
            captured_at,
            &target,
            -96,
            9,
        )
        .is_err());
        assert!(validate_observed_agent_click(
            &snapshot,
            7,
            "01234567-89ab-cdef-0123-456789abcdef",
            captured_at,
            &target,
            -95,
            9,
        )
        .is_err());
        let expired = AgentObservationSnapshot {
            captured_at: captured_at - AGENT_OBSERVATION_TTL.as_millis() as i64 - 1,
            ..snapshot
        };
        assert!(validate_observed_agent_click(
            &expired,
            7,
            "01234567-89ab-cdef-0123-456789abcdef",
            expired.captured_at,
            &target,
            -96,
            9,
        )
        .is_err());
    }

    #[test]
    fn current_ui_automation_must_still_match_the_approved_control() {
        let target = AgentClickTarget {
            name: "Save".to_string(),
            control_type: "Button".to_string(),
            left: -150,
            top: 0,
            right: -90,
            bottom: 20,
        };
        let item = UiElementSummary {
            depth: 1,
            name: "Save".to_string(),
            control_type: "Button".to_string(),
            automation_control_type: "Button".to_string(),
            class_name: "Button".to_string(),
            automation_id: "save".to_string(),
            left: -150,
            top: 0,
            right: -90,
            bottom: 20,
            enabled: true,
            offscreen: false,
            password: false,
            value_hidden: false,
        };
        let desktop = (-100, 0, 100, 80);
        assert!(agent_target_matches_current_item(
            &item, &target, -96, 9, desktop
        ));
        assert!(!agent_target_matches_current_item(
            &item, &target, -95, 9, desktop
        ));

        let mut disabled = item.clone();
        disabled.enabled = false;
        assert!(!agent_target_matches_current_item(
            &disabled, &target, -96, 9, desktop
        ));

        let mut password = item.clone();
        password.password = true;
        assert!(!agent_target_matches_current_item(
            &password, &target, -96, 9, desktop
        ));

        let mut moved = item;
        moved.left += 1;
        assert!(!agent_target_matches_current_item(
            &moved, &target, -96, 9, desktop
        ));
    }

    #[test]
    fn agent_click_accepts_only_one_left_or_right_click() {
        assert!(agent_click_button_is_supported("left"));
        assert!(agent_click_button_is_supported("right"));
        assert!(!agent_click_button_is_supported("middle"));
        assert!(!agent_click_button_is_supported("double"));
        assert!(!agent_click_button_is_supported("CTRL+CLICK"));
    }

    #[test]
    fn agent_observation_excludes_sensitive_offscreen_and_outside_bounds() {
        let screen = ScreenCapture {
            data_url: "data:image/png;base64,not-used".to_string(),
            width: 100,
            height: 80,
            origin_x: -100,
            origin_y: 0,
            captured_at: 0,
            format: "png",
            monitors: Vec::new(),
        };
        let item = |left, top, right, bottom| UiElementSummary {
            depth: 0,
            name: "Save".to_string(),
            control_type: "Button".to_string(),
            automation_control_type: "Button".to_string(),
            class_name: String::new(),
            automation_id: String::new(),
            left,
            top,
            right,
            bottom,
            enabled: true,
            offscreen: false,
            password: false,
            value_hidden: false,
        };
        assert!(agent_observation_item_is_exposable(
            &item(-90, 10, -40, 35),
            &screen
        ));
        assert!(!agent_observation_item_is_exposable(
            &item(1, 10, 20, 35),
            &screen
        ));
        let mut password = item(-90, 10, -40, 35);
        password.password = true;
        assert!(!agent_observation_item_is_exposable(&password, &screen));
        let mut hidden = item(-90, 10, -40, 35);
        hidden.value_hidden = true;
        assert!(!agent_observation_item_is_exposable(&hidden, &screen));
        let mut offscreen = item(-90, 10, -40, 35);
        offscreen.offscreen = true;
        assert!(!agent_observation_item_is_exposable(&offscreen, &screen));
    }

    #[test]
    fn agent_capability_is_available_only_for_live_windows_control() {
        assert!(agent_control_state_is_active(true, true, false, false));
        assert!(!agent_control_state_is_active(false, true, false, false));
        assert!(!agent_control_state_is_active(true, false, false, false));
        assert!(!agent_control_state_is_active(true, true, true, false));
        assert!(!agent_control_state_is_active(true, true, false, true));
    }

    #[test]
    fn key_allowlist_rejects_chords_and_system_keys() {
        assert!(allowed_key("ENTER"));
        assert!(allowed_key("F11"));
        assert!(!allowed_key("F12")); // Reserved for the application emergency stop.
        assert!(!allowed_key("CTRL+ALT+DELETE"));
        assert!(!allowed_key("WIN"));
    }

    #[test]
    fn action_validation_rejects_oversized_text_and_wheel_values() {
        let too_long = ComputerAction {
            kind: "typeText".to_string(),
            x: None,
            y: None,
            button: None,
            text: Some("x".repeat(MAX_TEXT_BYTES + 1)),
            key: None,
            delta: None,
        };
        assert!(action_summary(&too_long).is_err());
        let bad_scroll = ComputerAction {
            kind: "scroll".to_string(),
            x: Some(1),
            y: Some(1),
            button: None,
            text: None,
            key: None,
            delta: Some(121),
        };
        assert!(action_summary(&bad_scroll).is_err());
    }

    #[test]
    fn approval_is_consumed_once_and_cannot_be_replayed() {
        let action = ComputerAction {
            kind: "pressKey".to_string(),
            x: None,
            y: None,
            button: None,
            text: None,
            key: Some("ENTER".to_string()),
            delta: None,
        };
        let mut pending = HashMap::new();
        pending.insert(
            "one-time".to_string(),
            PendingAction {
                action: action.clone(),
                expires_at: Instant::now() + PREPARED_ACTION_TTL,
                generation: 0,
            },
        );

        assert!(take_pending_action(&mut pending, "one-time", 0).is_ok());
        assert!(take_pending_action(&mut pending, "one-time", 0).is_err());
        assert!(pending.is_empty());
    }

    #[test]
    fn expired_approval_is_removed_and_rejected() {
        let action = ComputerAction {
            kind: "pressKey".to_string(),
            x: None,
            y: None,
            button: None,
            text: None,
            key: Some("ENTER".to_string()),
            delta: None,
        };
        let mut pending = HashMap::new();
        pending.insert(
            "expired".to_string(),
            PendingAction {
                action,
                expires_at: Instant::now() - Duration::from_secs(1),
                generation: 0,
            },
        );

        assert!(take_pending_action(&mut pending, "expired", 0).is_err());
        assert!(pending.is_empty());
    }

    #[test]
    fn approval_from_an_old_generation_is_consumed_and_rejected() {
        let action = ComputerAction {
            kind: "pressKey".to_string(),
            x: None,
            y: None,
            button: None,
            text: None,
            key: Some("ENTER".to_string()),
            delta: None,
        };
        let mut pending = HashMap::new();
        pending.insert(
            "stale".to_string(),
            PendingAction {
                action,
                expires_at: Instant::now() + PREPARED_ACTION_TTL,
                generation: 4,
            },
        );

        assert!(take_pending_action(&mut pending, "stale", 5).is_err());
        assert!(
            pending.is_empty(),
            "stale one-time approval must be consumed"
        );
    }

    #[test]
    fn action_preview_preserves_the_entire_text_for_review() {
        let exact_text = "Line one\nLine two — 😀 ".repeat(100);
        let action = ComputerAction {
            kind: "typeText".to_string(),
            x: None,
            y: None,
            button: None,
            text: Some(exact_text.clone()),
            key: None,
            delta: None,
        };
        assert_eq!(
            action_preview(&action).as_deref(),
            Some(exact_text.as_str())
        );
        assert!(action_summary(&action).unwrap().contains("characters"));
    }

    #[test]
    fn action_validation_rejects_fields_from_other_action_types() {
        let action = ComputerAction {
            kind: "click".to_string(),
            x: Some(10),
            y: Some(20),
            button: Some("left".to_string()),
            text: Some("unexpected".to_string()),
            key: None,
            delta: None,
        };
        assert!(action_summary(&action).is_err());
    }

    #[test]
    fn password_focus_is_fail_closed() {
        assert!(reject_password_focus(false).is_ok());
        assert!(reject_password_focus(true).is_err());
    }

    #[test]
    fn non_default_input_desktops_are_never_accepted() {
        assert!(is_default_input_desktop_name("Default"));
        assert!(is_default_input_desktop_name("default"));
        assert!(!is_default_input_desktop_name("Winlogon"));
        assert!(!is_default_input_desktop_name("ScreenSaver"));
        assert!(!is_default_input_desktop_name(""));
    }

    #[test]
    fn hidden_window_stations_are_not_treated_as_interactive() {
        assert!(window_station_is_interactive(0x0001));
        assert!(window_station_is_interactive(0x0005));
        assert!(!window_station_is_interactive(0));
        assert!(!window_station_is_interactive(0x0002));
    }

    #[test]
    fn input_integrity_policy_never_targets_a_higher_integrity_process() {
        const LOW: u32 = 0x1000;
        const MEDIUM: u32 = 0x2000;
        const HIGH: u32 = 0x3000;
        const SYSTEM: u32 = 0x4000;
        assert!(input_integrity_level_allows(MEDIUM, LOW));
        assert!(input_integrity_level_allows(MEDIUM, MEDIUM));
        assert!(!input_integrity_level_allows(MEDIUM, HIGH));
        assert!(!input_integrity_level_allows(HIGH, SYSTEM));
    }

    #[test]
    fn foreground_handoff_requires_the_exact_nonzero_process_id() {
        assert!(foreground_process_matches(120, 120));
        assert!(!foreground_process_matches(120, 121));
        assert!(!foreground_process_matches(0, 0));
        assert!(!foreground_process_matches(120, 0));
    }

    #[test]
    fn old_stop_only_retires_the_runtime_while_control_is_inactive() {
        assert!(computer_control_is_inactive(false, false, false));
        assert!(computer_control_is_inactive(true, true, false));
        assert!(computer_control_is_inactive(true, false, true));
        assert!(!computer_control_is_inactive(true, false, false));
    }

    #[test]
    fn shutdown_for_exit_latches_before_nonblocking_cleanup() {
        let latch = AtomicBool::new(false);
        assert!(latch_application_shutdown(&latch));
        assert!(latch.load(Ordering::SeqCst));
        assert!(!latch_application_shutdown(&latch));
        assert!(latch.load(Ordering::SeqCst));
    }

    #[test]
    fn pointer_handoff_requires_the_exact_window_and_nonzero_process() {
        assert!(window_target_identity_matches(0x100, 120, 0x100, 120));
        assert!(!window_target_identity_matches(0x100, 120, 0x101, 120));
        assert!(!window_target_identity_matches(0x100, 120, 0x100, 121));
        assert!(!window_target_identity_matches(0, 120, 0, 120));
        assert!(!window_target_identity_matches(0x100, 0, 0x100, 0));
    }

    #[test]
    fn ui_names_are_hidden_for_value_bearing_controls() {
        assert!(should_hide_ui_value("Edit", "WindowsForms10.EDIT.app.0"));
        assert!(should_hide_ui_value("Combo Box", "ComboBox"));
        assert!(should_hide_ui_value(
            "Document",
            "Chrome_RenderWidgetHostHWND"
        ));
        assert!(!should_hide_ui_value("Button", "Button"));
        assert!(should_hide_ui_value("Text", "Static"));
        assert!(should_hide_ui_value("List Item", "ListViewItem"));
        assert!(should_hide_ui_value("Unknown", "CustomControl"));
    }

    #[test]
    fn old_action_generation_stays_invalid_after_control_is_reenabled() {
        let state = ComputerState::default();
        state.enabled.store(true, Ordering::SeqCst);
        let approved_generation = state.generation.load(Ordering::SeqCst);

        disable_and_clear(&state, true).unwrap();
        state.stopped.store(false, Ordering::SeqCst);
        state.enabled.store(true, Ordering::SeqCst);

        assert!(ensure_active(
            &state.enabled,
            &state.stopped,
            &state.shutting_down,
            &state.generation,
            approved_generation,
        )
        .is_err());
        assert!(ensure_active(
            &state.enabled,
            &state.stopped,
            &state.shutting_down,
            &state.generation,
            state.generation.load(Ordering::SeqCst),
        )
        .is_ok());
    }

    #[test]
    fn ordinary_disable_also_invalidates_in_flight_action_generation() {
        let state = ComputerState::default();
        state.enabled.store(true, Ordering::SeqCst);
        let approved_generation = state.generation.load(Ordering::SeqCst);
        disable_and_clear(&state, false).unwrap();
        state.enabled.store(true, Ordering::SeqCst);
        assert!(ensure_active(
            &state.enabled,
            &state.stopped,
            &state.shutting_down,
            &state.generation,
            approved_generation,
        )
        .is_err());
    }

    #[test]
    fn stale_enable_request_cannot_undo_a_later_emergency_stop() {
        let state = ComputerState::default();
        let initial_generation = state.generation.load(Ordering::SeqCst);

        set_enabled(&state, true, initial_generation).unwrap();
        let generation_after_enable = state.generation.load(Ordering::SeqCst);
        assert!(state.enabled.load(Ordering::SeqCst));

        disable_and_clear(&state, true).unwrap();
        let stopped_generation = state.generation.load(Ordering::SeqCst);
        assert!(stopped_generation > generation_after_enable);
        assert!(state.stopped.load(Ordering::SeqCst));
        assert!(!state.enabled.load(Ordering::SeqCst));

        assert!(set_enabled(&state, true, generation_after_enable).is_err());
        assert!(set_enabled(&state, false, generation_after_enable).is_err());
        assert!(state.stopped.load(Ordering::SeqCst));
        assert!(!state.enabled.load(Ordering::SeqCst));
    }

    #[test]
    fn status_generation_changes_on_enable_disable_and_emergency_stop() {
        let state = ComputerState::default();
        let first = state.generation.load(Ordering::SeqCst);
        set_enabled(&state, true, first).unwrap();
        let after_enable = state.generation.load(Ordering::SeqCst);
        assert!(after_enable > first);

        set_enabled(&state, false, after_enable).unwrap();
        let after_disable = state.generation.load(Ordering::SeqCst);
        assert!(after_disable > after_enable);

        disable_and_clear(&state, true).unwrap();
        let after_stop = state.generation.load(Ordering::SeqCst);
        assert!(after_stop > after_disable);
    }

    #[test]
    fn stop_waits_for_current_dispatch_and_blocks_later_batches() {
        use std::sync::mpsc;
        use std::thread;

        let state = Arc::new(ComputerState::default());
        state.enabled.store(true, Ordering::SeqCst);
        let approved_generation = state.generation.load(Ordering::SeqCst);
        let active_batch = state.dispatch_gate.read().unwrap();
        let (started_tx, started_rx) = mpsc::channel();
        let (done_tx, done_rx) = mpsc::channel();
        let worker_state = state.clone();

        let worker = thread::spawn(move || {
            started_tx.send(()).unwrap();
            let result = disable_and_clear(&worker_state, true);
            done_tx.send(result).unwrap();
        });

        started_rx.recv().unwrap();
        // Wait until Stop has invalidated state and is blocked on the active
        // operation guard. This avoids a scheduler race where the worker has
        // signalled start but has not reached the write-lock acquisition yet.
        let deadline = Instant::now() + Duration::from_secs(1);
        while !(state.generation.load(Ordering::SeqCst) > approved_generation
            && state.stopped.load(Ordering::SeqCst)
            && !state.enabled.load(Ordering::SeqCst))
            && Instant::now() < deadline
        {
            thread::yield_now();
        }
        assert!(state.generation.load(Ordering::SeqCst) > approved_generation);
        assert!(state.stopped.load(Ordering::SeqCst));
        assert!(!state.enabled.load(Ordering::SeqCst));
        // The active native-operation guard is still held, so Stop cannot
        // report completion while its protected operation remains in flight.
        assert!(done_rx.try_recv().is_err());
        drop(active_batch);
        done_rx
            .recv_timeout(Duration::from_secs(1))
            .unwrap()
            .unwrap();
        worker.join().unwrap();

        assert!(acquire_dispatch_guard(
            &state.dispatch_gate,
            &state.enabled,
            &state.stopped,
            &state.shutting_down,
            &state.generation,
            approved_generation,
        )
        .is_err());
    }

    #[test]
    fn stopped_state_rejects_new_native_observation_or_input_operations() {
        let state = ComputerState::default();
        state.enabled.store(true, Ordering::SeqCst);
        let generation = state.generation.load(Ordering::SeqCst);
        disable_and_clear(&state, true).unwrap();

        assert!(acquire_dispatch_guard(
            &state.dispatch_gate,
            &state.enabled,
            &state.stopped,
            &state.shutting_down,
            &state.generation,
            generation,
        )
        .is_err());
    }

    #[test]
    fn stale_prepare_request_is_rejected_after_stop_and_reenable() {
        let state = ComputerState::default();
        set_enabled(&state, true, 0).unwrap();
        let old_generation = state.generation.load(Ordering::SeqCst);
        disable_and_clear(&state, true).unwrap();
        let stopped_generation = state.generation.load(Ordering::SeqCst);
        set_enabled(&state, true, stopped_generation).unwrap();

        let action = ComputerAction {
            kind: "pressKey".to_string(),
            x: None,
            y: None,
            button: None,
            text: None,
            key: Some("ENTER".to_string()),
            delta: None,
        };
        let result = store_pending_action(
            &state,
            "late-prepare".to_string(),
            action,
            Instant::now() + PREPARED_ACTION_TTL,
            old_generation,
        );
        assert!(result.is_err());
        assert!(state.pending.lock().unwrap().is_empty());
    }

    #[test]
    fn prepare_insert_is_serialized_with_emergency_stop() {
        use std::sync::mpsc;
        use std::thread;

        let state = Arc::new(ComputerState::default());
        state.enabled.store(true, Ordering::SeqCst);
        let old_generation = state.generation.load(Ordering::SeqCst);
        let active_operation = state.dispatch_gate.read().unwrap();
        let stop_state = state.clone();
        let (stop_done_tx, stop_done_rx) = mpsc::channel();
        let stop_worker = thread::spawn(move || {
            let result = disable_and_clear(&stop_state, true);
            stop_done_tx.send(result).unwrap();
        });

        let deadline = Instant::now() + Duration::from_secs(1);
        while !(state.generation.load(Ordering::SeqCst) > old_generation
            && state.stopped.load(Ordering::SeqCst)
            && !state.enabled.load(Ordering::SeqCst))
            && Instant::now() < deadline
        {
            thread::yield_now();
        }
        assert!(state.generation.load(Ordering::SeqCst) > old_generation);
        assert!(state.stopped.load(Ordering::SeqCst));

        let prepare_state = state.clone();
        let (prepare_done_tx, prepare_done_rx) = mpsc::channel();
        let prepare_worker = thread::spawn(move || {
            let action = ComputerAction {
                kind: "pressKey".to_string(),
                x: None,
                y: None,
                button: None,
                text: None,
                key: Some("ENTER".to_string()),
                delta: None,
            };
            let result = store_pending_action(
                &prepare_state,
                "racing-prepare".to_string(),
                action,
                Instant::now() + PREPARED_ACTION_TTL,
                old_generation,
            );
            prepare_done_tx.send(result).unwrap();
        });

        drop(active_operation);
        stop_done_rx
            .recv_timeout(Duration::from_secs(1))
            .unwrap()
            .unwrap();
        stop_worker.join().unwrap();
        assert!(prepare_done_rx
            .recv_timeout(Duration::from_secs(1))
            .unwrap()
            .is_err());
        prepare_worker.join().unwrap();
        assert!(state.pending.lock().unwrap().is_empty());
    }

    #[test]
    fn stale_observation_generation_is_rejected_after_reenable() {
        let state = ComputerState::default();
        set_enabled(&state, true, 0).unwrap();
        let stale_generation = state.generation.load(Ordering::SeqCst);
        disable_and_clear(&state, true).unwrap();
        let stopped_generation = state.generation.load(Ordering::SeqCst);
        set_enabled(&state, true, stopped_generation).unwrap();
        assert!(validate_control_generation(&state, stale_generation).is_err());
    }

    #[test]
    fn emergency_stop_clears_pending_approvals_and_disables_control() {
        let state = ComputerState::default();
        state.enabled.store(true, Ordering::SeqCst);
        state.pending.lock().unwrap().insert(
            "test".to_string(),
            PendingAction {
                action: ComputerAction {
                    kind: "pressKey".to_string(),
                    x: None,
                    y: None,
                    button: None,
                    text: None,
                    key: Some("ENTER".to_string()),
                    delta: None,
                },
                expires_at: Instant::now() + PREPARED_ACTION_TTL,
                generation: 0,
            },
        );
        disable_and_clear(&state, true).unwrap();
        assert!(state.stopped.load(Ordering::SeqCst));
        assert!(!state.enabled.load(Ordering::SeqCst));
        assert!(state.pending.lock().unwrap().is_empty());
    }
    #[test]
    fn host_input_cannot_be_enabled_by_a_readiness_flag() {
        let state = ComputerState::default();
        let error = ensure_isolated_input_ready(&state)
            .expect_err("host input must remain blocked without a real isolated dispatcher");
        assert!(error.contains("no isolated desktop provider"));
        assert!(error.contains("interactive desktop"));
    }

    #[test]
    fn new_computer_runtime_starts_disabled_with_no_pending_approvals() {
        let state = ComputerState::default();
        assert!(!state.enabled.load(Ordering::SeqCst));
        assert!(!state.stopped.load(Ordering::SeqCst));
        assert!(!state.shutting_down.load(Ordering::SeqCst));
        assert!(!state.isolated_input_ready.load(Ordering::SeqCst));
        assert!(state.pending.lock().unwrap().is_empty());
        assert_eq!(state.generation.load(Ordering::SeqCst), 0);
    }

    #[test]
    fn graceful_exit_invalidates_control_without_waiting_for_native_gate() {
        let state = ComputerState::default();
        state.enabled.store(true, Ordering::SeqCst);
        let previous_generation = state.generation.load(Ordering::SeqCst);
        state.pending.lock().unwrap().insert(
            "exit-test".to_string(),
            PendingAction {
                action: ComputerAction {
                    kind: "pressKey".to_string(),
                    x: None,
                    y: None,
                    button: None,
                    text: None,
                    key: Some("ENTER".to_string()),
                    delta: None,
                },
                expires_at: Instant::now() + PREPARED_ACTION_TTL,
                generation: previous_generation,
            },
        );

        // Simulate an OS/UIA worker still holding the native-operation gate.
        // Exit cleanup must not wait on it or hang the event loop.
        let active_native_operation = state.dispatch_gate.read().unwrap();
        shutdown_for_exit(&state);
        let exit_generation = state.generation.load(Ordering::SeqCst);
        shutdown_for_exit(&state);

        assert_eq!(state.generation.load(Ordering::SeqCst), exit_generation);
        assert!(state.shutting_down.load(Ordering::SeqCst));
        assert!(state.stopped.load(Ordering::SeqCst));
        assert!(!state.enabled.load(Ordering::SeqCst));
        assert!(state.generation.load(Ordering::SeqCst) > previous_generation);
        assert!(state.pending.lock().unwrap().is_empty());
        assert!(ensure_active(
            &state.enabled,
            &state.stopped,
            &state.shutting_down,
            &state.generation,
            state.generation.load(Ordering::SeqCst),
        )
        .is_err());
        drop(active_native_operation);
    }

    #[test]
    fn computer_control_cannot_be_reenabled_after_shutdown_latch() {
        let state = ComputerState::default();
        shutdown_for_exit(&state);
        let current_generation = state.generation.load(Ordering::SeqCst);
        assert!(set_enabled(&state, true, current_generation).is_err());
        assert!(!state.enabled.load(Ordering::SeqCst));
        assert!(state.stopped.load(Ordering::SeqCst));
    }

    #[test]
    fn enable_transition_cannot_restore_active_state_after_shutdown_wins_registry_race() {
        use std::{thread, time::Duration as TestDuration};

        let state = Arc::new(ComputerState::default());
        let initial_generation = state.generation.load(Ordering::SeqCst);
        // Hold the registry so Enable pauses after its initial shutdown check
        // and generation increment, exactly where exit cleanup can race it.
        let registry_guard = state.pending.lock().unwrap();
        let worker_state = state.clone();
        let worker = thread::spawn(move || set_enabled(&worker_state, true, initial_generation));

        let deadline = Instant::now() + TestDuration::from_secs(1);
        while state.generation.load(Ordering::SeqCst) == initial_generation
            && Instant::now() < deadline
        {
            thread::yield_now();
        }
        assert!(
            state.generation.load(Ordering::SeqCst) > initial_generation,
            "Enable should reach the pending-registry wait before shutdown is triggered"
        );

        shutdown_for_exit(&state);
        drop(registry_guard);

        assert!(worker.join().unwrap().is_err());
        assert!(state.shutting_down.load(Ordering::SeqCst));
        assert!(state.stopped.load(Ordering::SeqCst));
        assert!(!state.enabled.load(Ordering::SeqCst));
    }

    #[test]
    fn graceful_exit_does_not_wait_for_a_contended_pending_registry() {
        use std::{sync::mpsc, thread, time::Duration as TestDuration};

        let state = Arc::new(ComputerState::default());
        state.enabled.store(true, Ordering::SeqCst);
        let registry_guard = state.pending.lock().unwrap();
        let worker_state = state.clone();
        let (done_tx, done_rx) = mpsc::channel();
        let worker = thread::spawn(move || {
            shutdown_for_exit(&worker_state);
            done_tx.send(()).unwrap();
        });

        done_rx
            .recv_timeout(TestDuration::from_millis(250))
            .expect("graceful exit must not wait for the pending registry lock");
        assert!(state.shutting_down.load(Ordering::SeqCst));
        assert!(state.stopped.load(Ordering::SeqCst));
        assert!(!state.enabled.load(Ordering::SeqCst));

        drop(registry_guard);
        worker.join().unwrap();
    }
}
