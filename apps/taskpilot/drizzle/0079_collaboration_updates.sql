-- Migration 0079: passing updates down a collaboration chain.
-- The upper side of a collaboration owns its shared fields (title, description, due date,
-- priority, description files). When they change on a task that has collaborations, the
-- organization that decides about them sees the change highlighted and chooses which of its
-- direct collaborators receive it; each receiver decides again for its own collaborators.
--
-- collaboration_updates: one open row per task and deciding organization (merged while open).
-- * org_id: the organization deciding (the task's owner for its own edits; a collaboration's
--   partner for an update it received).
-- * from_org_id / from_org_name: the direct neighbour it came from (null for an own edit).
-- * fields: which shared fields changed ('title', 'description', 'dueDate', 'priority', 'files').
-- Resolved rows are kept (resolution 'shared' or 'dismissed').
--
-- Rollback: see 0079_collaboration_updates.down.sql.

CREATE TABLE IF NOT EXISTS "collaboration_updates" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "task_id" uuid NOT NULL REFERENCES "tasks"("id") ON DELETE CASCADE,
  "org_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
  "from_org_id" uuid REFERENCES "organizations"("id") ON DELETE SET NULL,
  "from_org_name" text,
  "fields" text[] NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "resolved_at" timestamptz,
  "resolution" text,
  "resolved_by_user_id" uuid REFERENCES "profiles"("user_id") ON DELETE SET NULL,
  CONSTRAINT "collaboration_updates_resolution_check" CHECK ("resolution" IS NULL OR "resolution" IN ('shared', 'dismissed'))
);

CREATE UNIQUE INDEX IF NOT EXISTS "uq_collaboration_updates_open"
  ON "collaboration_updates" ("task_id", "org_id") WHERE "resolved_at" IS NULL;

ALTER TABLE public.collaboration_updates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.collaboration_updates FROM anon, authenticated;
