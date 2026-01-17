# Workspaces & Multi-Tenancy

TaskPilot uses a hybrid workspace model that supports both individual users and team collaboration. Every user's data is isolated within workspaces, ensuring security and privacy.

## Overview

Workspaces are the fundamental organizational unit in TaskPilot. All boards, tasks, and data belong to a workspace.

```
User (auth.users)
├── Personal Workspace ──────────── Created on direct signup
│   ├── Boards
│   ├── Tasks
│   └── Comments
│
└── Organization Memberships ────── Via invitation
    ├── Organization A (owner)
    │   └── Workspace A
    │       ├── Boards
    │       ├── Tasks
    │       └── Comments
    │
    └── Organization B (member)
        └── Workspace B
            └── ...
```

## Workspace Types

### Personal Workspace

- **Auto-created** when a user signs up directly (not via invitation)
- **Single owner** - only the user has access
- **Full control** over all boards and tasks
- **Ideal for** individual task management and personal projects

### Organization Workspace

- **Created** when a user creates an organization
- **Shared access** through team memberships
- **Role-based permissions** (Owner, Admin, Member, Viewer)
- **Ideal for** team collaboration and company projects
- **Limit**: One organization per user (owner)

## User Workflows

### Direct Signup Flow

```
┌──────────┐    ┌──────────┐    ┌───────────────┐    ┌───────────┐
│  Signup  │───▶│ Profile  │───▶│   Personal    │───▶│ Dashboard │
│          │    │ Creation │    │   Workspace   │    │           │
└──────────┘    └──────────┘    └───────────────┘    └───────────┘
```

1. User signs up with email or OAuth
2. Profile is created
3. Personal workspace is auto-created
4. User is redirected to dashboard

### Invitation Signup Flow

```
┌──────────┐    ┌──────────┐    ┌───────────────┐    ┌───────────┐
│ Receive  │───▶│  Accept  │───▶│   Join Org    │───▶│ Org       │
│ Invite   │    │ Invite   │    │   Workspace   │    │ Dashboard │
└──────────┘    └──────────┘    └───────────────┘    └───────────┘
```

1. User receives invitation email
2. Clicks invitation link
3. Signs up or logs in
4. Automatically joins organization workspace
5. No personal workspace created for invited users

### Workspace Switching

Users can belong to multiple workspaces and switch between them:

1. Click the **workspace switcher** in the header
2. View all available workspaces (personal + organizations)
3. Select a workspace to switch context
4. All data (boards, tasks) updates to show selected workspace

## Roles & Permissions

| Role | View | Create | Edit | Delete | Manage Members |
|------|------|--------|------|--------|----------------|
| **Owner** | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Admin** | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Member** | ✅ | ✅ | ✅ | Own tasks | ❌ |
| **Viewer** | ✅ | ❌ | ❌ | ❌ | ❌ |

## Technical Implementation

### Database Schema

```sql
CREATE TABLE workspaces (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    type            TEXT NOT NULL CHECK (type IN ('personal', 'organization')),
    owner_user_id   UUID,  -- For personal workspaces
    org_id          UUID,  -- For organization workspaces
    name            TEXT NOT NULL,
    slug            TEXT UNIQUE,
    settings        JSONB DEFAULT '{}',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### Row-Level Security

All workspace data is protected by PostgreSQL Row-Level Security (RLS):

```sql
-- Users can only see workspaces they have access to
CREATE POLICY workspaces_select ON workspaces
  FOR SELECT
  USING (has_workspace_access(id));
```

### Workspace Context

Every API request is scoped to a workspace:

```typescript
// Getting workspace context in API routes
const ctx = await getUserContext();
const workspaceId = ctx?.activeWorkspace?.id;

// All queries include workspace filter
const tasks = await db
  .select()
  .from(tasks)
  .where(eq(tasks.workspaceId, workspaceId));
```

## API Endpoints

### List Workspaces

```http
GET /api/workspaces
```

**Response:**
```json
{
  "ok": true,
  "workspaces": [
    {
      "id": "ws_abc123",
      "type": "personal",
      "name": "My Workspace",
      "slug": "my-workspace",
      "role": "owner",
      "isActive": true
    },
    {
      "id": "ws_def456",
      "type": "organization",
      "name": "Acme Corp",
      "role": "member",
      "organization": {
        "id": "org_xyz789",
        "name": "Acme Corporation"
      },
      "isActive": false
    }
  ]
}
```

### Switch Workspace

```http
POST /api/workspaces/:workspaceId/switch
```

**Response:**
```json
{
  "ok": true,
  "workspace": {
    "id": "ws_def456",
    "type": "organization",
    "name": "Acme Corp",
    "role": "member"
  }
}
```

## Configuration

Workspace behavior can be configured via environment variables:

| Variable | Description | Default |
|----------|-------------|---------|
| `ORG_LIMIT_PER_USER` | Max organizations a user can create | `1` |
| `INVITATION_EXPIRY_DAYS` | Days until invitation expires | `7` |

## Related Documentation

- [Multi-Tenancy Spec](https://github.com/your-org/task-management/blob/main/apps/taskpilot/docs/MULTI_TENANCY_SPEC.md) - Complete technical specification
- [Organizations](/features/organizations) - Managing organizations
- [API Reference](/api/workspaces) - Full API documentation

