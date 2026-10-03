-- Migration 0065: cross-org delegation and upstream assignee locking
-- Date: 2026-09-19 / 2026-10-03

-- 1. Add columns to task_assignees
ALTER TABLE "task_assignees"
  ADD COLUMN IF NOT EXISTS "is_upstream_locked" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS "source_org_id" UUID REFERENCES "organizations"("id") ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS "idx_task_assignees_source_org" ON "task_assignees" ("source_org_id");

-- 2. Add cross-org delegation columns to tasks
ALTER TABLE "tasks"
  ADD COLUMN IF NOT EXISTS "delegated_from_task_id" UUID REFERENCES "tasks"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "delegated_from_org_id" UUID REFERENCES "organizations"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "delegated_to_org_id" UUID REFERENCES "organizations"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "delegated_to_user_id" UUID REFERENCES "profiles"("user_id") ON DELETE SET NULL;

-- 3. Create indexes for delegated tasks
CREATE INDEX IF NOT EXISTS "idx_tasks_delegated_from" ON "tasks" ("delegated_from_task_id");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_tasks_delegated_from_org" ON "tasks" ("delegated_from_task_id", "org_id") WHERE "delegated_from_task_id" IS NOT NULL;
