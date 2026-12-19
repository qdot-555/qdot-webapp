-- Rollback migration 0088: allow nullable customer_id with ON DELETE SET NULL.
-- Note: deleted unlinked credential rows are not restored.

ALTER TABLE "credential_entries"
  ALTER COLUMN "customer_id" DROP NOT NULL;

ALTER TABLE "credential_entries"
  DROP CONSTRAINT IF EXISTS "credential_entries_customer_id_fkey";

ALTER TABLE "credential_entries"
  ADD CONSTRAINT "credential_entries_customer_id_fkey"
  FOREIGN KEY ("customer_id") REFERENCES "customers" ("id") ON DELETE SET NULL;
