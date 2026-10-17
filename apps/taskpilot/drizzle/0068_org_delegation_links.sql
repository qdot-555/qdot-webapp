-- 0068_org_delegation_links.sql
CREATE TABLE IF NOT EXISTS "org_delegation_links" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "source_org_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
  "target_org_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
  "status" text NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending','approved','revoked')),
  "requested_by_user_id" uuid REFERENCES "profiles"("user_id") ON DELETE SET NULL,
  "approved_by_user_id" uuid REFERENCES "profiles"("user_id") ON DELETE SET NULL,
  "approved_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "org_delegation_links_distinct" CHECK ("source_org_id" <> "target_org_id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "uq_org_delegation_links_pair" ON "org_delegation_links" ("source_org_id", "target_org_id");
CREATE INDEX IF NOT EXISTS "idx_org_delegation_links_source" ON "org_delegation_links" ("source_org_id");
CREATE INDEX IF NOT EXISTS "idx_org_delegation_links_target" ON "org_delegation_links" ("target_org_id");
CREATE INDEX IF NOT EXISTS "idx_org_delegation_links_status" ON "org_delegation_links" ("status");

ALTER TABLE public.org_delegation_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.org_delegation_links FROM anon, authenticated;
