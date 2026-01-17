CREATE TYPE "public"."branch_role" AS ENUM('branch_admin', 'branch_member');--> statement-breakpoint
CREATE TYPE "public"."branch_type" AS ENUM('department', 'office', 'team', 'custom');--> statement-breakpoint
CREATE TABLE "branch_memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"branch_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"role" "branch_role" DEFAULT 'branch_member' NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	"assigned_by_user_id" uuid
);
--> statement-breakpoint
CREATE TABLE "branches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"parent_branch_id" uuid,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"description" text,
	"type" "branch_type" DEFAULT 'team' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"settings" jsonb DEFAULT '{}'::jsonb,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invitation_branches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invitation_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"branch_role" "branch_role" DEFAULT 'branch_member' NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE INDEX "idx_branch_memberships_branch" ON "branch_memberships" USING btree ("branch_id");--> statement-breakpoint
CREATE INDEX "idx_branch_memberships_membership" ON "branch_memberships" USING btree ("membership_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_branch_memberships_unique" ON "branch_memberships" USING btree ("branch_id","membership_id");--> statement-breakpoint
CREATE INDEX "idx_branch_memberships_primary" ON "branch_memberships" USING btree ("membership_id","is_primary");--> statement-breakpoint
CREATE INDEX "idx_branches_org" ON "branches" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "idx_branches_parent" ON "branches" USING btree ("parent_branch_id");--> statement-breakpoint
CREATE INDEX "idx_branches_org_active" ON "branches" USING btree ("org_id","is_active");--> statement-breakpoint
CREATE INDEX "idx_branches_type" ON "branches" USING btree ("org_id","type");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_branches_org_slug" ON "branches" USING btree ("org_id","slug");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_branches_org_parent_name" ON "branches" USING btree ("org_id","parent_branch_id","name");--> statement-breakpoint
CREATE INDEX "idx_invitation_branches_invitation" ON "invitation_branches" USING btree ("invitation_id");--> statement-breakpoint
CREATE INDEX "idx_invitation_branches_branch" ON "invitation_branches" USING btree ("branch_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_invitation_branches_unique" ON "invitation_branches" USING btree ("invitation_id","branch_id");--> statement-breakpoint

-- Foreign key constraints for branches
ALTER TABLE "branches" ADD CONSTRAINT "branches_org_id_fk"
	FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "branches" ADD CONSTRAINT "branches_parent_branch_id_fk"
	FOREIGN KEY ("parent_branch_id") REFERENCES "branches"("id") ON DELETE SET NULL;--> statement-breakpoint

-- Foreign key constraints for branch_memberships
ALTER TABLE "branch_memberships" ADD CONSTRAINT "branch_memberships_branch_id_fk"
	FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "branch_memberships" ADD CONSTRAINT "branch_memberships_membership_id_fk"
	FOREIGN KEY ("membership_id") REFERENCES "memberships"("id") ON DELETE CASCADE;--> statement-breakpoint

-- Foreign key constraints for invitation_branches
ALTER TABLE "invitation_branches" ADD CONSTRAINT "invitation_branches_invitation_id_fk"
	FOREIGN KEY ("invitation_id") REFERENCES "invitations"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "invitation_branches" ADD CONSTRAINT "invitation_branches_branch_id_fk"
	FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE;