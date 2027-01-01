use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::{FromRow, SqlitePool};
use tauri::State;
use uuid::Uuid;

use crate::storage::DatabaseState;

const MIN_INTERVAL_SECONDS: i64 = 60;
const MAX_INTERVAL_SECONDS: i64 = 604_800; // 7 days
const MAX_ACTIONS_CEILING: i64 = 10_000;
const MAX_DURATION_MS_CEILING: i64 = 604_800_000; // 7 days
const MAX_TOKENS_CEILING: i64 = 1_000_000_000;
const MAX_COST_MICROUSD_CEILING: i64 = 1_000_000_000_000;
const MAX_MEMORY_BYTES: usize = 8192;

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
        .min(i64::MAX as u128) as i64
}

fn sha256_hex(text: &str) -> String {
    let digest = Sha256::digest(text.as_bytes());
    format!("{digest:x}")
}

#[derive(Debug, Clone, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct AgentAutomationRecord {
    pub id: String,
    pub project_id: String,
    pub conversation_id: Option<String>,
    pub source_task_id: Option<String>,
    pub workspace_scope_id: Option<String>,
    pub name: String,
    pub goal: String,
    pub schedule_kind: String,
    pub interval_seconds: i64,
    pub condition_expr: Option<String>,
    pub next_run_at: Option<i64>,
    pub status: String,
    pub provider: String,
    pub account_id: String,
    pub model: String,
    pub max_actions: i64,
    pub max_duration_ms: i64,
    pub max_tokens: i64,
    pub max_cost_microusd: i64,
    pub last_run_at: Option<i64>,
    pub last_task_id: Option<String>,
    pub last_error: Option<String>,
    pub run_count: i64,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateAutomationInput {
    pub project_id: String,
    pub conversation_id: Option<String>,
    pub source_task_id: Option<String>,
    pub workspace_scope_id: Option<String>,
    pub name: String,
    pub goal: String,
    pub schedule_kind: String,
    pub interval_seconds: i64,
    pub condition_expr: Option<String>,
    pub next_run_at: Option<i64>,
    pub provider: String,
    pub account_id: String,
    pub model: String,
    pub max_actions: i64,
    pub max_duration_ms: i64,
    pub max_tokens: i64,
    pub max_cost_microusd: i64,
}

#[derive(Debug, Clone, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct AutomationRunRecord {
    pub id: String,
    pub automation_id: String,
    pub task_id: Option<String>,
    pub status: String,
    pub message: String,
    pub triggered_at: i64,
    pub finished_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AutomationTriggerReport {
    pub triggered: usize,
    pub skipped: usize,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct BackgroundTaskOverviewItem {
    pub task_id: String,
    pub project_id: String,
    pub title: String,
    pub status: String,
    pub mode: String,
    pub workspace_scope_id: Option<String>,
    pub elapsed_ms: i64,
    pub completed_steps: i64,
    pub total_steps: i64,
    pub current_step_title: Option<String>,
    pub pending_approvals: i64,
    pub used_tokens: i64,
    pub max_tokens: i64,
    pub used_cost_microusd: i64,
    pub max_cost_microusd: i64,
    pub max_actions: i64,
    pub actions_completed: i64,
    pub max_duration_ms: i64,
    pub updated_at: i64,
}

#[derive(FromRow)]
struct BackgroundTaskOverviewRow {
    task_id: String,
    project_id: String,
    title: String,
    status: String,
    mode: String,
    workspace_scope_id: Option<String>,
    started_or_created_at: i64,
    completed_steps: i64,
    total_steps: i64,
    current_step_title: Option<String>,
    pending_approvals: i64,
    used_tokens: i64,
    max_tokens: i64,
    used_cost_microusd: i64,
    max_cost_microusd: i64,
    max_actions: i64,
    actions_completed: i64,
    max_duration_ms: i64,
    updated_at: i64,
}

#[derive(Debug, Clone, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct AgentNotificationRecord {
    pub id: String,
    pub task_id: Option<String>,
    pub automation_id: Option<String>,
    pub kind: String,
    pub title: String,
    pub body: String,
    pub read_at: Option<i64>,
    pub dismissed_at: Option<i64>,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct PendingInboxApproval {
    pub approval_id: String,
    pub task_id: String,
    pub task_title: String,
    pub tool_name: String,
    pub summary: String,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentInboxSnapshot {
    pub pending_approvals: Vec<PendingInboxApproval>,
    pub notifications: Vec<AgentNotificationRecord>,
}

#[derive(Debug, Clone, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct TaskMemoryRecord {
    pub id: String,
    pub project_id: String,
    pub conversation_id: Option<String>,
    pub source_task_id: Option<String>,
    pub memory_key: String,
    pub summary_text: String,
    pub content_hash: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveTaskMemoryInput {
    pub project_id: String,
    pub conversation_id: Option<String>,
    pub source_task_id: Option<String>,
    pub memory_key: String,
    pub summary_text: String,
}

fn validate_schedule_and_budgets(input: &CreateAutomationInput) -> Result<(), String> {
    let name = input.name.trim();
    if name.is_empty() || name.chars().count() > 120 {
        return Err("Automation name must be 1 to 120 characters.".to_string());
    }
    let goal = input.goal.trim();
    if goal.is_empty() || goal.chars().count() > 12_000 {
        return Err("Automation goal must be 1 to 12,000 characters.".to_string());
    }
    if !matches!(
        input.schedule_kind.as_str(),
        "interval" | "once" | "conditional"
    ) {
        return Err(
            "Unsupported schedule kind. Choose interval, once, or conditional.".to_string(),
        );
    }
    if input.schedule_kind == "interval" {
        if !(MIN_INTERVAL_SECONDS..=MAX_INTERVAL_SECONDS).contains(&input.interval_seconds) {
            return Err("Interval automations must run every 60 seconds to 7 days.".to_string());
        }
    } else if input.interval_seconds != 0 {
        return Err("Only interval automations may set a non-zero interval.".to_string());
    }
    if input.schedule_kind == "conditional"
        && input
            .condition_expr
            .as_deref()
            .map(str::trim)
            .unwrap_or_default()
            .is_empty()
    {
        return Err("Conditional automations require a concise condition description.".to_string());
    }
    if input
        .condition_expr
        .as_deref()
        .is_some_and(|v| v.chars().count() > 512)
    {
        return Err("Condition expression cannot exceed 512 characters.".to_string());
    }
    if !matches!(
        input.provider.as_str(),
        "openai" | "gemini" | "anthropic" | "groq" | "openrouter" | "custom"
    ) {
        return Err("Choose a supported provider for this automation.".to_string());
    }
    if input.account_id.trim().is_empty() || input.account_id.len() > 80 {
        return Err("Choose a valid provider account for this automation.".to_string());
    }
    if input.model.trim().is_empty() || input.model.len() > 300 {
        return Err("Choose a valid model for this automation.".to_string());
    }
    if !(1..=MAX_ACTIONS_CEILING).contains(&input.max_actions) {
        return Err("Action budget must be between 1 and 10,000.".to_string());
    }
    if !(0..=MAX_DURATION_MS_CEILING).contains(&input.max_duration_ms) {
        return Err("Time budget must be between 0 (unlimited) and 7 days.".to_string());
    }
    if !(0..=MAX_TOKENS_CEILING).contains(&input.max_tokens) {
        return Err("Token budget must be between 0 (unlimited) and 1,000,000,000.".to_string());
    }
    if !(0..=MAX_COST_MICROUSD_CEILING).contains(&input.max_cost_microusd) {
        return Err("Cost budget must be between 0 (unlimited) and 1,000,000 USD.".to_string());
    }
    Ok(())
}

async fn verify_active_scope(
    pool: &SqlitePool,
    project_id: &str,
    scope_id: Option<&str>,
) -> Result<(), String> {
    let Some(scope_id) = scope_id.map(str::trim).filter(|v| !v.is_empty()) else {
        return Ok(());
    };
    let row: Option<(String, Option<i64>)> =
        sqlx::query_as("SELECT project_id, revoked_at FROM workspace_scopes WHERE id = ?")
            .bind(scope_id)
            .fetch_optional(pool)
            .await
            .map_err(|error| format!("Could not verify workspace scope: {error}"))?;
    let Some((scope_project_id, revoked_at)) = row else {
        return Err(
            "Bound workspace scope no longer exists; automation cannot proceed.".to_string(),
        );
    };
    if scope_project_id != project_id {
        return Err(
            "Workspace scope belongs to a different project; refusing cross-project binding."
                .to_string(),
        );
    }
    if revoked_at.is_some() {
        return Err("Bound workspace scope has been revoked; automation will not widen permissions or fall back to the project root.".to_string());
    }
    Ok(())
}

pub(crate) async fn recover_automation_runtime_pool(pool: &SqlitePool) -> Result<u64, String> {
    let now = now_ms();
    let updated = sqlx::query(
        "UPDATE agent_automation_runs SET status = 'interrupted', message = 'Application closed while automation run was active. Inspect state before running again.', finished_at = ? WHERE status = 'running'",
    )
    .bind(now)
    .execute(pool)
    .await
    .map_err(|error| format!("Could not reconcile interrupted automation runs: {error}"))?;
    if updated.rows_affected() > 0 {
        let _ = sqlx::query(
            "INSERT INTO agent_notifications (id, task_id, automation_id, kind, title, body, read_at, dismissed_at, created_at)
             VALUES (?, NULL, NULL, 'recovery_needed', 'Automation run interrupted', ?, NULL, NULL, ?)",
        )
        .bind(Uuid::new_v4().to_string())
        .bind(format!("{} background automation run(s) were marked interrupted after restart and were not replayed automatically.", updated.rows_affected()))
        .bind(now)
        .execute(pool)
        .await;
    }
    Ok(updated.rows_affected())
}

#[tauri::command]
pub async fn create_agent_automation(
    database: State<'_, DatabaseState>,
    input: CreateAutomationInput,
) -> Result<AgentAutomationRecord, String> {
    validate_schedule_and_budgets(&input)?;
    let pool = database.pool().await?;
    let project_exists: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM projects WHERE id = ?")
        .bind(input.project_id.trim())
        .fetch_one(pool)
        .await
        .map_err(|error| format!("Could not verify project: {error}"))?;
    if project_exists != 1 {
        return Err("Selected project was not found.".to_string());
    }
    verify_active_scope(
        pool,
        input.project_id.trim(),
        input.workspace_scope_id.as_deref(),
    )
    .await?;

    let now = now_ms();
    if input.schedule_kind == "once" {
        if let Some(scheduled) = input.next_run_at {
            if scheduled < now.saturating_sub(60_000) {
                return Err("One-time automation time cannot be in the past.".to_string());
            }
        }
    }
    if let Some(conv_id) = input
        .conversation_id
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty())
    {
        let conv_ok: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM conversations WHERE id = ? AND (project_id IS NULL OR project_id = ?)",
        )
        .bind(conv_id)
        .bind(input.project_id.trim())
        .fetch_one(pool)
        .await
        .map_err(|error| format!("Could not verify conversation binding: {error}"))?;
        if conv_ok != 1 {
            return Err("Selected conversation was not found in this project.".to_string());
        }
    }
    if let Some(src_id) = input
        .source_task_id
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty())
    {
        let src_ok: i64 =
            sqlx::query_scalar("SELECT COUNT(*) FROM agent_tasks WHERE id = ? AND project_id = ?")
                .bind(src_id)
                .bind(input.project_id.trim())
                .fetch_one(pool)
                .await
                .map_err(|error| format!("Could not verify source task binding: {error}"))?;
        if src_ok != 1 {
            return Err("Selected source task was not found in this project.".to_string());
        }
    }
    let id = Uuid::new_v4().to_string();
    let next_run_at = match input.schedule_kind.as_str() {
        "interval" => Some(
            input
                .next_run_at
                .unwrap_or(now + input.interval_seconds * 1000),
        ),
        "once" => Some(input.next_run_at.unwrap_or(now + 60_000)),
        _ => None,
    };
    let clean_scope = input
        .workspace_scope_id
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(ToOwned::to_owned);
    let clean_conv = input
        .conversation_id
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(ToOwned::to_owned);
    let clean_source = input
        .source_task_id
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(ToOwned::to_owned);
    let clean_cond = input
        .condition_expr
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(ToOwned::to_owned);

    sqlx::query(
        "INSERT INTO agent_automations (
            id, project_id, conversation_id, source_task_id, workspace_scope_id,
            name, goal, schedule_kind, interval_seconds, condition_expr, next_run_at,
            status, provider, account_id, model,
            max_actions, max_duration_ms, max_tokens, max_cost_microusd,
            last_run_at, last_task_id, last_error, run_count, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, 0, ?, ?)",
    )
    .bind(&id)
    .bind(input.project_id.trim())
    .bind(&clean_conv)
    .bind(&clean_source)
    .bind(&clean_scope)
    .bind(input.name.trim())
    .bind(input.goal.trim())
    .bind(&input.schedule_kind)
    .bind(input.interval_seconds)
    .bind(&clean_cond)
    .bind(next_run_at)
    .bind(&input.provider)
    .bind(input.account_id.trim())
    .bind(input.model.trim())
    .bind(input.max_actions)
    .bind(input.max_duration_ms)
    .bind(input.max_tokens)
    .bind(input.max_cost_microusd)
    .bind(now)
    .bind(now)
    .execute(pool)
    .await
    .map_err(|error| format!("Could not create automation: {error}"))?;

    sqlx::query_as::<_, AgentAutomationRecord>(
        "SELECT id, project_id, conversation_id, source_task_id, workspace_scope_id,
                name, goal, schedule_kind, interval_seconds, condition_expr, next_run_at,
                status, provider, account_id, model,
                max_actions, max_duration_ms, max_tokens, max_cost_microusd,
                last_run_at, last_task_id, last_error, run_count, created_at, updated_at
         FROM agent_automations WHERE id = ?",
    )
    .bind(&id)
    .fetch_one(pool)
    .await
    .map_err(|error| format!("Could not load created automation: {error}"))
}

#[tauri::command]
pub async fn list_agent_automations(
    database: State<'_, DatabaseState>,
    project_id: Option<String>,
) -> Result<Vec<AgentAutomationRecord>, String> {
    let pool = database.pool().await?;
    let rows = if let Some(project_id) = project_id
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty())
    {
        sqlx::query_as::<_, AgentAutomationRecord>(
            "SELECT id, project_id, conversation_id, source_task_id, workspace_scope_id,
                    name, goal, schedule_kind, interval_seconds, condition_expr, next_run_at,
                    status, provider, account_id, model,
                    max_actions, max_duration_ms, max_tokens, max_cost_microusd,
                    last_run_at, last_task_id, last_error, run_count, created_at, updated_at
             FROM agent_automations WHERE project_id = ? ORDER BY updated_at DESC",
        )
        .bind(project_id)
        .fetch_all(pool)
        .await
    } else {
        sqlx::query_as::<_, AgentAutomationRecord>(
            "SELECT id, project_id, conversation_id, source_task_id, workspace_scope_id,
                    name, goal, schedule_kind, interval_seconds, condition_expr, next_run_at,
                    status, provider, account_id, model,
                    max_actions, max_duration_ms, max_tokens, max_cost_microusd,
                    last_run_at, last_task_id, last_error, run_count, created_at, updated_at
             FROM agent_automations ORDER BY updated_at DESC",
        )
        .fetch_all(pool)
        .await
    };
    rows.map_err(|error| format!("Could not list automations: {error}"))
}

#[tauri::command]
pub async fn set_agent_automation_status(
    database: State<'_, DatabaseState>,
    automation_id: String,
    status: String,
) -> Result<AgentAutomationRecord, String> {
    if !matches!(status.as_str(), "active" | "paused" | "cancelled") {
        return Err("Automation status must be active, paused, or cancelled.".to_string());
    }
    let pool = database.pool().await?;
    let current = sqlx::query_as::<_, AgentAutomationRecord>(
        "SELECT id, project_id, conversation_id, source_task_id, workspace_scope_id,
                name, goal, schedule_kind, interval_seconds, condition_expr, next_run_at,
                status, provider, account_id, model,
                max_actions, max_duration_ms, max_tokens, max_cost_microusd,
                last_run_at, last_task_id, last_error, run_count, created_at, updated_at
         FROM agent_automations WHERE id = ?",
    )
    .bind(automation_id.trim())
    .fetch_optional(pool)
    .await
    .map_err(|error| format!("Could not load automation: {error}"))?
    .ok_or_else(|| "Automation was not found.".to_string())?;

    if matches!(current.status.as_str(), "cancelled" | "completed") && status == "active" {
        return Err("Cancelled or completed automations cannot be resumed. Create a new automation instead.".to_string());
    }
    if status == "active" {
        // Fail closed if the bound scope was revoked while paused.
        verify_active_scope(
            pool,
            &current.project_id,
            current.workspace_scope_id.as_deref(),
        )
        .await?;
    }

    let now = now_ms();
    let next_run_at = if status == "active" && current.schedule_kind == "interval" {
        Some(
            current
                .next_run_at
                .filter(|ts| *ts > now)
                .unwrap_or(now + current.interval_seconds * 1000),
        )
    } else if status == "cancelled" {
        None
    } else {
        current.next_run_at
    };

    sqlx::query(
        "UPDATE agent_automations SET status = ?, next_run_at = ?, updated_at = ? WHERE id = ?",
    )
    .bind(&status)
    .bind(next_run_at)
    .bind(now)
    .bind(automation_id.trim())
    .execute(pool)
    .await
    .map_err(|error| format!("Could not update automation status: {error}"))?;

    sqlx::query_as::<_, AgentAutomationRecord>(
        "SELECT id, project_id, conversation_id, source_task_id, workspace_scope_id,
                name, goal, schedule_kind, interval_seconds, condition_expr, next_run_at,
                status, provider, account_id, model,
                max_actions, max_duration_ms, max_tokens, max_cost_microusd,
                last_run_at, last_task_id, last_error, run_count, created_at, updated_at
         FROM agent_automations WHERE id = ?",
    )
    .bind(automation_id.trim())
    .fetch_one(pool)
    .await
    .map_err(|error| format!("Could not reload automation: {error}"))
}

#[tauri::command]
pub async fn delete_agent_automation(
    database: State<'_, DatabaseState>,
    automation_id: String,
) -> Result<(), String> {
    let pool = database.pool().await?;
    sqlx::query("DELETE FROM agent_automations WHERE id = ?")
        .bind(automation_id.trim())
        .execute(pool)
        .await
        .map_err(|error| format!("Could not delete automation: {error}"))?;
    Ok(())
}

#[tauri::command]
pub async fn trigger_due_automations(
    database: State<'_, DatabaseState>,
    automation_id: Option<String>,
) -> Result<AutomationTriggerReport, String> {
    let pool = database.pool().await?;
    let now = now_ms();
    let due: Vec<AgentAutomationRecord> = if let Some(id) = automation_id
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty())
    {
        sqlx::query_as::<_, AgentAutomationRecord>(
            "SELECT id, project_id, conversation_id, source_task_id, workspace_scope_id,
                    name, goal, schedule_kind, interval_seconds, condition_expr, next_run_at,
                    status, provider, account_id, model,
                    max_actions, max_duration_ms, max_tokens, max_cost_microusd,
                    last_run_at, last_task_id, last_error, run_count, created_at, updated_at
             FROM agent_automations WHERE id = ? AND status = 'active'",
        )
        .bind(id)
        .fetch_all(pool)
        .await
        .map_err(|error| format!("Could not query automation: {error}"))?
    } else {
        sqlx::query_as::<_, AgentAutomationRecord>(
            "SELECT id, project_id, conversation_id, source_task_id, workspace_scope_id,
                    name, goal, schedule_kind, interval_seconds, condition_expr, next_run_at,
                    status, provider, account_id, model,
                    max_actions, max_duration_ms, max_tokens, max_cost_microusd,
                    last_run_at, last_task_id, last_error, run_count, created_at, updated_at
             FROM agent_automations WHERE status = 'active' AND next_run_at IS NOT NULL AND next_run_at <= ?
             ORDER BY next_run_at ASC LIMIT 20",
        )
        .bind(now)
        .fetch_all(pool)
        .await
        .map_err(|error| format!("Could not query due automations: {error}"))?
    };

    let mut report = AutomationTriggerReport {
        triggered: 0,
        skipped: 0,
        errors: Vec::new(),
    };

    for item in due {
        // Re-check originating scope before creating any task — never widen permissions.
        if let Err(reason) =
            verify_active_scope(pool, &item.project_id, item.workspace_scope_id.as_deref()).await
        {
            let _ = sqlx::query(
                "INSERT INTO agent_automation_runs (id, automation_id, task_id, status, message, triggered_at, finished_at)
                 VALUES (?, ?, NULL, 'skipped', ?, ?, ?)",
            )
            .bind(Uuid::new_v4().to_string())
            .bind(&item.id)
            .bind(&reason)
            .bind(now)
            .bind(now)
            .execute(pool)
            .await;
            let _ = sqlx::query(
                "UPDATE agent_automations SET status = 'error', last_error = ?, updated_at = ? WHERE id = ?",
            )
            .bind(&reason)
            .bind(now)
            .bind(&item.id)
            .execute(pool)
            .await;
            let _ = sqlx::query(
                "INSERT INTO agent_notifications (id, task_id, automation_id, kind, title, body, read_at, dismissed_at, created_at)
                 VALUES (?, NULL, ?, 'automation_error', ?, ?, NULL, NULL, ?)",
            )
            .bind(Uuid::new_v4().to_string())
            .bind(&item.id)
            .bind(format!("Automation blocked: {}", item.name))
            .bind(&reason)
            .bind(now)
            .execute(pool)
            .await;
            report.skipped += 1;
            report.errors.push(format!("{}: {reason}", item.name));
            continue;
        }

        let task_id = Uuid::new_v4().to_string();
        let run_id = Uuid::new_v4().to_string();
        let title = format!("[Auto] {}", item.name.chars().take(150).collect::<String>());
        let mut tx = pool
            .begin()
            .await
            .map_err(|error| format!("Could not start transaction: {error}"))?;
        let (next_status, next_run_at) = match item.schedule_kind.as_str() {
            "once" => ("completed", None),
            "interval" => ("active", Some(now + item.interval_seconds * 1000)),
            _ => ("active", None),
        };
        // Claim the automation atomically inside the transaction so concurrent
        // triggers cannot queue duplicate tasks for the same run_count.
        let claimed = sqlx::query(
            "UPDATE agent_automations SET status = ?, next_run_at = ?, last_run_at = ?, last_error = NULL, run_count = run_count + 1, updated_at = ? WHERE id = ? AND status = 'active' AND run_count = ?",
        )
        .bind(next_status)
        .bind(next_run_at)
        .bind(now)
        .bind(now)
        .bind(&item.id)
        .bind(item.run_count)
        .execute(&mut *tx)
        .await
        .map_err(|error| format!("Could not claim automation schedule: {error}"))?;
        if claimed.rows_affected() != 1 {
            let _ = tx.rollback().await;
            report.skipped += 1;
            continue;
        }
        // Create a durable queued Agent task bound to the EXACT same scope.
        // No permission widening or silent execution without explicit task policy.
        sqlx::query(
            "INSERT INTO agent_tasks (id, project_id, conversation_id, workspace_scope_id, title, goal, mode, status, created_at, updated_at, started_at, finished_at)
             VALUES (?, ?, ?, ?, ?, ?, 'agent', 'queued', ?, ?, NULL, NULL)",
        )
        .bind(&task_id)
        .bind(&item.project_id)
        .bind(&item.conversation_id)
        .bind(&item.workspace_scope_id)
        .bind(&title)
        .bind(&item.goal)
        .bind(now)
        .bind(now)
        .execute(&mut *tx)
        .await
        .map_err(|error| format!("Could not queue automated Agent task: {error}"))?;

        sqlx::query("UPDATE agent_automations SET last_task_id = ? WHERE id = ?")
            .bind(&task_id)
            .bind(&item.id)
            .execute(&mut *tx)
            .await
            .map_err(|error| format!("Could not link automated Agent task: {error}"))?;

        sqlx::query(
            "INSERT INTO agent_automation_runs (id, automation_id, task_id, status, message, triggered_at, finished_at)
             VALUES (?, ?, ?, 'queued', ?, ?, NULL)",
        )
        .bind(&run_id)
        .bind(&item.id)
        .bind(&task_id)
        .bind("Queued durable Agent task preserving originating scope and budgets.")
        .bind(now)
        .execute(&mut *tx)
        .await
        .map_err(|error| format!("Could not record automation run: {error}"))?;

        sqlx::query(
            "INSERT INTO agent_notifications (id, task_id, automation_id, kind, title, body, read_at, dismissed_at, created_at)
             VALUES (?, ?, ?, 'automation_triggered', ?, ?, NULL, NULL, ?)",
        )
        .bind(Uuid::new_v4().to_string())
        .bind(&task_id)
        .bind(&item.id)
        .bind(format!("Automation queued: {}", item.name))
        .bind(format!("Queued task {} with budget {} actions / {} tokens.", &task_id[..8], item.max_actions, item.max_tokens))
        .bind(now)
        .execute(&mut *tx)
        .await
        .map_err(|error| format!("Could not create automation notification: {error}"))?;

        tx.commit()
            .await
            .map_err(|error| format!("Could not commit automation trigger: {error}"))?;
        report.triggered += 1;
    }

    Ok(report)
}

#[tauri::command]
pub async fn list_automation_runs(
    database: State<'_, DatabaseState>,
    automation_id: String,
) -> Result<Vec<AutomationRunRecord>, String> {
    let pool = database.pool().await?;
    sqlx::query_as::<_, AutomationRunRecord>(
        "SELECT id, automation_id, task_id, status, message, triggered_at, finished_at
         FROM agent_automation_runs WHERE automation_id = ? ORDER BY triggered_at DESC LIMIT 50",
    )
    .bind(automation_id.trim())
    .fetch_all(pool)
    .await
    .map_err(|error| format!("Could not load automation runs: {error}"))
}

#[tauri::command]
pub async fn list_background_task_overview(
    database: State<'_, DatabaseState>,
) -> Result<Vec<BackgroundTaskOverviewItem>, String> {
    let pool = database.pool().await?;
    let now = now_ms();
    let rows = sqlx::query_as::<_, BackgroundTaskOverviewRow>(
        "SELECT
            t.id AS task_id,
            t.project_id,
            t.title,
            t.status,
            t.mode,
            t.workspace_scope_id,
            COALESCE(t.started_at, t.created_at) AS started_or_created_at,
            (SELECT COUNT(*) FROM agent_steps s WHERE s.task_id = t.id AND s.status = 'completed') AS completed_steps,
            (SELECT COUNT(*) FROM agent_steps s WHERE s.task_id = t.id) AS total_steps,
            (SELECT s.title FROM agent_steps s WHERE s.task_id = t.id AND s.status IN ('running', 'awaiting_approval', 'pending') ORDER BY s.position ASC LIMIT 1) AS current_step_title,
            (SELECT COUNT(*) FROM tool_approvals a WHERE a.task_id = t.id AND a.status = 'pending') AS pending_approvals,
            COALESCE((SELECT r.used_tokens FROM agent_runs r WHERE r.task_id = t.id ORDER BY r.created_at DESC LIMIT 1), 0) AS used_tokens,
            COALESCE((SELECT r.max_tokens FROM agent_runs r WHERE r.task_id = t.id ORDER BY r.created_at DESC LIMIT 1), 0) AS max_tokens,
            COALESCE((SELECT r.used_cost_microusd FROM agent_runs r WHERE r.task_id = t.id ORDER BY r.created_at DESC LIMIT 1), 0) AS used_cost_microusd,
            COALESCE((SELECT r.max_cost_microusd FROM agent_runs r WHERE r.task_id = t.id ORDER BY r.created_at DESC LIMIT 1), 0) AS max_cost_microusd,
            COALESCE((SELECT r.max_actions FROM agent_runs r WHERE r.task_id = t.id ORDER BY r.created_at DESC LIMIT 1), 0) AS max_actions,
            COALESCE((SELECT r.actions_completed FROM agent_runs r WHERE r.task_id = t.id ORDER BY r.created_at DESC LIMIT 1), 0) AS actions_completed,
            COALESCE((SELECT r.max_duration_ms FROM agent_runs r WHERE r.task_id = t.id ORDER BY r.created_at DESC LIMIT 1), 0) AS max_duration_ms,
            t.updated_at
         FROM agent_tasks t
         WHERE t.status IN ('queued', 'planning', 'ready', 'running', 'awaiting_approval', 'paused', 'interrupted')
         ORDER BY t.updated_at DESC
         LIMIT 50",
    )
    .fetch_all(pool)
    .await
    .map_err(|error| format!("Could not load background task overview: {error}"))?;

    Ok(rows
        .into_iter()
        .map(|row| BackgroundTaskOverviewItem {
            task_id: row.task_id,
            project_id: row.project_id,
            title: row.title,
            status: row.status,
            mode: row.mode,
            workspace_scope_id: row.workspace_scope_id,
            elapsed_ms: (now - row.started_or_created_at).max(0),
            completed_steps: row.completed_steps,
            total_steps: row.total_steps,
            current_step_title: row.current_step_title,
            pending_approvals: row.pending_approvals,
            used_tokens: row.used_tokens,
            max_tokens: row.max_tokens,
            used_cost_microusd: row.used_cost_microusd,
            max_cost_microusd: row.max_cost_microusd,
            max_actions: row.max_actions,
            actions_completed: row.actions_completed,
            max_duration_ms: row.max_duration_ms,
            updated_at: row.updated_at,
        })
        .collect())
}

#[tauri::command]
pub async fn list_agent_inbox(
    database: State<'_, DatabaseState>,
) -> Result<AgentInboxSnapshot, String> {
    let pool = database.pool().await?;
    let pending_approvals = sqlx::query_as::<_, PendingInboxApproval>(
        "SELECT a.id AS approval_id, a.task_id, t.title AS task_title, e.tool_name, a.summary, a.created_at
         FROM tool_approvals a
         JOIN tool_executions e ON e.id = a.tool_execution_id
         JOIN agent_tasks t ON t.id = a.task_id
         WHERE a.status = 'pending'
         ORDER BY a.created_at DESC
         LIMIT 50",
    )
    .fetch_all(pool)
    .await
    .map_err(|error| format!("Could not load pending approval inbox: {error}"))?;

    let notifications = sqlx::query_as::<_, AgentNotificationRecord>(
        "SELECT id, task_id, automation_id, kind, title, body, read_at, dismissed_at, created_at
         FROM agent_notifications
         WHERE dismissed_at IS NULL
         ORDER BY created_at DESC
         LIMIT 50",
    )
    .fetch_all(pool)
    .await
    .map_err(|error| format!("Could not load Agent notifications: {error}"))?;

    Ok(AgentInboxSnapshot {
        pending_approvals,
        notifications,
    })
}

#[tauri::command]
pub async fn mark_notification_read(
    database: State<'_, DatabaseState>,
    notification_id: String,
) -> Result<(), String> {
    let pool = database.pool().await?;
    sqlx::query("UPDATE agent_notifications SET read_at = COALESCE(read_at, ?) WHERE id = ?")
        .bind(now_ms())
        .bind(notification_id.trim())
        .execute(pool)
        .await
        .map_err(|error| format!("Could not mark notification read: {error}"))?;
    Ok(())
}

#[tauri::command]
pub async fn dismiss_notification(
    database: State<'_, DatabaseState>,
    notification_id: String,
) -> Result<(), String> {
    let pool = database.pool().await?;
    sqlx::query(
        "UPDATE agent_notifications SET dismissed_at = COALESCE(dismissed_at, ?) WHERE id = ?",
    )
    .bind(now_ms())
    .bind(notification_id.trim())
    .execute(pool)
    .await
    .map_err(|error| format!("Could not dismiss notification: {error}"))?;
    Ok(())
}

#[tauri::command]
pub async fn save_task_memory(
    database: State<'_, DatabaseState>,
    input: SaveTaskMemoryInput,
) -> Result<TaskMemoryRecord, String> {
    let key = input.memory_key.trim();
    if key.is_empty() || key.chars().count() > 100 {
        return Err("Memory key must be 1 to 100 characters.".to_string());
    }
    let summary = input.summary_text.trim();
    if summary.is_empty() || summary.len() > MAX_MEMORY_BYTES {
        return Err("Memory summary must be 1 to 8,192 bytes.".to_string());
    }
    let hash = sha256_hex(summary);
    let now = now_ms();
    let id = Uuid::new_v4().to_string();
    let pool = database.pool().await?;
    sqlx::query(
        "INSERT INTO agent_task_memory (id, project_id, conversation_id, source_task_id, memory_key, summary_text, content_hash, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(project_id, memory_key) DO UPDATE SET
            summary_text = excluded.summary_text,
            content_hash = excluded.content_hash,
            source_task_id = excluded.source_task_id,
            conversation_id = excluded.conversation_id,
            updated_at = excluded.updated_at",
    )
    .bind(&id)
    .bind(input.project_id.trim())
    .bind(input.conversation_id.as_deref().map(str::trim).filter(|v| !v.is_empty()))
    .bind(input.source_task_id.as_deref().map(str::trim).filter(|v| !v.is_empty()))
    .bind(key)
    .bind(summary)
    .bind(&hash)
    .bind(now)
    .bind(now)
    .execute(pool)
    .await
    .map_err(|error| format!("Could not save task memory: {error}"))?;

    sqlx::query_as::<_, TaskMemoryRecord>(
        "SELECT id, project_id, conversation_id, source_task_id, memory_key, summary_text, content_hash, created_at, updated_at
         FROM agent_task_memory WHERE project_id = ? AND memory_key = ?",
    )
    .bind(input.project_id.trim())
    .bind(key)
    .fetch_one(pool)
    .await
    .map_err(|error| format!("Could not reload task memory: {error}"))
}

#[tauri::command]
pub async fn list_task_memory(
    database: State<'_, DatabaseState>,
    project_id: String,
) -> Result<Vec<TaskMemoryRecord>, String> {
    let pool = database.pool().await?;
    sqlx::query_as::<_, TaskMemoryRecord>(
        "SELECT id, project_id, conversation_id, source_task_id, memory_key, summary_text, content_hash, created_at, updated_at
         FROM agent_task_memory WHERE project_id = ? ORDER BY updated_at DESC LIMIT 100",
    )
    .bind(project_id.trim())
    .fetch_all(pool)
    .await
    .map_err(|error| format!("Could not list task memory: {error}"))
}

#[tauri::command]
pub async fn delete_task_memory(
    database: State<'_, DatabaseState>,
    memory_id: String,
) -> Result<(), String> {
    let pool = database.pool().await?;
    sqlx::query("DELETE FROM agent_task_memory WHERE id = ?")
        .bind(memory_id.trim())
        .execute(pool)
        .await
        .map_err(|error| format!("Could not delete task memory: {error}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_input() -> CreateAutomationInput {
        CreateAutomationInput {
            project_id: "proj-1".into(),
            conversation_id: None,
            source_task_id: None,
            workspace_scope_id: None,
            name: "Daily repo audit".into(),
            goal: "Inspect git status and summarize pending changes.".into(),
            schedule_kind: "interval".into(),
            interval_seconds: 3600,
            condition_expr: None,
            next_run_at: None,
            provider: "openai".into(),
            account_id: "default".into(),
            model: "gpt-4.1".into(),
            max_actions: 50,
            max_duration_ms: 600_000,
            max_tokens: 50_000,
            max_cost_microusd: 500_000,
        }
    }

    #[test]
    fn validates_schedule_intervals_and_budgets() {
        assert!(validate_schedule_and_budgets(&sample_input()).is_ok());

        let mut short = sample_input();
        short.interval_seconds = 10;
        assert!(validate_schedule_and_budgets(&short).is_err());

        let mut once_with_interval = sample_input();
        once_with_interval.schedule_kind = "once".into();
        assert!(validate_schedule_and_budgets(&once_with_interval).is_err());

        let mut cond_empty = sample_input();
        cond_empty.schedule_kind = "conditional".into();
        cond_empty.interval_seconds = 0;
        assert!(validate_schedule_and_budgets(&cond_empty).is_err());

        let mut neg_budget = sample_input();
        neg_budget.max_tokens = -1;
        assert!(validate_schedule_and_budgets(&neg_budget).is_err());
    }
}
