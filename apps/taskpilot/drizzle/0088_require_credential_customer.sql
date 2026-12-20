-- Migration 0088: backfill customer_id where possible and require customer_id.
-- 1. Backfills legacy credential_entries.customer_id by matching (org_id, company_name)
--    case-insensitively against active customers (company_name or customer_name)
--    when there is exactly one unambiguous match.
-- 2. Deletes any remaining unlinked credential_entries where customer_id IS NULL
--    (plus their child value rows). Back up/export unlinked rows before running
--    this migration in production if any legacy rows cannot be matched.
-- 3. Changes the customer_id FK to ON DELETE CASCADE and sets customer_id NOT NULL.
-- Rollback: see 0088_require_credential_customer.down.sql.

WITH matches AS (
  SELECT
    ce."id" AS "entry_id",
    MIN(c."id"::text)::uuid AS "customer_id",
    COUNT(DISTINCT c."id") AS "match_count"
  FROM "credential_entries" ce
  JOIN "customers" c
    ON c."org_id" = ce."org_id"
   AND c."removed_at" IS NULL
   AND (
     LOWER(TRIM(COALESCE(c."company_name", ''))) = LOWER(TRIM(ce."company_name"))
     OR LOWER(TRIM(c."customer_name")) = LOWER(TRIM(ce."company_name"))
   )
  WHERE ce."customer_id" IS NULL
    AND TRIM(COALESCE(ce."company_name", '')) <> ''
  GROUP BY ce."id"
)
UPDATE "credential_entries" ce
SET "customer_id" = m."customer_id"
FROM matches m
WHERE ce."id" = m."entry_id"
  AND m."match_count" = 1;

DELETE FROM "credential_type_values"
WHERE "entry_id" IN (
  SELECT "id" FROM "credential_entries" WHERE "customer_id" IS NULL
);

DELETE FROM "credential_custom_values"
WHERE "entry_id" IN (
  SELECT "id" FROM "credential_entries" WHERE "customer_id" IS NULL
);

DELETE FROM "credential_entries"
WHERE "customer_id" IS NULL;

ALTER TABLE "credential_entries"
  DROP CONSTRAINT IF EXISTS "credential_entries_customer_id_fkey";

ALTER TABLE "credential_entries"
  ADD CONSTRAINT "credential_entries_customer_id_fkey"
  FOREIGN KEY ("customer_id") REFERENCES "customers" ("id") ON DELETE CASCADE;

ALTER TABLE "credential_entries"
  ALTER COLUMN "customer_id" SET NOT NULL;
