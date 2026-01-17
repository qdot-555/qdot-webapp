# Branch Office Migration Guide

## Overview

This document describes the migration from the legacy `branchInfo` JSON field in the `companyProfiles` table to the proper `branches` table with `type='office'`.

## Background

Previously, branch offices were stored as a JSONB array in `companyProfiles.branchInfo` with a simple structure:
```json
[
  {
    "name": "New York Office",
    "address": "123 Main St, New York, NY",
    "phone": "+1-555-0100",
    "email": "ny@company.com"
  }
]
```

This approach had several limitations:
- No relational integrity
- No member assignments
- No hierarchical organization
- Limited querying capabilities
- Duplicate data management

## New Architecture

Branch offices are now managed through the `branches` table with:
- **Type**: `type='office'` to distinguish from departments/teams
- **Hierarchical Structure**: Support for parent-child relationships
- **Member Assignments**: Via `memberBranches` junction table
- **Rich Metadata**: Position, depth, path, settings, etc.
- **Contact Information**: Stored in `settings.contact` JSONB field

### API Endpoints

**Office-Specific Endpoints:**
- `GET /api/organizations/[orgId]/offices` - List all offices
- `POST /api/organizations/[orgId]/offices` - Create office
- `GET /api/organizations/[orgId]/offices/[officeId]` - Get office details
- `PATCH /api/organizations/[orgId]/offices/[officeId]` - Update office
- `DELETE /api/organizations/[orgId]/offices/[officeId]` - Delete office

**General Branch Endpoints:**
- `GET /api/organizations/[orgId]/branches` - All branches (includes offices)
- Offices appear in Organization Structure with other branch types

### React Hooks

```typescript
import {
  useOfficeBranches,
  useCreateOffice,
  useUpdateOffice,
  useDeleteOffice,
} from "@/lib/hooks/useOfficeBranches";

// In your component
const { data: offices } = useOfficeBranches(orgId);
const createOffice = useCreateOffice(orgId);
```

## Migration Process

### Step 1: Run Migration Script (Dry Run)

First, preview what will be migrated:

```bash
npx tsx scripts/migrate-branch-info-to-branches.ts --dry-run
```

This will show:
- How many company profiles have branch info
- How many offices will be created
- Any potential errors or conflicts

### Step 2: Run Actual Migration

Once you've reviewed the dry run output:

```bash
npx tsx scripts/migrate-branch-info-to-branches.ts
```

The script will:
1. Find all `companyProfiles` with `branchInfo` data
2. For each branch in the JSON array:
   - Create a new record in the `branches` table
   - Set `type='office'`
   - Set `parentBranchId=null` (top-level)
   - Store contact info in `settings.contact`
   - Generate unique slug from name
   - Assign proper position for ordering
3. Skip duplicates (offices with same name already exist)
4. Report any errors

### Step 3: Verify Migration

After migration, verify the data:

```sql
-- Check migrated offices
SELECT 
  b.id,
  b.name,
  b.slug,
  b.settings->>'contact' as contact,
  b.org_id,
  b.created_at
FROM branches b
WHERE b.type = 'office'
ORDER BY b.org_id, b.position;

-- Compare counts
SELECT 
  cp.company_name,
  jsonb_array_length(cp.branch_info) as old_count,
  (SELECT COUNT(*) FROM branches WHERE org_id = cp.org_id AND type = 'office') as new_count
FROM company_profiles cp
WHERE cp.branch_info IS NOT NULL;
```

### Step 4: Test UI

1. Navigate to `/settings/organization` (Company Profile)
2. Verify branch offices appear correctly
3. Test creating a new office
4. Test editing an existing office
5. Test deleting an office
6. Navigate to `/settings/organization-structure`
7. Verify offices appear in the branch list with type "Office"

### Step 5: Clean Up (Optional)

After confirming everything works, you can optionally remove the `branchInfo` column:

```sql
-- CAUTION: This is irreversible!
-- Only run after confirming migration success and testing thoroughly

ALTER TABLE company_profiles DROP COLUMN branch_info;
```

**Note:** The column is currently marked as deprecated but not removed to allow for rollback if needed.

## Bidirectional Sync

Changes made in either location are immediately reflected in the other:

### Company Profile → Organization Structure
- Creating an office in Company Profile creates a branch with `type='office'`
- Editing office details updates the branch record
- Deleting an office removes the branch

### Organization Structure → Company Profile
- Creating a branch with `type='office'` makes it appear in Company Profile
- Editing office-type branches updates contact information
- Deleting office branches removes them from Company Profile

## Data Mapping

| Legacy `branchInfo` | New `branches` Table |
|---------------------|----------------------|
| `name` | `name` |
| `address` | `settings.contact.address` |
| `phone` | `settings.contact.phone` |
| `email` | `settings.contact.email` |
| N/A | `slug` (auto-generated) |
| N/A | `type` (set to 'office') |
| N/A | `position` (auto-assigned) |
| N/A | `orgId` (from company profile) |

## Rollback Plan

If issues arise, you can temporarily revert:

1. **Keep the `branchInfo` column** (don't drop it immediately)
2. **Restore API endpoints** to read from `branchInfo` if needed
3. **Re-export data** from branches table back to JSON:

```sql
-- Emergency rollback: Export offices back to branchInfo
UPDATE company_profiles cp
SET branch_info = (
  SELECT jsonb_agg(
    jsonb_build_object(
      'name', b.name,
      'address', b.settings->'contact'->>'address',
      'phone', b.settings->'contact'->>'phone',
      'email', b.settings->'contact'->>'email'
    )
  )
  FROM branches b
  WHERE b.org_id = cp.org_id AND b.type = 'office'
)
WHERE cp.org_id IS NOT NULL;
```

## Benefits

✅ **Single Source of Truth**: All branch data in one table
✅ **Relational Integrity**: Proper foreign keys and constraints
✅ **Member Assignments**: Link employees to specific offices
✅ **Hierarchical Organization**: Support for regional offices, sub-offices
✅ **Better Querying**: Efficient filtering, sorting, searching
✅ **Audit Trail**: Track who created/modified offices
✅ **Extensibility**: Easy to add new fields and features

## Support

If you encounter issues during migration:
1. Check the migration script output for specific errors
2. Verify database constraints and foreign keys
3. Review the API logs for any validation errors
4. Contact the development team with the error details

