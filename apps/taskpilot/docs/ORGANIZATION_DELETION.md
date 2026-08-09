# Organization Deletion Guide

## Overview

This document describes the complete organization deletion process in TaskPilot, including data cascade, user impact, and implementation details.

## Deletion Flow

### 1. Pre-Deletion Validation

Before deletion, the system validates:

- **Authorization**: Only the organization owner can delete the organization
- **Data Summary**: Counts of all data that will be deleted
- **User Impact**: Number of users who will be affected
- **Warnings**: Alerts about pending invitations, active members, etc.

**Endpoint**: `GET /api/organizations/[orgId]/deletion-check`

```typescript
// Response
{
  ok: true,
  canDelete: true,
  organizationName: "Acme Corp",
  summary: {
    members: 5,
    invitations: 2,
    branches: 3,
    boards: 10,
    tasks: 45,
    workspaces: 1,
    affectedUsers: 5
  },
  warnings: [
    "5 members will lose access to this organization",
    "2 pending invitations will be cancelled",
    "45 tasks will be permanently deleted"
  ]
}
```

### 2. Cascade Deletion Order

When an organization is deleted, data is removed in this order to prevent foreign key violations:

```
1. Comments (depends on tasks)
2. Tasks (depends on columns, boards)
3. Columns (depends on boards)
4. Boards
5. Audit log entries
6. Company profiles
7. Invitation branches (depends on invitations)
8. Invitations
9. Branch memberships (depends on branches)
10. Branches
11. Memberships
12. User profile updates (activeWorkspaceId)
13. Workspaces
14. Organization (final)
```

### 3. User Profile Cleanup

For each affected user:

1. Check if their `activeWorkspaceId` points to a workspace being deleted
2. If yes, switch them to their personal workspace
3. If no personal workspace exists, set `activeWorkspaceId` to `null`
4. Update `profiles.updatedAt` timestamp

### 4. Transaction Safety

All deletions occur within a **single database transaction**:

- If any step fails, the entire deletion is rolled back
- No partial deletions can occur
- Data integrity is maintained

## Foreign Key Constraints

### Automatic CASCADE (via FK constraints)

These tables have foreign key constraints with `ON DELETE CASCADE`:

- `workspaces.org_id` → `organizations.id`
- `invitations.org_id` → `organizations.id`
- `memberships.org_id` → `organizations.id`
- `branches.org_id` → `organizations.id`
- `branch_memberships.branch_id` → `branches.id`
- `branch_memberships.membership_id` → `memberships.id`
- `invitation_branches.invitation_id` → `invitations.id`
- `invitation_branches.branch_id` → `branches.id`
- `columns.board_id` → `boards.id`
- `tasks.board_id` → `boards.id`
- `tasks.column_id` → `columns.id`
- `comments.task_id` → `tasks.id`

### SET NULL (nullable fields)

These tables have `ON DELETE SET NULL` for nullable org references:

- `boards.org_id` (nullable for personal workspaces)
- `tasks.org_id` (nullable for personal workspaces)
- `audit_log.org_id` (nullable)
- `company_profiles.org_id` (nullable for personal workspaces)

## API Endpoints

### Check Deletion Status

```http
GET /api/organizations/[orgId]/deletion-check
Authorization: Bearer <token>
```

Returns validation result and deletion summary without performing deletion.

### Delete Organization

```http
DELETE /api/organizations/[orgId]
Authorization: Bearer <token>
```

Performs the actual deletion. Returns summary of deleted data.

**Response**:
```json
{
  "ok": true,
  "message": "Organization deleted successfully",
  "deletedOrganization": {
    "id": "uuid",
    "name": "Acme Corp"
  },
  "deletionSummary": {
    "members": 5,
    "invitations": 2,
    "branches": 3,
    "boards": 10,
    "tasks": 45,
    "workspaces": 1,
    "affectedUsers": 5
  }
}
```

## User Impact

### What Happens to Users

| Scenario | Behavior |
|----------|----------|
| User is org owner | Can delete organization |
| User is org member | Membership deleted, loses access |
| User's active workspace | Switched to personal workspace |
| User has no other orgs | Falls back to personal workspace |
| User profile | Preserved (not deleted) |
| User auth account | Preserved (not deleted) |

### Data Loss

Users will permanently lose access to:

- All boards and tasks in the organization
- All comments on organization tasks
- All audit logs for the organization
- Branch structures and assignments
- Pending invitations
- Company profile information

## Error Handling

### Common Errors

| Error | Status | Cause |
|-------|--------|-------|
| "Unauthorized" | 401 | User not authenticated |
| "Organization not found" | 404 | Invalid organization ID |
| "Only the organization owner can delete" | 403 | User is not the owner |
| "Cannot delete due to data dependencies" | 409 | Foreign key constraint violation |

### Recovery

If deletion fails:

1. Transaction is automatically rolled back
2. No data is deleted
3. Error is logged with details
4. User receives error message

## Best Practices

### For Frontend Developers

1. **Always call deletion-check first** to show user the impact
2. **Display warnings prominently** before confirming deletion
3. **Require explicit confirmation** (e.g., type organization name)
4. **Show loading state** during deletion (can take several seconds)
5. **Redirect user** to personal workspace after successful deletion

### For Backend Developers

1. **Never skip the transaction** - always use `db.transaction()`
2. **Follow the deletion order** to avoid FK violations
3. **Log deletion events** for audit trail
4. **Test with large datasets** to ensure performance
5. **Monitor for orphaned records** in production

## Testing

### Manual Testing Checklist

- [ ] Owner can delete organization
- [ ] Non-owner cannot delete organization
- [ ] Deletion-check returns correct summary
- [ ] All related data is deleted
- [ ] User profiles are updated correctly
- [ ] Users are switched to personal workspace
- [ ] Transaction rolls back on error
- [ ] No orphaned records remain

### Test Data Setup

```sql
-- Create test organization with data
INSERT INTO organizations (id, name, owner_user_id) 
VALUES ('test-org-id', 'Test Org', 'user-id');

-- Add members, boards, tasks, etc.
-- Then test deletion
```

## Migration

To add the foreign key constraints to an existing database:

```bash
# Run the migration
yarn workspace taskpilot drizzle:push

# Or manually apply
psql $DATABASE_URL < drizzle/0007_add_organization_fk_constraints.sql
```

## Monitoring

### Metrics to Track

- Organization deletion count
- Average deletion time
- Failed deletion attempts
- Orphaned record count (should be 0)

### Logs to Monitor

- `"Error deleting organization"` - indicates deletion failures
- `"Organization deleted successfully"` - successful deletions
- Foreign key constraint violations

## Support

For issues or questions:

1. Check this documentation
2. Review the code in `src/app/api/organizations/[orgId]/route.ts`
3. Check helper functions in `src/lib/organization-deletion.ts`
4. Review migration `drizzle/0007_add_organization_fk_constraints.sql`

