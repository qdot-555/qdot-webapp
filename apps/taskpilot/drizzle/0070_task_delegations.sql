-- 0070_task_delegations.sql
-- Phase 1: Database & Delegation Foundation for Org-to-Org Task Delegation Tree

CREATE TABLE IF NOT EXISTS "task_delegations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "task_id" uuid NOT NULL REFERENCES "tasks"("id") ON DELETE CASCADE,
  "parent_delegation_id" uuid REFERENCES "task_delegations"("id") ON DELETE CASCADE,
  "delegated_by_org_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
  "delegated_to_org_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
  "delegated_by_user_id" uuid NOT NULL REFERENCES "profiles"("user_id") ON DELETE CASCADE,
  "status" text NOT NULL DEFAULT 'active' CHECK ("status" IN ('pending', 'active', 'declined', 'revoked')),
  "notes" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "revoked_at" timestamptz,
  CONSTRAINT "task_delegations_no_self_delegation" CHECK ("delegated_by_org_id" <> "delegated_to_org_id")
);

CREATE INDEX IF NOT EXISTS "idx_task_delegations_task" ON "task_delegations" ("task_id");
CREATE INDEX IF NOT EXISTS "idx_task_delegations_parent" ON "task_delegations" ("parent_delegation_id");
CREATE INDEX IF NOT EXISTS "idx_task_delegations_by_org" ON "task_delegations" ("delegated_by_org_id");
CREATE INDEX IF NOT EXISTS "idx_task_delegations_to_org" ON "task_delegations" ("delegated_to_org_id");
CREATE INDEX IF NOT EXISTS "idx_task_delegations_status" ON "task_delegations" ("status");
CREATE INDEX IF NOT EXISTS "idx_task_delegations_created_at" ON "task_delegations" ("created_at");

-- Enforces Invariant 7: An organization cannot appear more than once in the ACTIVE/PENDING tree of a task
CREATE UNIQUE INDEX IF NOT EXISTS "uq_active_task_delegation_org" 
ON "task_delegations" ("task_id", "delegated_to_org_id") 
WHERE "status" IN ('pending', 'active');

-- Supabase RLS & Grant Hardening (App-layer access only via backend connection)
ALTER TABLE public.task_delegations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.task_delegations FROM anon, authenticated;

-- Minimum schema evolution for task_assignees to associate internal assignments with a delegation context
ALTER TABLE "task_assignees" ADD COLUMN IF NOT EXISTS "delegation_id" uuid REFERENCES "task_delegations"("id") ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS "idx_task_assignees_delegation" ON "task_assignees" ("delegation_id");
