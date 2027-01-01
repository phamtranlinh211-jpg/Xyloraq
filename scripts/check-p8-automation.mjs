import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");

function validate(source) {
  const failures = [];
  const check = (cond, msg) => { if (!cond) failures.push(msg); };

  // Migration 0021
  check(
    source.migration.includes("CREATE TABLE agent_automations")
      && source.migration.includes("CREATE TABLE agent_automation_runs")
      && source.migration.includes("CREATE TABLE agent_task_memory")
      && source.migration.includes("CREATE TABLE agent_notifications")
      && source.migration.includes("interval_seconds BETWEEN 60 AND 604800"),
    "Migration 0021 must define P8 automation, run audit, memory, and notification tables with bounded intervals.",
  );

  // Scope and budget safety
  check(
    source.automation.includes("verify_active_scope")
      && source.automation.includes("revoked_at.is_some()")
      && source.automation.includes("validate_schedule_and_budgets")
      && source.automation.includes("AND run_count = ?")
      && source.automation.includes("claimed.rows_affected() != 1")
      && source.automation.includes("recover_automation_runtime_pool")
      && source.automation.includes("were not replayed automatically")
      && source.automation.includes('matches!(current.status.as_str(), "cancelled" | "completed") && status == "active"')
      && source.automation.includes("Cancelled or completed automations cannot be resumed"),
    "Automation runtime must fail closed on revoked scopes, atomically claim schedules against races, validate budgets/schedules, avoid reviving cancelled jobs, and never replay interrupted runs.",
  );

  // Storage wiring
  check(
    /LATEST_SCHEMA_VERSION:\s*i64\s*=\s*(2[1-9]|[3-9]\d)/.test(source.storage)
      && source.storage.includes("recover_automation_runtime_pool")
      && source.storage.includes('"agent_automations"')
      && source.storage.includes('"agent_task_memory"')
      && source.storage.includes('"agent_notifications"'),
    "Storage schema version, startup recovery, and backup validation must include P8 tables.",
  );

  // Tauri command registration
  check(
    source.lib.includes("mod automation;")
      && source.lib.includes("automation::create_agent_automation")
      && source.lib.includes("automation::trigger_due_automations")
      && source.lib.includes("automation::list_background_task_overview")
      && source.lib.includes("automation::list_agent_inbox")
      && source.lib.includes("automation::save_task_memory"),
    "Tauri must register all P8 automation, inbox, overview, and memory commands.",
  );

  // UI wiring
  check(
    source.tasksPage.includes("<AutomationInboxPanel")
      && source.panel.includes("list_background_task_overview")
      && source.panel.includes("list_agent_inbox")
      && source.panel.includes("trigger_due_automations")
      && source.panel.includes("save_task_memory"),
    "AgentTasksPage must embed AutomationInboxPanel with overview, inbox, schedule, and memory controls.",
  );

  return failures;
}

const source = {
  migration: read("src-tauri/migrations/0021_p8_automation_memory.sql"),
  automation: read("src-tauri/src/automation.rs"),
  storage: read("src-tauri/src/storage/mod.rs"),
  lib: read("src-tauri/src/lib.rs"),
  tasksPage: read("src/components/AgentTasksPage.tsx"),
  panel: read("src/components/AutomationInboxPanel.tsx"),
};

if (process.argv.includes("--self-test")) {
  const unsafe = [
    ["skip revoked scope check", { ...source, automation: source.automation.replace("revoked_at.is_some()", "false") }],
    ["allow reviving cancelled automations", { ...source, automation: source.automation.replace('matches!(current.status.as_str(), "cancelled" | "completed") && status == "active"', "false") }],
    ["drop startup recovery reconciliation", { ...source, storage: source.storage.replace("recover_automation_runtime_pool", "skip_recovery") }],
    ["drop interval lower bound", { ...source, migration: source.migration.replace("interval_seconds BETWEEN 60 AND 604800", "interval_seconds >= 0") }],
    ["drop automation panel from UI", { ...source, tasksPage: source.tasksPage.replace("<AutomationInboxPanel", "<div") }],
  ];
  const baseFailures = validate(source);
  if (baseFailures.length) {
    throw new Error("Current P8 source rejected: " + baseFailures.join(" | "));
  }
  for (const [label, candidate] of unsafe) {
    if (validate(candidate).length === 0) {
      throw new Error("Unsafe P8 fixture accepted: " + label);
    }
  }
  console.log(`P8 automation check self-test passed (${unsafe.length} unsafe fixtures rejected).`);
  process.exit(0);
}

const failures = validate(source);
if (failures.length) {
  console.error("P8 automation source checks failed:");
  for (const f of failures) console.error("- " + f);
  process.exit(1);
}
console.log("P8 automation source checks passed.");
