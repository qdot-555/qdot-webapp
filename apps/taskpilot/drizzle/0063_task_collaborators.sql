-- Migration 0063: collaborators on tasks via task_collaborators join table
-- Date: 2026-09-12 / 2026-10-03

-- 1. Add 'collaborator' role to membership_role enum
ALTER TYPE "membership_role" ADD VALUE IF NOT EXISTS 'collaborator';

-- 2. Create task_collaborators table
CREATE TABLE IF NOT EXISTS "task_collaborators" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "task_id" UUID NOT NULL REFERENCES "tasks"("id") ON DELETE CASCADE,
  "user_id" UUID NOT NULL REFERENCES "profiles"("user_id") ON DELETE CASCADE,
  "notes" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "idx_task_collaborators_task" ON "task_collaborators" ("task_id");
CREATE INDEX IF NOT EXISTS "idx_task_collaborators_user" ON "task_collaborators" ("user_id");
CREATE UNIQUE INDEX IF NOT EXISTS "idx_task_collaborators_unique" ON "task_collaborators" ("task_id", "user_id");

-- 3. Supabase RLS & Grant Hardening (App-layer access only)
ALTER TABLE public.task_collaborators ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.task_collaborators FROM anon, authenticated;
