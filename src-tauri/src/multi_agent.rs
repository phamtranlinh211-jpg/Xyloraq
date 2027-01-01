use serde::Serialize;
use sqlx::FromRow;
use tauri::State;
use uuid::Uuid;

use crate::storage::DatabaseState;

fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
        .min(i64::MAX as u128) as i64
}

fn validate_id(value: &str, label: &str) -> Result<(), String> {
    if value.trim().is_empty() || value.len() > 80 || value.contains('\0') {
        return Err(format!("Invalid {label}."));
    }
    Ok(())
}

fn validate_text(value: &str, label: &str, limit: usize) -> Result<String, String> {
    let value = value.trim();
    if value.is_empty() || value.chars().count() > limit {
        return Err(format!("{label} must contain 1 to {limit} characters."));
    }
    Ok(value.to_string())
}

#[derive(Debug, Clone, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct AgentTaskGraphNode {
    pub id: String,
    pub parent_task_id: Option<String>,
    pub project_id: String,
    pub title: String,
    pub goal: String,
    pub mode: String,
    pub status: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub step_count: i64,
    pub completed_steps: i64,
    pub latest_run_message: Option<String>,
}

#[derive(Debug, Clone, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct AgentTaskDependency {
    pub task_id: String,
    pub depends_on_task_id: String,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentTaskGraph {
    pub nodes: Vec<AgentTaskGraphNode>,
    pub dependencies: Vec<AgentTaskDependency>,
}

#[tauri::command]
pub async fn create_child_agent_task(
    db: State<'_, DatabaseState>,
    parent_task_id: String,
    title: String,
    goal: String,
    mode: String,
    depends_on_task_ids: Vec<String>,
) -> Result<AgentTaskGraphNode, String> {
    validate_id(&parent_task_id, "parent task ID")?;
    let title = validate_text(&title, "Child task title", 160)?;
    let goal = validate_text(&goal, "Child task goal", 12_000)?;
    if !matches!(mode.as_str(), "plan" | "agent" | "goal") {
        return Err("Unsupported child task mode.".into());
    }
    if depends_on_task_ids.len() > 8 {
        return Err("A child task can depend on at most eight sibling tasks.".into());
    }
    let mut unique = std::collections::HashSet::new();
    for dependency in &depends_on_task_ids {
        validate_id(dependency, "dependency task ID")?;
        if dependency == &parent_task_id || !unique.insert(dependency) {
            return Err("Dependency task IDs must be unique and cannot reference the parent.".into());
        }
    }

    let pool = db.pool().await?;
    let mut tx = pool.begin().await.map_err(|e| e.to_string())?;
    let parent = sqlx::query_as::<_, (String, Option<String>, String)>(
        "SELECT project_id, conversation_id, status FROM agent_tasks WHERE id = ?",
    )
    .bind(&parent_task_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(|e| e.to_string())?
    .ok_or_else(|| "Parent Agent task was not found.".to_string())?;
    if matches!(parent.2.as_str(), "completed" | "failed" | "cancelled") {
        return Err("Cannot add a child to a terminal parent task.".into());
    }
    let child_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM agent_tasks WHERE parent_task_id = ?",
    )
    .bind(&parent_task_id)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| e.to_string())?;
    if child_count >= 8 {
        return Err("A parent task can have at most eight direct child Agents.".into());
    }

    for dependency in &depends_on_task_ids {
        let valid: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM agent_tasks WHERE id = ? AND project_id = ? AND parent_task_id = ?",
        )
        .bind(dependency)
        .bind(&parent.0)
        .bind(&parent_task_id)
        .fetch_one(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;
        if valid != 1 {
            return Err("Dependencies must be existing child tasks of the same parent and project.".into());
        }
    }

    let id = Uuid::new_v4().to_string();
    let now = now_ms();
    sqlx::query(
        "INSERT INTO agent_tasks (id, project_id, conversation_id, title, goal, mode, workspace_scope_id, status, created_at, updated_at, parent_task_id) VALUES (?, ?, ?, ?, ?, ?, NULL, 'queued', ?, ?, ?)",
    )
    .bind(&id)
    .bind(&parent.0)
    .bind(&parent.1)
    .bind(&title)
    .bind(&goal)
    .bind(&mode)
    .bind(now)
    .bind(now)
    .bind(&parent_task_id)
    .execute(&mut *tx)
    .await
    .map_err(|e| e.to_string())?;

    for dependency in depends_on_task_ids {
        sqlx::query(
            "INSERT INTO agent_task_dependencies (task_id, depends_on_task_id, created_at) VALUES (?, ?, ?)",
        )
        .bind(&id)
        .bind(dependency)
        .bind(now)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;
    }

    let node = sqlx::query_as::<_, AgentTaskGraphNode>(
        "SELECT t.id, t.parent_task_id, t.project_id, t.title, t.goal, t.mode, t.status, t.created_at, t.updated_at, (SELECT COUNT(*) FROM agent_steps s WHERE s.task_id = t.id) AS step_count, (SELECT COUNT(*) FROM agent_steps s WHERE s.task_id = t.id AND s.status = 'completed') AS completed_steps, (SELECT r.message FROM agent_runs r WHERE r.task_id = t.id ORDER BY r.updated_at DESC LIMIT 1) AS latest_run_message FROM agent_tasks t WHERE t.id = ?",
    )
    .bind(&id)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| e.to_string())?;
    tx.commit().await.map_err(|e| e.to_string())?;
    Ok(node)
}

#[tauri::command]
pub async fn add_agent_task_dependency(
    db: State<'_, DatabaseState>,
    task_id: String,
    depends_on_task_id: String,
) -> Result<(), String> {
    validate_id(&task_id, "task ID")?;
    validate_id(&depends_on_task_id, "dependency task ID")?;
    if task_id == depends_on_task_id {
        return Err("A task cannot depend on itself.".into());
    }
    let pool = db.pool().await?;
    let mut tx = pool.begin().await.map_err(|e| e.to_string())?;
    let target = sqlx::query_as::<_, (String, Option<String>, String)>(
        "SELECT project_id, parent_task_id, status FROM agent_tasks WHERE id = ?",
    )
    .bind(&task_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(|e| e.to_string())?
    .ok_or_else(|| "Dependent task was not found.".to_string())?;
    let source = sqlx::query_as::<_, (String, Option<String>, String)>(
        "SELECT project_id, parent_task_id, status FROM agent_tasks WHERE id = ?",
    )
    .bind(&depends_on_task_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(|e| e.to_string())?
    .ok_or_else(|| "Dependency task was not found.".to_string())?;
    if target.0 != source.0 || target.1.is_none() || target.1 != source.1 {
        return Err("Dependencies are restricted to sibling child tasks in the same project.".into());
    }
    if !matches!(target.2.as_str(), "queued" | "ready") {
        return Err("Dependencies can only be changed before the dependent task starts.".into());
    }
    let cycle: i64 = sqlx::query_scalar(
        "WITH RECURSIVE reachable(id) AS (SELECT depends_on_task_id FROM agent_task_dependencies WHERE task_id = ? UNION SELECT d.depends_on_task_id FROM agent_task_dependencies d JOIN reachable r ON d.task_id = r.id) SELECT COUNT(*) FROM reachable WHERE id = ?",
    )
    .bind(&depends_on_task_id)
    .bind(&task_id)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| e.to_string())?;
    if cycle > 0 {
        return Err("Dependency would create a cycle in the Agent task graph.".into());
    }
    sqlx::query(
        "INSERT OR IGNORE INTO agent_task_dependencies (task_id, depends_on_task_id, created_at) VALUES (?, ?, ?)",
    )
    .bind(&task_id)
    .bind(&depends_on_task_id)
    .bind(now_ms())
    .execute(&mut *tx)
    .await
    .map_err(|e| e.to_string())?;
    tx.commit().await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn load_agent_task_graph(
    db: State<'_, DatabaseState>,
    parent_task_id: String,
) -> Result<AgentTaskGraph, String> {
    validate_id(&parent_task_id, "parent task ID")?;
    let pool = db.pool().await?;
    let exists: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM agent_tasks WHERE id = ?")
        .bind(&parent_task_id)
        .fetch_one(pool)
        .await
        .map_err(|e| e.to_string())?;
    if exists != 1 {
        return Err("Parent Agent task was not found.".into());
    }
    let nodes = sqlx::query_as::<_, AgentTaskGraphNode>(
        "SELECT t.id, t.parent_task_id, t.project_id, t.title, t.goal, t.mode, t.status, t.created_at, t.updated_at, (SELECT COUNT(*) FROM agent_steps s WHERE s.task_id = t.id) AS step_count, (SELECT COUNT(*) FROM agent_steps s WHERE s.task_id = t.id AND s.status = 'completed') AS completed_steps, (SELECT r.message FROM agent_runs r WHERE r.task_id = t.id ORDER BY r.updated_at DESC LIMIT 1) AS latest_run_message FROM agent_tasks t WHERE t.id = ? OR t.parent_task_id = ? ORDER BY t.created_at ASC LIMIT 9",
    )
    .bind(&parent_task_id)
    .bind(&parent_task_id)
    .fetch_all(pool)
    .await
    .map_err(|e| e.to_string())?;
    let dependencies = sqlx::query_as::<_, AgentTaskDependency>(
        "SELECT d.task_id, d.depends_on_task_id, d.created_at FROM agent_task_dependencies d JOIN agent_tasks t ON t.id = d.task_id WHERE t.parent_task_id = ? ORDER BY d.created_at ASC LIMIT 64",
    )
    .bind(&parent_task_id)
    .fetch_all(pool)
    .await
    .map_err(|e| e.to_string())?;
    Ok(AgentTaskGraph { nodes, dependencies })
}

pub(crate) async fn ensure_dependencies_completed(
    db: &DatabaseState,
    task_id: &str,
) -> Result<(), String> {
    validate_id(task_id, "task ID")?;
    let pool = db.pool().await?;
    let child_workspace: Option<(Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT parent_task_id, workspace_scope_id FROM agent_tasks WHERE id = ?",
    )
    .bind(task_id)
    .fetch_optional(pool)
    .await
    .map_err(|e| e.to_string())?;
    let Some((parent_task_id, workspace_scope_id)) = child_workspace else {
        return Err("Agent task was not found.".into());
    };
    if parent_task_id.is_some() {
        let Some(scope_id) = workspace_scope_id else {
            return Err("This child Agent is not allowed to start until its own isolated Git worktree has been created and bound as its workspace.".into());
        };
        let active_scope: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM workspace_scopes s JOIN agent_tasks t ON t.id = ? WHERE s.id = ? AND s.project_id = t.project_id AND s.revoked_at IS NULL AND s.read_access = 1",
        )
        .bind(task_id)
        .bind(scope_id)
        .fetch_one(pool)
        .await
        .map_err(|e| e.to_string())?;
        if active_scope != 1 {
            return Err("This child Agent's isolated workspace grant is missing or revoked. Rebind its dedicated Git worktree before starting.".into());
        }
    }
    let blocked: Vec<(String, String, String)> = sqlx::query_as(
        "SELECT d.depends_on_task_id, t.title, t.status FROM agent_task_dependencies d JOIN agent_tasks t ON t.id = d.depends_on_task_id WHERE d.task_id = ? AND t.status <> 'completed' ORDER BY d.created_at ASC",
    )
    .bind(task_id)
    .fetch_all(pool)
    .await
    .map_err(|e| e.to_string())?;
    if blocked.is_empty() {
        return Ok(());
    }
    let failed = blocked.iter().any(|(_, _, status)| matches!(status.as_str(), "failed" | "cancelled"));
    let titles = blocked.iter().map(|(_, title, status)| format!("{title} ({status})")).collect::<Vec<_>>().join(", ");
    if failed {
        return Err(format!("This Agent task is blocked because a prerequisite failed or was cancelled: {titles}. Review the dependency graph before retrying."));
    }
    Err(format!("This Agent task is waiting for prerequisite child tasks to complete: {titles}."))
}
