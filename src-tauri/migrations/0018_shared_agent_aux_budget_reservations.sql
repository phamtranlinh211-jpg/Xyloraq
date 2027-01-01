CREATE TABLE agent_task_aux_budget_reservations (
    id TEXT PRIMARY KEY NOT NULL,
    root_task_id TEXT NOT NULL REFERENCES agent_task_shared_budgets(root_task_id) ON DELETE CASCADE,
    task_id TEXT NOT NULL REFERENCES agent_tasks(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('plan', 'synthesis')),
    reserved_tokens INTEGER NOT NULL CHECK (reserved_tokens >= 0),
    reserved_cost_microusd INTEGER NOT NULL CHECK (reserved_cost_microusd >= 0),
    prompt_price_per_token TEXT,
    completion_price_per_token TEXT,
    status TEXT NOT NULL CHECK (status IN ('pending', 'settled', 'released')),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX idx_agent_task_aux_budget_reservations_root
    ON agent_task_aux_budget_reservations(root_task_id, status, created_at);
