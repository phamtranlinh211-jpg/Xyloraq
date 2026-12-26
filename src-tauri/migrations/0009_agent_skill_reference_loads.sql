CREATE TABLE agent_skill_reference_loads (
    id              TEXT PRIMARY KEY NOT NULL,
    activation_id   TEXT NOT NULL REFERENCES agent_skill_activations(id) ON DELETE CASCADE,
    task_id         TEXT NOT NULL REFERENCES agent_tasks(id) ON DELETE CASCADE,
    agent_run_id    TEXT REFERENCES agent_runs(id) ON DELETE SET NULL,
    skill_id        TEXT REFERENCES skills(id) ON DELETE SET NULL,
    skill_name      TEXT NOT NULL CHECK (length(skill_name) BETWEEN 1 AND 64),
    relative_path   TEXT NOT NULL CHECK (length(relative_path) BETWEEN 1 AND 160),
    content_hash    TEXT NOT NULL CHECK (length(content_hash) = 64),
    size_bytes      INTEGER NOT NULL CHECK (size_bytes BETWEEN 0 AND 8192),
    loaded_at       INTEGER NOT NULL
);

CREATE INDEX idx_agent_skill_reference_loads_run
    ON agent_skill_reference_loads(agent_run_id, loaded_at DESC);
CREATE INDEX idx_agent_skill_reference_loads_task
    ON agent_skill_reference_loads(task_id, loaded_at DESC);
