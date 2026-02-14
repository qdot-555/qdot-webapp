-- Migration: Add org_identifier for deep links and remove organization_code uniqueness
-- Date: 2026-01-17

-- ============================================================================
-- STEP 1: Add org_identifier column (nullable initially for existing rows)
-- ============================================================================

ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "org_identifier" TEXT;

-- ============================================================================
-- STEP 2: Generate org_identifier for existing organizations
-- ============================================================================

-- Generate unique 10-character identifiers for existing rows using random alphanumeric
-- This uses PostgreSQL's built-in functions to create URL-safe identifiers
UPDATE "organizations" 
SET "org_identifier" = LOWER(
  SUBSTRING(
    REPLACE(REPLACE(REPLACE(
      encode(gen_random_bytes(8), 'base64'),
      '/', ''), '+', ''), '=', ''),
    1, 10
  )
)
WHERE "org_identifier" IS NULL;

-- ============================================================================
-- STEP 3: Make org_identifier NOT NULL and add unique constraint
-- ============================================================================

ALTER TABLE "organizations" ALTER COLUMN "org_identifier" SET NOT NULL;

-- Create unique index for org_identifier (for deep links)
CREATE UNIQUE INDEX IF NOT EXISTS "idx_org_identifier" ON "organizations" ("org_identifier");

-- Also add a standard unique constraint for Drizzle compatibility
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_org_identifier_unique" UNIQUE ("org_identifier");

-- ============================================================================
-- STEP 4: Remove unique constraint from organization_code
-- ============================================================================

-- Drop the unique index on organization_code
DROP INDEX IF EXISTS "idx_org_code";

-- Drop the unique constraint if it exists (Drizzle creates both)
ALTER TABLE "organizations" DROP CONSTRAINT IF EXISTS "organizations_organization_code_unique";

-- Create a non-unique index for organization_code lookups
CREATE INDEX IF NOT EXISTS "idx_org_code" ON "organizations" ("organization_code");

-- ============================================================================
-- NOTES:
-- ============================================================================
-- 
-- This migration:
-- 1. Adds org_identifier column for deep links (auto-generated, globally unique)
-- 2. Removes global uniqueness from organization_code (now just for internal business use)
-- 
-- After this migration:
-- - Deep links use: /org/{org_identifier} (e.g., /org/xk9mn2pq)
-- - organization_code is no longer globally unique (multiple orgs can use "ACME")
-- - Existing organizations get auto-generated org_identifiers
--
-- Rollback SQL (if needed):
-- DROP INDEX IF EXISTS "idx_org_identifier";
-- ALTER TABLE "organizations" DROP CONSTRAINT IF EXISTS "organizations_org_identifier_unique";
-- ALTER TABLE "organizations" DROP COLUMN IF EXISTS "org_identifier";
-- DROP INDEX IF EXISTS "idx_org_code";
-- CREATE UNIQUE INDEX "idx_org_code" ON "organizations" ("organization_code");
-- ALTER TABLE "organizations" ADD CONSTRAINT "organizations_organization_code_unique" UNIQUE ("organization_code");

