-- Verification Script for Organization Deletion Foreign Key Constraints
-- Run this in your database to verify the migration was successful

-- Check all foreign key constraints related to organizations
SELECT
  tc.table_name,
  kcu.column_name,
  ccu.table_name AS foreign_table_name,
  ccu.column_name AS foreign_column_name,
  rc.delete_rule,
  rc.update_rule
FROM information_schema.table_constraints AS tc
JOIN information_schema.key_column_usage AS kcu
  ON tc.constraint_name = kcu.constraint_name
  AND tc.table_schema = kcu.table_schema
JOIN information_schema.constraint_column_usage AS ccu
  ON ccu.constraint_name = tc.constraint_name
  AND ccu.table_schema = tc.table_schema
JOIN information_schema.referential_constraints AS rc
  ON rc.constraint_name = tc.constraint_name
  AND rc.constraint_schema = tc.table_schema
WHERE tc.constraint_type = 'FOREIGN KEY'
  AND (
    ccu.table_name = 'organizations' 
    OR tc.table_name IN (
      'workspaces', 'invitations', 'memberships', 'branches',
      'boards', 'tasks', 'columns', 'comments', 'audit_log',
      'company_profiles', 'branch_memberships', 'invitation_branches'
    )
  )
ORDER BY tc.table_name, kcu.column_name;

-- Expected results should include:
-- workspaces.org_id -> organizations.id (CASCADE)
-- invitations.org_id -> organizations.id (CASCADE)
-- memberships.org_id -> organizations.id (CASCADE)
-- branches.org_id -> organizations.id (CASCADE)
-- boards.org_id -> organizations.id (SET NULL)
-- tasks.org_id -> organizations.id (SET NULL)
-- audit_log.org_id -> organizations.id (SET NULL)
-- company_profiles.org_id -> organizations.id (SET NULL)
-- columns.board_id -> boards.id (CASCADE)
-- tasks.board_id -> boards.id (CASCADE)
-- tasks.column_id -> columns.id (CASCADE)
-- comments.task_id -> tasks.id (CASCADE)

