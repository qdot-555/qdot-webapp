-- 0069_contractor_roster.sql
CREATE TABLE IF NOT EXISTS "contractor_roster" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "contractor_user_id" uuid NOT NULL REFERENCES "profiles"("user_id") ON DELETE CASCADE,
  "collaborator_user_id" uuid REFERENCES "profiles"("user_id") ON DELETE SET NULL,
  "email" text NOT NULL,
  "display_name" text,
  "phone_number" text,
  "notes" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "uq_contractor_roster_user_email" ON "contractor_roster" ("contractor_user_id", "email");
CREATE INDEX IF NOT EXISTS "idx_contractor_roster_contractor" ON "contractor_roster" ("contractor_user_id");
CREATE INDEX IF NOT EXISTS "idx_contractor_roster_collaborator" ON "contractor_roster" ("collaborator_user_id");

ALTER TABLE public.contractor_roster ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.contractor_roster FROM anon, authenticated;
