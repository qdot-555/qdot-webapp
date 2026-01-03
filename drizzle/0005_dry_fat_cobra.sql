-- Multi-Tenancy Migration: Phase 1
-- This migration adds workspace support for multi-tenancy
-- WARNING: This will clear existing data to avoid conflicts

-- ============================================================================
-- STEP 1: Clear existing data that conflicts with schema changes
-- ============================================================================

-- Clear dependent tables first (in reverse dependency order)
TRUNCATE TABLE "comments" CASCADE;
TRUNCATE TABLE "tasks" CASCADE;
TRUNCATE TABLE "columns" CASCADE;
TRUNCATE TABLE "boards" CASCADE;
TRUNCATE TABLE "audit_log" CASCADE;
TRUNCATE TABLE "company_profiles" CASCADE;
TRUNCATE TABLE "memberships" CASCADE;
TRUNCATE TABLE "organizations" CASCADE;
TRUNCATE TABLE "profiles" CASCADE;

-- ============================================================================
-- STEP 2: Create new enum types
-- ============================================================================

CREATE TYPE "public"."invitation_status" AS ENUM('pending', 'accepted', 'declined', 'expired', 'revoked');--> statement-breakpoint
CREATE TYPE "public"."membership_role" AS ENUM('owner', 'admin', 'member', 'viewer');--> statement-breakpoint
CREATE TYPE "public"."membership_status" AS ENUM('pending', 'active', 'suspended', 'removed');--> statement-breakpoint
CREATE TYPE "public"."signup_source" AS ENUM('direct', 'invitation');--> statement-breakpoint
CREATE TYPE "public"."workspace_type" AS ENUM('personal', 'organization');--> statement-breakpoint

-- ============================================================================
-- STEP 3: Create new tables
-- ============================================================================

CREATE TABLE "invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"email" text NOT NULL,
	"role" "membership_role" DEFAULT 'member' NOT NULL,
	"token" text NOT NULL,
	"status" "invitation_status" DEFAULT 'pending' NOT NULL,
	"invited_by_user_id" uuid NOT NULL,
	"accepted_by_user_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"accepted_at" timestamp with time zone,
	CONSTRAINT "invitations_token_unique" UNIQUE("token")
);--> statement-breakpoint

CREATE TABLE "workspaces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" "workspace_type" NOT NULL,
	"owner_user_id" uuid,
	"org_id" uuid,
	"name" text NOT NULL,
	"slug" text,
	"description" text,
	"icon_url" text,
	"settings" jsonb DEFAULT '{}'::jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspaces_slug_unique" UNIQUE("slug")
);--> statement-breakpoint

-- ============================================================================
-- STEP 4: Modify existing tables
-- ============================================================================

-- Audit log modifications
ALTER TABLE "audit_log" ALTER COLUMN "org_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "audit_log" ADD COLUMN "workspace_id" uuid;--> statement-breakpoint

-- Boards modifications
ALTER TABLE "boards" ALTER COLUMN "org_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "boards" ADD COLUMN "workspace_id" uuid;--> statement-breakpoint
ALTER TABLE "boards" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint

-- Company profiles modifications
ALTER TABLE "company_profiles" ALTER COLUMN "org_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "company_profiles" ADD COLUMN "workspace_id" uuid;--> statement-breakpoint

-- Memberships modifications (role type change)
ALTER TABLE "memberships" ALTER COLUMN "role" SET DEFAULT 'member'::"public"."membership_role";--> statement-breakpoint
ALTER TABLE "memberships" ALTER COLUMN "role" SET DATA TYPE "public"."membership_role" USING "role"::"public"."membership_role";--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "workspace_id" uuid;--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "status" "membership_status" DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "invited_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "invitation_id" uuid;--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint

-- Organizations modifications
ALTER TABLE "organizations" ADD COLUMN "owner_user_id" uuid;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "slug" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "logo_url" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "settings" jsonb DEFAULT '{}'::jsonb;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint

-- Profiles modifications - Drop old primary key and recreate table structure
ALTER TABLE "profiles" DROP CONSTRAINT "profiles_pkey";--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "id" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_pkey" PRIMARY KEY ("id");--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "user_id" uuid;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "signup_source" "signup_source" DEFAULT 'direct';--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "active_workspace_id" uuid;--> statement-breakpoint

-- Tasks modifications
ALTER TABLE "tasks" ALTER COLUMN "org_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "workspace_id" uuid;--> statement-breakpoint

-- ============================================================================
-- STEP 5: Create indexes
-- ============================================================================

CREATE INDEX "idx_invitations_org" ON "invitations" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "idx_invitations_email" ON "invitations" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_invitations_token" ON "invitations" USING btree ("token");--> statement-breakpoint
CREATE INDEX "idx_invitations_status" ON "invitations" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_invitations_expires" ON "invitations" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "idx_workspaces_owner" ON "workspaces" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "idx_workspaces_org" ON "workspaces" USING btree ("org_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_workspaces_slug" ON "workspaces" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "idx_workspaces_type" ON "workspaces" USING btree ("type");--> statement-breakpoint
CREATE INDEX "idx_audit_workspace" ON "audit_log" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "idx_boards_workspace" ON "boards" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "idx_company_profiles_workspace" ON "company_profiles" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "idx_memberships_workspace" ON "memberships" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "idx_memberships_status" ON "memberships" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_org_owner" ON "organizations" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "idx_organizations_slug" ON "organizations" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_profiles_user_id" ON "profiles" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_profiles_active_workspace" ON "profiles" USING btree ("active_workspace_id");--> statement-breakpoint
CREATE INDEX "idx_tasks_workspace" ON "tasks" USING btree ("workspace_id");--> statement-breakpoint

-- ============================================================================
-- STEP 6: Add unique constraints
-- ============================================================================

ALTER TABLE "organizations" ADD CONSTRAINT "organizations_slug_unique" UNIQUE("slug");--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_user_id_unique" UNIQUE("user_id");--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_email_unique" UNIQUE("email");