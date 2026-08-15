-- Soft-remove customers: keep the row and related tasks/files.

ALTER TABLE "customers"
  ADD COLUMN IF NOT EXISTS "removed_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "removed_by_user_id" uuid;

CREATE INDEX IF NOT EXISTS "idx_customers_workspace_removed"
  ON "customers" ("workspace_id", "removed_at");
