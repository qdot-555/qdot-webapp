CREATE TABLE "company_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"company_name" text NOT NULL,
	"logo_url" text,
	"tagline" text,
	"trade_name" text,
	"gst_number" text,
	"pan_number" text,
	"address" text,
	"company_email" text,
	"company_phone" text,
	"business_type" text,
	"website" text,
	"billing_address" text,
	"shipping_address" text,
	"subsidiary_info" jsonb,
	"branch_info" jsonb,
	"is_default" text DEFAULT 'false',
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_profiles_org_id_unique" UNIQUE("org_id")
);
--> statement-breakpoint
CREATE TABLE "profiles" (
	"email" text PRIMARY KEY NOT NULL,
	"display_name" text,
	"job_title" text,
	"department" text,
	"phone_number" text,
	"bio" text,
	"avatar_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "company_profiles_org_idx" ON "company_profiles" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "company_profiles_name_idx" ON "company_profiles" USING btree ("company_name");--> statement-breakpoint
CREATE INDEX "profiles_email_idx" ON "profiles" USING btree ("email");