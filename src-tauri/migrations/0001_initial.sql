CREATE TABLE projects (
    id              TEXT PRIMARY KEY NOT NULL,
    name            TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
    root_path       TEXT NOT NULL UNIQUE COLLATE NOCASE,
    instructions    TEXT NOT NULL DEFAULT '',
    created_at      INTEGER NOT NULL,
    updated_at      INTEGER NOT NULL,
    last_opened_at  INTEGER
);

CREATE INDEX idx_projects_updated_at ON projects(updated_at DESC);

CREATE TABLE conversations (
    id          TEXT PRIMARY KEY NOT NULL,
    project_id  TEXT REFERENCES projects(id) ON DELETE SET NULL,
    title       TEXT NOT NULL DEFAULT 'New conversation' CHECK (length(trim(title)) BETWEEN 1 AND 200),
    created_at  INTEGER NOT NULL,
    updated_at  INTEGER NOT NULL
);

CREATE INDEX idx_conversations_updated_at ON conversations(updated_at DESC);
CREATE INDEX idx_conversations_project_id ON conversations(project_id, updated_at DESC);

CREATE TABLE messages (
    id             TEXT PRIMARY KEY NOT NULL,
    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    role           TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    content        TEXT NOT NULL DEFAULT '',
    status         TEXT NOT NULL CHECK (status IN ('streaming', 'complete', 'error', 'cancelled')),
    model          TEXT,
    error_message  TEXT,
    created_at     INTEGER NOT NULL,
    updated_at     INTEGER NOT NULL
);

CREATE INDEX idx_messages_conversation_created ON messages(conversation_id, created_at, id);

CREATE TABLE attachments (
    id              TEXT PRIMARY KEY NOT NULL,
    project_id      TEXT REFERENCES projects(id) ON DELETE SET NULL,
    conversation_id TEXT REFERENCES conversations(id) ON DELETE SET NULL,
    display_name    TEXT NOT NULL,
    file_path       TEXT NOT NULL,
    extension       TEXT,
    size_bytes      INTEGER NOT NULL CHECK (size_bytes >= 0),
    mime_type       TEXT,
    added_at        INTEGER NOT NULL
);

CREATE INDEX idx_attachments_added_at ON attachments(added_at DESC);
CREATE INDEX idx_attachments_project_id ON attachments(project_id, added_at DESC);

CREATE TABLE task_checkpoints (
    task_id         TEXT PRIMARY KEY NOT NULL,
    conversation_id TEXT REFERENCES conversations(id) ON DELETE SET NULL,
    status          TEXT NOT NULL CHECK (status IN ('running', 'paused', 'completed', 'failed')),
    state_json      TEXT NOT NULL CHECK (length(state_json) <= 1048576),
    created_at      INTEGER NOT NULL,
    updated_at      INTEGER NOT NULL
);

CREATE INDEX idx_task_checkpoints_conversation ON task_checkpoints(conversation_id, updated_at DESC);
