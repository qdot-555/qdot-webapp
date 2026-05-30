ALTER TABLE tasks
ADD COLUMN IF NOT EXISTS original_estimate_minutes integer;

ALTER TABLE tasks
ADD COLUMN IF NOT EXISTS remaining_estimate_minutes integer;

CREATE TABLE IF NOT EXISTS task_worklogs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL,
  org_id uuid,
  workspace_id uuid,
  author_user_id uuid NOT NULL,
  started_at timestamptz NOT NULL,
  minutes_spent integer NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_task_worklogs_task
  ON task_worklogs (task_id);

CREATE INDEX IF NOT EXISTS idx_task_worklogs_workspace
  ON task_worklogs (workspace_id);

CREATE INDEX IF NOT EXISTS idx_task_worklogs_author
  ON task_worklogs (author_user_id);

CREATE INDEX IF NOT EXISTS idx_task_worklogs_started_at
  ON task_worklogs (started_at);
