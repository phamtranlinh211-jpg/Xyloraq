ALTER TABLE agent_runs
    ADD COLUMN usage_status TEXT NOT NULL DEFAULT 'unavailable'
    CHECK (usage_status IN ('unavailable', 'measured', 'estimated', 'partial'));

ALTER TABLE agent_runs
    ADD COLUMN prompt_price_per_token TEXT;

ALTER TABLE agent_runs
    ADD COLUMN completion_price_per_token TEXT;

CREATE INDEX idx_agent_runs_usage_budget
    ON agent_runs(status, max_tokens, max_cost_microusd, used_tokens, used_cost_microusd);
