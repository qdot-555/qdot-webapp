# Organization Statistics in WorkspaceSwitcher

This feature enhances the TaskPilot WorkspaceSwitcher component to display organizational statistics (member count, branch count, board count) as color-coded badges with icons for users with sufficient permissions.

## Overview

The organization statistics feature provides at-a-glance metrics for organization workspaces directly in the workspace switcher dropdown. This allows owners and admins to quickly see the scale and activity of their organizations without navigating to dedicated management pages.

### Visual Display

```
┌─────────────────────────────────────────┐
│ 🏢 Acme Corporation              ✓      │
│    Organization • admin                 │
│    [👥 12] [🌿 4] [📋 8]               │
│    ↑ blue  ↑ green ↑ amber              │
└─────────────────────────────────────────┘
```

**Statistics Badges (Color-Coded):**

| Icon | Color | Metric | Description |
|------|-------|--------|-------------|
| 👥 Users | **Blue** (`text-blue-500`) | Team Members | Active members in your organization |
| 🌿 GitBranch | **Emerald** (`text-emerald-500`) | Branches | Departments, offices & teams |
| 📋 LayoutGrid | **Amber** (`text-amber-500`) | Boards | Task boards for your projects |

### Visual Features

- **Color-coded backgrounds**: Each stat has a subtle tinted background matching its icon color
- **Hover effects**: Stats scale slightly and background darkens on hover
- **Smooth animations**: Stats fade in with a subtle upward motion when displayed
- **Rich tooltips**: Hovering shows the full label and a helpful description
- **Dark mode support**: All colors adapt for both light and dark themes
- **Tabular numbers**: Counts use tabular numerals for consistent alignment

## Permission Requirements

**Statistics are only visible to users with `owner` or `admin` roles** in the specific organization. This design decision was made for several reasons:

1. **Privacy**: Member and structural counts may be sensitive organizational information
2. **Relevance**: Only admins/owners typically need this overview for management purposes
3. **Performance**: Fetching stats only for privileged users reduces database queries

| Role | Can View Statistics |
|------|---------------------|
| **Owner** | ✅ Yes |
| **Admin** | ✅ Yes |
| **Member** | ❌ No |
| **Viewer** | ❌ No |

## Technical Implementation

### Backend: API Route Changes

The `/api/workspaces` endpoint was modified to include organization statistics:

**File:** `apps/taskpilot/src/app/api/workspaces/route.ts`

#### Statistics Interface

```typescript
interface OrganizationStats {
  memberCount: number;  // Active members in the organization
  branchCount: number;  // Active branches (departments, offices, teams)
  boardCount: number;   // Total boards
}
```

#### Query Logic

1. **Identify Admin Organizations**: Filter org workspaces where user has `owner` or `admin` role
2. **Batch Fetch Statistics**: Execute three parallel aggregation queries:
   - Member count from `memberships` table (status = 'active')
   - Branch count from `branches` table (isActive = true)
   - Board count from `boards` table
3. **Map Statistics**: Build a Map of orgId → stats for efficient lookup
4. **Include in Response**: Add `stats` field to workspace objects (only for admin orgs)

### Frontend: Type Definitions

**File:** `apps/taskpilot/src/lib/hooks/useWorkspaces.ts`

```typescript
export interface OrganizationStats {
  memberCount: number;
  branchCount: number;
  boardCount: number;
}

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  type: "personal" | "organization";
  orgId?: string;
  role?: "owner" | "admin" | "member" | "viewer";
  stats?: OrganizationStats;  // Only present for admin/owner
  createdAt: string;
}
```

### Frontend: Component Changes

**File:** `apps/taskpilot/src/components/workspace/WorkspaceSwitcher.tsx`

#### Statistics Configuration

A centralized configuration object defines colors and styling for each statistic type:

```typescript
const statsConfig = {
  members: {
    icon: Users,
    label: "Team Members",
    description: "Active members in your organization",
    color: "text-blue-500 dark:text-blue-400",
    bgColor: "bg-blue-500/10 dark:bg-blue-500/20",
    hoverBg: "hover:bg-blue-500/15 dark:hover:bg-blue-500/25",
  },
  branches: {
    icon: GitBranch,
    label: "Branches",
    description: "Departments, offices & teams",
    color: "text-emerald-500 dark:text-emerald-400",
    bgColor: "bg-emerald-500/10 dark:bg-emerald-500/20",
    hoverBg: "hover:bg-emerald-500/15 dark:hover:bg-emerald-500/25",
  },
  boards: {
    icon: LayoutGrid,
    label: "Boards",
    description: "Task boards for your projects",
    color: "text-amber-500 dark:text-amber-400",
    bgColor: "bg-amber-500/10 dark:bg-amber-500/20",
    hoverBg: "hover:bg-amber-500/15 dark:hover:bg-amber-500/25",
  },
};
```

#### New Sub-Components

1. **`StatItem`**: Renders a color-coded badge with icon, count, hover effects, and rich tooltip
2. **`OrganizationStatsDisplay`**: Container with entrance animation for all three statistics

#### Design Features

- **Color-coded badges**: Each stat has a tinted background matching its icon color
- **Framer Motion animations**:
  - Stats container fades in with upward motion (`initial={{ opacity: 0, y: -4 }}`)
  - Individual stats scale on hover (`whileHover={{ scale: 1.05 }}`)
- **Rich tooltips**: Two-line tooltips with count/label and helpful description
- **Dark mode**: All colors have explicit dark mode variants
- **Accessibility**: Tabular numerals (`tabular-nums`) for consistent number widths

## API Response Format

### Request

```http
GET /api/workspaces
Authorization: Bearer <token>
```

### Response (with statistics for admin/owner)

```json
{
  "ok": true,
  "workspaces": [
    {
      "id": "ws_personal_123",
      "type": "personal",
      "name": "My Workspace",
      "slug": "my-workspace",
      "role": "owner",
      "isActive": true
    },
    {
      "id": "ws_org_456",
      "type": "organization",
      "name": "Acme Corporation",
      "role": "owner",
      "orgId": "org_789",
      "organization": {
        "id": "org_789",
        "name": "Acme Corporation"
      },
      "stats": {
        "memberCount": 12,
        "branchCount": 4,
        "boardCount": 8
      },
      "isActive": false
    }
  ],
  "activeWorkspaceId": "ws_personal_123"
}
```

### Response (without statistics for member/viewer)

For users with `member` or `viewer` roles, the `stats` field is omitted:

```json
{
  "id": "ws_org_456",
  "type": "organization",
  "name": "Acme Corporation",
  "role": "member",
  "orgId": "org_789",
  "isActive": false
}
```

## Caching Behavior

Statistics follow the existing caching strategy used by the `useWorkspaces` hook:

- **Stale Time**: 5 minutes (`staleTime: 1000 * 60 * 5`)
- **Refetch**: On window focus (default React Query behavior)
- **Invalidation**: When switching workspaces or creating organizations

