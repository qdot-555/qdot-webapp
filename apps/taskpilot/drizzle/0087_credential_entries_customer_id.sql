-- Migration 0087: link credential_entries to customers.
-- Nullable FK so existing legacy rows stay intact and org deletion stays safe.
-- No unique constraint on (customer_id, credential_type_id) so a customer can
-- hold multiple records per portal type (e.g. multiple GSTINs or logins).
-- Rollback: see 0087_credential_entries_customer_id.down.sql.

ALTER TABLE "credential_entries"
  ADD COLUMN IF NOT EXISTS "customer_id" uuid REFERENCES "customers" ("id") ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS "idx_credential_entries_customer"
  ON "credential_entries" ("customer_id");

CREATE INDEX IF NOT EXISTS "idx_credential_entries_org_customer"
  ON "credential_entries" ("org_id", "customer_id");
