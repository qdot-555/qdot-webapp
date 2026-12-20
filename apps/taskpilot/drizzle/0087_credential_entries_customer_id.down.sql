-- Rollback migration 0087: unlink credential_entries from customers.

DROP INDEX IF EXISTS "idx_credential_entries_org_customer";
DROP INDEX IF EXISTS "idx_credential_entries_customer";

ALTER TABLE "credential_entries"
  DROP COLUMN IF EXISTS "customer_id";
