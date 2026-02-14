-- Migration: Add organization_code column to organizations table
-- Created: 2026-01-11
-- Description: Adds a required, unique organization code field for payroll and business operations

-- Add organization_code column (initially nullable to allow data migration)
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "organization_code" TEXT;

-- Create unique index on organization_code
CREATE UNIQUE INDEX IF NOT EXISTS "idx_org_code" ON "organizations"("organization_code");

-- For existing organizations, generate organization codes from their names
-- This is a one-time migration script
UPDATE "organizations"
SET "organization_code" = UPPER(
  REGEXP_REPLACE(
    SUBSTRING(name FROM 1 FOR 10),
    '[^A-Z0-9]',
    '',
    'g'
  )
)
WHERE "organization_code" IS NULL;

-- Handle duplicates by appending a number
WITH numbered_orgs AS (
  SELECT 
    id,
    organization_code,
    ROW_NUMBER() OVER (PARTITION BY organization_code ORDER BY created_at) as rn
  FROM organizations
  WHERE organization_code IS NOT NULL
)
UPDATE organizations o
SET organization_code = CONCAT(n.organization_code, n.rn)
FROM numbered_orgs n
WHERE o.id = n.id AND n.rn > 1;

-- Now make the column NOT NULL
ALTER TABLE "organizations" ALTER COLUMN "organization_code" SET NOT NULL;

-- Add comment to the column
COMMENT ON COLUMN "organizations"."organization_code" IS 'Short alphanumeric code for payroll and business operations (max 10 chars, uppercase)';

