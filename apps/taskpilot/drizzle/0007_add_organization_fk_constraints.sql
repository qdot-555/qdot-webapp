-- Migration: Add Foreign Key Constraints for Organization Cascade Deletion
-- This migration adds missing FK constraints to ensure proper cascade deletion
-- when an organization is deleted, preventing orphaned records.

-- ============================================================================
-- IMPORTANT: This migration adds CASCADE DELETE constraints
-- ============================================================================
-- When an organization is deleted, the following will be automatically deleted:
-- - workspaces (orgId)
-- - invitations (orgId) 
-- - memberships (orgId)
-- - boards (orgId)
-- - tasks (orgId)
-- - audit_log (orgId)
-- - company_profiles (orgId)
--
-- Note: branches already has CASCADE constraint from migration 0006
-- ============================================================================

-- Add foreign key constraint for workspaces.org_id
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_org_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
--> statement-breakpoint

-- Add foreign key constraint for invitations.org_id
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_org_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
--> statement-breakpoint

-- Add foreign key constraint for memberships.org_id
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_org_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE;
--> statement-breakpoint

-- Add foreign key constraint for boards.org_id
-- Note: boards.org_id is nullable (for personal workspaces), so we use ON DELETE SET NULL
ALTER TABLE "boards" ADD CONSTRAINT "boards_org_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE SET NULL;
--> statement-breakpoint

-- Add foreign key constraint for tasks.org_id
-- Note: tasks.org_id is nullable (for personal workspaces), so we use ON DELETE SET NULL
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_org_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE SET NULL;
--> statement-breakpoint

-- Add foreign key constraint for audit_log.org_id
-- Note: audit_log.org_id is nullable, so we use ON DELETE SET NULL
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_org_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE SET NULL;
--> statement-breakpoint

-- Add foreign key constraint for company_profiles.org_id
-- Note: company_profiles.org_id is nullable (for personal workspaces), so we use ON DELETE SET NULL
ALTER TABLE "company_profiles" ADD CONSTRAINT "company_profiles_org_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE SET NULL;
--> statement-breakpoint

-- Add foreign key constraint for columns.board_id
-- This ensures columns are deleted when their board is deleted
ALTER TABLE "columns" ADD CONSTRAINT "columns_board_id_fk"
  FOREIGN KEY ("board_id") REFERENCES "boards"("id") ON DELETE CASCADE;
--> statement-breakpoint

-- Add foreign key constraint for tasks.board_id
-- This ensures tasks are deleted when their board is deleted
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_board_id_fk"
  FOREIGN KEY ("board_id") REFERENCES "boards"("id") ON DELETE CASCADE;
--> statement-breakpoint

-- Add foreign key constraint for tasks.column_id
-- This ensures tasks are deleted when their column is deleted
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_column_id_fk"
  FOREIGN KEY ("column_id") REFERENCES "columns"("id") ON DELETE CASCADE;
--> statement-breakpoint

-- Add foreign key constraint for comments.task_id
-- This ensures comments are deleted when their task is deleted
ALTER TABLE "comments" ADD CONSTRAINT "comments_task_id_fk"
  FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE CASCADE;
--> statement-breakpoint

-- ============================================================================
-- RESULT: Complete cascade deletion chain
-- ============================================================================
-- organizations (deleted)
--   ├── workspaces (CASCADE)
--   ├── invitations (CASCADE)
--   │   └── invitation_branches (CASCADE via existing FK)
--   ├── memberships (CASCADE)
--   │   └── branch_memberships (CASCADE via existing FK)
--   ├── branches (CASCADE via existing FK from 0006)
--   │   ├── branch_memberships (CASCADE via existing FK)
--   │   └── invitation_branches (CASCADE via existing FK)
--   ├── boards (SET NULL, but deleted by API)
--   │   ├── columns (CASCADE)
--   │   │   └── tasks (CASCADE)
--   │   │       └── comments (CASCADE)
--   │   └── tasks (CASCADE)
--   │       └── comments (CASCADE)
--   ├── tasks (SET NULL, but deleted by API)
--   │   └── comments (CASCADE)
--   ├── audit_log (SET NULL)
--   └── company_profiles (SET NULL)
-- ============================================================================

