-- Migration 0064: track pending task invitations for collaborators
-- Date: 2026-09-12 / 2026-10-03

CREATE TABLE IF NOT EXISTS "task_collaborator_invitations" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "task_id" UUID NOT NULL REFERENCES "tasks"("id") ON DELETE CASCADE,
  "email" TEXT NOT NULL,
  "invited_by_user_id" UUID REFERENCES "profiles"("user_id") ON DELETE SET NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "idx_task_collab_inv_email" ON "task_collaborator_invitations" ("email");
CREATE INDEX IF NOT EXISTS "idx_task_collab_inv_task" ON "task_collaborator_invitations" ("task_id");
CREATE UNIQUE INDEX IF NOT EXISTS "idx_task_collab_inv_task_email" ON "task_collaborator_invitations" ("task_id", "email");

-- Supabase RLS & Grant Hardening (App-layer access only)
ALTER TABLE public.task_collaborator_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.task_collaborator_invitations FROM anon, authenticated;
