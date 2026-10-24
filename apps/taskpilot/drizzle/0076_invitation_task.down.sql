-- Rollback for 0076: a task travelling with a collaborator invitation.
-- Pending invitations sent from a task become plain partnership invitations: accepting one
-- connects the organizations but no longer delegates the task (it can be delegated by hand).
-- The application keeps working without these columns (it checks for them at runtime).

DROP INDEX IF EXISTS "idx_invitations_task_pending";
ALTER TABLE "invitations" DROP COLUMN IF EXISTS "parent_delegation_id";
ALTER TABLE "invitations" DROP COLUMN IF EXISTS "task_id";
