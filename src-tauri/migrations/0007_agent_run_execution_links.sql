ALTER TABLE tool_executions
    ADD COLUMN agent_run_id TEXT REFERENCES agent_runs(id) ON DELETE SET NULL;

CREATE INDEX idx_tool_executions_agent_run_status
    ON tool_executions(agent_run_id, status, created_at);
