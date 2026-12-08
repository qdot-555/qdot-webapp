# Database Design

TaskPilot uses PostgreSQL via Supabase with Drizzle ORM for type-safe database access. This document covers the complete database schema, relationships, and security policies.

## Entity Relationship Diagram

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                         ENTITY RELATIONSHIPS                                 │
└─────────────────────────────────────────────────────────────────────────────┘

┌──────────────┐         ┌──────────────┐         ┌──────────────┐
│  auth.users  │────────▶│   profiles   │         │ organizations│
│   (Supabase) │  1:1    │              │         │              │
└──────┬───────┘         └──────────────┘         └──────┬───────┘
       │                                                  │
       │ 1:N                                             │ 1:1
       ▼                                                  ▼
┌──────────────┐         ┌──────────────┐         ┌──────────────┐
│  workspaces  │◀────────│ memberships  │────────▶│ invitations  │
│              │  N:1    │              │         │              │
└──────┬───────┘         └──────────────┘         └──────────────┘
       │
       │ 1:N
       ▼
┌──────────────┐         ┌──────────────┐         ┌──────────────┐
│    boards    │────────▶│   columns    │────────▶│    tasks     │
│              │  1:N    │              │  1:N    │              │
└──────────────┘         └──────────────┘         └──────┬───────┘
                                                         │ 1:N
                                                         ▼
                                                  ┌──────────────┐
                                                  │ conversation │
                                                  │  messages    │
                                                  └──────┬───────┘
                                                         │ 1:N
                                                         ▼
                                                  ┌──────────────┐
                                                  │ attachments  │
                                                  └──────────────┘

┌──────────────┐         ┌──────────────┐         ┌──────────────┐
│   branches   │────────▶│branch_member │         │ audit_log    │
│              │  1:N    │    ships     │         │              │
└──────────────┘         └──────────────┘         └──────────────┘
```

## Workspace Hierarchy

```
User (auth.users)
├── Profile (profiles) ─────────────────────── 1:1 relationship
│
├── Personal Workspace (workspaces) ────────── Created on direct signup
│   ├── Boards
│   │   ├── Columns
│   │   └── Tasks → Conversation messages → Attachments
│   └── Company Profile (optional)
│
└── Organization Memberships (memberships) ─── 0:N relationship
    ├── Organization A (owner)
    │   └── Workspace A (workspaces)
    │       ├── Boards → Columns → Tasks
    │       ├── Branches → Branch Memberships
    │       └── Company Profile
    │
    └── Organization B (member via invitation)
        └── Workspace B (workspaces)
            └── ...
```

## Enums

```sql
-- Priority levels for tasks
CREATE TYPE priority AS ENUM ('low', 'medium', 'high', 'urgent');

-- Workspace types
CREATE TYPE workspace_type AS ENUM ('personal', 'organization');

-- Membership roles
CREATE TYPE membership_role AS ENUM ('owner', 'admin', 'member', 'viewer');

-- Membership status
CREATE TYPE membership_status AS ENUM ('pending', 'active', 'suspended', 'removed');

-- Invitation status
CREATE TYPE invitation_status AS ENUM ('pending', 'accepted', 'declined', 'expired', 'revoked');

-- Signup source tracking
CREATE TYPE signup_source AS ENUM ('direct', 'invitation');

-- Branch types
CREATE TYPE branch_type AS ENUM ('department', 'office', 'team', 'custom');

-- Branch roles
CREATE TYPE branch_role AS ENUM ('branch_admin', 'branch_member');
```

## Core Tables

### Workspaces

The central entity for multi-tenancy, representing both personal and organization workspaces.

```sql
CREATE TABLE workspaces (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    type            workspace_type NOT NULL,
    owner_user_id   UUID,           -- For personal workspaces (references auth.users)
    org_id          UUID,           -- For organization workspaces (references organizations)
    name            TEXT NOT NULL,
    slug            TEXT UNIQUE,    -- URL-friendly identifier
    description     TEXT,
    icon_url        TEXT,
    settings        JSONB DEFAULT '{}',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX idx_workspaces_owner ON workspaces(owner_user_id);
CREATE INDEX idx_workspaces_org ON workspaces(org_id);
CREATE UNIQUE INDEX idx_workspaces_slug ON workspaces(slug);
CREATE INDEX idx_workspaces_type ON workspaces(type);
```

**Constraints:**
- Personal workspaces: `owner_user_id` is set, `org_id` is NULL
- Organization workspaces: `org_id` is set, `owner_user_id` is NULL
- Each user can have only one personal workspace

### Organizations

Represents a company or team that can have multiple members.

```sql
CREATE TABLE organizations (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                TEXT NOT NULL,
    organization_code   TEXT NOT NULL UNIQUE,  -- Generated: country + 12 random digits + Luhn check digit (e.g. "IN4821773091526"); never edited
    country_code        TEXT NOT NULL DEFAULT 'IN', -- ISO 3166-1 alpha-2; changing it does not change organization_code
    org_identifier      TEXT NOT NULL UNIQUE,  -- Auto-generated unique ID for deep links (e.g., "xK9mN2pQ")
    owner_user_id       UUID,                  -- Creator (users can own multiple orgs)
    slug                TEXT UNIQUE,
    description         TEXT,
    logo_url            TEXT,
    settings            JSONB DEFAULT '{}',

    -- Onboarding tracking
    setup_complete      BOOLEAN DEFAULT FALSE,
    onboarding_step     TEXT,  -- 'welcome' | 'team' | 'structure' | 'profile' | 'complete'
    setup_completed_at  TIMESTAMPTZ,
    has_invited_members BOOLEAN DEFAULT FALSE,
    has_created_branches BOOLEAN DEFAULT FALSE,
    has_completed_profile BOOLEAN DEFAULT FALSE,

    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX org_name_idx ON organizations(name);
CREATE INDEX idx_org_owner ON organizations(owner_user_id);  -- Index for owner lookups
CREATE INDEX idx_organizations_slug ON organizations(slug);
CREATE UNIQUE INDEX organizations_organization_code_key ON organizations(organization_code);  -- migration 0085
-- CHECK organization_code ~ '^[A-Z]{2}[0-9]{13}$', CHECK country_code ~ '^[A-Z]{2}$'
-- SQL helpers: generate_organization_code(country), is_valid_organization_code(code)
CREATE UNIQUE INDEX idx_org_identifier ON organizations(org_identifier);  -- Unique index for deep links
```

### Memberships

Links users to organizations with role-based access.

```sql
CREATE TABLE memberships (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id              UUID NOT NULL,          -- References organizations
    workspace_id        UUID,                   -- Links to org's workspace
    user_id             UUID NOT NULL,          -- References auth.users
    role                membership_role NOT NULL DEFAULT 'member',
    status              membership_status NOT NULL DEFAULT 'active',
    invited_by_user_id  UUID,                   -- Who invited this member
    invitation_id       UUID,                   -- Link to original invitation
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX m_org_user_idx ON memberships(org_id, user_id);
CREATE INDEX m_user_idx ON memberships(user_id);
CREATE INDEX idx_memberships_workspace ON memberships(workspace_id);
CREATE INDEX idx_memberships_status ON memberships(status);
```

### Invitations

Track pending and historical invitations to organizations.

```sql
CREATE TABLE invitations (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id              UUID NOT NULL,          -- Organization being invited to
    email               TEXT NOT NULL,          -- Invitee email
    role                membership_role NOT NULL DEFAULT 'member',
    token               TEXT NOT NULL UNIQUE,   -- Secure token for invitation link
    status              invitation_status NOT NULL DEFAULT 'pending',
    invited_by_user_id  UUID NOT NULL,          -- Who sent the invite
    accepted_by_user_id UUID,                   -- Set after acceptance
    expires_at          TIMESTAMPTZ NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    accepted_at         TIMESTAMPTZ
);

-- Indexes
CREATE INDEX idx_invitations_org ON invitations(org_id);
CREATE INDEX idx_invitations_email ON invitations(email);
CREATE UNIQUE INDEX idx_invitations_token ON invitations(token);
CREATE INDEX idx_invitations_status ON invitations(status);
CREATE INDEX idx_invitations_expires ON invitations(expires_at);
```

### Profiles

User profile data, linked to Supabase auth.users.

```sql
CREATE TABLE profiles (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL UNIQUE,   -- Links to auth.users
    email               TEXT NOT NULL UNIQUE,
    display_name        TEXT,
    job_title           TEXT,
    department          TEXT,
    phone_number        TEXT,
    pin_code            TEXT,
    city                TEXT,
    state               TEXT,
    country             TEXT,
    address             TEXT,
    pan                 TEXT,
    consent_given       TEXT DEFAULT 'false',
    bio                 TEXT,
    avatar_url          TEXT,
    banner_url          TEXT,

    -- Bank details
    bank_account_number TEXT,
    ifsc_code           TEXT,
    account_type        TEXT,           -- 'savings' | 'current' | 'salary'
    account_holder_type TEXT,           -- 'primary' | 'joint'

    -- Multi-tenancy
    signup_source       signup_source DEFAULT 'direct',
    active_workspace_id UUID,           -- User's current workspace

    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX profiles_email_idx ON profiles(email);
CREATE UNIQUE INDEX idx_profiles_user_id ON profiles(user_id);
CREATE INDEX idx_profiles_active_workspace ON profiles(active_workspace_id);
```

## Task Management Tables

### Boards

Kanban boards belong to a workspace.

```sql
CREATE TABLE boards (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id          UUID,               -- Legacy, nullable for personal workspaces
    workspace_id    UUID,               -- Primary isolation key
    name            TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX boards_org_idx ON boards(org_id);
CREATE INDEX idx_boards_workspace ON boards(workspace_id);
```

### Columns

Board columns for workflow stages.

```sql
CREATE TABLE columns (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    board_id    UUID NOT NULL,
    name        TEXT NOT NULL,
    position    INTEGER NOT NULL DEFAULT 0
);

-- Indexes
CREATE INDEX columns_board_pos_idx ON columns(board_id, position);
```

### Tasks

Individual tasks with all properties.

```sql
CREATE TABLE tasks (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id              UUID,               -- Legacy
    workspace_id        UUID,               -- Primary isolation key
    board_id            UUID NOT NULL,
    column_id           UUID NOT NULL,
    title               TEXT NOT NULL,
    description         TEXT,
    priority            priority NOT NULL DEFAULT 'medium',
    assignee_user_id    UUID,               -- Assigned user
    due_date            TIMESTAMPTZ,
    position            INTEGER NOT NULL DEFAULT 0,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX tasks_org_idx ON tasks(org_id);
CREATE INDEX idx_tasks_workspace ON tasks(workspace_id);
CREATE INDEX tasks_board_col_pos_idx ON tasks(board_id, column_id, position);
CREATE INDEX tasks_assignee_idx ON tasks(assignee_user_id);
CREATE INDEX tasks_due_idx ON tasks(due_date);
```

## Branch Structure Tables

### Branches

Hierarchical organizational structure (departments, offices, teams).

```sql
CREATE TABLE branches (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id              UUID NOT NULL,
    parent_branch_id    UUID,               -- Self-reference for hierarchy
    name                TEXT NOT NULL,
    slug                TEXT NOT NULL,
    description         TEXT,
    type                branch_type NOT NULL DEFAULT 'team',
    position            INTEGER NOT NULL DEFAULT 0,
    depth               INTEGER NOT NULL DEFAULT 0,
    path                TEXT,               -- Materialized path (e.g., '/root/parent/self')
    settings            JSONB DEFAULT '{}',
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_by_user_id  UUID NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX idx_branches_org ON branches(org_id);
CREATE INDEX idx_branches_parent ON branches(parent_branch_id);
CREATE INDEX idx_branches_org_active ON branches(org_id, is_active);
CREATE INDEX idx_branches_type ON branches(org_id, type);
CREATE INDEX idx_branches_path ON branches(path);
CREATE UNIQUE INDEX idx_branches_org_slug ON branches(org_id, slug);
CREATE UNIQUE INDEX idx_branches_org_parent_name ON branches(org_id, parent_branch_id, name);
```

### Branch Memberships

Many-to-many between organization members and branches.

```sql
CREATE TABLE branch_memberships (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    branch_id           UUID NOT NULL,
    membership_id       UUID NOT NULL,
    role                branch_role NOT NULL DEFAULT 'branch_member',
    is_primary          BOOLEAN NOT NULL DEFAULT FALSE,
    assigned_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    assigned_by_user_id UUID,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX idx_branch_memberships_branch ON branch_memberships(branch_id);
CREATE INDEX idx_branch_memberships_membership ON branch_memberships(membership_id);
CREATE UNIQUE INDEX idx_branch_memberships_unique ON branch_memberships(branch_id, membership_id);
CREATE INDEX idx_branch_memberships_primary ON branch_memberships(membership_id, is_primary);
```

## Row-Level Security (RLS)

RLS policies enforce data isolation at the database level. All tables have RLS enabled.

### Helper Functions

```sql
-- Check if user has access to a workspace
CREATE OR REPLACE FUNCTION has_workspace_access(workspace_uuid UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    -- Personal workspace owned by user
    SELECT 1 FROM workspaces w
    WHERE w.id = workspace_uuid
      AND w.type = 'personal'
      AND w.owner_user_id = auth.uid()
    UNION
    -- Organization workspace with active membership
    SELECT 1 FROM workspaces w
    INNER JOIN memberships m ON m.org_id = w.org_id
    WHERE w.id = workspace_uuid
      AND w.type = 'organization'
      AND m.user_id = auth.uid()
      AND m.status = 'active'
  )
$$ LANGUAGE sql STABLE SECURITY DEFINER;

-- Get user's role in a workspace
CREATE OR REPLACE FUNCTION get_workspace_role(workspace_uuid UUID)
RETURNS TEXT AS $$
  SELECT CASE
    WHEN EXISTS (
      SELECT 1 FROM workspaces w
      WHERE w.id = workspace_uuid AND w.type = 'personal' AND w.owner_user_id = auth.uid()
    ) THEN 'owner'
    ELSE (
      SELECT m.role::text FROM memberships m
      INNER JOIN workspaces w ON w.org_id = m.org_id
      WHERE w.id = workspace_uuid AND m.user_id = auth.uid() AND m.status = 'active'
      LIMIT 1
    )
  END
$$ LANGUAGE sql STABLE SECURITY DEFINER;

-- Check write permission (owner, admin, member)
CREATE OR REPLACE FUNCTION can_write_workspace(workspace_uuid UUID)
RETURNS BOOLEAN AS $$
  SELECT get_workspace_role(workspace_uuid) IN ('owner', 'admin', 'member')
$$ LANGUAGE sql STABLE;

-- Check management permission (owner, admin)
CREATE OR REPLACE FUNCTION can_manage_workspace(workspace_uuid UUID)
RETURNS BOOLEAN AS $$
  SELECT get_workspace_role(workspace_uuid) IN ('owner', 'admin')
$$ LANGUAGE sql STABLE;
```

### Example RLS Policies

```sql
-- Workspaces: Users see only their accessible workspaces
CREATE POLICY workspaces_select ON workspaces
  FOR SELECT USING (has_workspace_access(id));

-- Tasks: Workspace members can view
CREATE POLICY tasks_select ON tasks
  FOR SELECT USING (has_workspace_access(workspace_id));

-- Tasks: Members with write access can create
CREATE POLICY tasks_insert ON tasks
  FOR INSERT WITH CHECK (can_write_workspace(workspace_id));

-- Tasks: Members with write access can update
CREATE POLICY tasks_update ON tasks
  FOR UPDATE
  USING (can_write_workspace(workspace_id))
  WITH CHECK (can_write_workspace(workspace_id));

-- Organizations: Only owner can delete
CREATE POLICY org_delete ON organizations
  FOR DELETE USING (owner_user_id = auth.uid());
```

## Migration Strategy

### Using Drizzle Kit

```bash
# Generate migration from schema changes
yarn workspace taskpilot drizzle:generate

# Push changes to database
yarn workspace taskpilot drizzle:push

# Apply RLS policies
yarn workspace taskpilot db:rls

# Seed sample data
yarn workspace taskpilot db:seed
```

### Migration Files

Migrations are stored in `drizzle/` and auto-generated:

```
drizzle/
├── 0000_mature_gambit.sql     # Initial schema
├── 0001_wild_umar.sql         # Multi-tenancy additions
├── 0002_freezing_paladin.sql  # Profile changes
├── 0003_absent_doctor_octopus.sql
├── ...
└── meta/
    └── _journal.json          # Migration history
```

## Indexing Strategy

| Index Type | Purpose | Example |
|------------|---------|---------|
| **Primary Key** | Unique row identification | `tasks.id` |
| **Foreign Key** | Join performance | `tasks.board_id` |
| **Workspace Filter** | Multi-tenant queries | `idx_tasks_workspace` |
| **Composite** | Common query patterns | `tasks_board_col_pos_idx` |
| **Unique** | Constraint + lookup | `profiles(user_id)` |

## Drizzle Modular Schema Architecture

Instead of a single monolithic file, TaskPilot structures its database entities across **25 modular domain schema files** under `src/db/schema/`, re-exported via `src/db/schema/index.ts`:

### Modular Schema Files

| Schema File | Core Tables / Enums | Description |
|-------------|---------------------|-------------|
| `workspaces.ts` | `workspaces`, `workspace_types` | Multi-tenant personal & org workspaces |
| `organizations.ts` | `organizations`, `memberships`, `invitations` | Organization tenancy and team invites |
| `branches.ts` | `branches`, `branch_memberships` | Office/branch locations and assignments |
| `profiles.ts` | `profiles`, `company_profiles` | User profiles, PAN/GSTIN verification |
| `employee-profiles.ts` | `employee_profiles` | Job titles, employee IDs, departments |
| `boards.ts` | `boards`, `columns` | Kanban boards and workflow columns |
| `tasks.ts` | `tasks`, `task_assignees` | Tasks, priority, due dates, ordering |
| `description.ts` | `task_descriptions` | Rich text descriptions with audit history |
| `delegation.ts` | `task_delegations`, `task_delegation_events`, `org_delegation_links`, `collaboration_updates`, `task_delegation_history` | Collaboration between organizations (see [Collaboration](/features/collaboration)); in-team handoff reasons, attachments, audits |
| `task-settings.ts` | `task_settings` | Custom task fields and board rules |
| `conversation.ts` | `conversation_messages`, `attachments` | Per-task message thread (Conversation API v1) |
| `mentions.ts` | `mentions` | In-task @mentions and notifications |
| `workload.ts` | `workload_snapshots` | Real-time and historical capacity logs |
| `customers.ts` | `customers` | Client profiles, contacts, tax IDs |
| `credentials.ts` | `credentials`, `credential_types` | Encrypted credential vault |
| `doc-register.ts` | `doc_in_out` | Inward/outward document dispatch register |
| `dsc.ts` | `dsc_tokens` | Digital Signature Certificate tracking |
| `licenses.ts` | `licenses` | Software/statutory licenses & renewals |
| `vendors.ts` | `vendors` | Approved vendor database & contacts |
| `catalogue.ts` | `catalogue_modules`, `catalogue_items`| Products & services pricing catalogue |
| `marketplace.ts` | `marketplace_items`, `orders` | Workspace templates & service add-ons |
| `file-explorer.ts` | `file_entries` | Customer FY file explorer hierarchy |
| `storage.ts` | `storage_configs` | Google Drive BYOS OAuth tokens & settings |
| `user-preferences.ts`| `user_preferences` | UI theme, layout, notification preferences |
| `enums.ts` | Postgres Enums | Priority, roles, verification statuses |

### Example Domain Schema (`src/db/schema/tasks.ts`)

```typescript
import { pgTable, uuid, text, timestamp, integer, index } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { priorityEnum } from "./enums";
import { workspaces } from "./workspaces";
import { boards } from "./boards";
import { columns } from "./columns";

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    workspaceId: uuid("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }),
    boardId: uuid("board_id").notNull().references(() => boards.id, { onDelete: "cascade" }),
    columnId: uuid("column_id").notNull().references(() => columns.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    priority: priorityEnum("priority").notNull().default("medium"),
    position: integer("position").notNull().default(1000),
    dueDate: timestamp("due_date", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("idx_tasks_workspace").on(t.workspaceId),
    index("idx_tasks_board_column").on(t.boardId, t.columnId),
  ]
);
```

## Related Documentation

- [Architecture](/technical/architecture) - System overview
- [API Reference](/technical/api) - Endpoint details
- [Security](/technical/security) - Auth and permissions

