-- Migration: Multi-assignee on tasks via task_assignees join table
-- Date: 2026-07-26

-- ============================================================================
-- TASK_ASSIGNEES TABLE
-- Many-to-many: tasks can have multiple equal co-assignees (app enforces max)
-- ============================================================================

CREATE TABLE IF NOT EXISTS "task_assignees" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "task_id" UUID NOT NULL REFERENCES "tasks"("id") ON DELETE CASCADE,
  "user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "idx_task_assignees_task" ON "task_assignees" ("task_id");
CREATE INDEX IF NOT EXISTS "idx_task_assignees_user" ON "task_assignees" ("user_id");
CREATE UNIQUE INDEX IF NOT EXISTS "idx_task_assignees_unique" ON "task_assignees" ("task_id", "user_id");

-- Backfill from legacy single assignee_user_id
INSERT INTO "task_assignees" ("task_id", "user_id")
SELECT "id", "assignee_user_id"
FROM "tasks"
WHERE "assignee_user_id" IS NOT NULL
ON CONFLICT ("task_id", "user_id") DO NOTHING;

-- ============================================================================
-- RLS: recreate tasks_delete before dropping assignee_user_id
-- (Postgres refuses to drop a column referenced by a policy)
-- ============================================================================

DROP POLICY IF EXISTS tasks_delete ON public.tasks;

CREATE POLICY tasks_delete ON public.tasks
  FOR DELETE
  USING (
    can_write_workspace(workspace_id)
    AND (
      EXISTS (
        SELECT 1 FROM public.task_assignees ta
        WHERE ta.task_id = tasks.id
          AND ta.user_id = auth.uid()
      )
      OR can_manage_workspace(workspace_id)
    )
  );

-- Drop legacy column + indexes
DROP INDEX IF EXISTS "tasks_assignee_idx";
DROP INDEX IF EXISTS "idx_tasks_workspace_assignee";
ALTER TABLE "tasks" DROP COLUMN IF EXISTS "assignee_user_id";

-- ============================================================================
-- DELEGATION HISTORY: scalar from/to → uuid[] arrays
-- ============================================================================

ALTER TABLE "task_delegation_history"
  ADD COLUMN IF NOT EXISTS "from_assignee_user_ids" UUID[] NOT NULL DEFAULT '{}';

ALTER TABLE "task_delegation_history"
  ADD COLUMN IF NOT EXISTS "to_assignee_user_ids" UUID[] NOT NULL DEFAULT '{}';

-- Backfill scalar columns into single-element arrays (only when arrays are still empty)
UPDATE "task_delegation_history"
SET "from_assignee_user_ids" = ARRAY["from_assignee_user_id"]
WHERE "from_assignee_user_id" IS NOT NULL
  AND cardinality("from_assignee_user_ids") = 0;

UPDATE "task_delegation_history"
SET "to_assignee_user_ids" = ARRAY["to_assignee_user_id"]
WHERE "to_assignee_user_id" IS NOT NULL
  AND cardinality("to_assignee_user_ids") = 0;

ALTER TABLE "task_delegation_history" DROP COLUMN IF EXISTS "from_assignee_user_id";
ALTER TABLE "task_delegation_history" DROP COLUMN IF EXISTS "to_assignee_user_id";
