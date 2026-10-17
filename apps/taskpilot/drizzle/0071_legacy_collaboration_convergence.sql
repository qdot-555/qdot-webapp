-- Migration 0071: Legacy Collaboration Architecture Convergence
-- Phase 5: Mark legacy collaboration structures as deprecated.
-- CANONICAL MODEL: task_delegations is the sole authoritative mechanism for org-to-org delegation.
-- IMPORTANT: Non-destructive migration. Do not drop legacy tables or columns in this phase.

-- 1. Document deprecation of legacy task_collaborators join table
COMMENT ON TABLE "task_collaborators" IS 
  'DEPRECATED (Phase 5): Legacy direct collaborator join table. Canonical model is task_delegations.';

-- 2. Document deprecation of legacy task_collaborator_invitations table
COMMENT ON TABLE "task_collaborator_invitations" IS 
  'DEPRECATED (Phase 5): Legacy pre-registration collaborator invitations. Use canonical organization invitation and task_delegations.';

-- 3. Document deprecation of contractor_roster table
COMMENT ON TABLE "contractor_roster" IS 
  'DEPRECATED (Phase 5): Legacy individual contractor roster. Canonical trust model uses org_delegation_links.';

-- 4. Document deprecation of cloned task columns on tasks table
COMMENT ON COLUMN "tasks"."delegated_from_task_id" IS 
  'DEPRECATED (Phase 5): Legacy cloned task source link. Canonical model uses a single original task with task_delegations edges.';

COMMENT ON COLUMN "tasks"."delegated_from_org_id" IS 
  'DEPRECATED (Phase 5): Legacy cloned task origin org. Canonical model uses task.owner_org_id and task_delegations.';

COMMENT ON COLUMN "tasks"."delegated_to_org_id" IS 
  'DEPRECATED (Phase 5): Legacy cloned task recipient org. Canonical model uses task_delegations.delegated_to_org_id.';

COMMENT ON COLUMN "tasks"."delegated_to_user_id" IS 
  'DEPRECATED (Phase 5): Legacy cloned task recipient user. Canonical assignees are tracked via task_assignees.delegation_id.';
