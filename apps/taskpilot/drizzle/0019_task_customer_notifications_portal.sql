-- Migration: Task customer link, notifications table, customers.user_id for portal
-- Plan: Task–Customer, Email, Notifications, and Customer Portal

-- ============================================================================
-- TASKS: add customer_id (nullable FK to customers)
-- ============================================================================
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "customer_id" UUID REFERENCES "customers"("id") ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS "idx_tasks_customer" ON "tasks" ("customer_id");

-- ============================================================================
-- NOTIFICATIONS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS "notifications" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "recipient_user_id" UUID NOT NULL,
  "type" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT,
  "meta" JSONB,
  "entity_type" TEXT,
  "entity_id" UUID,
  "read_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS "idx_notifications_recipient" ON "notifications" ("recipient_user_id");
CREATE INDEX IF NOT EXISTS "idx_notifications_recipient_read" ON "notifications" ("recipient_user_id", "read_at");

-- ============================================================================
-- CUSTOMERS: add user_id (nullable, for portal login and in-app notifications)
-- ============================================================================
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "user_id" UUID;
CREATE INDEX IF NOT EXISTS "idx_customers_user" ON "customers" ("user_id");

-- ============================================================================
-- CUSTOMER PORTAL INVITES TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS "customer_portal_invites" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "customer_id" UUID NOT NULL REFERENCES "customers"("id") ON DELETE CASCADE,
  "token" TEXT NOT NULL UNIQUE,
  "expires_at" TIMESTAMPTZ NOT NULL,
  "used_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS "idx_customer_portal_invites_customer" ON "customer_portal_invites" ("customer_id");
CREATE UNIQUE INDEX IF NOT EXISTS "idx_customer_portal_invites_token" ON "customer_portal_invites" ("token");
CREATE INDEX IF NOT EXISTS "idx_customer_portal_invites_expires" ON "customer_portal_invites" ("expires_at");
