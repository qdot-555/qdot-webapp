ALTER TABLE "profiles" ADD COLUMN "address" text;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "pan" text;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "consent_given" text DEFAULT 'false';--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "bank_account_number" text;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "ifsc_code" text;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "account_type" text;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "account_holder_type" text;