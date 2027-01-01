ALTER TABLE agent_tasks
    ADD COLUMN parent_task_id TEXT
    REFERENCES agent_tasks(id) ON DELETE SET NULL;

CREATE INDEX idx_agent_tasks_parent_status
    ON agent_tasks(parent_task_id, status, updated_at);

CREATE TABLE agent_task_dependencies (
    task_id TEXT NOT NULL REFERENCES agent_tasks(id) ON DELETE CASCADE,
    depends_on_task_id TEXT NOT NULL REFERENCES agent_tasks(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (task_id, depends_on_task_id),
    CHECK (task_id <> depends_on_task_id)
);

CREATE INDEX idx_agent_task_dependencies_parent
    ON agent_task_dependencies(depends_on_task_id, task_id);
