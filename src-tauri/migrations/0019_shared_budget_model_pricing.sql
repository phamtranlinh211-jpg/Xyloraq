ALTER TABLE agent_task_shared_budgets
    ADD COLUMN prompt_price_per_token TEXT;

ALTER TABLE agent_task_shared_budgets
    ADD COLUMN completion_price_per_token TEXT;
