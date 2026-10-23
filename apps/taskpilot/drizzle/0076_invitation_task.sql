-- Migration 0076: a task travelling with a collaborator invitation.
-- When an organization invites, from a task, an email that has no account or organization yet,
-- the invitation remembers that task (and, for a collaborator re-delegating, the delegation it
-- re-delegates from). On acceptance the application connects the two organizations and
-- delegates the task in one step (app/api/invitations/[token]/accept); until then the task
-- grants nothing to anyone.
--
-- * Nullable: NULL means an ordinary partnership invitation (every existing row).
-- * Foreign keys ON DELETE SET NULL: deleting the task or the delegation leaves a plain
--   partnership invitation instead of failing or deleting the invitation.
-- * Partial index for the task's "Invitation pending" list and its cancellation.
-- * The application checks for these columns at runtime (lib/invitations/task-invitation.ts), so
--   it works before and after this migration.
--
-- Rollback: see 0076_invitation_task.down.sql.

ALTER TABLE "invitations" ADD COLUMN IF NOT EXISTS "task_id" uuid
  REFERENCES "tasks"("id") ON DELETE SET NULL;
ALTER TABLE "invitations" ADD COLUMN IF NOT EXISTS "parent_delegation_id" uuid
  REFERENCES "task_delegations"("id") ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS "idx_invitations_task_pending"
  ON "invitations" ("task_id")
  WHERE "task_id" IS NOT NULL AND "status" = 'pending';
