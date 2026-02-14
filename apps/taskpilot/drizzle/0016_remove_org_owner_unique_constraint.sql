-- Migration: Remove one-organization-per-user unique constraint
-- This allows users to create multiple organizations
-- Date: 2026-01-17

-- ============================================================================
-- STEP 1: Drop the unique index on owner_user_id
-- ============================================================================

-- Drop the unique index that enforced one organization per user
DROP INDEX IF EXISTS "idx_org_owner";

-- ============================================================================
-- STEP 2: Create a non-unique index for owner lookups
-- ============================================================================

-- Create a regular (non-unique) index for efficient owner lookups
-- This maintains query performance while allowing multiple orgs per user
CREATE INDEX IF NOT EXISTS "idx_org_owner" ON "organizations" ("owner_user_id");

-- ============================================================================
-- NOTES:
-- ============================================================================
-- 
-- This migration removes the one-organization-per-user limitation.
-- After this migration:
-- - Users can create multiple organizations
-- - The owner_user_id column remains indexed for query performance
-- - Existing organizations are unaffected
-- - The API endpoint no longer enforces the limit (separate code change)
--
-- Rollback SQL (if needed):
-- DROP INDEX IF EXISTS "idx_org_owner";
-- CREATE UNIQUE INDEX "idx_org_owner" ON "organizations" ("owner_user_id");

