-- Rollback for 0078: puts the legacy clone columns back with their archived values, and an
-- empty task_collaborators table (it had no rows when 0078 ran; 0078 refuses otherwise).

ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "delegated_from_task_id" uuid REFERENCES "tasks"("id") ON DELETE SET NULL;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "delegated_from_org_id" uuid REFERENCES "organizations"("id") ON DELETE SET NULL;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "delegated_to_org_id" uuid REFERENCES "organizations"("id") ON DELETE SET NULL;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "delegated_to_user_id" uuid REFERENCES "profiles"("user_id") ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS "idx_tasks_delegated_from" ON "tasks" ("delegated_from_task_id");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_tasks_delegated_from_org" ON "tasks" ("delegated_from_task_id", "org_id")
  WHERE "delegated_from_task_id" IS NOT NULL;

UPDATE tasks t SET
  delegated_from_task_id = a.delegated_from_task_id,
  delegated_from_org_id = a.delegated_from_org_id,
  delegated_to_org_id = a.delegated_to_org_id,
  delegated_to_user_id = a.delegated_to_user_id
FROM legacy_clone_archive a
WHERE a.task_id = t.id;

CREATE TABLE IF NOT EXISTS "task_collaborators" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "task_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "invited_by_user_id" uuid,
  "notes" text,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "idx_task_collaborators_task" ON "task_collaborators" ("task_id");
CREATE INDEX IF NOT EXISTS "idx_task_collaborators_user" ON "task_collaborators" ("user_id");
CREATE INDEX IF NOT EXISTS "idx_task_collaborators_invited_by" ON "task_collaborators" ("invited_by_user_id");
CREATE UNIQUE INDEX IF NOT EXISTS "idx_task_collaborators_unique" ON "task_collaborators" ("task_id", "user_id");

DROP TABLE IF EXISTS "legacy_clone_archive";
