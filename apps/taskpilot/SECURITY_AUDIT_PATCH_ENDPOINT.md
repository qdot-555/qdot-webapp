# PATCH /api/tasks/[taskId] Security Audit

## Request Flow Trace

### 1. Authentication (lines 154-157)
```typescript
const user = await getServerUser();
if (!user) {
  return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
}
```
**STATUS**: ✅ PASS - Unauthenticated requests are rejected

### 2. Task Loading (lines 159-172)
```typescript
const current = await db.select({...}).from(tasks).where(eq(tasks.id, taskId)).limit(1);
if (current.length === 0) return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
```
**STATUS**: ✅ PASS - Non-existent tasks return 404

### 3. Workspace Validation (lines 185-231)
```typescript
let workspace: Awaited<ReturnType<typeof validateWorkspaceAccess>> = null;
if (effectiveWorkspaceId) {
  workspace = await validateWorkspaceAccess(user.id, effectiveWorkspaceId);
  if (!workspace) {
    const canView = await canUserViewTask(db, { taskId, userId: user.id });
    if (!canView) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }
    workspace = { /* synthetic collaborator workspace */ };
  }
  if (!workspace) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }
  const isCollaborator = isCollaboratorRole(workspace.role);
  if (isCollaborator) {
    const canView = await canUserViewTask(db, { taskId, userId: user.id, role: workspace.role });
    if (!canView) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }
    const forbidden = Object.entries(parsed)
      .filter(([key, value]) => value !== undefined && !COLLABORATOR_ALLOWED_FIELDS.has(key))
      .map(([key]) => key);
    if (forbidden.length > 0) {
      return NextResponse.json({ ok: false, error: `Collaborators cannot modify: ${forbidden.join(", ")}` }, { status: 403 });
    }
  } else if (!canWriteInWorkspace(workspace.role)) {
    return NextResponse.json({ ok: false, error: "Insufficient permissions" }, { status: 403 });
  } else {
    const canView = await canUserViewTask(db, { taskId, userId: user.id, role: workspace.role });
    if (!canView) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }
  }
}
```
**STATUS**: ⚠️ CONFLICT - Two separate authorization paths:
- Path A: Workspace role "collaborator" check with COLLABORATOR_ALLOWED_FIELDS
- Path B: Relationship-based check (next section)

### 4. Relationship-Based Authorization (lines 233-247) - NEW FIX
```typescript
const relCtx = await getTaskRelationshipContext(db, taskId, user.id);
if (relCtx && relCtx.relationship !== "OWNER") {
  const mutationCheck = validateCollaboratorTaskMutation(parsed, relCtx);
  if (!mutationCheck.valid) {
    return NextResponse.json({ ok: false, error: `Cannot modify: ${mutationCheck.forbiddenField}` }, { status: 403 });
  }
}
```

**CRITICAL SECURITY ISSUE FOUND**: 
Line 237: `if (relCtx && relCtx.relationship !== "OWNER")`

**Problem**: If `relCtx` is null, this condition is FALSE, so the entire relationship-based check is SKIPPED.

**When does getTaskRelationshipContext() return null?**
From task-access.ts lines 90-92:
```typescript
if (!task || !task.orgId) {
  return null;
}
```
- When task doesn't exist (already handled by line 172)
- When task.orgId is null (legacy tasks without org assignment)

**When does getTaskRelationshipContext() return UNRELATED_ORGANIZATION?**
From task-access.ts lines 179-194:
- When user has no matching delegation nodes
- When user is not owner org member
- This returns `canViewTask: false`

**Security Impact**:
- If `relCtx` is null, the relationship-based check is bypassed
- However, the workspace check (lines 204-230) still runs and may block
- But if workspace check passes (e.g., user has workspace access), no relationship validation occurs

### 5. Assignee Validation (lines 289-299)
```typescript
if (assigneesChanged) {
  const relCtx = await getTaskRelationshipContext(db, taskId, user.id);
  const assigneeError = relCtx
    ? await validateAssigneesForRelationship(db, nextAssigneeIds, relCtx)
    : await validateTaskAssigneeIds(db, nextAssigneeIds, {
        orgId: taskOrgId,
        workspaceId: effectiveWorkspaceId,
      });
  if (assigneeError) {
    return NextResponse.json({ ok: false, error: assigneeError }, { status: 400 });
  }
}
```
**STATUS**: ⚠️ If `relCtx` is null, falls back to `validateTaskAssigneeIds()` which only checks org/workspace membership, not delegation tree

### 6. Assignee Synchronization (lines 476-482)
```typescript
if (assigneesChanged) {
  const relCtx = await getTaskRelationshipContext(tx, taskId, user.id);
  if (relCtx) {
    await syncAssigneesForRelationship(tx, taskId, nextAssigneeIds, relCtx);
  } else {
    await syncTaskAssignees(tx, taskId, nextAssigneeIds);
  }
}
```
**STATUS**: ⚠️ If `relCtx` is null, falls back to `syncTaskAssignees()` which doesn't preserve delegation-scoped assignees

## Security Test Cases

### Case 1: Unrelated organization member
**Setup**: User from ORG_UNRELATED, no delegation edge
**Expected behavior**: `getTaskRelationshipContext()` returns UNRELATED_ORGANIZATION with `canViewTask: false`
**Actual behavior**: 
- Line 189: `canUserViewTask()` returns false → 404
**STATUS**: ✅ PASS (blocked by workspace check)

### Case 2: Pending delegate
**Setup**: User from ORG_B with pending delegation status
**Expected behavior**: `getTaskRelationshipContext()` returns PENDING_DELEGATE with `canViewTask: false`
**Actual behavior**:
- Line 189: `canUserViewTask()` returns false → 404
**STATUS**: ✅ PASS (blocked by workspace check)

### Case 3: Declined delegate
**Setup**: User from ORG_B with declined delegation status
**Expected behavior**: `getTaskRelationshipContext()` returns DECLINED_DELEGATE with `canViewTask: false`
**Actual behavior**:
- Line 189: `canUserViewTask()` returns false → 404
**STATUS**: ✅ PASS (blocked by workspace check)

### Case 4: Revoked delegate
**Setup**: User from ORG_B with revoked delegation status
**Expected behavior**: `getTaskRelationshipContext()` returns REVOKED_DELEGATE with `canViewTask: false`
**Actual behavior**:
- Line 189: `canUserViewTask()` returns false → 404
**STATUS**: ✅ PASS (blocked by workspace check)

### Case 5: Active DIRECT_DELEGATE
**Setup**: User from ORG_B with active delegation status
**Expected behavior**: `getTaskRelationshipContext()` returns DIRECT_DELEGATE with `canViewTask: true`, `canModifyTask: true`
**Actual behavior**:
- Line 189: `canUserViewTask()` returns true
- Line 237: `relCtx.relationship !== "OWNER"` is true
- Line 240: `validateCollaboratorTaskMutation()` checks field permissions
**STATUS**: ✅ PASS (canonical authorization applied)

### Case 6: Active DOWNSTREAM_DELEGATE
**Setup**: User from ORG_C with active delegation via ORG_B
**Expected behavior**: `getTaskRelationshipContext()` returns DOWNSTREAM_DELEGATE with `canViewTask: true`, `canModifyTask: true`
**Actual behavior**: Same as Case 5
**STATUS**: ✅ PASS (canonical authorization applied)

### Case 7: Delegate tries to modify forbidden field (title)
**Setup**: Active delegate attempts to change title
**Expected behavior**: `validateCollaboratorTaskMutation()` returns `{ valid: false, forbiddenField: "title" }`
**Actual behavior**: Line 241-245 returns 403
**STATUS**: ✅ PASS (blocked by field validation)

### Case 8: Delegate tries to modify customerIds
**Setup**: Active delegate attempts to change customerIds
**Expected behavior**: `validateCollaboratorTaskMutation()` returns `{ valid: false, forbiddenField: "customerIds" }`
**Actual behavior**: Line 241-245 returns 403
**STATUS**: ✅ PASS (blocked by field validation)

### Case 9: Delegate tries to modify boardId
**Setup**: Active delegate attempts to change boardId
**Expected behavior**: `validateCollaboratorTaskMutation()` returns `{ valid: false, forbiddenField: "boardId" }`
**Actual behavior**: Line 241-245 returns 403
**STATUS**: ✅ PASS (blocked by field validation)

### Case 10: getTaskRelationshipContext() returns null
**Setup**: Task with null orgId, user has workspace access
**Expected behavior**: Should block or handle gracefully
**Actual behavior**: 
- Line 237: `if (relCtx && ...)` is false when relCtx is null
- Relationship-based check is SKIPPED
- Workspace check may allow access
**STATUS**: ⚠️ POTENTIAL VULNERABILITY - Need to verify task.orgId is never null in production

### Case 11: Workspace role "collaborator" vs relationship-based check
**Setup**: User has workspace role "collaborator" but is also an active delegate
**Expected behavior**: Both checks should apply, most restrictive wins
**Actual behavior**:
- Line 204-218: COLLABORATOR_ALLOWED_FIELDS check
- Line 233-247: validateCollaboratorTaskMutation() check
- Both run in sequence, either can block
**STATUS**: ⚠️ INCONSISTENT - Two different field allowlists

## Existing Test Coverage

From test files:
- `tests/api/task-delegations.test.ts` - Tests delegation service, not PATCH endpoint
- `tests/api/phase6a-incoming-delegations.test.ts` - Tests incoming delegation API
- `tests/api/task-privacy-access.test.ts` - Tests GET endpoint privacy
- `tests/lib/tasks/task-patch-authorization-inconsistency.test.ts` - Unit tests for validation functions, not PATCH endpoint

**MISSING**: Integration tests that actually call the PATCH endpoint with delegation scenarios

## Recommendations

### Critical Fix Required
**Issue**: Line 237 `if (relCtx && relCtx.relationship !== "OWNER")` allows null relCtx to bypass check

**Fix**: Change to:
```typescript
if (!relCtx) {
  return NextResponse.json({ ok: false, error: "Task relationship context not found" }, { status: 403 });
}
if (relCtx.relationship !== "OWNER") {
  const mutationCheck = validateCollaboratorTaskMutation(parsed, relCtx);
  if (!mutationCheck.valid) {
    return NextResponse.json({ ok: false, error: `Cannot modify: ${mutationCheck.forbiddenField}` }, { status: 403 });
  }
}
```

### Secondary Issue
**Issue**: Dual authorization paths (workspace role vs relationship-based) may conflict

**Analysis**: 
- COLLABORATOR_ALLOWED_FIELDS (line 58-64): columnId, assigneeUserIds, collaboratorUserIds, delegationReason, delegationAttachments
- validateCollaboratorTaskMutation() blocks: title, boardId, orgId, workspaceId, customerIds
- These serve different purposes but may overlap

**Recommendation**: Document the dual-path authorization and ensure they don't conflict
