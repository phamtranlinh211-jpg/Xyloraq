-- P8: Long-running background task monitoring, scheduled/conditional automations,
-- compact reusable task memory, and persistent review/approval notifications.

CREATE TABLE agent_automations (
    id                  TEXT PRIMARY KEY NOT NULL,
    project_id          TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    conversation_id     TEXT REFERENCES conversations(id) ON DELETE SET NULL,
    source_task_id      TEXT REFERENCES agent_tasks(id) ON DELETE SET NULL,
    workspace_scope_id  TEXT REFERENCES workspace_scopes(id) ON DELETE SET NULL,
    name                TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
    goal                TEXT NOT NULL CHECK (length(trim(goal)) BETWEEN 1 AND 12000),
    schedule_kind       TEXT NOT NULL CHECK (schedule_kind IN ('interval', 'once', 'conditional')),
    interval_seconds    INTEGER NOT NULL DEFAULT 0 CHECK (interval_seconds = 0 OR (interval_seconds BETWEEN 60 AND 604800)),
    condition_expr      TEXT CHECK (condition_expr IS NULL OR length(condition_expr) <= 512),
    next_run_at         INTEGER,
    status              TEXT NOT NULL CHECK (status IN ('active', 'paused', 'cancelled', 'completed', 'error')),
    provider            TEXT NOT NULL CHECK (length(provider) BETWEEN 1 AND 40),
    account_id          TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 80),
    model               TEXT NOT NULL CHECK (length(model) BETWEEN 1 AND 300),
    max_actions         INTEGER NOT NULL DEFAULT 100 CHECK (max_actions BETWEEN 1 AND 10000),
    max_duration_ms     INTEGER NOT NULL DEFAULT 0 CHECK (max_duration_ms BETWEEN 0 AND 604800000),
    max_tokens          INTEGER NOT NULL DEFAULT 0 CHECK (max_tokens BETWEEN 0 AND 1000000000),
    max_cost_microusd   INTEGER NOT NULL DEFAULT 0 CHECK (max_cost_microusd BETWEEN 0 AND 1000000000000),
    last_run_at         INTEGER,
    last_task_id        TEXT REFERENCES agent_tasks(id) ON DELETE SET NULL,
    last_error          TEXT,
    run_count           INTEGER NOT NULL DEFAULT 0 CHECK (run_count >= 0),
    created_at          INTEGER NOT NULL,
    updated_at          INTEGER NOT NULL
);

CREATE INDEX idx_agent_automations_status_next ON agent_automations(status, next_run_at);
CREATE INDEX idx_agent_automations_project ON agent_automations(project_id, updated_at DESC);

CREATE TABLE agent_automation_runs (
    id                  TEXT PRIMARY KEY NOT NULL,
    automation_id       TEXT NOT NULL REFERENCES agent_automations(id) ON DELETE CASCADE,
    task_id             TEXT REFERENCES agent_tasks(id) ON DELETE SET NULL,
    status              TEXT NOT NULL CHECK (status IN ('scheduled', 'queued', 'running', 'completed', 'failed', 'cancelled', 'skipped', 'interrupted')),
    message             TEXT NOT NULL DEFAULT '' CHECK (length(message) <= 2000),
    triggered_at        INTEGER NOT NULL,
    finished_at         INTEGER
);

CREATE INDEX idx_agent_automation_runs_automation ON agent_automation_runs(automation_id, triggered_at DESC);

CREATE TABLE agent_task_memory (
    id                  TEXT PRIMARY KEY NOT NULL,
    project_id          TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    conversation_id     TEXT REFERENCES conversations(id) ON DELETE SET NULL,
    source_task_id      TEXT REFERENCES agent_tasks(id) ON DELETE SET NULL,
    memory_key          TEXT NOT NULL CHECK (length(trim(memory_key)) BETWEEN 1 AND 100),
    summary_text        TEXT NOT NULL CHECK (length(summary_text) BETWEEN 1 AND 8192),
    content_hash        TEXT NOT NULL CHECK (length(content_hash) = 64),
    created_at          INTEGER NOT NULL,
    updated_at          INTEGER NOT NULL,
    UNIQUE(project_id, memory_key)
);

CREATE INDEX idx_agent_task_memory_project ON agent_task_memory(project_id, updated_at DESC);

CREATE TABLE agent_notifications (
    id                  TEXT PRIMARY KEY NOT NULL,
    task_id             TEXT REFERENCES agent_tasks(id) ON DELETE CASCADE,
    automation_id       TEXT REFERENCES agent_automations(id) ON DELETE CASCADE,
    kind                TEXT NOT NULL CHECK (kind IN ('approval_needed', 'task_completed', 'task_failed', 'budget_warning', 'automation_triggered', 'automation_error', 'recovery_needed')),
    title               TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 160),
    body                TEXT NOT NULL DEFAULT '' CHECK (length(body) <= 2000),
    read_at             INTEGER,
    dismissed_at        INTEGER,
    created_at          INTEGER NOT NULL
);

CREATE INDEX idx_agent_notifications_unread ON agent_notifications(dismissed_at, read_at, created_at DESC);
