CREATE TABLE workspace_scopes (
    id              TEXT PRIMARY KEY NOT NULL,
    project_id      TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    canonical_path  TEXT NOT NULL CHECK (length(trim(canonical_path)) BETWEEN 1 AND 32768),
    display_name    TEXT NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 260),
    read_access     INTEGER NOT NULL DEFAULT 1 CHECK (read_access IN (0, 1)),
    write_access    INTEGER NOT NULL DEFAULT 0 CHECK (write_access IN (0, 1)),
    created_at      INTEGER NOT NULL,
    updated_at      INTEGER NOT NULL,
    revoked_at      INTEGER,
    CHECK (write_access = 0 OR read_access = 1)
);

CREATE UNIQUE INDEX idx_workspace_scopes_active_path
    ON workspace_scopes(project_id, canonical_path)
    WHERE revoked_at IS NULL;

CREATE INDEX idx_workspace_scopes_project_updated
    ON workspace_scopes(project_id, updated_at DESC);

ALTER TABLE agent_tasks
    ADD COLUMN workspace_scope_id TEXT REFERENCES workspace_scopes(id) ON DELETE SET NULL;

CREATE INDEX idx_agent_tasks_workspace_scope
    ON agent_tasks(workspace_scope_id, updated_at DESC)
    WHERE workspace_scope_id IS NOT NULL;
