CREATE TABLE agent_task_summaries (
    task_id TEXT PRIMARY KEY NOT NULL REFERENCES agent_tasks(id) ON DELETE CASCADE,
    provider TEXT NOT NULL CHECK (length(provider) BETWEEN 1 AND 40),
    model TEXT NOT NULL CHECK (length(model) BETWEEN 1 AND 300),
    summary TEXT NOT NULL CHECK (length(summary) BETWEEN 1 AND 8000),
    child_count INTEGER NOT NULL CHECK (child_count BETWEEN 1 AND 8),
    updated_at INTEGER NOT NULL
);
