-- Migration 0088: delete legacy unlinked credential records and require customer_id.
-- Removes all credential_entries where customer_id IS NULL (plus their child value rows),
-- changes the customer_id FK to ON DELETE CASCADE, and sets customer_id NOT NULL.
-- Rollback: see 0088_require_credential_customer.down.sql.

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
