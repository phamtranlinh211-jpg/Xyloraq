-- P9.5: Audit journal for capability-scoped declarative plugin actions.
-- Xyloraq intentionally never executes arbitrary native plugin code.

CREATE TABLE plugin_executions (
    id              TEXT PRIMARY KEY NOT NULL,
    plugin_id       TEXT NOT NULL REFERENCES plugin_manifests(id) ON DELETE CASCADE,
    action_kind     TEXT NOT NULL CHECK (action_kind IN ('read_workspace_file', 'fetch_browser_snapshot', 'list_skill_assets')),
    target_ref      TEXT NOT NULL CHECK (length(target_ref) <= 2048),
    status          TEXT NOT NULL CHECK (status IN ('succeeded', 'failed', 'denied')),
    result_json     TEXT,
    error_message   TEXT,
    executed_at     INTEGER NOT NULL
);

CREATE INDEX idx_plugin_executions_plugin ON plugin_executions(plugin_id, executed_at DESC);
