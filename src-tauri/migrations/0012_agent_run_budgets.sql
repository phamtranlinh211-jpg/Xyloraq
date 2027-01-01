-- Expand the original five-turn schema ceiling and persist per-run budgets.
-- Preserve agent_run_id links in tool_executions while replacing the parent table.
CREATE TEMP TABLE agent_run_execution_links AS
SELECT id, agent_run_id FROM tool_executions WHERE agent_run_id IS NOT NULL;

CREATE TABLE agent_runs_next (
    id                  TEXT PRIMARY KEY NOT NULL,
    task_id             TEXT NOT NULL REFERENCES agent_tasks(id) ON DELETE CASCADE,
    provider            TEXT NOT NULL CHECK (length(provider) BETWEEN 1 AND 40),
    account_id          TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 80),
    model               TEXT NOT NULL CHECK (length(model) BETWEEN 1 AND 300),
    status              TEXT NOT NULL CHECK (status IN ('running', 'awaiting_approval', 'completed', 'limit_reached', 'failed', 'cancelled', 'paused', 'interrupted')),
    max_actions         INTEGER NOT NULL CHECK (max_actions BETWEEN 1 AND 10000),
    current_turn        INTEGER NOT NULL DEFAULT 0 CHECK (current_turn BETWEEN 0 AND 10000),
    actions_completed   INTEGER NOT NULL DEFAULT 0 CHECK (actions_completed BETWEEN 0 AND 10000),
    max_duration_ms     INTEGER NOT NULL DEFAULT 0 CHECK (max_duration_ms BETWEEN 0 AND 604800000),
    max_tokens          INTEGER NOT NULL DEFAULT 0 CHECK (max_tokens BETWEEN 0 AND 1000000000),
    max_cost_microusd   INTEGER NOT NULL DEFAULT 0 CHECK (max_cost_microusd BETWEEN 0 AND 1000000000000),
    used_tokens         INTEGER NOT NULL DEFAULT 0 CHECK (used_tokens >= 0),
    used_cost_microusd  INTEGER NOT NULL DEFAULT 0 CHECK (used_cost_microusd >= 0),
    message             TEXT NOT NULL DEFAULT '' CHECK (length(message) <= 2000),
    created_at          INTEGER NOT NULL,
    updated_at          INTEGER NOT NULL,
    started_at          INTEGER NOT NULL,
    finished_at         INTEGER
);

INSERT INTO agent_runs_next (
    id, task_id, provider, account_id, model, status, max_actions,
    current_turn, actions_completed, message, created_at, updated_at,
    started_at, finished_at
)
SELECT
    id, task_id, provider, account_id, model, status, max_actions,
    current_turn, actions_completed, message, created_at, updated_at,
    started_at, finished_at
FROM agent_runs;

DROP TABLE agent_runs;
ALTER TABLE agent_runs_next RENAME TO agent_runs;

UPDATE tool_executions
SET agent_run_id = (
    SELECT agent_run_execution_links.agent_run_id
    FROM agent_run_execution_links
    WHERE agent_run_execution_links.id = tool_executions.id
)
WHERE id IN (SELECT id FROM agent_run_execution_links);
DROP TABLE agent_run_execution_links;

CREATE INDEX idx_agent_runs_task_created ON agent_runs(task_id, created_at DESC);
CREATE INDEX idx_agent_runs_status_updated ON agent_runs(status, updated_at DESC);
CREATE UNIQUE INDEX idx_agent_runs_one_running_per_task ON agent_runs(task_id) WHERE status = 'running';
CREATE INDEX idx_agent_runs_budget_status ON agent_runs(status, max_duration_ms, max_tokens, max_cost_microusd);
