ALTER TABLE conversations ADD COLUMN pinned_at INTEGER;
ALTER TABLE conversations ADD COLUMN archived_at INTEGER;
ALTER TABLE conversations ADD COLUMN locked_at INTEGER;

CREATE INDEX idx_conversations_pinned
    ON conversations(pinned_at DESC, updated_at DESC)
    WHERE pinned_at IS NOT NULL;

CREATE INDEX idx_conversations_archived
    ON conversations(archived_at DESC, updated_at DESC)
    WHERE archived_at IS NOT NULL;
