-- Migration 0078: remove the legacy clone collaboration model (deprecated in 0073).
-- Collaborations are collaboration subtasks (0077); delegations on one shared task keep working.
--
-- * tasks.delegated_from_task_id / delegated_from_org_id / delegated_to_org_id /
--   delegated_to_user_id: the old "synced clone" links. Their values (the archived historical
--   clones, see lib/tasks/clone-exclusion.ts) are kept in legacy_clone_archive first, so the
--   provenance survives the columns.
-- * task_collaborators: the old per-user collaborator table. Refused while it still has rows,
--   so nothing is dropped that anyone could still be reading.
-- * contractor_roster is NOT part of this: it still backs organization collaborator settings.
--
-- Rollback: see 0078_drop_legacy_clone_model.down.sql (restores the columns and their values).

DO $$
BEGIN
  IF to_regclass('public.task_collaborators') IS NOT NULL
     AND EXISTS (SELECT 1 FROM task_collaborators) THEN
    RAISE EXCEPTION '0078: task_collaborators still has rows; archive or remove them first';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "legacy_clone_archive" (
  "task_id" uuid PRIMARY KEY,
  "delegated_from_task_id" uuid,
  "delegated_from_org_id" uuid,
  "delegated_to_org_id" uuid,
  "delegated_to_user_id" uuid,
  "archived_at" timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.legacy_clone_archive ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.legacy_clone_archive FROM anon, authenticated;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tasks' AND column_name = 'delegated_from_task_id'
  ) THEN
    INSERT INTO legacy_clone_archive (task_id, delegated_from_task_id, delegated_from_org_id, delegated_to_org_id, delegated_to_user_id)
    SELECT id, delegated_from_task_id, delegated_from_org_id, delegated_to_org_id, delegated_to_user_id
    FROM tasks
    WHERE delegated_from_task_id IS NOT NULL OR delegated_from_org_id IS NOT NULL
       OR delegated_to_org_id IS NOT NULL OR delegated_to_user_id IS NOT NULL
    ON CONFLICT (task_id) DO NOTHING;
  END IF;
END $$;

DROP INDEX IF EXISTS "uq_tasks_delegated_from_org";
DROP INDEX IF EXISTS "idx_tasks_delegated_from";
ALTER TABLE "tasks" DROP COLUMN IF EXISTS "delegated_from_task_id";
ALTER TABLE "tasks" DROP COLUMN IF EXISTS "delegated_from_org_id";
ALTER TABLE "tasks" DROP COLUMN IF EXISTS "delegated_to_org_id";
ALTER TABLE "tasks" DROP COLUMN IF EXISTS "delegated_to_user_id";

DROP TABLE IF EXISTS "task_collaborators";
