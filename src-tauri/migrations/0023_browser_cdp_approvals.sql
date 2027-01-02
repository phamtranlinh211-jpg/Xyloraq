-- P9.4: Single-use server-side approval journal for isolated CDP browser
-- side-effect actions (click, fill, submit, eval_js).

CREATE TABLE browser_action_approvals (
    id              TEXT PRIMARY KEY NOT NULL,
    session_id      TEXT NOT NULL,
    action_kind     TEXT NOT NULL CHECK (action_kind IN ('click', 'fill', 'submit', 'eval_js')),
    selector        TEXT NOT NULL DEFAULT '' CHECK (length(selector) <= 512),
    action_value    TEXT NOT NULL DEFAULT '' CHECK (length(action_value) <= 4096),
    status          TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'denied', 'running', 'succeeded', 'failed', 'unknown')),
    result_json     TEXT,
    error_message   TEXT,
    created_at      INTEGER NOT NULL,
    decided_at      INTEGER,
    finished_at     INTEGER
);

CREATE INDEX idx_browser_action_approvals_session ON browser_action_approvals(session_id, created_at DESC);
