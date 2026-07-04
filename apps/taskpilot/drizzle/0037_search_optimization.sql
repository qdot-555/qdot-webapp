-- Phase 1: global search optimization — normalized columns, composite indexes, pg_trgm

CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint

ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "phone_digits" text;
--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "company_phone_digits" text;
--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "gstin_normalized" text;
--> statement-breakpoint

ALTER TABLE "profiles" ADD COLUMN IF NOT EXISTS "phone_digits" text;
--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN IF NOT EXISTS "pan_normalized" text;
--> statement-breakpoint

UPDATE "customers"
SET
  "phone_digits" = regexp_replace("phone_number", '[^0-9]', '', 'g'),
  "company_phone_digits" = CASE
    WHEN "company_phone" IS NOT NULL AND "company_phone" <> ''
    THEN regexp_replace("company_phone", '[^0-9]', '', 'g')
    ELSE NULL
  END,
  "gstin_normalized" = CASE
    WHEN "gstin" IS NOT NULL AND "gstin" <> ''
    THEN upper(regexp_replace("gstin", '[^a-zA-Z0-9]', '', 'g'))
    ELSE NULL
  END
WHERE "phone_digits" IS NULL OR "company_phone_digits" IS NULL OR "gstin_normalized" IS NULL;
--> statement-breakpoint

UPDATE "profiles"
SET
  "phone_digits" = CASE
    WHEN "phone_number" IS NOT NULL AND "phone_number" <> ''
    THEN regexp_replace("phone_number", '[^0-9]', '', 'g')
    ELSE NULL
  END,
  "pan_normalized" = CASE
    WHEN "pan" IS NOT NULL AND "pan" <> ''
    THEN upper(regexp_replace("pan", '[^a-zA-Z0-9]', '', 'g'))
    ELSE NULL
  END
WHERE "phone_digits" IS NULL OR "pan_normalized" IS NULL;
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "idx_customers_workspace_active" ON "customers" USING btree ("workspace_id", "is_active");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_customers_phone_digits" ON "customers" USING gin ("phone_digits" gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_customers_company_phone_digits" ON "customers" USING gin ("company_phone_digits" gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_customers_gstin_normalized" ON "customers" USING gin ("gstin_normalized" gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_customers_name_trgm" ON "customers" USING gin ("customer_name" gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_customers_email_trgm" ON "customers" USING gin ("email" gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_customers_company_trgm" ON "customers" USING gin ("company_name" gin_trgm_ops);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "idx_memberships_org_status" ON "memberships" USING btree ("org_id", "status");
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "idx_profiles_phone_digits" ON "profiles" USING gin ("phone_digits" gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_profiles_pan_normalized" ON "profiles" USING gin ("pan_normalized" gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_profiles_display_name_trgm" ON "profiles" USING gin ("display_name" gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_profiles_email_trgm" ON "profiles" USING gin ("email" gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_profiles_job_title_trgm" ON "profiles" USING gin ("job_title" gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_profiles_department_trgm" ON "profiles" USING gin ("department" gin_trgm_ops);
