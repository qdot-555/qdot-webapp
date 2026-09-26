-- Invoice and quotation numbers unique per organization (one GSTIN), not per
-- workspace: an organization with several workspaces bills under one series.
-- Additive only, and every statement is idempotent so the apply script can be
-- re-run. The old per-workspace billing_sequences table is left in place.

-- 0057 already created org_id as NOT NULL; this only matters for a database
-- that somehow has the table without it.
ALTER TABLE "billing_documents" ADD COLUMN IF NOT EXISTS "org_id" uuid;

UPDATE "billing_documents" d
SET "org_id" = w."org_id"
FROM "workspaces" w
WHERE d."workspace_id" = w."id"
  AND d."org_id" IS NULL
  AND w."org_id" IS NOT NULL;

CREATE TABLE IF NOT EXISTS "billing_org_sequences" (
  "org_id" uuid NOT NULL,
  "doc_type" text NOT NULL,
  "fy" text NOT NULL,
  "last_value" integer NOT NULL DEFAULT 0,
  PRIMARY KEY ("org_id", "doc_type", "fy")
);

-- Start each org series past the highest number any of its workspaces reached,
-- from the old counters and from the documents themselves.
INSERT INTO "billing_org_sequences" ("org_id", "doc_type", "fy", "last_value")
SELECT w."org_id", s."doc_type", s."fy", MAX(s."last_value")
FROM "billing_sequences" s
JOIN "workspaces" w ON w."id" = s."workspace_id"
WHERE w."org_id" IS NOT NULL
GROUP BY w."org_id", s."doc_type", s."fy"
ON CONFLICT ("org_id", "doc_type", "fy")
DO UPDATE SET "last_value" = GREATEST("billing_org_sequences"."last_value", EXCLUDED."last_value");

INSERT INTO "billing_org_sequences" ("org_id", "doc_type", "fy", "last_value")
SELECT d."org_id", d."doc_type", d."fy", MAX(d."sequence")
FROM "billing_documents" d
WHERE d."org_id" IS NOT NULL AND d."sequence" > 0
GROUP BY d."org_id", d."doc_type", d."fy"
ON CONFLICT ("org_id", "doc_type", "fy")
DO UPDATE SET "last_value" = GREATEST("billing_org_sequences"."last_value", EXCLUDED."last_value");

-- Two workspaces of one org may already share a number. Building the index
-- would then fail inside this script, so the SQL skips it with a notice and
-- stays re-runnable. scripts/apply-migration-0059.ts then checks that the
-- index exists; if it does not, it prints the duplicate numbers and exits
-- with code 1, so the gap is never silent. Renumber the duplicates and re-run.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "billing_documents"
    WHERE "org_id" IS NOT NULL
    GROUP BY "org_id", "doc_type", "number"
    HAVING COUNT(*) > 1
  ) THEN
    RAISE NOTICE 'idx_billing_documents_org_number not created: duplicate numbers within an organization';
  ELSE
    CREATE UNIQUE INDEX IF NOT EXISTS "idx_billing_documents_org_number"
      ON "billing_documents" ("org_id", "doc_type", "number")
      WHERE "org_id" IS NOT NULL;
  END IF;
END $$;

-- Row level security: the app uses DATABASE_URL (table owner, bypasses RLS);
-- the Supabase Data API gets nothing. Same as storage_connections in
-- src/db/rls.sql. Re-applied for every billing table by 0061.
ALTER TABLE IF EXISTS public.billing_org_sequences ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS billing_org_sequences_deny_all ON public.billing_org_sequences;
CREATE POLICY billing_org_sequences_deny_all ON public.billing_org_sequences
  FOR ALL
  USING (false)
  WITH CHECK (false);
