-- Concurrency-safe aggregate token/cost budget for a parent task and its descendants.
CREATE TABLE agent_task_shared_budgets (
    root_task_id TEXT PRIMARY KEY NOT NULL REFERENCES agent_tasks(id) ON DELETE CASCADE,
    max_tokens INTEGER NOT NULL DEFAULT 0 CHECK (max_tokens BETWEEN 0 AND 1000000000),
    max_cost_microusd INTEGER NOT NULL DEFAULT 0 CHECK (max_cost_microusd BETWEEN 0 AND 1000000000000),
    used_tokens INTEGER NOT NULL DEFAULT 0 CHECK (used_tokens >= 0),
    used_cost_microusd INTEGER NOT NULL DEFAULT 0 CHECK (used_cost_microusd >= 0),
    reserved_tokens INTEGER NOT NULL DEFAULT 0 CHECK (reserved_tokens >= 0),
    reserved_cost_microusd INTEGER NOT NULL DEFAULT 0 CHECK (reserved_cost_microusd >= 0),
    updated_at INTEGER NOT NULL
);

CREATE TABLE agent_task_budget_reservations (
    id TEXT PRIMARY KEY NOT NULL,
    root_task_id TEXT NOT NULL REFERENCES agent_task_shared_budgets(root_task_id) ON DELETE CASCADE,
    run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
    reserved_tokens INTEGER NOT NULL CHECK (reserved_tokens >= 0),
    reserved_cost_microusd INTEGER NOT NULL CHECK (reserved_cost_microusd >= 0),
    status TEXT NOT NULL CHECK (status IN ('pending', 'settled', 'released')),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX idx_agent_task_budget_reservations_run
    ON agent_task_budget_reservations(run_id, status, created_at);
