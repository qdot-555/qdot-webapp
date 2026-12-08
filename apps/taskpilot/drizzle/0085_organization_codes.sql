-- Migration 0085: system-generated organization codes.
--
-- An organization code is now generated when the organization is created: its country
-- (ISO 3166-1 alpha-2) + 13 digits (12 random + a Luhn check digit), e.g. IN4821773091526.
-- It is unique and never edited. The organization's country is stored (organizations.country_code).
--
-- * Existing organizations get country IN and a new code (the old, typed codes are dropped;
--   the app is still in development, so nothing outside it depends on them).
-- * generate_organization_code(country) is the same algorithm as src/lib/organization-code.ts
--   (kept for seeds and backfills; the app generates codes itself).
--
-- Re-runnable. Rollback: see 0085_organization_codes.down.sql (the old codes cannot be restored).

ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "country_code" text;
UPDATE "organizations" SET "country_code" = 'IN' WHERE "country_code" IS NULL;
ALTER TABLE "organizations" ALTER COLUMN "country_code" SET DEFAULT 'IN';
ALTER TABLE "organizations" ALTER COLUMN "country_code" SET NOT NULL;

DO $$ BEGIN
  ALTER TABLE "organizations" ADD CONSTRAINT "organizations_country_code_format"
    CHECK ("country_code" ~ '^[A-Z]{2}$');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Luhn check digit over the country letters (A=10 … Z=35) followed by the digits.
CREATE OR REPLACE FUNCTION public.organization_code_check_digit(country text, body text)
RETURNS integer LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  payload text := '';
  total integer := 0;
  d integer;
  dbl boolean := true;
  i integer;
BEGIN
  FOR i IN 1..length(country) LOOP
    payload := payload || (ascii(substr(country, i, 1)) - 55)::text;
  END LOOP;
  payload := payload || body;
  FOR i IN REVERSE length(payload)..1 LOOP
    d := ascii(substr(payload, i, 1)) - 48;
    IF dbl THEN
      d := d * 2;
      IF d > 9 THEN d := d - 9; END IF;
    END IF;
    total := total + d;
    dbl := NOT dbl;
  END LOOP;
  RETURN (10 - total % 10) % 10;
END $$;

CREATE OR REPLACE FUNCTION public.is_valid_organization_code(code text)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT code ~ '^[A-Z]{2}[0-9]{13}$'
    AND public.organization_code_check_digit(substr(code, 1, 2), substr(code, 3, 12)) = substr(code, 15, 1)::integer
$$;

CREATE OR REPLACE FUNCTION public.generate_organization_code(country text)
RETURNS text LANGUAGE plpgsql VOLATILE AS $$
DECLARE
  body text := '';
BEGIN
  FOR i IN 1..12 LOOP
    body := body || floor(random() * 10)::integer::text;
  END LOOP;
  RETURN upper(country) || body || public.organization_code_check_digit(upper(country), body)::text;
END $$;

-- New codes for every organization whose code is not a valid generated one; repeat for the
-- (practically impossible) case of two organizations drawing the same code.
DROP INDEX IF EXISTS "idx_org_code";
UPDATE "organizations" SET "organization_code" = public.generate_organization_code("country_code")
WHERE NOT public.is_valid_organization_code("organization_code");
DO $$ BEGIN
  LOOP
    UPDATE "organizations" o SET "organization_code" = public.generate_organization_code(o."country_code")
    WHERE o.id IN (
      SELECT id FROM (
        SELECT id, row_number() OVER (PARTITION BY "organization_code" ORDER BY "created_at", id) AS rn
        FROM "organizations"
      ) dup WHERE dup.rn > 1
    );
    EXIT WHEN NOT FOUND;
  END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "organizations_organization_code_key" ON "organizations" ("organization_code");

DO $$ BEGIN
  ALTER TABLE "organizations" ADD CONSTRAINT "organizations_organization_code_format"
    CHECK ("organization_code" ~ '^[A-Z]{2}[0-9]{13}$');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

COMMENT ON COLUMN "organizations"."organization_code" IS
  'System-generated: country (ISO alpha-2) + 12 random digits + Luhn check digit. Unique, never edited.';
COMMENT ON COLUMN "organizations"."country_code" IS
  'The organization''s country (ISO 3166-1 alpha-2). Changing it does not change organization_code.';
