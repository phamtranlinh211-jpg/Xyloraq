ALTER TABLE agent_runs
    ADD COLUMN base_actions_completed INTEGER NOT NULL DEFAULT 0
    CHECK (base_actions_completed BETWEEN 0 AND 10000);
