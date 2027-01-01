-- P9: Background automation lifecycle sync, awaiting_approval run state,
-- bounded retry metadata, and explicit plugin runtime provenance note.

ALTER TABLE agent_automations
    ADD COLUMN consecutive_failures INTEGER NOT NULL DEFAULT 0 CHECK (consecutive_failures >= 0);

ALTER TABLE agent_automations
    ADD COLUMN max_retries INTEGER NOT NULL DEFAULT 2 CHECK (max_retries BETWEEN 0 AND 5);

CREATE TABLE agent_automation_runs_v2 (
    id                  TEXT PRIMARY KEY NOT NULL,
    automation_id       TEXT NOT NULL REFERENCES agent_automations(id) ON DELETE CASCADE,
    task_id             TEXT REFERENCES agent_tasks(id) ON DELETE SET NULL,
    status              TEXT NOT NULL CHECK (status IN ('scheduled', 'queued', 'running', 'awaiting_approval', 'completed', 'failed', 'cancelled', 'skipped', 'interrupted')),
    message             TEXT NOT NULL DEFAULT '' CHECK (length(message) <= 2000),
    attempt_count       INTEGER NOT NULL DEFAULT 1 CHECK (attempt_count >= 1),
    next_retry_at       INTEGER,
    triggered_at        INTEGER NOT NULL,
    finished_at         INTEGER
);

INSERT INTO agent_automation_runs_v2 (id, automation_id, task_id, status, message, attempt_count, next_retry_at, triggered_at, finished_at)
SELECT id, automation_id, task_id, status, message, 1, NULL, triggered_at, finished_at
FROM agent_automation_runs;

DROP TABLE agent_automation_runs;
ALTER TABLE agent_automation_runs_v2 RENAME TO agent_automation_runs;

CREATE INDEX idx_agent_automation_runs_automation ON agent_automation_runs(automation_id, triggered_at DESC);
CREATE INDEX idx_agent_automation_runs_task ON agent_automation_runs(task_id);

-- Track explicit plugin verification state for P9.5 without executing native code.
ALTER TABLE plugin_manifests
    ADD COLUMN last_verified_hash TEXT;
ALTER TABLE plugin_manifests
    ADD COLUMN last_verified_at INTEGER;
