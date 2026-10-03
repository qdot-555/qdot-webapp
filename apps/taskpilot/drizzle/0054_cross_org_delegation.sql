-- Migration: cross-org delegation and upstream assignee locking
-- Date: 2026-09-19

-- 1. Add columns to task_assignees
ALTER TABLE "task_assignees"
  ADD COLUMN IF NOT EXISTS "is_upstream_locked" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS "source_org_id" UUID REFERENCES "organizations"("id") ON DELETE SET NULL;

-- 2. Add cross-org delegation columns to tasks
ALTER TABLE "tasks"
  ADD COLUMN IF NOT EXISTS "delegated_from_task_id" UUID REFERENCES "tasks"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "delegated_from_org_id" UUID REFERENCES "organizations"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "delegated_to_org_id" UUID REFERENCES "organizations"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "delegated_to_user_id" UUID;

-- 3. Create index for delegated tasks
CREATE INDEX IF NOT EXISTS "idx_tasks_delegated_from" ON "tasks" ("delegated_from_task_id");
