-- Phase 5H Migration 0072: Drop obsolete task_collaborator_invitations table
-- Gate 3 passed: row count = 0, no FK dependencies, no active application references.

BEGIN;

DROP TABLE IF EXISTS "task_collaborator_invitations";

COMMIT;
