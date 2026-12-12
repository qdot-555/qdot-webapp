# Multi-Tenancy Technical Specification

## TaskPilot Multi-Workspace Architecture

**Version:** 1.0  
**Status:** Draft  
**Created:** 2025-12-27  
**Last Updated:** 2025-12-27

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Goals and Non-Goals](#2-goals-and-non-goals)
3. [Current State Analysis](#3-current-state-analysis)
4. [Architecture Overview](#4-architecture-overview)
5. [Database Schema Design](#5-database-schema-design)
6. [Row Level Security (RLS) Policies](#6-row-level-security-rls-policies)
7. [API Endpoints Specification](#7-api-endpoints-specification)
8. [Invitation System](#8-invitation-system)
9. [Authentication & Context Management](#9-authentication--context-management)
10. [UI/UX Specifications](#10-uiux-specifications)
11. [Onboarding Flow](#11-onboarding-flow)
12. [Security Considerations](#12-security-considerations)
13. [Edge Cases & Error Handling](#13-edge-cases--error-handling)
14. [Implementation Phases](#14-implementation-phases)
15. [Testing Strategy](#15-testing-strategy)
16. [Rollback Plan](#16-rollback-plan)

---

## 1. Executive Summary

### 1.1 Purpose

This document specifies the technical architecture for implementing multi-tenancy in TaskPilot, enabling users to:

- Operate in personal workspaces (for direct signups)
- Participate in organization workspaces (via invitation)
- Switch seamlessly between multiple workspace contexts
- Maintain complete data isolation between workspaces

### 1.2 Key Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Workspace Model | Hybrid (Personal + Organization) | Supports both individual users and team collaboration |
| Data Isolation | Complete silo per workspace | Security, simplicity, GDPR compliance |
| Context Storage | Server-side session + client cookie | Security with UX convenience |
| Organization Limit | 1 per user (expandable) | Prevents abuse, enables future monetization |
| Invitation Model | Email-based with token | Standard, secure, auditable |

### 1.3 Scope

**In Scope:**
- Personal workspace auto-creation for direct signups
- Organization creation (1 per user limit)
- Email-based invitation system
- Workspace context switching UI
- RLS policies for data isolation
- Modified onboarding flow

**Out of Scope (Future Phases):**
- Subscription/licensing tiers
- Cross-workspace data sharing
- Organization templates
- SSO/SAML integration
- Workspace archival/deletion

---

## 2. Goals and Non-Goals

### 2.1 Goals

1. **User Autonomy**: Direct signup users get personal workspace automatically
2. **Team Collaboration**: Organizations can invite members via email
3. **Data Security**: Complete isolation between workspaces at database level
4. **Seamless UX**: Easy context switching without page reloads where possible
5. **Scalability**: Architecture supports future subscription tiers
6. **Auditability**: Track all membership changes and invitations

### 2.2 Non-Goals

1. **NOT** migrating existing data (clean slate assumption)
2. **NOT** supporting workspace merging or data transfer
3. **NOT** implementing real-time collaboration features (separate initiative)
4. **NOT** supporting nested organizations or sub-workspaces
5. **NOT** implementing billing/subscription management

### 2.3 Success Metrics

| Metric | Target |
|--------|--------|
| Workspace switch time | < 500ms |
| Invitation acceptance rate | > 80% |
| Context confusion errors | < 1% of sessions |
| RLS policy violations | 0 |

---

## 3. Current State Analysis

### 3.1 Existing Schema Issues

```
Current Problem Areas:
┌─────────────────────────────────────────────────────────────────┐
│ profiles table                                                  │
│ ├── Uses email as PK (not UUID)                                │
│ ├── No link to auth.users(id)                                  │
│ └── No workspace/org association                               │
├─────────────────────────────────────────────────────────────────┤
│ memberships table                                               │
│ ├── user_id references auth.users but never populated          │
│ └── No invitation status tracking                              │
├─────────────────────────────────────────────────────────────────┤
│ boards/tasks tables                                             │
│ ├── Have org_id but no workspace concept                       │
│ └── Personal workspace not supported                           │
├─────────────────────────────────────────────────────────────────┤
│ company_profiles table                                          │
│ └── Uses placeholder orgId (zeros UUID)                        │
└─────────────────────────────────────────────────────────────────┘
```

### 3.2 Current Authentication Flow

```
Current Flow (Incomplete):
┌──────────┐    ┌──────────┐    ┌───────────┐    ┌───────────┐
│  Signup  │───▶│ Supabase │───▶│ Profile   │───▶│ Dashboard │
│          │    │   Auth   │    │ Creation  │    │ (No Org)  │
└──────────┘    └──────────┘    └───────────┘    └───────────┘
                                      │
                                      ▼
                              No org/workspace
                              context created
```

### 3.3 Files Requiring Modification

| File | Changes Required |
|------|------------------|
| `src/db/schema.ts` | Add workspaces, invitations tables; modify profiles |
| `src/db/rls.sql` | Complete rewrite for workspace-aware policies |
| `src/lib/auth.ts` | Add workspace context retrieval |
| `src/app/api/signup/route.ts` | Create personal workspace on signup |
| `src/app/onboarding/page.tsx` | Add workspace setup step |
| `src/app/dashboard/*` | Add workspace context |
| `src/app/board/*` | Filter by current workspace |
| `src/components/` | Add workspace switcher component |

---

## 4. Architecture Overview

### 4.1 High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              CLIENT LAYER                                    │
├─────────────────────────────────────────────────────────────────────────────┤
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐    │
│  │   Login/     │  │  Workspace   │  │   Board/     │  │   Settings   │    │
│  │   Signup     │  │   Switcher   │  │   Tasks      │  │   Pages      │    │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘    │
│         │                 │                 │                 │             │
│         └────────────────┼─────────────────┼─────────────────┘             │
│                          │                 │                                │
│                    ┌─────▼─────────────────▼─────┐                         │
│                    │   Workspace Context Store   │                         │
│                    │   (Zustand + Cookie Sync)   │                         │
│                    └─────────────┬───────────────┘                         │
└──────────────────────────────────┼──────────────────────────────────────────┘
                                   │
┌──────────────────────────────────▼──────────────────────────────────────────┐
│                              API LAYER                                       │
├─────────────────────────────────────────────────────────────────────────────┤
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │                    Workspace Context Middleware                      │   │
│  │   • Validates workspace access on every request                     │   │
│  │   • Injects workspace_id into request context                       │   │
│  │   • Handles context switching                                       │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                   │                                         │
│  ┌────────────┐ ┌────────────┐ ┌──▼─────────┐ ┌────────────┐              │
│  │/api/auth/* │ │/api/orgs/* │ │/api/work-  │ │/api/invite │              │
│  │            │ │            │ │   spaces/* │ │            │              │
│  └────────────┘ └────────────┘ └────────────┘ └────────────┘              │
└─────────────────────────────────────────────────────────────────────────────┘
                                   │
┌──────────────────────────────────▼──────────────────────────────────────────┐
│                           DATABASE LAYER                                     │
├─────────────────────────────────────────────────────────────────────────────┤
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │                    Row Level Security (RLS)                          │   │
│  │   • Workspace-scoped access control                                 │   │
│  │   • Role-based permissions within workspace                         │   │
│  │   • Cross-workspace access prevention                               │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                                                             │
│  ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌────────────┐              │
│  │ workspaces │ │   orgs     │ │memberships │ │invitations │              │
│  └────────────┘ └────────────┘ └────────────┘ └────────────┘              │
│  ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌────────────┐              │
│  │   boards   │ │   tasks    │ │  columns   │ │  comments  │              │
│  └────────────┘ └────────────┘ └────────────┘ └────────────┘              │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 4.2 Workspace Hierarchy

```
User (auth.users)
├── Profile (profiles) ─────────────────────── 1:1 relationship
│
├── Personal Workspace (workspaces) ────────── Created on direct signup
│   ├── Boards
│   ├── Tasks
│   └── Comments
│
└── Organization Memberships (memberships) ─── 0:N relationship
    ├── Organization A (owner)
    │   └── Workspace A (workspaces)
    │       ├── Boards
    │       ├── Tasks
    │       └── Comments
    │
    └── Organization B (member via invitation)
        └── Workspace B (workspaces)
            ├── Boards
            ├── Tasks
            └── Comments
```

### 4.3 Context Flow

```
Request Flow with Workspace Context:

1. Request arrives
       │
       ▼
2. Auth Middleware (existing)
   • Validate Supabase JWT
   • Extract user_id
       │
       ▼
3. Workspace Middleware (NEW)
   • Read workspace_id from:
     a) Request header (X-Workspace-Id)
     b) Cookie (taskpilot_workspace)
     c) Query param (?workspace=...)
   • Validate user has access to workspace
   • Inject workspace context
       │
       ▼
4. Route Handler
   • All queries automatically scoped to workspace
   • RLS provides additional protection
       │
       ▼
5. Response
   • Include current workspace in response headers
```

---

## 5. Database Schema Design

### 5.1 Entity Relationship Diagram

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
                                                  │   comments   │
                                                  │              │
                                                  └──────────────┘
```

### 5.2 New Tables

#### 5.2.1 `workspaces` Table

```sql
-- New table: workspaces
-- Purpose: Central entity for multi-tenancy, represents both personal and org workspaces

CREATE TABLE public.workspaces (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Workspace type determines behavior
    type            TEXT NOT NULL CHECK (type IN ('personal', 'organization')),

    -- For personal: owner_user_id is set, org_id is NULL
    -- For organization: org_id is set, owner_user_id is NULL
    owner_user_id   UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    org_id          UUID REFERENCES public.organizations(id) ON DELETE CASCADE,

    -- Workspace metadata
    name            TEXT NOT NULL,
    slug            TEXT UNIQUE,  -- URL-friendly identifier (auto-generated)
    description     TEXT,
    icon_url        TEXT,

    -- Settings stored as JSONB for flexibility
    settings        JSONB DEFAULT '{}',

    -- Timestamps
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- Constraints
    CONSTRAINT workspace_owner_check CHECK (
        (type = 'personal' AND owner_user_id IS NOT NULL AND org_id IS NULL) OR
        (type = 'organization' AND org_id IS NOT NULL AND owner_user_id IS NULL)
    ),
    CONSTRAINT personal_workspace_unique UNIQUE (owner_user_id)  -- One personal per user
);

-- Indexes
CREATE INDEX idx_workspaces_owner ON public.workspaces(owner_user_id) WHERE owner_user_id IS NOT NULL;
CREATE INDEX idx_workspaces_org ON public.workspaces(org_id) WHERE org_id IS NOT NULL;
CREATE INDEX idx_workspaces_slug ON public.workspaces(slug);
CREATE INDEX idx_workspaces_type ON public.workspaces(type);
```

#### 5.2.2 `invitations` Table

```sql
-- New table: invitations
-- Purpose: Track pending and historical invitations to organizations

CREATE TABLE public.invitations (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Organization being invited to
    org_id          UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,

    -- Invitation details
    email           TEXT NOT NULL,  -- Invitee email (may not have account yet)
    role            TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member', 'viewer')),

    -- Invitation tracking
    token           TEXT NOT NULL UNIQUE,  -- Secure token for invitation link
    status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'expired', 'revoked')),

    -- User references (set after acceptance)
    invited_by_user_id  UUID NOT NULL REFERENCES auth.users(id),
    accepted_by_user_id UUID REFERENCES auth.users(id),

    -- Expiration
    expires_at      TIMESTAMPTZ NOT NULL,

    -- Timestamps
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    accepted_at     TIMESTAMPTZ,

    -- Prevent duplicate pending invitations
    CONSTRAINT unique_pending_invitation UNIQUE (org_id, email, status)
        WHERE (status = 'pending')
);

-- Indexes
CREATE INDEX idx_invitations_org ON public.invitations(org_id);
CREATE INDEX idx_invitations_email ON public.invitations(email);
CREATE INDEX idx_invitations_token ON public.invitations(token);
CREATE INDEX idx_invitations_status ON public.invitations(status);
CREATE INDEX idx_invitations_expires ON public.invitations(expires_at) WHERE status = 'pending';
```

### 5.3 Modified Tables

#### 5.3.1 `profiles` Table (Modified)

```sql
-- Modified table: profiles
-- Changes: Add user_id as primary key, keep email as unique

-- Step 1: Create new table structure
CREATE TABLE public.profiles_new (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
    email           TEXT NOT NULL UNIQUE,

    -- Existing fields
    display_name    TEXT,
    job_title       TEXT,
    department      TEXT,
    phone_number    TEXT,
    pin_code        TEXT,
    city            TEXT,
    state           TEXT,
    country         TEXT,
    address         TEXT,
    pan             TEXT,
    consent_given   TEXT DEFAULT 'false',
    bio             TEXT,
    avatar_url      TEXT,

    -- Bank details
    bank_account_number TEXT,
    ifsc_code       TEXT,
    account_type    TEXT,
    account_holder_type TEXT,

    -- NEW: Track if user was invited (affects personal workspace creation)
    signup_source   TEXT DEFAULT 'direct' CHECK (signup_source IN ('direct', 'invitation')),

    -- NEW: User's default/active workspace
    active_workspace_id UUID REFERENCES public.workspaces(id) ON DELETE SET NULL,

    -- Timestamps
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX idx_profiles_user_id ON public.profiles_new(user_id);
CREATE INDEX idx_profiles_email ON public.profiles_new(email);
CREATE INDEX idx_profiles_active_workspace ON public.profiles_new(active_workspace_id);
```

#### 5.3.2 `organizations` Table (Modified)

```sql
-- Modified table: organizations
-- Changes: Add owner tracking and slug

ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS
    owner_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS
    slug TEXT UNIQUE;

ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS
    description TEXT;

ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS
    logo_url TEXT;

ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS
    settings JSONB DEFAULT '{}';

ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS
    updated_at TIMESTAMPTZ DEFAULT NOW();

-- Add org_identifier for deep links (auto-generated, globally unique)
ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS
    org_identifier TEXT NOT NULL DEFAULT '';

-- Index for owner lookups (non-unique: users can own multiple organizations)
CREATE INDEX idx_org_owner ON public.organizations(owner_user_id)
    WHERE owner_user_id IS NOT NULL;

-- Index for slug lookups
CREATE INDEX idx_organizations_slug ON public.organizations(slug);

-- Index for organization code lookups (non-unique: for internal business use)
CREATE INDEX idx_org_code ON public.organizations(organization_code);

-- Unique index for org_identifier (used for deep links)
CREATE UNIQUE INDEX idx_org_identifier ON public.organizations(org_identifier);
```

**Note:** The `organization_code` field is for internal business use (payroll, invoices) and is NOT globally unique. Multiple organizations can use the same code. The `org_identifier` is auto-generated using nanoid and is globally unique, used for deep links like `/org/xK9mN2pQ`.

#### 5.3.3 `memberships` Table (Modified)

```sql
-- Modified table: memberships
-- Changes: Add status for invitation tracking, workspace reference

ALTER TABLE public.memberships ADD COLUMN IF NOT EXISTS
    workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE;

ALTER TABLE public.memberships ADD COLUMN IF NOT EXISTS
    status TEXT DEFAULT 'active' CHECK (status IN ('pending', 'active', 'suspended', 'removed'));

ALTER TABLE public.memberships ADD COLUMN IF NOT EXISTS
    invited_by_user_id UUID REFERENCES auth.users(id);

ALTER TABLE public.memberships ADD COLUMN IF NOT EXISTS
    invitation_id UUID REFERENCES public.invitations(id);

ALTER TABLE public.memberships ADD COLUMN IF NOT EXISTS
    updated_at TIMESTAMPTZ DEFAULT NOW();

-- Update role constraint
ALTER TABLE public.memberships DROP CONSTRAINT IF EXISTS memberships_role_check;
ALTER TABLE public.memberships ADD CONSTRAINT memberships_role_check
    CHECK (role IN ('owner', 'admin', 'member', 'viewer'));

-- Index for workspace-based queries
CREATE INDEX idx_memberships_workspace ON public.memberships(workspace_id);
CREATE INDEX idx_memberships_status ON public.memberships(status);
```

#### 5.3.4 `boards` Table (Modified)

```sql
-- Modified table: boards
-- Changes: Reference workspace instead of org directly

ALTER TABLE public.boards ADD COLUMN IF NOT EXISTS
    workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE;

-- Migrate existing data (if any)
-- UPDATE public.boards b SET workspace_id = w.id
-- FROM public.workspaces w WHERE w.org_id = b.org_id;

-- After migration, make workspace_id NOT NULL and drop org_id
-- ALTER TABLE public.boards ALTER COLUMN workspace_id SET NOT NULL;
-- ALTER TABLE public.boards DROP COLUMN org_id;

CREATE INDEX idx_boards_workspace ON public.boards(workspace_id);
```

#### 5.3.5 `tasks` Table (Modified)

```sql
-- Modified table: tasks
-- Changes: Reference workspace for RLS, keep board_id for organization

ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS
    workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE;

-- Populate from boards during migration
-- UPDATE public.tasks t SET workspace_id = b.workspace_id
-- FROM public.boards b WHERE b.id = t.board_id;

CREATE INDEX idx_tasks_workspace ON public.tasks(workspace_id);
```

### 5.4 Drizzle Schema Updates

The following changes need to be made to `src/db/schema.ts`:

```typescript
// src/db/schema.ts - Updated schema

import { pgTable, uuid, text, timestamp, integer, pgEnum, jsonb, index, uniqueIndex, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// Enums
export const priorityEnum = pgEnum("priority", ["low", "medium", "high", "urgent"]);
export const workspaceTypeEnum = pgEnum("workspace_type", ["personal", "organization"]);
export const membershipRoleEnum = pgEnum("membership_role", ["owner", "admin", "member", "viewer"]);
export const membershipStatusEnum = pgEnum("membership_status", ["pending", "active", "suspended", "removed"]);
export const invitationStatusEnum = pgEnum("invitation_status", ["pending", "accepted", "declined", "expired", "revoked"]);
export const signupSourceEnum = pgEnum("signup_source", ["direct", "invitation"]);

// NEW: Workspaces table
export const workspaces = pgTable(
  "workspaces",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    type: workspaceTypeEnum("type").notNull(),
    ownerUserId: uuid("owner_user_id"),  // For personal workspaces
    orgId: uuid("org_id"),               // For organization workspaces
    name: text("name").notNull(),
    slug: text("slug").unique(),
    description: text("description"),
    iconUrl: text("icon_url"),
    settings: jsonb("settings").default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_workspaces_owner").on(t.ownerUserId),
    index("idx_workspaces_org").on(t.orgId),
    uniqueIndex("idx_workspaces_slug").on(t.slug),
  ]
);

// NEW: Invitations table
export const invitations = pgTable(
  "invitations",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),
    email: text("email").notNull(),
    role: membershipRoleEnum("role").notNull().default("member"),
    token: text("token").notNull().unique(),
    status: invitationStatusEnum("status").notNull().default("pending"),
    invitedByUserId: uuid("invited_by_user_id").notNull(),
    acceptedByUserId: uuid("accepted_by_user_id"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  },
  (t) => [
    index("idx_invitations_org").on(t.orgId),
    index("idx_invitations_email").on(t.email),
    uniqueIndex("idx_invitations_token").on(t.token),
    index("idx_invitations_status").on(t.status),
  ]
);

// MODIFIED: Profiles table (key changes highlighted)
export const profiles = pgTable(
  "profiles",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    userId: uuid("user_id").notNull().unique(),  // NEW: Links to auth.users
    email: text("email").notNull().unique(),
    displayName: text("display_name"),
    // ... existing fields ...
    signupSource: signupSourceEnum("signup_source").default("direct"),  // NEW
    activeWorkspaceId: uuid("active_workspace_id"),  // NEW
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_profiles_user_id").on(t.userId),
    index("idx_profiles_email").on(t.email),
  ]
);
```

---

## 6. Row Level Security (RLS) Policies

### 6.1 Helper Functions

```sql
-- Function: Get current user's ID from JWT
CREATE OR REPLACE FUNCTION public.current_user_id()
RETURNS UUID
LANGUAGE sql
STABLE
AS $$
  SELECT auth.uid()
$$;

-- Function: Check if user has access to a workspace
CREATE OR REPLACE FUNCTION public.has_workspace_access(workspace_uuid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    -- Personal workspace owned by user
    SELECT 1 FROM public.workspaces w
    WHERE w.id = workspace_uuid
      AND w.type = 'personal'
      AND w.owner_user_id = auth.uid()

    UNION

    -- Organization workspace with active membership
    SELECT 1 FROM public.workspaces w
    INNER JOIN public.memberships m ON m.org_id = w.org_id
    WHERE w.id = workspace_uuid
      AND w.type = 'organization'
      AND m.user_id = auth.uid()
      AND m.status = 'active'
  )
$$;

-- Function: Get user's role in a workspace
CREATE OR REPLACE FUNCTION public.get_workspace_role(workspace_uuid UUID)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT
    CASE
      -- Personal workspace = owner
      WHEN EXISTS (
        SELECT 1 FROM public.workspaces w
        WHERE w.id = workspace_uuid
          AND w.type = 'personal'
          AND w.owner_user_id = auth.uid()
      ) THEN 'owner'

      -- Organization workspace = membership role
      ELSE (
        SELECT m.role FROM public.memberships m
        INNER JOIN public.workspaces w ON w.org_id = m.org_id
        WHERE w.id = workspace_uuid
          AND m.user_id = auth.uid()
          AND m.status = 'active'
        LIMIT 1
      )
    END
$$;

-- Function: Check if user can write to workspace (owner, admin, member)
CREATE OR REPLACE FUNCTION public.can_write_workspace(workspace_uuid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT public.get_workspace_role(workspace_uuid) IN ('owner', 'admin', 'member')
$$;

-- Function: Check if user can manage workspace (owner, admin only)
CREATE OR REPLACE FUNCTION public.can_manage_workspace(workspace_uuid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT public.get_workspace_role(workspace_uuid) IN ('owner', 'admin')
$$;

-- Function: Check if user is workspace owner
CREATE OR REPLACE FUNCTION public.is_workspace_owner(workspace_uuid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT public.get_workspace_role(workspace_uuid) = 'owner'
$$;
```

### 6.2 Table-Specific RLS Policies

#### 6.2.1 Workspaces Policies

```sql
-- Enable RLS
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;

-- SELECT: Users can see workspaces they have access to
CREATE POLICY workspaces_select ON public.workspaces
  FOR SELECT
  USING (has_workspace_access(id));

-- INSERT: Users can create personal workspaces for themselves only
CREATE POLICY workspaces_insert_personal ON public.workspaces
  FOR INSERT
  WITH CHECK (
    type = 'personal'
    AND owner_user_id = auth.uid()
    -- Verify user doesn't already have personal workspace
    AND NOT EXISTS (
      SELECT 1 FROM public.workspaces
      WHERE type = 'personal' AND owner_user_id = auth.uid()
    )
  );

-- INSERT: Organization workspaces created via org creation (handled by service role)
-- No direct user insert for org workspaces

-- UPDATE: Only workspace owners can update workspace settings
CREATE POLICY workspaces_update ON public.workspaces
  FOR UPDATE
  USING (is_workspace_owner(id))
  WITH CHECK (is_workspace_owner(id));

-- DELETE: Only owners can delete (personal) or org owners (organization)
CREATE POLICY workspaces_delete ON public.workspaces
  FOR DELETE
  USING (is_workspace_owner(id));
```

#### 6.2.2 Organizations Policies

```sql
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;

-- SELECT: Members can see their organizations
CREATE POLICY org_select ON public.organizations
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.memberships m
      WHERE m.org_id = id
        AND m.user_id = auth.uid()
        AND m.status = 'active'
    )
  );

-- INSERT: Any authenticated user can create ONE organization
CREATE POLICY org_insert ON public.organizations
  FOR INSERT
  WITH CHECK (
    owner_user_id = auth.uid()
    AND NOT EXISTS (
      SELECT 1 FROM public.organizations
      WHERE owner_user_id = auth.uid()
    )
  );

-- UPDATE: Only org owner can update
CREATE POLICY org_update ON public.organizations
  FOR UPDATE
  USING (owner_user_id = auth.uid())
  WITH CHECK (owner_user_id = auth.uid());

-- DELETE: Only org owner can delete
CREATE POLICY org_delete ON public.organizations
  FOR DELETE
  USING (owner_user_id = auth.uid());
```

#### 6.2.3 Memberships Policies

```sql
ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;

-- SELECT: Users can see memberships in their orgs
CREATE POLICY memberships_select ON public.memberships
  FOR SELECT
  USING (
    user_id = auth.uid()  -- Own memberships
    OR EXISTS (           -- Or in same org with active membership
      SELECT 1 FROM public.memberships m2
      WHERE m2.org_id = org_id
        AND m2.user_id = auth.uid()
        AND m2.status = 'active'
    )
  );

-- INSERT: Only org admins/owners can add members
CREATE POLICY memberships_insert ON public.memberships
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.memberships m
      WHERE m.org_id = org_id
        AND m.user_id = auth.uid()
        AND m.role IN ('owner', 'admin')
        AND m.status = 'active'
    )
  );

-- UPDATE: Admins can update, but cannot change owner role
CREATE POLICY memberships_update ON public.memberships
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.memberships m
      WHERE m.org_id = org_id
        AND m.user_id = auth.uid()
        AND m.role IN ('owner', 'admin')
        AND m.status = 'active'
    )
  )
  WITH CHECK (
    -- Cannot demote the owner
    NOT (role = 'owner' AND user_id != auth.uid())
  );

-- DELETE: Admins can remove members (except owner)
CREATE POLICY memberships_delete ON public.memberships
  FOR DELETE
  USING (
    role != 'owner'  -- Cannot delete owner membership
    AND (
      user_id = auth.uid()  -- User can leave
      OR EXISTS (           -- Or admin can remove
        SELECT 1 FROM public.memberships m
        WHERE m.org_id = org_id
          AND m.user_id = auth.uid()
          AND m.role IN ('owner', 'admin')
          AND m.status = 'active'
      )
    )
  );
```

#### 6.2.4 Invitations Policies

```sql
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;

-- SELECT: Invitee can see their invitations, org admins can see org invitations
CREATE POLICY invitations_select ON public.invitations
  FOR SELECT
  USING (
    email = (SELECT email FROM auth.users WHERE id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.memberships m
      WHERE m.org_id = org_id
        AND m.user_id = auth.uid()
        AND m.role IN ('owner', 'admin')
        AND m.status = 'active'
    )
  );

-- INSERT: Only org admins can create invitations
CREATE POLICY invitations_insert ON public.invitations
  FOR INSERT
  WITH CHECK (
    invited_by_user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.memberships m
      WHERE m.org_id = org_id
        AND m.user_id = auth.uid()
        AND m.role IN ('owner', 'admin')
        AND m.status = 'active'
    )
  );

-- UPDATE: Invitee can accept/decline, admin can revoke
CREATE POLICY invitations_update ON public.invitations
  FOR UPDATE
  USING (
    email = (SELECT email FROM auth.users WHERE id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.memberships m
      WHERE m.org_id = org_id
        AND m.user_id = auth.uid()
        AND m.role IN ('owner', 'admin')
        AND m.status = 'active'
    )
  );
```

#### 6.2.5 Boards Policies

```sql
ALTER TABLE public.boards ENABLE ROW LEVEL SECURITY;

-- SELECT: Workspace members can view
CREATE POLICY boards_select ON public.boards
  FOR SELECT
  USING (has_workspace_access(workspace_id));

-- INSERT: Members with write access can create
CREATE POLICY boards_insert ON public.boards
  FOR INSERT
  WITH CHECK (can_write_workspace(workspace_id));

-- UPDATE: Members with write access can update
CREATE POLICY boards_update ON public.boards
  FOR UPDATE
  USING (can_write_workspace(workspace_id))
  WITH CHECK (can_write_workspace(workspace_id));

-- DELETE: Only admins/owners can delete boards
CREATE POLICY boards_delete ON public.boards
  FOR DELETE
  USING (can_manage_workspace(workspace_id));
```

#### 6.2.6 Tasks Policies

```sql
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

-- SELECT: Workspace members can view
CREATE POLICY tasks_select ON public.tasks
  FOR SELECT
  USING (has_workspace_access(workspace_id));

-- INSERT: Members with write access can create
CREATE POLICY tasks_insert ON public.tasks
  FOR INSERT
  WITH CHECK (can_write_workspace(workspace_id));

-- UPDATE: Members with write access can update
CREATE POLICY tasks_update ON public.tasks
  FOR UPDATE
  USING (can_write_workspace(workspace_id))
  WITH CHECK (can_write_workspace(workspace_id));

-- DELETE: Members with write access can delete their tasks, admins can delete any
CREATE POLICY tasks_delete ON public.tasks
  FOR DELETE
  USING (
    can_write_workspace(workspace_id)
    AND (
      assignee_user_id = auth.uid()  -- Can delete own tasks
      OR can_manage_workspace(workspace_id)  -- Admins can delete any
    )
  );
```

---

## 7. API Endpoints Specification

### 7.1 API Structure Overview

```
/api
├── /auth
│   ├── /password-login       (server-side email/phone password sign-in)
│   ├── /forgot-password      (generic response; recovery email sent server-side)
├── /signup                   (MODIFY: add workspace creation)
├── /profile                  (MODIFY: add workspace context)
├── /workspaces              (NEW)
│   ├── GET    - List user's workspaces
│   ├── POST   - Create personal workspace
│   └── /[workspaceId]
│       ├── GET    - Get workspace details
│       ├── PATCH  - Update workspace
│       ├── DELETE - Delete workspace
│       └── /switch
│           └── POST - Switch active workspace
├── /organizations           (NEW)
│   ├── GET    - List user's organizations
│   ├── POST   - Create organization (limit: 1)
│   └── /[orgId]
│       ├── GET    - Get organization details
│       ├── PATCH  - Update organization
│       ├── DELETE - Delete organization
│       ├── /members
│       │   ├── GET    - List members
│       │   ├── POST   - Add member (via accepted invitation)
│       │   └── /[memberId]
│       │       ├── PATCH  - Update member role
│       │       └── DELETE - Remove member
│       └── /invitations
│           ├── GET    - List pending invitations
│           ├── POST   - Create invitation
│           └── /[inviteId]
│               ├── DELETE - Revoke invitation
│               └── /resend
│                   └── POST - Resend invitation email
├── /invitations            (NEW)
│   ├── GET    - List user's pending invitations
│   └── /[token]
│       ├── GET    - Get invitation details (public)
│       └── /accept
│           └── POST - Accept invitation
│       └── /decline
│           └── POST - Decline invitation
├── /boards                 (MODIFY: workspace-scoped)
├── /tasks                  (MODIFY: workspace-scoped)
└── /company-profile        (MODIFY: workspace-scoped)
```

### 7.2 New Endpoints - Detailed Specifications

#### 7.2.1 Workspaces Endpoints

```typescript
// GET /api/workspaces
// List all workspaces the user has access to

interface GetWorkspacesResponse {
  ok: true;
  workspaces: Array<{
    id: string;
    type: 'personal' | 'organization';
    name: string;
    slug: string;
    iconUrl?: string;
    role: 'owner' | 'admin' | 'member' | 'viewer';
    organization?: {
      id: string;
      name: string;
      logoUrl?: string;
    };
    isActive: boolean;  // Currently selected workspace
    createdAt: string;
  }>;
}

// Response Example:
{
  "ok": true,
  "workspaces": [
    {
      "id": "ws_abc123",
      "type": "personal",
      "name": "My Workspace",
      "slug": "my-workspace",
      "role": "owner",
      "isActive": true,
      "createdAt": "2025-01-01T00:00:00Z"
    },
    {
      "id": "ws_def456",
      "type": "organization",
      "name": "Acme Corp Workspace",
      "slug": "acme-corp",
      "role": "member",
      "organization": {
        "id": "org_xyz789",
        "name": "Acme Corporation",
        "logoUrl": "https://..."
      },
      "isActive": false,
      "createdAt": "2025-01-02T00:00:00Z"
    }
  ]
}
```

```typescript
// POST /api/workspaces/[workspaceId]/switch
// Switch the user's active workspace

interface SwitchWorkspaceRequest {
  workspaceId: string;
}

interface SwitchWorkspaceResponse {
  ok: true;
  workspace: {
    id: string;
    type: 'personal' | 'organization';
    name: string;
    slug: string;
    role: string;
  };
}

// Side effects:
// 1. Updates profiles.active_workspace_id
// 2. Sets cookie: taskpilot_workspace=${workspaceId}
// 3. Subsequent requests scope to this workspace
```

#### 7.2.2 Organizations Endpoints

```typescript
// POST /api/organizations
// Create a new organization (limit: 1 per user)

interface CreateOrganizationRequest {
  name: string;        // Required, 2-100 chars
  slug?: string;       // Optional, auto-generated if not provided
  description?: string;
  logoUrl?: string;
}

interface CreateOrganizationResponse {
  ok: true;
  organization: {
    id: string;
    name: string;
    slug: string;
    description?: string;
    logoUrl?: string;
    createdAt: string;
  };
  workspace: {
    id: string;
    type: 'organization';
    name: string;
    slug: string;
  };
  membership: {
    id: string;
    role: 'owner';
    status: 'active';
  };
}

// Business Logic:
// 1. Check user hasn't created an organization already
// 2. Create organization record
// 3. Create associated workspace
// 4. Create owner membership
// 5. Optionally switch to new workspace
```

```typescript
// GET /api/organizations/[orgId]/members
// List organization members

interface GetMembersResponse {
  ok: true;
  members: Array<{
    id: string;           // membership id
    userId: string;
    email: string;
    displayName?: string;
    avatarUrl?: string;
    role: 'owner' | 'admin' | 'member' | 'viewer';
    status: 'active' | 'suspended';
    joinedAt: string;
  }>;
  pagination: {
    total: number;
    page: number;
    perPage: number;
  };
}
```

```typescript
// PATCH /api/organizations/[orgId]/members/[memberId]
// Update member role

interface UpdateMemberRequest {
  role: 'admin' | 'member' | 'viewer';  // Cannot set to 'owner'
}

interface UpdateMemberResponse {
  ok: true;
  member: {
    id: string;
    role: string;
    updatedAt: string;
  };
}

// Validation:
// 1. Requester must be owner or admin
// 2. Cannot change owner's role
// 3. Admins cannot promote to admin (only owner can)
```

#### 7.2.3 Invitations Endpoints

```typescript
// POST /api/organizations/[orgId]/invitations
// Create and send an invitation

interface CreateInvitationRequest {
  email: string;
  role: 'admin' | 'member' | 'viewer';
  message?: string;  // Optional personal message in email
}

interface CreateInvitationResponse {
  ok: true;
  invitation: {
    id: string;
    email: string;
    role: string;
    status: 'pending';
    expiresAt: string;
    createdAt: string;
  };
}

// Business Logic:
// 1. Validate email format
// 2. Check not already a member
// 3. Check no pending invitation exists
// 4. Generate secure token (32 bytes, base64url)
// 5. Set expiration (7 days default)
// 6. Send invitation email
// 7. Return invitation record
```

```typescript
// GET /api/invitations/[token]
// Get invitation details (PUBLIC - no auth required)
// Used for invitation landing page

interface GetInvitationResponse {
  ok: true;
  invitation: {
    id: string;
    organization: {
      name: string;
      logoUrl?: string;
    };
    invitedBy: {
      displayName: string;
      avatarUrl?: string;
    };
    role: string;
    email: string;
    expiresAt: string;
    status: 'pending' | 'expired';
  };
}

// Note: Returns minimal info for privacy
// Does not expose org ID or internal details
```

```typescript
// POST /api/invitations/[token]/accept
// Accept an invitation

interface AcceptInvitationRequest {
  // For new users: profile data
  displayName?: string;
  phoneNumber?: string;
  // ... other profile fields
}

interface AcceptInvitationResponse {
  ok: true;
  membership: {
    id: string;
    organizationId: string;
    workspaceId: string;
    role: string;
  };
  redirectTo: string;  // Where to redirect after acceptance
}

// Business Logic:
// 1. Validate token exists and is pending
// 2. Check not expired
// 3. If user not authenticated:
//    a. Check if user with email exists
//    b. If yes, redirect to login with ?next=/invite/[token]
//    c. If no, create account with invitation signup flow
// 4. If user authenticated:
//    a. Verify email matches invitation
//    b. Create membership
//    c. Update invitation status
//    d. Switch to organization workspace
```

### 7.3 Modified Endpoints

#### 7.3.1 Modified Signup Flow

```typescript
// POST /api/signup (MODIFIED)
// Now creates personal workspace for direct signups

interface SignupRequest {
  email: string;
  displayName: string;
  phoneNumber: string;
  pinCode: string;
  // ... existing fields

  // NEW: Optional invitation token
  invitationToken?: string;
}

interface SignupResponse {
  ok: true;
  profile: ProfileData;

  // NEW: Workspace info
  workspace?: {
    id: string;
    type: 'personal';
    name: string;
  };

  // NEW: If via invitation
  membership?: {
    id: string;
    organizationId: string;
    role: string;
  };
}

// Logic Change:
// if (invitationToken) {
//   // Don't create personal workspace
//   // Create membership instead
//   // Set signup_source = 'invitation'
// } else {
//   // Create personal workspace
//   // Set signup_source = 'direct'
// }
```

#### 7.3.2 Workspace-Scoped Endpoints

All existing data endpoints need modification to be workspace-aware:

```typescript
// Middleware: extractWorkspaceContext
// Applied to all /api/boards, /api/tasks, etc.

async function extractWorkspaceContext(req: NextRequest) {
  // 1. Get current user
  const user = await getServerUser();
  if (!user) throw new UnauthorizedError();

  // 2. Get workspace ID from multiple sources (priority order)
  const workspaceId =
    req.headers.get('X-Workspace-Id') ||
    req.cookies.get('taskpilot_workspace')?.value ||
    req.nextUrl.searchParams.get('workspace');

  // 3. If no workspace specified, use user's active workspace
  if (!workspaceId) {
    const profile = await getProfile(user.email);
    workspaceId = profile.activeWorkspaceId;
  }

  // 4. Validate access
  if (!workspaceId) throw new NoWorkspaceError();
  const hasAccess = await validateWorkspaceAccess(user.id, workspaceId);
  if (!hasAccess) throw new ForbiddenError();

  // 5. Return context
  return {
    userId: user.id,
    workspaceId,
    role: await getWorkspaceRole(user.id, workspaceId),
  };
}

// Example: GET /api/boards (modified)
export async function GET(req: NextRequest) {
  const ctx = await extractWorkspaceContext(req);

  const boards = await db
    .select()
    .from(boards)
    .where(eq(boards.workspaceId, ctx.workspaceId))  // Scoped!
    .orderBy(asc(boards.createdAt));

  return NextResponse.json({ ok: true, boards });
}
```

---

## 8. Invitation System

### 8.1 Invitation Flow Diagram

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                        INVITATION FLOW                                       │
└─────────────────────────────────────────────────────────────────────────────┘

SENDER SIDE:
┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐
│  Admin   │───▶│  Enter   │───▶│ Validate │───▶│  Create  │
│  clicks  │    │  email   │    │  email   │    │invitation│
│ "Invite" │    │  + role  │    │  format  │    │ record   │
└──────────┘    └──────────┘    └──────────┘    └────┬─────┘
                                                     │
                                                     ▼
                                              ┌──────────┐
                                              │  Send    │
                                              │  email   │
                                              │ via API  │
                                              └──────────┘

RECIPIENT SIDE (Existing User):
┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐
│ Receive  │───▶│  Click   │───▶│  Land on │───▶│  Login   │
│  email   │    │  link    │    │ /invite/ │    │  if not  │
│          │    │          │    │ [token]  │    │  authed  │
└──────────┘    └──────────┘    └──────────┘    └────┬─────┘
                                                     │
                    ┌────────────────────────────────┘
                    ▼
             ┌──────────┐    ┌──────────┐    ┌──────────┐
             │  Verify  │───▶│  Create  │───▶│ Redirect │
             │  email   │    │membership│    │ to org   │
             │  match   │    │          │    │workspace │
             └──────────┘    └──────────┘    └──────────┘

RECIPIENT SIDE (New User):
┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐
│ Receive  │───▶│  Click   │───▶│  Land on │───▶│  Signup  │
│  email   │    │  link    │    │ /invite/ │    │   form   │
│          │    │          │    │ [token]  │    │ (prefill)│
└──────────┘    └──────────┘    └──────────┘    └────┬─────┘
                                                     │
                    ┌────────────────────────────────┘
                    ▼
             ┌──────────┐    ┌──────────┐    ┌──────────┐
             │  Create  │───▶│  Create  │───▶│ Redirect │
             │ account  │    │membership│    │ to org   │
             │(no pers.)│    │          │    │workspace │
             └──────────┘    └──────────┘    └──────────┘
```

### 8.2 Invitation Token Security

```typescript
// Token generation
import { randomBytes } from 'crypto';

function generateInvitationToken(): string {
  // 32 bytes = 256 bits of entropy
  // Base64url encoding for URL safety
  return randomBytes(32).toString('base64url');
}

// Token structure (not JWT - simple opaque token)
// Example: "dGhpcyBpcyBhIHNlY3VyZSB0b2tlbiB3aXRoIDMyIGJ5dGVz"

// Security measures:
// 1. Single-use: token invalidated after acceptance
// 2. Time-limited: 7 days default expiration
// 3. Rate-limited: max 10 invitations per org per hour
// 4. Email verification: must match invitation email
// 5. Secure storage: token hashed in database (optional)
```

### 8.3 Email Templates

#### 8.3.1 Invitation Email

```html
<!-- Subject: You've been invited to join {{organization.name}} on TaskPilot -->

<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
             line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">

  <!-- Header -->
  <div style="text-align: center; margin-bottom: 30px;">
    <img src="{{app.logoUrl}}" alt="TaskPilot" style="height: 40px;">
  </div>

  <!-- Main Content -->
  <div style="background: #f9fafb; border-radius: 8px; padding: 30px; margin-bottom: 20px;">
    <h1 style="margin: 0 0 20px; font-size: 24px; color: #111;">
      You're invited to join {{organization.name}}
    </h1>

    <p style="margin: 0 0 15px;">
      <strong>{{inviter.displayName}}</strong> has invited you to collaborate on TaskPilot
      as a <strong>{{role}}</strong>.
    </p>

    {{#if message}}
    <div style="background: white; border-left: 4px solid #3b82f6; padding: 15px; margin: 20px 0;">
      <p style="margin: 0; font-style: italic;">"{{message}}"</p>
      <p style="margin: 10px 0 0; font-size: 14px; color: #666;">— {{inviter.displayName}}</p>
    </div>
    {{/if}}

    <div style="text-align: center; margin: 30px 0;">
      <a href="{{invitationUrl}}"
         style="display: inline-block; background: #3b82f6; color: white;
                padding: 12px 30px; border-radius: 6px; text-decoration: none;
                font-weight: 600;">
        Accept Invitation
      </a>
    </div>

    <p style="margin: 0; font-size: 14px; color: #666;">
      This invitation expires on {{expiresAt | date:"MMMM d, yyyy"}}
    </p>
  </div>

  <!-- Footer -->
  <div style="text-align: center; font-size: 12px; color: #999;">
    <p>If you weren't expecting this invitation, you can safely ignore this email.</p>
    <p>© {{currentYear}} TaskPilot. All rights reserved.</p>
  </div>
</body>
</html>
```

### 8.4 Invitation States

```
┌───────────┐
│  PENDING  │◀─── Initial state after creation
└─────┬─────┘
      │
      ├─── User accepts ───▶ ┌───────────┐
      │                      │  ACCEPTED │
      │                      └───────────┘
      │
      ├─── User declines ──▶ ┌───────────┐
      │                      │  DECLINED │
      │                      └───────────┘
      │
      ├─── Admin revokes ──▶ ┌───────────┐
      │                      │  REVOKED  │
      │                      └───────────┘
      │
      └─── Time expires ───▶ ┌───────────┐
                             │  EXPIRED  │
                             └───────────┘

State Transitions:
- PENDING → ACCEPTED: User accepts, membership created
- PENDING → DECLINED: User explicitly declines
- PENDING → REVOKED: Admin cancels invitation
- PENDING → EXPIRED: 7 days elapsed (background job)

Note: All terminal states (ACCEPTED, DECLINED, REVOKED, EXPIRED) are immutable
```

---

## 9. Authentication & Context Management

### 9.1 Context Storage Strategy

```typescript
// Client-side: Zustand store for workspace context
// src/lib/stores/workspace-store.ts

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface Workspace {
  id: string;
  type: 'personal' | 'organization';
  name: string;
  slug: string;
  role: 'owner' | 'admin' | 'member' | 'viewer';
  organization?: {
    id: string;
    name: string;
    logoUrl?: string;
  };
}

interface WorkspaceState {
  // Current active workspace
  activeWorkspace: Workspace | null;

  // All available workspaces
  workspaces: Workspace[];

  // Loading state
  isLoading: boolean;

  // Actions
  setActiveWorkspace: (workspace: Workspace) => void;
  setWorkspaces: (workspaces: Workspace[]) => void;
  switchWorkspace: (workspaceId: string) => Promise<void>;
  refreshWorkspaces: () => Promise<void>;
}

export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set, get) => ({
      activeWorkspace: null,
      workspaces: [],
      isLoading: false,

      setActiveWorkspace: (workspace) => set({ activeWorkspace: workspace }),

      setWorkspaces: (workspaces) => set({ workspaces }),

      switchWorkspace: async (workspaceId) => {
        set({ isLoading: true });
        try {
          const res = await fetch(`/api/workspaces/${workspaceId}/switch`, {
            method: 'POST',
          });
          if (!res.ok) throw new Error('Failed to switch workspace');

          const { workspace } = await res.json();
          set({ activeWorkspace: workspace, isLoading: false });

          // Trigger page refresh or navigation
          window.location.reload();
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      refreshWorkspaces: async () => {
        const res = await fetch('/api/workspaces');
        const { workspaces } = await res.json();
        set({ workspaces });
      },
    }),
    {
      name: 'taskpilot-workspace',
      partialize: (state) => ({
        activeWorkspace: state.activeWorkspace
      }),
    }
  )
);
```

### 9.2 Server-Side Context

```typescript
// src/lib/workspace-context.ts

import { cookies } from 'next/headers';
import { db } from '@/data/store';
import { workspaces, memberships, profiles } from '@/db/schema';
import { eq, and } from 'drizzle-orm';

export interface WorkspaceContext {
  workspaceId: string;
  workspaceType: 'personal' | 'organization';
  userId: string;
  role: 'owner' | 'admin' | 'member' | 'viewer';
  organizationId?: string;
}

export async function getWorkspaceContext(
  userId: string
): Promise<WorkspaceContext | null> {
  const cookieStore = await cookies();

  // 1. Try to get from cookie
  let workspaceId = cookieStore.get('taskpilot_workspace')?.value;

  // 2. If no cookie, get from profile's active workspace
  if (!workspaceId) {
    const profile = await db
      .select({ activeWorkspaceId: profiles.activeWorkspaceId })
      .from(profiles)
      .where(eq(profiles.userId, userId))
      .limit(1)
      .then(rows => rows[0]);

    workspaceId = profile?.activeWorkspaceId;
  }

  // 3. If still no workspace, get user's default (personal or first org)
  if (!workspaceId) {
    const defaultWorkspace = await db
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.ownerUserId, userId))
      .limit(1)
      .then(rows => rows[0]);

    workspaceId = defaultWorkspace?.id;
  }

  if (!workspaceId) return null;

  // 4. Validate access and get context
  return await validateAndGetContext(userId, workspaceId);
}

async function validateAndGetContext(
  userId: string,
  workspaceId: string
): Promise<WorkspaceContext | null> {
  // Get workspace details
  const workspace = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1)
    .then(rows => rows[0]);

  if (!workspace) return null;

  // Check access based on workspace type
  if (workspace.type === 'personal') {
    if (workspace.ownerUserId !== userId) return null;
    return {
      workspaceId,
      workspaceType: 'personal',
      userId,
      role: 'owner',
    };
  }

  // Organization workspace - check membership
  const membership = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(
      and(
        eq(memberships.orgId, workspace.orgId!),
        eq(memberships.userId, userId),
        eq(memberships.status, 'active')
      )
    )
    .limit(1)
    .then(rows => rows[0]);

  if (!membership) return null;

  return {
    workspaceId,
    workspaceType: 'organization',
    userId,
    role: membership.role as WorkspaceContext['role'],
    organizationId: workspace.orgId!,
  };
}
```

---

## 10. UI/UX Specifications

### 10.1 Workspace Switcher Component

```
┌────────────────────────────────────────────────────────────────┐
│  SIDEBAR LAYOUT (Slack-style)                                  │
└────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────────┐
│ ┌────────────────────┐                                                   │
│ │ ┌──────────────┐   │  ◄── Workspace Switcher (top of sidebar)          │
│ │ │ 🏠 Personal  │ ▼ │                                                   │
│ │ └──────────────┘   │                                                   │
│ ├────────────────────┤                                                   │
│ │                    │                                                   │
│ │ 📋 Boards          │  ◄── Workspace-scoped navigation                  │
│ │   └ Project A      │                                                   │
│ │   └ Project B      │                                                   │
│ │                    │                                                   │
│ │ ⚙️ Settings        │                                                   │
│ │                    │                                                   │
│ └────────────────────┘                                                   │
│                                                                          │
│  ┌──────────────────────────────────────────────────────────────────┐   │
│  │                        MAIN CONTENT                               │   │
│  │                                                                   │   │
│  └──────────────────────────────────────────────────────────────────┘   │
└──────────────────────────────────────────────────────────────────────────┘
```

### 10.2 Workspace Switcher Dropdown

```
┌─────────────────────────────────┐
│ ┌─────────────────────────────┐ │
│ │ 🏠  Personal Workspace    ✓ │ │  ◄── Currently active (checkmark)
│ └─────────────────────────────┘ │
├─────────────────────────────────┤
│         ORGANIZATIONS           │  ◄── Section header
├─────────────────────────────────┤
│ ┌─────────────────────────────┐ │
│ │ 🏢  Acme Corporation        │ │  ◄── Organization (member)
│ │     member                  │ │      Role shown below name
│ └─────────────────────────────┘ │
│ ┌─────────────────────────────┐ │
│ │ 🏢  StartupXYZ              │ │
│ │     admin                   │ │
│ └─────────────────────────────┘ │
├─────────────────────────────────┤
│ ┌─────────────────────────────┐ │
│ │ ➕  Create Organization     │ │  ◄── Only if user hasn't created one
│ └─────────────────────────────┘ │
└─────────────────────────────────┘
```

### 10.3 Component Implementation

```tsx
// src/components/WorkspaceSwitcher.tsx

'use client';

import { useState } from 'react';
import { Check, ChevronDown, Plus, Building2, Home } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { useWorkspaceStore } from '@/lib/stores/workspace-store';
import { cn } from '@/lib/utils';

export function WorkspaceSwitcher() {
  const { activeWorkspace, workspaces, switchWorkspace, isLoading } = useWorkspaceStore();
  const [open, setOpen] = useState(false);

  const personalWorkspace = workspaces.find(w => w.type === 'personal');
  const orgWorkspaces = workspaces.filter(w => w.type === 'organization');
  const hasCreatedOrg = orgWorkspaces.some(w => w.role === 'owner');

  const handleSwitch = async (workspaceId: string) => {
    if (workspaceId === activeWorkspace?.id) return;
    setOpen(false);
    await switchWorkspace(workspaceId);
  };

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className="w-full justify-between px-3 py-2 h-auto"
          disabled={isLoading}
        >
          <div className="flex items-center gap-2">
            {activeWorkspace?.type === 'personal' ? (
              <Home className="h-4 w-4" />
            ) : (
              <Building2 className="h-4 w-4" />
            )}
            <span className="font-medium truncate max-w-[150px]">
              {activeWorkspace?.name ?? 'Select Workspace'}
            </span>
          </div>
          <ChevronDown className="h-4 w-4 opacity-50" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="start" className="w-[240px]">
        {/* Personal Workspace */}
        {personalWorkspace && (
          <DropdownMenuItem
            onClick={() => handleSwitch(personalWorkspace.id)}
            className="cursor-pointer"
          >
            <Home className="h-4 w-4 mr-2" />
            <span className="flex-1">{personalWorkspace.name}</span>
            {activeWorkspace?.id === personalWorkspace.id && (
              <Check className="h-4 w-4 text-primary" />
            )}
          </DropdownMenuItem>
        )}

        {/* Organizations Section */}
        {orgWorkspaces.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Organizations</DropdownMenuLabel>
            {orgWorkspaces.map((workspace) => (
              <DropdownMenuItem
                key={workspace.id}
                onClick={() => handleSwitch(workspace.id)}
                className="cursor-pointer"
              >
                <Building2 className="h-4 w-4 mr-2" />
                <div className="flex-1 min-w-0">
                  <div className="truncate">{workspace.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {workspace.role}
                  </div>
                </div>
                {activeWorkspace?.id === workspace.id && (
                  <Check className="h-4 w-4 text-primary" />
                )}
              </DropdownMenuItem>
            ))}
          </>
        )}

        {/* Create Organization Option */}
        {!hasCreatedOrg && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {/* Navigate to org creation */}}
              className="cursor-pointer"
            >
              <Plus className="h-4 w-4 mr-2" />
              <span>Create Organization</span>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
```

### 10.4 Organization Settings UI

```
┌────────────────────────────────────────────────────────────────┐
│  ORGANIZATION SETTINGS PAGE                                    │
│  /settings/organization                                        │
└────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────────┐
│  Settings > Organization                                                 │
├──────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│  ┌─────────────────────────────────────────────────────────────────────┐│
│  │  GENERAL                                                    [TABS]  ││
│  │  ─────────────────────────────────────────────────────────────────  ││
│  │                                                                     ││
│  │  Organization Name     ┌──────────────────────────────┐            ││
│  │                        │ Acme Corporation             │            ││
│  │                        └──────────────────────────────┘            ││
│  │                                                                     ││
│  │  Logo                  ┌──────┐                                    ││
│  │                        │  📷  │  Upload                            ││
│  │                        └──────┘                                    ││
│  │                                                                     ││
│  │  Description           ┌──────────────────────────────┐            ││
│  │                        │ A brief description...       │            ││
│  │                        └──────────────────────────────┘            ││
│  │                                                                     ││
│  │                        ┌─────────────┐                             ││
│  │                        │ Save Changes│                             ││
│  │                        └─────────────┘                             ││
│  └─────────────────────────────────────────────────────────────────────┘│
│                                                                          │
│  ┌─────────────────────────────────────────────────────────────────────┐│
│  │  MEMBERS (12)                                                       ││
│  │  ─────────────────────────────────────────────────────────────────  ││
│  │                                                                     ││
│  │  ┌─────────────────────────────────────────────────────────────┐   ││
│  │  │ 👤 John Doe              john@acme.com        Owner    ───  │   ││
│  │  │ 👤 Jane Smith            jane@acme.com        Admin    [▼]  │   ││
│  │  │ 👤 Bob Wilson            bob@acme.com         Member   [▼]  │   ││
│  │  └─────────────────────────────────────────────────────────────┘   ││
│  │                                                                     ││
│  │  ┌──────────────────────────────────────────────────────────┐      ││
│  │  │ ➕ Invite Member                                          │      ││
│  │  └──────────────────────────────────────────────────────────┘      ││
│  └─────────────────────────────────────────────────────────────────────┘│
│                                                                          │
│  ┌─────────────────────────────────────────────────────────────────────┐│
│  │  PENDING INVITATIONS (3)                                            ││
│  │  ─────────────────────────────────────────────────────────────────  ││
│  │                                                                     ││
│  │  │ 📧 alice@example.com     Member    Expires: Jan 5    [Revoke]   ││
│  │  │ 📧 charlie@test.com      Admin     Expires: Jan 7    [Revoke]   ││
│  │  └─────────────────────────────────────────────────────────────────┘│
│  └─────────────────────────────────────────────────────────────────────┘│
└──────────────────────────────────────────────────────────────────────────┘
```

---

## 11. Onboarding Flow

### 11.1 Flow Decision Tree

```
                        ┌─────────────────┐
                        │   User Arrives  │
                        └────────┬────────┘
                                 │
                    ┌────────────┴────────────┐
                    │ Has invitation token?   │
                    └────────────┬────────────┘
                           /         \
                         YES          NO
                         /             \
            ┌───────────┴───┐    ┌─────┴─────────┐
            │ Invitation    │    │ Direct Signup │
            │ Signup Flow   │    │ Flow          │
            └───────────────┘    └───────────────┘
                    │                    │
                    ▼                    ▼
            ┌───────────────┐    ┌───────────────┐
            │ Show org info │    │ Standard      │
            │ in welcome    │    │ welcome       │
            └───────────────┘    └───────────────┘
                    │                    │
                    ▼                    ▼
            ┌───────────────┐    ┌───────────────┐
            │ Profile form  │    │ Profile form  │
            │ (no personal  │    │ (create pers. │
            │  workspace)   │    │  workspace)   │
            └───────────────┘    └───────────────┘
                    │                    │
                    ▼                    ▼
            ┌───────────────┐    ┌───────────────┐
            │ Accept invite │    │ Workspace     │
            │ → membership  │    │ setup step    │
            └───────────────┘    └───────────────┘
                    │                    │
                    ▼                    ▼
            ┌───────────────┐    ┌───────────────┐
            │ Redirect to   │    │ Redirect to   │
            │ org workspace │    │ personal ws   │
            └───────────────┘    └───────────────┘
```

### 11.2 Modified Onboarding Steps

```typescript
// Onboarding step types
type OnboardingStep =
  | 'loading'      // Initial loading
  | 'welcome'      // Welcome message
  | 'profile'      // Profile form
  | 'workspace'    // Workspace setup (direct signup only)
  | 'invitation'   // Invitation acceptance (invitation flow only)
  | 'complete';    // All done

// Step visibility based on signup source
const stepsBySource = {
  direct: ['loading', 'welcome', 'profile', 'workspace', 'complete'],
  invitation: ['loading', 'welcome', 'profile', 'invitation', 'complete'],
};
```

### 11.3 Workspace Setup Step (Direct Signup)

```
┌────────────────────────────────────────────────────────────────┐
│                   SET UP YOUR WORKSPACE                        │
├────────────────────────────────────────────────────────────────┤
│                                                                │
│  Your personal workspace is being created. This is your        │
│  private space for managing tasks and projects.                │
│                                                                │
│  ┌────────────────────────────────────────────────────────┐   │
│  │  🏠  Personal Workspace                                │   │
│  │                                                        │   │
│  │  Workspace Name                                        │   │
│  │  ┌──────────────────────────────────────────────────┐ │   │
│  │  │ My Workspace                                      │ │   │
│  │  └──────────────────────────────────────────────────┘ │   │
│  │                                                        │   │
│  │  ✓ Private to you                                      │   │
│  │  ✓ Create boards and tasks                             │   │
│  │  ✓ Upgrade to organization later                       │   │
│  └────────────────────────────────────────────────────────┘   │
│                                                                │
│  ┌──────────────────┐                                         │
│  │  Continue →      │                                         │
│  └──────────────────┘                                         │
│                                                                │
│  ───────────────── OR ─────────────────                       │
│                                                                │
│  ┌────────────────────────────────────────────────────────┐   │
│  │  🏢  Create an Organization                             │   │
│  │                                                        │   │
│  │  Start a team workspace and invite members.            │   │
│  │                                                        │   │
│  │  ┌────────────────────────┐                            │   │
│  │  │  Create Organization → │                            │   │
│  │  └────────────────────────┘                            │   │
│  └────────────────────────────────────────────────────────┘   │
│                                                                │
└────────────────────────────────────────────────────────────────┘
```

### 11.4 Invitation Acceptance Step

```
┌────────────────────────────────────────────────────────────────┐
│                 JOIN ACME CORPORATION                          │
├────────────────────────────────────────────────────────────────┤
│                                                                │
│  ┌────────────────────────────────────────────────────────┐   │
│  │                                                        │   │
│  │  ┌──────┐                                              │   │
│  │  │ LOGO │  Acme Corporation                           │   │
│  │  └──────┘                                              │   │
│  │                                                        │   │
│  │  You've been invited by John Doe to join as a         │   │
│  │  member.                                               │   │
│  │                                                        │   │
│  │  ─────────────────────────────────────────────────    │   │
│  │                                                        │   │
│  │  As a member, you will be able to:                    │   │
│  │  ✓ View all boards and tasks                          │   │
│  │  ✓ Create and edit tasks                              │   │
│  │  ✓ Comment on tasks                                   │   │
│  │                                                        │   │
│  └────────────────────────────────────────────────────────┘   │
│                                                                │
│  ┌────────────────────┐  ┌────────────────────┐              │
│  │  Decline           │  │  Accept & Join →   │              │
│  └────────────────────┘  └────────────────────┘              │
│                                                                │
└────────────────────────────────────────────────────────────────┘
```

---

## 12. Security Considerations

### 12.1 Threat Model

| Threat | Mitigation |
|--------|------------|
| **Cross-workspace data access** | RLS policies enforce workspace isolation at DB level |
| **Privilege escalation** | Role checks in API + RLS policies |
| **Invitation token theft** | Single-use tokens, 7-day expiry, email verification |
| **Session hijacking** | HttpOnly cookies, secure flag, SameSite |
| **Enumeration attacks** | Rate limiting on invitation endpoints |
| **Unauthorized org creation** | Authentication required, unique organization codes |
| **Member impersonation** | JWT validation on every request |

### 12.2 Security Checklist

```
□ All workspace-scoped queries include workspace_id filter
□ RLS policies enabled on all tables
□ Invitation tokens are cryptographically random
□ Email verification before invitation acceptance
□ Rate limiting on sensitive endpoints
□ Audit logging for membership changes
□ Input validation on all API inputs
□ CSRF protection on state-changing requests
□ Cookie security flags set correctly
□ No sensitive data in URL parameters
```

### 12.3 Permission Matrix

```
┌──────────────────────────────────────────────────────────────────────────┐
│                     PERMISSION MATRIX                                     │
├──────────────────────────────────────────────────────────────────────────┤
│ Action                    │ Owner │ Admin │ Member │ Viewer │            │
├───────────────────────────┼───────┼───────┼────────┼────────┤            │
│ View workspace            │   ✓   │   ✓   │   ✓    │   ✓    │            │
│ View boards               │   ✓   │   ✓   │   ✓    │   ✓    │            │
│ View tasks                │   ✓   │   ✓   │   ✓    │   ✓    │            │
│ Create boards             │   ✓   │   ✓   │   ✓    │   ✗    │            │
│ Create tasks              │   ✓   │   ✓   │   ✓    │   ✗    │            │
│ Edit own tasks            │   ✓   │   ✓   │   ✓    │   ✗    │            │
│ Edit any tasks            │   ✓   │   ✓   │   ✗    │   ✗    │            │
│ Delete boards             │   ✓   │   ✓   │   ✗    │   ✗    │            │
│ Delete any tasks          │   ✓   │   ✓   │   ✗    │   ✗    │            │
│ Invite members            │   ✓   │   ✓   │   ✗    │   ✗    │            │
│ Remove members            │   ✓   │   ✓   │   ✗    │   ✗    │            │
│ Change member roles       │   ✓   │   ✓*  │   ✗    │   ✗    │            │
│ Update org settings       │   ✓   │   ✓   │   ✗    │   ✗    │            │
│ Delete organization       │   ✓   │   ✗   │   ✗    │   ✗    │            │
│ Transfer ownership        │   ✓   │   ✗   │   ✗    │   ✗    │            │
├───────────────────────────┼───────┴───────┴────────┴────────┤            │
│ * Admin can set roles to member/viewer only, not admin      │            │
└──────────────────────────────────────────────────────────────────────────┘
```

---

## 13. Edge Cases & Error Handling

### 13.1 Edge Cases

| Scenario | Handling |
|----------|----------|
| User invited to org they created | Reject - already owner |
| User accepts expired invitation | Show error, offer to request new invite |
| User tries to leave as only owner | Reject - must transfer ownership first |
| User deletes personal workspace | Not allowed (soft delete only) |
| Invitation email differs from login | Show error, suggest correct account |
| User loses access to active workspace | Redirect to next available workspace |
| No workspaces available | Edge case - should never happen for valid users |
| Concurrent invitation acceptance | Use transaction, first wins |
| User creates org when one exists | Database constraint prevents |

### 13.2 Error Responses

```typescript
// Standardized error response format
interface ApiError {
  ok: false;
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}

// Error codes
const ERROR_CODES = {
  // Workspace errors
  WORKSPACE_NOT_FOUND: 'The requested workspace does not exist',
  WORKSPACE_ACCESS_DENIED: 'You do not have access to this workspace',
  WORKSPACE_LIMIT_REACHED: 'You have reached the maximum number of workspaces',

  // Organization errors
  ORG_ALREADY_EXISTS: 'You have already created an organization',
  ORG_NOT_FOUND: 'Organization not found',
  ORG_ACCESS_DENIED: 'You do not have access to this organization',

  // Invitation errors
  INVITATION_EXPIRED: 'This invitation has expired',
  INVITATION_ALREADY_USED: 'This invitation has already been used',
  INVITATION_EMAIL_MISMATCH: 'This invitation was sent to a different email',
  INVITATION_NOT_FOUND: 'Invitation not found',
  INVITATION_ALREADY_MEMBER: 'You are already a member of this organization',

  // Membership errors
  CANNOT_REMOVE_OWNER: 'Cannot remove the organization owner',
  CANNOT_DEMOTE_OWNER: 'Cannot change the owner role',
  MEMBER_NOT_FOUND: 'Member not found',

  // Permission errors
  INSUFFICIENT_PERMISSIONS: 'You do not have permission for this action',
} as const;
```

---

## 14. Implementation Phases

### 14.1 Phase Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                        IMPLEMENTATION TIMELINE                               │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  Phase 1: Foundation (Week 1-2)                                             │
│  ├── Database schema changes                                                │
│  ├── RLS policies                                                           │
│  └── Basic workspace model                                                  │
│                                                                             │
│  Phase 2: Core Features (Week 3-4)                                          │
│  ├── Workspace CRUD APIs                                                    │
│  ├── Organization APIs                                                      │
│  └── Membership management                                                  │
│                                                                             │
│  Phase 3: Invitation System (Week 5-6)                                      │
│  ├── Invitation APIs                                                        │
│  ├── Email integration                                                      │
│  └── Acceptance flow                                                        │
│                                                                             │
│  Phase 4: UI Implementation (Week 7-8)                                      │
│  ├── Workspace switcher                                                     │
│  ├── Modified onboarding                                                    │
│  └── Organization settings                                                  │
│                                                                             │
│  Phase 5: Integration & Testing (Week 9-10)                                 │
│  ├── Migrate existing endpoints                                             │
│  ├── End-to-end testing                                                     │
│  └── Security audit                                                         │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 14.2 Detailed Phase Breakdown

#### Phase 1: Foundation (Week 1-2)

**Goals:** Establish database foundation for multi-tenancy

| Task | Priority | Effort | Dependencies |
|------|----------|--------|--------------|
| Create `workspaces` table migration | P0 | 2h | None |
| Create `invitations` table migration | P0 | 2h | None |
| Modify `profiles` table | P0 | 4h | None |
| Modify `organizations` table | P0 | 2h | None |
| Modify `memberships` table | P0 | 2h | None |
| Add `workspace_id` to `boards`, `tasks` | P0 | 4h | workspaces |
| Update Drizzle schema.ts | P0 | 4h | All migrations |
| Create RLS helper functions | P0 | 4h | Tables |
| Create RLS policies | P0 | 8h | Helper functions |
| Test RLS policies manually | P0 | 4h | Policies |

**Deliverables:**
- [ ] All database migrations applied
- [ ] Drizzle schema updated
- [ ] RLS policies active and tested
- [ ] Database documentation updated

#### Phase 2: Core Features (Week 3-4)

**Goals:** Implement workspace and organization management APIs

| Task | Priority | Effort | Dependencies |
|------|----------|--------|--------------|
| Workspace context middleware | P0 | 4h | Phase 1 |
| GET /api/workspaces | P0 | 4h | Middleware |
| POST /api/workspaces (personal) | P0 | 4h | Middleware |
| POST /api/workspaces/[id]/switch | P0 | 4h | GET workspaces |
| POST /api/organizations | P0 | 8h | Phase 1 |
| GET /api/organizations | P1 | 2h | POST org |
| PATCH /api/organizations/[id] | P1 | 4h | GET org |
| GET /api/organizations/[id]/members | P0 | 4h | POST org |
| PATCH /api/organizations/[id]/members/[id] | P1 | 4h | GET members |
| DELETE /api/organizations/[id]/members/[id] | P1 | 4h | GET members |
| Update signup flow for workspace creation | P0 | 8h | Workspaces API |

**Deliverables:**
- [ ] All workspace APIs functional
- [ ] All organization APIs functional
- [ ] Signup creates personal workspace
- [ ] API documentation updated

#### Phase 3: Invitation System (Week 5-6)

**Goals:** Enable organization invitations via email

| Task | Priority | Effort | Dependencies |
|------|----------|--------|--------------|
| Token generation utility | P0 | 2h | None |
| POST /api/organizations/[id]/invitations | P0 | 8h | Phase 2 |
| GET /api/invitations (user's invitations) | P0 | 4h | POST invite |
| GET /api/invitations/[token] | P0 | 4h | POST invite |
| POST /api/invitations/[token]/accept | P0 | 8h | GET invite |
| POST /api/invitations/[token]/decline | P1 | 2h | GET invite |
| DELETE /api/org/[id]/invitations/[id] | P1 | 2h | GET invites |
| Email template design | P0 | 4h | None |
| Email sending integration | P0 | 8h | Template |
| Invitation landing page | P0 | 8h | GET invite |
| Invitation-based signup flow | P0 | 8h | Accept API |

**Deliverables:**
- [ ] Complete invitation lifecycle
- [ ] Email notifications working
- [ ] Invitation landing page
- [ ] Invitation signup flow

#### Phase 4: UI Implementation (Week 7-8)

**Goals:** Build user-facing multi-tenancy features

| Task | Priority | Effort | Dependencies |
|------|----------|--------|--------------|
| Zustand workspace store | P0 | 4h | Phase 2 |
| WorkspaceSwitcher component | P0 | 8h | Store |
| Integrate switcher in sidebar | P0 | 4h | Switcher |
| Modify onboarding - welcome step | P0 | 4h | Store |
| Modify onboarding - workspace step | P0 | 8h | APIs |
| Modify onboarding - invitation step | P0 | 8h | Invite APIs |
| Organization settings page | P1 | 8h | Org APIs |
| Member management UI | P1 | 8h | Member APIs |
| Invitation management UI | P1 | 8h | Invite APIs |
| Create organization modal | P1 | 4h | Org APIs |

**Deliverables:**
- [ ] Functional workspace switching
- [ ] Complete onboarding flow
- [ ] Organization management UI
- [ ] Member/invitation management

#### Phase 5: Integration & Testing (Week 9-10)

**Goals:** Ensure all features work together securely

| Task | Priority | Effort | Dependencies |
|------|----------|--------|--------------|
| Update /api/boards for workspace | P0 | 4h | Phase 4 |
| Update /api/tasks for workspace | P0 | 4h | Phase 4 |
| Update /api/company-profile for workspace | P0 | 4h | Phase 4 |
| Update dashboard for workspace | P0 | 4h | Phase 4 |
| Update board pages for workspace | P0 | 4h | Phase 4 |
| Unit tests - APIs | P0 | 16h | All APIs |
| Integration tests - flows | P0 | 16h | All features |
| E2E tests - critical paths | P0 | 8h | Integration |
| Security audit - RLS | P0 | 8h | All features |
| Security audit - APIs | P0 | 8h | All features |
| Performance testing | P1 | 4h | All features |
| Documentation update | P1 | 8h | All features |

**Deliverables:**
- [ ] All existing features workspace-aware
- [ ] Comprehensive test coverage
- [ ] Security audit passed
- [ ] Updated documentation

---

## 15. Testing Strategy

### 15.1 Test Categories

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           TEST PYRAMID                                       │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│                              ┌─────────┐                                    │
│                              │   E2E   │  ← 10% - Critical user journeys   │
│                           ┌──┴─────────┴──┐                                 │
│                           │ Integration   │  ← 30% - API + DB flows        │
│                        ┌──┴───────────────┴──┐                              │
│                        │     Unit Tests       │  ← 60% - Functions, utils  │
│                        └─────────────────────┘                              │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 15.2 Test Scenarios

#### Unit Tests

```typescript
// Example: Workspace access validation
describe('validateWorkspaceAccess', () => {
  it('grants access to personal workspace owner', async () => {
    const result = await validateWorkspaceAccess(userId, personalWorkspaceId);
    expect(result.hasAccess).toBe(true);
    expect(result.role).toBe('owner');
  });

  it('denies access to other user personal workspace', async () => {
    const result = await validateWorkspaceAccess(otherUserId, personalWorkspaceId);
    expect(result.hasAccess).toBe(false);
  });

  it('grants access to org workspace member', async () => {
    const result = await validateWorkspaceAccess(memberId, orgWorkspaceId);
    expect(result.hasAccess).toBe(true);
    expect(result.role).toBe('member');
  });

  it('denies access to non-member', async () => {
    const result = await validateWorkspaceAccess(nonMemberId, orgWorkspaceId);
    expect(result.hasAccess).toBe(false);
  });
});
```

#### Integration Tests

```typescript
// Example: Organization creation flow
describe('POST /api/organizations', () => {
  it('creates organization with workspace and membership', async () => {
    const res = await request(app)
      .post('/api/organizations')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Test Org' });

    expect(res.status).toBe(201);
    expect(res.body.organization).toBeDefined();
    expect(res.body.workspace).toBeDefined();
    expect(res.body.workspace.type).toBe('organization');
    expect(res.body.membership.role).toBe('owner');
  });

  it('rejects second organization creation', async () => {
    // First org already exists
    const res = await request(app)
      .post('/api/organizations')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Second Org' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('ORG_ALREADY_EXISTS');
  });
});
```

#### E2E Tests

```typescript
// Example: Complete invitation flow
describe('Invitation Flow E2E', () => {
  it('completes full invitation lifecycle', async () => {
    // 1. Owner creates organization
    await page.goto('/settings/organization');
    await page.click('text=Create Organization');
    await page.fill('[name=name]', 'Test Org');
    await page.click('text=Create');

    // 2. Owner sends invitation
    await page.click('text=Invite Member');
    await page.fill('[name=email]', 'invitee@test.com');
    await page.click('text=Send Invitation');

    // 3. Invitee receives email and clicks link
    const invitationLink = await getInvitationEmail('invitee@test.com');
    await page.goto(invitationLink);

    // 4. Invitee signs up
    await page.fill('[name=displayName]', 'Test User');
    // ... fill other fields
    await page.click('text=Accept & Join');

    // 5. Verify membership
    expect(await page.locator('text=Test Org')).toBeVisible();
  });
});
```

### 15.3 RLS Testing

```sql
-- RLS test script
-- Run as different users to verify isolation

-- Setup: Create test users and data
SET ROLE authenticated;
SET request.jwt.claim.sub = 'user-1-uuid';

-- Test 1: User can only see their personal workspace
SELECT * FROM workspaces; -- Should only return user-1's personal workspace

-- Test 2: User cannot access other user's personal workspace
SET request.jwt.claim.sub = 'user-2-uuid';
SELECT * FROM workspaces WHERE id = 'user-1-personal-workspace-id'; -- Should return empty

-- Test 3: Org member can see org workspace
SET request.jwt.claim.sub = 'org-member-uuid';
SELECT * FROM workspaces WHERE org_id = 'test-org-id'; -- Should return org workspace

-- Test 4: Non-member cannot see org workspace
SET request.jwt.claim.sub = 'non-member-uuid';
SELECT * FROM workspaces WHERE org_id = 'test-org-id'; -- Should return empty

-- Test 5: Tasks are workspace-isolated
SET request.jwt.claim.sub = 'user-1-uuid';
SELECT * FROM tasks; -- Should only return tasks in user-1's accessible workspaces
```

---

## 16. Rollback Plan

### 16.1 Rollback Triggers

| Trigger | Threshold | Action |
|---------|-----------|--------|
| API error rate | > 5% | Investigate, consider rollback |
| RLS violations | Any | Immediate rollback |
| Authentication failures | > 1% | Investigate |
| Data corruption | Any | Immediate rollback + restore |
| Performance degradation | > 2x latency | Investigate |

### 16.2 Rollback Procedure

```
ROLLBACK STEPS:

1. PAUSE: Stop deployment pipeline
   └── Prevent new code from deploying

2. REVERT: Roll back to previous version
   └── Deploy last known good version
   └── git revert <commit> or deploy previous tag

3. ASSESS: Check data integrity
   └── Run data validation queries
   └── Check for orphaned records

4. MIGRATE: Rollback database if needed
   └── Run down migrations
   └── Restore from backup if necessary

5. VERIFY: Confirm system stability
   └── Run smoke tests
   └── Check error rates

6. COMMUNICATE: Notify stakeholders
   └── Update status page
   └── Notify affected users
```

### 16.3 Data Backup Strategy

```
BEFORE EACH PHASE:
1. Create database snapshot
2. Export critical tables to backup
3. Document current state
4. Test restore procedure

BACKUP RETENTION:
- Daily: 7 days
- Weekly: 4 weeks
- Monthly: 12 months

RESTORE TEST:
- Monthly restore drill
- Document restore time
- Verify data integrity
```

---

## Appendix A: File Changes Summary

| File | Action | Description |
|------|--------|-------------|
| `src/db/schema.ts` | MODIFY | Add workspaces, invitations, update profiles |
| `src/db/rls.sql` | REPLACE | Complete rewrite for workspace-aware policies |
| `src/lib/auth.ts` | MODIFY | Add workspace context retrieval |
| `src/lib/stores/workspace-store.ts` | NEW | Zustand store for workspace state |
| `src/lib/workspace-context.ts` | NEW | Server-side workspace context |
| `src/app/api/workspaces/*` | NEW | Workspace CRUD endpoints |
| `src/app/api/organizations/*` | NEW | Organization management endpoints |
| `src/app/api/invitations/*` | NEW | Invitation handling endpoints |
| `src/app/api/signup/route.ts` | MODIFY | Add workspace creation logic |
| `src/app/onboarding/page.tsx` | MODIFY | Add workspace setup steps |
| `src/app/invite/[token]/page.tsx` | NEW | Invitation landing page |
| `src/components/WorkspaceSwitcher.tsx` | NEW | Sidebar workspace switcher |
| `src/app/settings/organization/*` | NEW | Organization settings pages |
| `src/app/dashboard/*` | MODIFY | Add workspace context |
| `src/app/board/*` | MODIFY | Filter by workspace |
| `drizzle/migrations/*` | NEW | Database migrations |

---

## Appendix B: API Quick Reference

```
WORKSPACES
GET    /api/workspaces              List user's workspaces
POST   /api/workspaces/[id]/switch  Switch active workspace

ORGANIZATIONS
GET    /api/organizations           List user's organizations
POST   /api/organizations           Create organization (limit: 1)
GET    /api/organizations/[id]      Get organization details
PATCH  /api/organizations/[id]      Update organization
DELETE /api/organizations/[id]      Delete organization

MEMBERS
GET    /api/organizations/[id]/members         List members
PATCH  /api/organizations/[id]/members/[mid]   Update member role
DELETE /api/organizations/[id]/members/[mid]   Remove member

INVITATIONS
GET    /api/organizations/[id]/invitations     List org invitations
POST   /api/organizations/[id]/invitations     Create invitation
DELETE /api/organizations/[id]/invitations/[iid]  Revoke invitation
GET    /api/invitations                        List user's invitations
GET    /api/invitations/[token]                Get invitation (public)
POST   /api/invitations/[token]/accept         Accept invitation
POST   /api/invitations/[token]/decline        Decline invitation
```

---

*End of Technical Specification*

