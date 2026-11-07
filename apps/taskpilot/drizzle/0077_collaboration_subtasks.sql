-- Migration 0077: collaboration subtasks.
-- A collaboration between two organizations on a task is a subtask of that task: a real task row,
-- owned by the delegating organization, on its own collaboration board, delegated to the partner
-- by one root edge in task_delegations (task_id = the subtask). The tree of collaborations is the
-- tree of tasks (parent_task_id / root_task_id); parent and subtask never sync.
--
-- * tasks.parent_task_id / root_task_id: nullable, NULL on every existing row. Default (NO ACTION)
--   foreign keys: a task that has collaboration subtasks cannot be deleted from under them.
-- * boards.kind: 'collaboration' boards hold one subtask each and stay out of normal board lists.
-- * columns.created_by_org_id: on a collaboration board, the organization that added the column.
-- * task_delegations: new status 'on_hold' (prepared by the delegating org, not yet shown to the
--   partner); end-of-collaboration record (reason, who, when); continuation link; org-name snapshots.
--   'revoked' keeps its value and means stopped / withdrawn.
-- * task_delegation_events: append-only history of every collaboration. Written by a trigger on
--   task_delegations, so every code path records it. No foreign key to task_delegations: the
--   record outlives the edge. Updates and deletes are refused by trigger.
--
-- Rollback: see 0077_collaboration_subtasks.down.sql.

ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "parent_task_id" uuid REFERENCES "tasks"("id");
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "root_task_id" uuid REFERENCES "tasks"("id");
CREATE INDEX IF NOT EXISTS "idx_tasks_parent_task" ON "tasks" ("parent_task_id") WHERE "parent_task_id" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "idx_tasks_root_task" ON "tasks" ("root_task_id") WHERE "root_task_id" IS NOT NULL;

ALTER TABLE "boards" ADD COLUMN IF NOT EXISTS "kind" text NOT NULL DEFAULT 'standard';

-- Who added a column of a collaboration board: only that organization renames or removes it
-- (both add). NULL on every ordinary board's columns.
ALTER TABLE "columns" ADD COLUMN IF NOT EXISTS "created_by_org_id" uuid
  REFERENCES "organizations"("id") ON DELETE SET NULL;
ALTER TABLE "boards" DROP CONSTRAINT IF EXISTS "boards_kind_check";
ALTER TABLE "boards" ADD CONSTRAINT "boards_kind_check" CHECK ("kind" IN ('standard', 'collaboration'));

ALTER TABLE "task_delegations" DROP CONSTRAINT IF EXISTS "task_delegations_status_check";
ALTER TABLE "task_delegations" ADD CONSTRAINT "task_delegations_status_check"
  CHECK ("status" IN ('on_hold', 'pending', 'active', 'declined', 'revoked'));

ALTER TABLE "task_delegations" ADD COLUMN IF NOT EXISTS "waiting_note" text;
ALTER TABLE "task_delegations" ADD COLUMN IF NOT EXISTS "ended_reason" text;
ALTER TABLE "task_delegations" ADD COLUMN IF NOT EXISTS "ended_by_org_id" uuid
  REFERENCES "organizations"("id") ON DELETE SET NULL;
ALTER TABLE "task_delegations" ADD COLUMN IF NOT EXISTS "ended_by_user_id" uuid
  REFERENCES "profiles"("user_id") ON DELETE SET NULL;
ALTER TABLE "task_delegations" ADD COLUMN IF NOT EXISTS "ended_at" timestamptz;
ALTER TABLE "task_delegations" ADD COLUMN IF NOT EXISTS "continues_from_id" uuid
  REFERENCES "task_delegations"("id") ON DELETE SET NULL;
ALTER TABLE "task_delegations" ADD COLUMN IF NOT EXISTS "from_org_name" text;
ALTER TABLE "task_delegations" ADD COLUMN IF NOT EXISTS "to_org_name" text;

-- An on-hold collaboration already holds its partner's place on the task.
DROP INDEX IF EXISTS "uq_active_task_delegation_org";
CREATE UNIQUE INDEX "uq_active_task_delegation_org"
  ON "task_delegations" ("task_id", "delegated_to_org_id")
  WHERE "status" IN ('on_hold', 'pending', 'active');

CREATE TABLE IF NOT EXISTS "task_delegation_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "delegation_id" uuid NOT NULL,
  "task_id" uuid NOT NULL,
  "event" text NOT NULL,
  "from_status" text,
  "to_status" text,
  "actor_user_id" uuid,
  "actor_org_id" uuid,
  "reason" text,
  "details" jsonb,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "idx_task_delegation_events_delegation"
  ON "task_delegation_events" ("delegation_id", "created_at");
CREATE INDEX IF NOT EXISTS "idx_task_delegation_events_task" ON "task_delegation_events" ("task_id");

ALTER TABLE public.task_delegation_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.task_delegation_events FROM anon, authenticated;

CREATE OR REPLACE FUNCTION task_delegation_events_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'task_delegation_events is append-only';
END $$;

DROP TRIGGER IF EXISTS "trg_task_delegation_events_append_only" ON "task_delegation_events";
CREATE TRIGGER "trg_task_delegation_events_append_only"
  BEFORE UPDATE OR DELETE ON "task_delegation_events"
  FOR EACH ROW EXECUTE FUNCTION task_delegation_events_append_only();

-- The acting user comes from the transaction setting app.actor_user_id when the application set
-- it (lib/tasks/collaboration-service.ts); otherwise the row's own user columns.
CREATE OR REPLACE FUNCTION task_delegations_record_event() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  actor uuid := NULLIF(current_setting('app.actor_user_id', true), '')::uuid;
  actor_org uuid := NULLIF(current_setting('app.actor_org_id', true), '')::uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO task_delegation_events (delegation_id, task_id, event, to_status, actor_user_id, actor_org_id, details)
    VALUES (NEW.id, NEW.task_id, 'created', NEW.status, COALESCE(actor, NEW.delegated_by_user_id),
            COALESCE(actor_org, NEW.delegated_by_org_id),
            jsonb_build_object('delegated_by_org_id', NEW.delegated_by_org_id, 'delegated_to_org_id', NEW.delegated_to_org_id,
                               'from_org_name', NEW.from_org_name, 'to_org_name', NEW.to_org_name,
                               'continues_from_id', NEW.continues_from_id));
    RETURN NEW;
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO task_delegation_events (delegation_id, task_id, event, from_status, to_status, actor_user_id, actor_org_id, reason)
    VALUES (NEW.id, NEW.task_id, 'status_changed', OLD.status, NEW.status,
            COALESCE(actor, CASE WHEN NEW.status IN ('revoked', 'declined') THEN NEW.ended_by_user_id END),
            COALESCE(actor_org, CASE WHEN NEW.status IN ('revoked', 'declined') THEN NEW.ended_by_org_id END),
            CASE WHEN NEW.status IN ('revoked', 'declined') THEN NEW.ended_reason END);
  END IF;
  IF NEW.waiting_note IS DISTINCT FROM OLD.waiting_note THEN
    INSERT INTO task_delegation_events (delegation_id, task_id, event, actor_user_id, actor_org_id, details)
    VALUES (NEW.id, NEW.task_id, 'waiting_note_changed', actor, actor_org,
            jsonb_build_object('waiting_note', NEW.waiting_note));
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS "trg_task_delegations_record_event" ON "task_delegations";
CREATE TRIGGER "trg_task_delegations_record_event"
  AFTER INSERT OR UPDATE ON "task_delegations"
  FOR EACH ROW EXECUTE FUNCTION task_delegations_record_event();
