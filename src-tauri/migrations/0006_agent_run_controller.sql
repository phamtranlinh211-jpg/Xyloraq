CREATE TABLE agent_runs (
    id                  TEXT PRIMARY KEY NOT NULL,
    task_id             TEXT NOT NULL REFERENCES agent_tasks(id) ON DELETE CASCADE,
    provider            TEXT NOT NULL CHECK (length(provider) BETWEEN 1 AND 40),
    account_id          TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 80),
    model               TEXT NOT NULL CHECK (length(model) BETWEEN 1 AND 300),
    status              TEXT NOT NULL CHECK (status IN ('running', 'awaiting_approval', 'completed', 'limit_reached', 'failed', 'cancelled', 'paused', 'interrupted')),
    max_actions         INTEGER NOT NULL CHECK (max_actions BETWEEN 1 AND 5),
    current_turn        INTEGER NOT NULL DEFAULT 0 CHECK (current_turn BETWEEN 0 AND 5),
    actions_completed   INTEGER NOT NULL DEFAULT 0 CHECK (actions_completed BETWEEN 0 AND 5),
    message             TEXT NOT NULL DEFAULT '' CHECK (length(message) <= 2000),
    created_at          INTEGER NOT NULL,
    updated_at          INTEGER NOT NULL,
    started_at          INTEGER NOT NULL,
    finished_at         INTEGER
);

CREATE INDEX idx_agent_runs_task_created ON agent_runs(task_id, created_at DESC);
CREATE INDEX idx_agent_runs_status_updated ON agent_runs(status, updated_at DESC);
CREATE UNIQUE INDEX idx_agent_runs_one_running_per_task ON agent_runs(task_id) WHERE status = 'running';
