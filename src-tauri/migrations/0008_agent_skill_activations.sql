CREATE TABLE agent_skill_activations (
    id              TEXT PRIMARY KEY NOT NULL,
    task_id         TEXT NOT NULL REFERENCES agent_tasks(id) ON DELETE CASCADE,
    agent_run_id    TEXT REFERENCES agent_runs(id) ON DELETE SET NULL,
    skill_id        TEXT REFERENCES skills(id) ON DELETE SET NULL,
    skill_name      TEXT NOT NULL CHECK (length(skill_name) BETWEEN 1 AND 64),
    source_path     TEXT NOT NULL,
    content_hash    TEXT NOT NULL CHECK (length(content_hash) = 64),
    activated_at    INTEGER NOT NULL
);

CREATE INDEX idx_agent_skill_activations_run
    ON agent_skill_activations(agent_run_id, activated_at DESC);
CREATE INDEX idx_agent_skill_activations_task
    ON agent_skill_activations(task_id, activated_at DESC);
