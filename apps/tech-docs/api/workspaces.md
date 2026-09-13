# Workspaces & Context API

Workspaces provide multi-tenant isolation. A user always has a Personal Workspace and may belong to multiple Organization Workspaces.

## Endpoints

### 1. List Workspaces
- **Method**: `GET`
- **Path**: `/api/workspaces`
- **Auth**: Required
- **Source**: `src/app/api/workspaces/route.ts`

Returns all workspaces accessible to the user, including personal and organization memberships with role and high-level statistics.

#### Response (`200 OK`)
```json
{
  "ok": true,
  "data": [
    {
      "id": "11111111-1111-1111-1111-111111111111",
      "name": "Personal Workspace",
      "type": "personal",
      "role": "owner",
      "isCurrent": true,
      "stats": null
    },
    {
      "id": "22222222-2222-2222-2222-222222222222",
      "name": "Acme Global Solutions",
      "type": "organization",
      "role": "admin",
      "isCurrent": false,
      "stats": {
        "membersCount": 18,
        "branchesCount": 3,
        "boardsCount": 6
      }
    }
  ]
}
```

---

### 2. Create Personal Workspace
- **Method**: `POST`
- **Path**: `/api/workspaces`
- **Auth**: Required
- **Source**: `src/app/api/workspaces/route.ts`

#### Request
```json
{
  "name": "My Consulting Space"
}
```

#### Response (`201 Created`)
```json
{
  "ok": true,
  "data": {
    "id": "uuid",
    "name": "My Consulting Space",
    "type": "personal",
    "createdAt": "2026-09-13T09:00:00.000Z"
  }
}
```

---

### 3. Switch Active Workspace
- **Method**: `POST`
- **Path**: `/api/workspaces/[workspaceId]/switch`
- **Auth**: Required
- **Source**: `src/app/api/workspaces/[workspaceId]/switch/route.ts`

Sets the user's active workspace. Updates `profiles.active_workspace_id` and writes the `taskpilot_workspace` HTTP-only cookie.

#### Response (`200 OK`)
```json
{
  "ok": true,
  "data": {
    "workspaceId": "22222222-2222-2222-2222-222222222222",
    "switched": true
  }
}
```

---

### 4. List Workspace Members
- **Method**: `GET`
- **Path**: `/api/workspaces/[workspaceId]/members`
- **Auth**: Required
- **Source**: `src/app/api/workspaces/[workspaceId]/members/route.ts`

Retrieves users available for task assignment and mentions within the workspace.

#### Response (`200 OK`)
```json
{
  "ok": true,
  "data": [
    {
      "userId": "user-uuid",
      "displayName": "Ada Lovelace",
      "email": "ada@example.com",
      "avatarUrl": "https://...",
      "role": "member"
    }
  ]
}
```

---

### 5. Workspace Workload Summary
- **Method**: `GET`
- **Path**: `/api/workspaces/[workspaceId]/workload`
- **Auth**: Required
- **Source**: `src/app/api/workspaces/[workspaceId]/workload/route.ts`

Calculates workload capacity, assigned task counts, estimated hours, and overdue task distributions across members.

#### Query Parameters
- `startDate` (optional ISO date)
- `endDate` (optional ISO date)
- `branchId` (optional UUID)

#### Response (`200 OK`)
```json
{
  "ok": true,
  "data": {
    "summary": {
      "totalTasks": 45,
      "totalCapacityHours": 320,
      "allocatedHours": 280
    },
    "members": [
      {
        "userId": "user-uuid",
        "name": "Sarah Connor",
        "assignedTasks": 8,
        "capacityPercentage": 85
      }
    ]
  }
}
```

---

### 6. Workload Drilldown
- **Method**: `GET`
- **Path**: `/api/workspaces/[workspaceId]/workload/drilldown`
- **Auth**: Required
- **Source**: `src/app/api/workspaces/[workspaceId]/workload/drilldown/route.ts`

Returns task-by-task allocation details for an individual team member to analyze over-allocation.

#### Query Parameters
- `userId` (required UUID)
- `boardId` (optional UUID)
