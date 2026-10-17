-- Migration 0067: task_escalations
-- Date: 2026-09-20 / 2026-10-03

CREATE TABLE IF NOT EXISTS "task_escalations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "task_id" uuid NOT NULL REFERENCES "tasks"("id") ON DELETE CASCADE,
  "org_id" uuid REFERENCES "organizations"("id") ON DELETE SET NULL,
  "escalated_by_user_id" uuid NOT NULL REFERENCES "profiles"("user_id") ON DELETE CASCADE,
  "recipient_user_id" uuid NOT NULL REFERENCES "profiles"("user_id") ON DELETE CASCADE,
  "recipient_email" text NOT NULL,
  "urgency_level" text DEFAULT 'urgent' NOT NULL,
  "message" text,
  "status" text DEFAULT 'sent' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "idx_task_escalations_task" ON "task_escalations" ("task_id");
CREATE INDEX IF NOT EXISTS "idx_task_escalations_task_created" ON "task_escalations" ("task_id", "created_at");
CREATE INDEX IF NOT EXISTS "idx_task_escalations_escalated_by" ON "task_escalations" ("escalated_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_task_escalations_recipient" ON "task_escalations" ("recipient_user_id");

-- Supabase RLS & Grant Hardening (App-layer access only)
ALTER TABLE public.task_escalations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.task_escalations FROM anon, authenticated;
