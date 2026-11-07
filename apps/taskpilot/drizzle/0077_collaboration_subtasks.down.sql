-- Rollback for 0077: collaboration subtasks.
-- Refuses while collaboration subtasks or on-hold edges exist: those rows have no meaning in the
-- previous model. Stop or remove them first. The event history is dropped with its table.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM tasks WHERE parent_task_id IS NOT NULL)
     OR EXISTS (SELECT 1 FROM task_delegations WHERE status = 'on_hold') THEN
    RAISE EXCEPTION '0077 rollback: collaboration subtasks or on-hold collaborations still exist';
  END IF;
END $$;

DROP TRIGGER IF EXISTS "trg_task_delegations_record_event" ON "task_delegations";
DROP FUNCTION IF EXISTS task_delegations_record_event();
DROP TRIGGER IF EXISTS "trg_task_delegation_events_append_only" ON "task_delegation_events";
DROP TABLE IF EXISTS "task_delegation_events";
DROP FUNCTION IF EXISTS task_delegation_events_append_only();

DROP INDEX IF EXISTS "uq_active_task_delegation_org";
CREATE UNIQUE INDEX "uq_active_task_delegation_org"
  ON "task_delegations" ("task_id", "delegated_to_org_id")
  WHERE "status" IN ('pending', 'active');

ALTER TABLE "task_delegations" DROP COLUMN IF EXISTS "to_org_name";
ALTER TABLE "task_delegations" DROP COLUMN IF EXISTS "from_org_name";
ALTER TABLE "task_delegations" DROP COLUMN IF EXISTS "continues_from_id";
ALTER TABLE "task_delegations" DROP COLUMN IF EXISTS "ended_at";
ALTER TABLE "task_delegations" DROP COLUMN IF EXISTS "ended_by_user_id";
ALTER TABLE "task_delegations" DROP COLUMN IF EXISTS "ended_by_org_id";
ALTER TABLE "task_delegations" DROP COLUMN IF EXISTS "ended_reason";
ALTER TABLE "task_delegations" DROP COLUMN IF EXISTS "waiting_note";
ALTER TABLE "task_delegations" DROP CONSTRAINT IF EXISTS "task_delegations_status_check";
ALTER TABLE "task_delegations" ADD CONSTRAINT "task_delegations_status_check"
  CHECK ("status" IN ('pending', 'active', 'declined', 'revoked'));

ALTER TABLE "columns" DROP COLUMN IF EXISTS "created_by_org_id";
ALTER TABLE "boards" DROP CONSTRAINT IF EXISTS "boards_kind_check";
ALTER TABLE "boards" DROP COLUMN IF EXISTS "kind";

DROP INDEX IF EXISTS "idx_tasks_root_task";
DROP INDEX IF EXISTS "idx_tasks_parent_task";
ALTER TABLE "tasks" DROP COLUMN IF EXISTS "root_task_id";
ALTER TABLE "tasks" DROP COLUMN IF EXISTS "parent_task_id";
