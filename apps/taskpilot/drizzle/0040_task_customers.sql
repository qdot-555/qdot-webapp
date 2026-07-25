-- Migration: Multi-customer on tasks via task_customers join table
-- Date: 2026-07-19

-- ============================================================================
-- TASK_CUSTOMERS TABLE
-- Many-to-many: tasks can have multiple customers
-- ============================================================================

CREATE TABLE IF NOT EXISTS "task_customers" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "task_id" UUID NOT NULL REFERENCES "tasks"("id") ON DELETE CASCADE,
  "customer_id" UUID NOT NULL REFERENCES "customers"("id") ON DELETE CASCADE,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "idx_task_customers_task" ON "task_customers" ("task_id");
CREATE INDEX IF NOT EXISTS "idx_task_customers_customer" ON "task_customers" ("customer_id");
CREATE UNIQUE INDEX IF NOT EXISTS "idx_task_customers_unique" ON "task_customers" ("task_id", "customer_id");

-- Backfill from legacy single customer_id
INSERT INTO "task_customers" ("task_id", "customer_id")
SELECT "id", "customer_id"
FROM "tasks"
WHERE "customer_id" IS NOT NULL
ON CONFLICT ("task_id", "customer_id") DO NOTHING;

-- Drop legacy column
DROP INDEX IF EXISTS "idx_tasks_customer";
ALTER TABLE "tasks" DROP COLUMN IF EXISTS "customer_id";
