-- P7: Integrated browser sessions/history, remote Streamable HTTP MCP endpoints,
-- bounded Skill asset provenance, and plugin manifest trust/revocation registry.

CREATE TABLE mcp_remote_endpoints (
    server_id           TEXT PRIMARY KEY NOT NULL REFERENCES mcp_servers(id) ON DELETE CASCADE,
    endpoint_url        TEXT NOT NULL CHECK (length(trim(endpoint_url)) BETWEEN 8 AND 2048),
    allowed_origin      TEXT NOT NULL CHECK (length(trim(allowed_origin)) BETWEEN 8 AND 512),
    credential_key      TEXT CHECK (credential_key IS NULL OR length(trim(credential_key)) BETWEEN 1 AND 128),
    allow_loopback      INTEGER NOT NULL DEFAULT 0 CHECK (allow_loopback IN (0, 1)),
    protocol_version    TEXT,
    last_session_id     TEXT,
    last_connected_at   INTEGER,
    updated_at          INTEGER NOT NULL
);

CREATE TABLE browser_sessions (
    id                  TEXT PRIMARY KEY NOT NULL,
    task_id             TEXT REFERENCES agent_tasks(id) ON DELETE SET NULL,
    current_url         TEXT NOT NULL CHECK (length(current_url) BETWEEN 8 AND 2048),
    origin              TEXT NOT NULL CHECK (length(origin) BETWEEN 8 AND 512),
    title               TEXT,
    status              TEXT NOT NULL CHECK (status IN ('active', 'closed', 'error')),
    last_fetched_at     INTEGER NOT NULL,
    last_status_code    INTEGER,
    content_hash        TEXT CHECK (content_hash IS NULL OR length(content_hash) = 64),
    updated_at          INTEGER NOT NULL
);

CREATE INDEX idx_browser_sessions_task ON browser_sessions(task_id, updated_at DESC);

CREATE TABLE browser_navigations (
    id                  TEXT PRIMARY KEY NOT NULL,
    session_id          TEXT NOT NULL REFERENCES browser_sessions(id) ON DELETE CASCADE,
    task_id             TEXT REFERENCES agent_tasks(id) ON DELETE SET NULL,
    url                 TEXT NOT NULL CHECK (length(url) BETWEEN 8 AND 2048),
    origin              TEXT NOT NULL CHECK (length(origin) BETWEEN 8 AND 512),
    method              TEXT NOT NULL DEFAULT 'GET' CHECK (method IN ('GET')),
    status_code         INTEGER,
    content_type        TEXT,
    content_bytes       INTEGER NOT NULL DEFAULT 0 CHECK (content_bytes >= 0),
    content_hash        TEXT CHECK (content_hash IS NULL OR length(content_hash) = 64),
    error_message       TEXT,
    created_at          INTEGER NOT NULL
);

CREATE INDEX idx_browser_navigations_session ON browser_navigations(session_id, created_at DESC);
CREATE INDEX idx_browser_navigations_task ON browser_navigations(task_id, created_at DESC);

CREATE TABLE skill_assets (
    id                  TEXT PRIMARY KEY NOT NULL,
    skill_id            TEXT NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
    relative_path       TEXT NOT NULL CHECK (length(trim(relative_path)) BETWEEN 1 AND 128),
    asset_kind          TEXT NOT NULL CHECK (length(trim(asset_kind)) BETWEEN 1 AND 32),
    size_bytes          INTEGER NOT NULL CHECK (size_bytes BETWEEN 0 AND 65536),
    content_hash        TEXT NOT NULL CHECK (length(content_hash) = 64),
    provenance          TEXT NOT NULL CHECK (length(trim(provenance)) BETWEEN 1 AND 256),
    discovered_at       INTEGER NOT NULL,
    UNIQUE(skill_id, relative_path)
);

CREATE INDEX idx_skill_assets_skill ON skill_assets(skill_id, relative_path);

CREATE TABLE plugin_manifests (
    id                  TEXT PRIMARY KEY NOT NULL,
    name                TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
    version             TEXT NOT NULL CHECK (length(trim(version)) BETWEEN 1 AND 40),
    source_kind         TEXT NOT NULL CHECK (source_kind IN ('local_manifest', 'remote_https', 'bundled')),
    source_origin       TEXT NOT NULL CHECK (length(trim(source_origin)) BETWEEN 1 AND 512),
    content_hash        TEXT NOT NULL CHECK (length(content_hash) = 64),
    capabilities_json   TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(capabilities_json)),
    trusted             INTEGER NOT NULL DEFAULT 0 CHECK (trusted IN (0, 1)),
    enabled             INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
    installed_at        INTEGER NOT NULL,
    updated_at          INTEGER NOT NULL,
    CHECK (enabled = 0 OR trusted = 1)
);

CREATE INDEX idx_plugin_manifests_updated ON plugin_manifests(updated_at DESC);
