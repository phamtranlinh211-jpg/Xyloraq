CREATE TABLE provider_accounts (
    id          TEXT PRIMARY KEY NOT NULL,
    provider    TEXT NOT NULL CHECK (provider IN ('openai', 'gemini', 'anthropic', 'groq', 'openrouter', 'custom')),
    label       TEXT NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 80),
    base_url    TEXT NOT NULL CHECK (length(trim(base_url)) BETWEEN 8 AND 500),
    is_default  INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
    created_at  INTEGER NOT NULL,
    updated_at  INTEGER NOT NULL,
    UNIQUE(provider, label)
);

CREATE UNIQUE INDEX idx_provider_accounts_one_default
    ON provider_accounts(provider)
    WHERE is_default = 1;

CREATE INDEX idx_provider_accounts_provider_updated
    ON provider_accounts(provider, updated_at DESC);

-- Preserve the OpenAI key namespace used by v0.2-v0.5 (`provider.openai.default`).
INSERT OR IGNORE INTO provider_accounts (
    id, provider, label, base_url, is_default, created_at, updated_at
) VALUES (
    'default', 'openai', 'OpenAI default', 'https://api.openai.com/v1', 1,
    CAST(strftime('%s', 'now') AS INTEGER) * 1000,
    CAST(strftime('%s', 'now') AS INTEGER) * 1000
);
