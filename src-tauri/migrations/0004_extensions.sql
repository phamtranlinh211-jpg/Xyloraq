CREATE TABLE mcp_servers (
    id                  TEXT PRIMARY KEY NOT NULL,
    name                TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
    transport           TEXT NOT NULL DEFAULT 'stdio' CHECK (transport = 'stdio'),
    command             TEXT NOT NULL CHECK (length(trim(command)) BETWEEN 1 AND 512),
    args_json           TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(args_json)),
    working_directory   TEXT,
    env_keys_json       TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(env_keys_json)),
    enabled             INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
    trusted             INTEGER NOT NULL DEFAULT 0 CHECK (trusted IN (0, 1)),
    created_at          INTEGER NOT NULL,
    updated_at          INTEGER NOT NULL
);

CREATE INDEX idx_mcp_servers_updated ON mcp_servers(updated_at DESC);

CREATE TABLE mcp_tools (
    id                  TEXT PRIMARY KEY NOT NULL,
    server_id           TEXT NOT NULL REFERENCES mcp_servers(id) ON DELETE CASCADE,
    tool_name           TEXT NOT NULL CHECK (length(tool_name) BETWEEN 1 AND 128),
    title               TEXT,
    description         TEXT,
    input_schema_json   TEXT NOT NULL CHECK (json_valid(input_schema_json)),
    annotations_json    TEXT CHECK (annotations_json IS NULL OR json_valid(annotations_json)),
    discovered_at       INTEGER NOT NULL,
    UNIQUE(server_id, tool_name)
);

CREATE INDEX idx_mcp_tools_server ON mcp_tools(server_id, tool_name);

CREATE TABLE mcp_tool_approvals (
    id                  TEXT PRIMARY KEY NOT NULL,
    server_id           TEXT NOT NULL REFERENCES mcp_servers(id) ON DELETE CASCADE,
    tool_name           TEXT NOT NULL,
    arguments_json      TEXT NOT NULL CHECK (json_valid(arguments_json)),
    status              TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'denied', 'running', 'succeeded', 'failed', 'unknown', 'cancelled')),
    result_json         TEXT CHECK (result_json IS NULL OR json_valid(result_json)),
    error_message       TEXT,
    created_at          INTEGER NOT NULL,
    updated_at          INTEGER NOT NULL,
    started_at          INTEGER,
    finished_at         INTEGER
);

CREATE INDEX idx_mcp_approvals_status ON mcp_tool_approvals(status, created_at DESC);

CREATE TABLE skills (
    id                  TEXT PRIMARY KEY NOT NULL,
    name                TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 64),
    description         TEXT NOT NULL CHECK (length(description) BETWEEN 1 AND 1024),
    scope               TEXT NOT NULL CHECK (scope IN ('user', 'project', 'app')),
    project_id          TEXT REFERENCES projects(id) ON DELETE CASCADE,
    source_path         TEXT NOT NULL UNIQUE,
    trusted             INTEGER NOT NULL DEFAULT 0 CHECK (trusted IN (0, 1)),
    enabled             INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
    compatibility       TEXT,
    source_root_path    TEXT NOT NULL,
    content_hash        TEXT NOT NULL CHECK (length(content_hash) = 64),
    last_scanned_at     INTEGER NOT NULL,
    CHECK (enabled = 0 OR trusted = 1)
);

CREATE INDEX idx_skills_scope ON skills(scope, project_id, name);
