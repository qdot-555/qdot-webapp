-- Supports workload aggregation: filter by workspace_id and group by assignee_user_id.
CREATE INDEX IF NOT EXISTS idx_tasks_workspace_assignee ON tasks (workspace_id, assignee_user_id);
