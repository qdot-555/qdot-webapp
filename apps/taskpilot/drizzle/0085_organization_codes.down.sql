-- Rollback of 0085_organization_codes.sql. The generated codes stay (the old typed codes are
-- gone); only the rules, functions and country column are removed.
ALTER TABLE "organizations" DROP CONSTRAINT IF EXISTS "organizations_organization_code_format";
DROP INDEX IF EXISTS "organizations_organization_code_key";
CREATE INDEX IF NOT EXISTS "idx_org_code" ON "organizations" ("organization_code");
DROP FUNCTION IF EXISTS public.generate_organization_code(text);
DROP FUNCTION IF EXISTS public.is_valid_organization_code(text);
DROP FUNCTION IF EXISTS public.organization_code_check_digit(text, text);
ALTER TABLE "organizations" DROP CONSTRAINT IF EXISTS "organizations_country_code_format";
ALTER TABLE "organizations" DROP COLUMN IF EXISTS "country_code";
