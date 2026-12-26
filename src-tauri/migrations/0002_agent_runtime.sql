CREATE TABLE project_permissions (
    project_id      TEXT PRIMARY KEY NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    read_access     INTEGER NOT NULL DEFAULT 0 CHECK (read_access IN (0, 1)),
    write_access    INTEGER NOT NULL DEFAULT 0 CHECK (write_access IN (0, 1)),
    updated_at      INTEGER NOT NULL,
    CHECK (write_access = 0 OR read_access = 1)
);

CREATE TABLE agent_tasks (
    id              TEXT PRIMARY KEY NOT NULL,
    project_id      TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    conversation_id TEXT REFERENCES conversations(id) ON DELETE SET NULL,
    title           TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 160),
    goal            TEXT NOT NULL CHECK (length(trim(goal)) BETWEEN 1 AND 12000),
    mode            TEXT NOT NULL CHECK (mode IN ('plan', 'agent', 'goal')),
    status          TEXT NOT NULL CHECK (status IN ('queued', 'planning', 'ready', 'running', 'awaiting_approval', 'paused', 'completed', 'failed', 'cancelled', 'interrupted')),
    created_at      INTEGER NOT NULL,
    updated_at      INTEGER NOT NULL,
    started_at      INTEGER,
    finished_at     INTEGER
);

CREATE INDEX idx_agent_tasks_project_updated ON agent_tasks(project_id, updated_at DESC);
CREATE INDEX idx_agent_tasks_conversation ON agent_tasks(conversation_id, updated_at DESC);

CREATE TABLE agent_steps (
    id              TEXT PRIMARY KEY NOT NULL,
    task_id         TEXT NOT NULL REFERENCES agent_tasks(id) ON DELETE CASCADE,
    position        INTEGER NOT NULL CHECK (position BETWEEN 1 AND 100),
    title           TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 180),
    description     TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 4000),
    status          TEXT NOT NULL CHECK (status IN ('pending', 'running', 'awaiting_approval', 'completed', 'failed', 'skipped', 'interrupted')),
    result_summary  TEXT,
    created_at      INTEGER NOT NULL,
    updated_at      INTEGER NOT NULL,
    UNIQUE(task_id, position)
);

CREATE INDEX idx_agent_steps_task_position ON agent_steps(task_id, position);

CREATE TABLE tool_executions (
    id                  TEXT PRIMARY KEY NOT NULL,
    task_id             TEXT NOT NULL REFERENCES agent_tasks(id) ON DELETE CASCADE,
    step_id             TEXT REFERENCES agent_steps(id) ON DELETE SET NULL,
    tool_name           TEXT NOT NULL CHECK (length(tool_name) <= 100),
    arguments_json      TEXT NOT NULL CHECK (length(arguments_json) <= 1048576),
    idempotency_key     TEXT NOT NULL UNIQUE,
    status              TEXT NOT NULL CHECK (status IN ('proposed', 'awaiting_approval', 'approved', 'running', 'succeeded', 'failed', 'denied', 'unknown', 'cancelled')),
    result_json         TEXT,
    error_message       TEXT,
    created_at          INTEGER NOT NULL,
    updated_at          INTEGER NOT NULL,
    started_at          INTEGER,
    finished_at         INTEGER
);

CREATE INDEX idx_tool_executions_task_created ON tool_executions(task_id, created_at);
CREATE INDEX idx_tool_executions_status ON tool_executions(status, updated_at);

CREATE TABLE tool_approvals (
    id                  TEXT PRIMARY KEY NOT NULL,
    task_id             TEXT NOT NULL REFERENCES agent_tasks(id) ON DELETE CASCADE,
    tool_execution_id  TEXT NOT NULL UNIQUE REFERENCES tool_executions(id) ON DELETE CASCADE,
    summary             TEXT NOT NULL CHECK (length(trim(summary)) BETWEEN 1 AND 1000),
    status              TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'denied', 'expired', 'cancelled')),
    created_at          INTEGER NOT NULL,
    decided_at          INTEGER
);

CREATE INDEX idx_tool_approvals_status_created ON tool_approvals(status, created_at);
