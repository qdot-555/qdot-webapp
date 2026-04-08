ALTER TABLE columns
ADD COLUMN IF NOT EXISTS column_kind text NOT NULL DEFAULT 'active';

UPDATE columns
SET column_kind = CASE
  WHEN lower(name) IN ('done', 'completed', 'complete', 'closed') THEN 'done'
  WHEN lower(name) IN ('to do', 'todo', 'backlog') THEN 'backlog'
  ELSE 'active'
END
WHERE column_kind = 'active';

ALTER TABLE tasks
ADD COLUMN IF NOT EXISTS completed_at timestamptz;

UPDATE tasks t
SET completed_at = COALESCE(t.completed_at, t.updated_at, t.created_at)
FROM columns c
WHERE c.id = t.column_id
  AND c.column_kind = 'done'
  AND t.completed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_tasks_completed_at ON tasks (completed_at);

CREATE TABLE IF NOT EXISTS workload_capacity_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  user_id uuid NOT NULL,
  weekly_task_capacity integer NOT NULL DEFAULT 12,
  availability_percent integer NOT NULL DEFAULT 100,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_workload_capacity_workspace
  ON workload_capacity_profiles (workspace_id);

CREATE INDEX IF NOT EXISTS idx_workload_capacity_user
  ON workload_capacity_profiles (user_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_workload_capacity_workspace_user
  ON workload_capacity_profiles (workspace_id, user_id);
