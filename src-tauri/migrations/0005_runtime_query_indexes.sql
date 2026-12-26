-- Composite indexes for hot Agent and MCP read/cleanup paths.
-- Keep existing single-purpose status indexes for startup recovery.
CREATE INDEX idx_agent_tasks_updated
    ON agent_tasks(updated_at DESC);

CREATE INDEX idx_tool_approvals_task_status
    ON tool_approvals(task_id, status);

CREATE INDEX idx_tool_approvals_task_created
    ON tool_approvals(task_id, created_at DESC);

CREATE INDEX idx_mcp_approvals_server_created
    ON mcp_tool_approvals(server_id, created_at DESC);

CREATE INDEX idx_mcp_approvals_server_status
    ON mcp_tool_approvals(server_id, status);

-- Disconnect/revoke checks only need to know whether a running call exists.
-- A partial index avoids scanning the full per-server approval history.
CREATE INDEX idx_mcp_approvals_server_running
    ON mcp_tool_approvals(server_id)
    WHERE status = 'running';
