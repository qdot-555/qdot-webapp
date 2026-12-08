# API Reference

TaskPilot exposes a REST API through Next.js API routes. All endpoints follow consistent patterns for authentication, validation, and error handling.

## API Overview

### Base URL

```
Development: http://localhost:3000/api
Production:  https://your-domain.com/api
```

### API Structure

```
/api
├── /auth
│   ├── /check-email          POST - Check if email exists
│   └── /lookup-email         POST - Lookup email details
├── /signup                   POST - Create user profile
├── /profile                  GET, PATCH - User profile
├── /company-profile          GET, PATCH - Company profile
├── /workspaces
│   ├── GET                   List user's workspaces
│   ├── POST                  Create personal workspace
│   └── /[workspaceId]
│       ├── GET               Get workspace details
│       ├── PATCH             Update workspace
│       └── /switch
│           └── POST          Switch active workspace
├── /organizations
│   ├── GET                   List user's organizations
│   ├── POST                  Create organization
│   └── /[orgId]
│       ├── GET               Get organization
│       ├── PATCH             Update organization
│       ├── DELETE            Delete organization
│       ├── /members
│       │   ├── GET           List members
│       │   └── /[memberId]
│       │       ├── PATCH     Update member role
│       │       └── DELETE    Remove member
│       ├── /invitations
│       │   ├── GET           List pending invitations
│       │   └── POST          Create invitation
│       └── /branches
│           ├── GET           List branches
│           └── POST          Create branch
├── /invitations
│   ├── GET                   User's pending invitations
│   └── /[token]
│       ├── GET               Get invitation details
│       └── /accept
│           └── POST          Accept invitation
└── /tasks
    ├── GET                   List tasks
    ├── POST                  Create task
    ├── /[taskId]
    │   ├── GET               Get task
    │   ├── PATCH             Update task
    │   └── DELETE            Delete task
    └── /move
        └── POST              Move task (drag-drop)
```

## Authentication

All protected endpoints require a valid Supabase session. The session is automatically managed via HTTP-only cookies.

### Authentication Check

Every API route should verify authentication:

```typescript
import { getServerUser } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 }
    );
  }
  // Proceed with authenticated logic
}
```

### Workspace Context

For workspace-scoped operations, use `getUserContext()`:

```typescript
import { getUserContext } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const ctx = await getUserContext();
  if (!ctx?.activeWorkspace) {
    return NextResponse.json(
      { ok: false, error: "No active workspace" },
      { status: 400 }
    );
  }
  
  // Use ctx.activeWorkspace.id for queries
  const workspaceId = ctx.activeWorkspace.id;
}
```

## Response Format

All API responses follow a consistent format:

### Success Response

```json
{
  "ok": true,
  "data": { ... },
  // Or specific fields like:
  "profile": { ... },
  "workspaces": [ ... ],
  "task": { ... }
}
```

### Error Response

```json
{
  "ok": false,
  "error": "Human-readable error message"
}
```

### HTTP Status Codes

| Code | Meaning | When Used |
|------|---------|-----------|
| 200 | OK | Successful GET, PATCH |
| 201 | Created | Successful POST |
| 400 | Bad Request | Validation errors |
| 401 | Unauthorized | Missing/invalid auth |
| 403 | Forbidden | Insufficient permissions |
| 404 | Not Found | Resource doesn't exist |
| 500 | Server Error | Internal errors |

## Input Validation

All input is validated using Zod schemas:

```typescript
import { z } from "zod";

const CreateTaskSchema = z.object({
  title: z.string().min(1, "Title is required").max(200),
  description: z.string().max(4000).optional().nullable(),
  priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
  columnId: z.string().uuid("Invalid column ID"),
  boardId: z.string().uuid("Invalid board ID"),
});

export async function POST(req: NextRequest) {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = CreateTaskSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Validation failed" },
      { status: 400 }
    );
  }
  
  const { title, description, priority, columnId, boardId } = parse.data;
  // ...
}
```

## Core Endpoints

### Workspaces

#### List Workspaces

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
      "isActive": true,
      "createdAt": "2025-01-01T00:00:00Z"
    },
    {
      "id": "ws_def456",
      "type": "organization",
      "name": "Acme Corp",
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

#### Switch Workspace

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

**Side Effects:**
- Updates `profiles.active_workspace_id`
- Sets cookie: `taskpilot_workspace`

### Organizations

#### Create Organization

```http
POST /api/organizations
Content-Type: application/json

{
  "name": "Acme Corporation",
  "countryCode": "IN",
  "slug": "acme-corp",
  "description": "Task management for Acme"
}
```

**Response:**

```json
{
  "ok": true,
  "organization": {
    "id": "org_xyz789",
    "name": "Acme Corporation",
    "organizationCode": "IN4821773091526",
    "countryCode": "IN",
    "orgIdentifier": "xK9mN2pQ",
    "slug": "acme-corp",
    "createdAt": "2025-01-15T10:00:00Z",
    "deepLink": "/org/xK9mN2pQ"
  },
  "workspace": {
    "id": "ws_def456",
    "type": "organization",
    "name": "Acme Corporation"
  },
  "membership": {
    "id": "mem_123",
    "role": "owner",
    "status": "active"
  }
}
```

**Notes:**
- Users can create multiple organizations
- `organizationCode` is generated by the server: country + 12 random digits + Luhn check digit; unique, never edited (`PATCH /api/organizations/[orgId]` can change `countryCode`, not the code)
- `countryCode` (ISO 3166-1 alpha-2) defaults to the caller's profile country, else `IN`
- `orgIdentifier` is auto-generated and globally unique (used for deep links)
- Automatically creates workspace and owner membership
- User is automatically switched to the new organization's workspace

#### Organization Deep Links

```http
GET /org/{orgIdentifier}
```

Deep links allow users to quickly switch to an organization by sharing a URL.

**Behavior:**
- If user is not logged in → redirect to login, then back to deep link
- If user has access → switch to organization workspace, redirect to dashboard
- If user doesn't have access → show "You are not part of this organization" message

**Example:**
```
https://taskpilot.app/org/xK9mN2pQ
```

#### Delete Organization

```http
DELETE /api/organizations/:orgId
```

**Response:**

```json
{
  "ok": true,
  "deleted": {
    "organization": true,
    "workspace": true,
    "memberships": 5,
    "invitations": 2,
    "branches": 3,
    "boards": 1,
    "tasks": 15
  }
}
```

**Notes:**
- Only organization owner can delete
- Cascades to all related data

### Tasks

#### Create Task

```http
POST /api/tasks
Content-Type: application/json

{
  "title": "Implement login page",
  "description": "Create login form with validation",
  "priority": "high",
  "columnId": "col_123",
  "boardId": "board_456",
  "orgId": "org_789"
}
```

**Response:**

```json
{
  "ok": true,
  "task": {
    "id": "task_abc",
    "title": "Implement login page",
    "description": "Create login form with validation",
    "priority": "high",
    "columnId": "col_123",
    "position": 0,
    "createdAt": "2025-01-15T10:00:00Z"
  }
}
```

#### Move Task (Drag & Drop)

```http
POST /api/tasks/move
Content-Type: application/json

{
  "taskId": "task_abc",
  "targetColumnId": "col_456",
  "newPosition": 2
}
```

**Response:**

```json
{
  "ok": true
}
```

#### Update Task

```http
PATCH /api/tasks/:taskId
Content-Type: application/json

{
  "title": "Updated title",
  "priority": "urgent",
  "assigneeUserId": "user_xyz"
}
```

#### Delete Task

```http
DELETE /api/tasks/:taskId
```

### Profile

#### Get Profile

```http
GET /api/profile
```

**Response:**

```json
{
  "ok": true,
  "profile": {
    "email": "user@example.com",
    "displayName": "John Doe",
    "jobTitle": "Software Engineer",
    "department": "Engineering",
    "phoneNumber": "+1234567890",
    "city": "San Francisco",
    "state": "CA",
    "country": "USA",
    "avatarUrl": "https://...",
    "bannerUrl": "https://...",
    "createdAt": "2025-01-01T00:00:00Z"
  }
}
```

#### Upload / Remove Profile Media

```http
POST /api/profile/media
Content-Type: multipart/form-data

kind=avatar|banner
file=<image>
```

```http
DELETE /api/profile/media
Content-Type: application/json

{ "kind": "avatar" }
```

Media uploads update `avatar_url` / `banner_url` immediately (independent of PATCH).

#### Update Profile

```http
PATCH /api/profile
Content-Type: application/json

{
  "displayName": "Jane Doe",
  "jobTitle": "Senior Engineer",
  "department": "Platform"
}
```

### Invitations

#### Create Invitation

```http
POST /api/organizations/:orgId/invitations
Content-Type: application/json

{
  "email": "newuser@example.com",
  "role": "member"
}
```

**Response:**

```json
{
  "ok": true,
  "invitation": {
    "id": "inv_123",
    "email": "newuser@example.com",
    "role": "member",
    "status": "pending",
    "expiresAt": "2025-01-22T10:00:00Z"
  }
}
```

#### Accept Invitation

```http
POST /api/invitations/:token/accept
```

**Response:**

```json
{
  "ok": true,
  "membership": {
    "id": "mem_456",
    "organizationId": "org_789",
    "workspaceId": "ws_abc",
    "role": "member"
  },
  "redirectTo": "/dashboard"
}
```

### Branches

#### List Branches

```http
GET /api/organizations/:orgId/branches?includeInactive=false&type=department
```

**Response:**

```json
{
  "ok": true,
  "branches": [
    {
      "id": "branch_123",
      "name": "Engineering",
      "slug": "engineering",
      "type": "department",
      "depth": 0,
      "memberCount": 12,
      "createdAt": "2025-01-10T00:00:00Z"
    },
    {
      "id": "branch_456",
      "name": "Frontend Team",
      "slug": "frontend-team",
      "type": "team",
      "parentBranchId": "branch_123",
      "depth": 1,
      "memberCount": 5,
      "createdAt": "2025-01-11T00:00:00Z"
    }
  ]
}
```

## Error Handling

### Common Error Responses

**Unauthorized (401)**

```json
{
  "ok": false,
  "error": "Unauthorized"
}
```

**Forbidden (403)**

```json
{
  "ok": false,
  "error": "You don't have permission to perform this action"
}
```

**Not Found (404)**

```json
{
  "ok": false,
  "error": "Resource not found"
}
```

**Validation Error (400)**

```json
{
  "ok": false,
  "error": "Title is required"
}
```

### Error Handling Pattern

```typescript
export async function POST(req: NextRequest) {
  try {
    // ... logic
    return NextResponse.json({ ok: true, data });
  } catch (e) {
    console.error("API Error:", e);
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : "Internal error" },
      { status: 500 }
    );
  }
}
```

## Rate Limiting

API endpoints are rate-limited using Upstash Redis:

| Endpoint Type | Limit | Window |
|---------------|-------|--------|
| Authentication | 10 requests | 1 minute |
| General API | 100 requests | 1 minute |
| Invitations | 10 invitations | 1 hour |

```typescript
import { ratelimit } from "@/lib/ratelimit";

const { success, limit, remaining, reset } = await ratelimit.limit(
  `api_${user.id}`
);

if (!success) {
  return NextResponse.json(
    { ok: false, error: "Rate limit exceeded" },
    { status: 429, headers: { "X-RateLimit-Limit": limit.toString() } }
  );
}
```

## API Template

New endpoints should follow the template in `src/app/api/_templates/route.template.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser, getUserContext } from "@/lib/auth";
import { db } from "@/data/store";

const CreateSchema = z.object({
  name: z.string().min(1).max(100),
});

export async function POST(req: NextRequest) {
  // 1. Authentication
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  // 2. Get workspace context
  const ctx = await getUserContext();
  if (!ctx?.activeWorkspace) {
    return NextResponse.json({ ok: false, error: "No workspace context" }, { status: 400 });
  }

  // 3. Parse and validate input
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = CreateSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message },
      { status: 400 }
    );
  }

  // 4. Execute business logic with workspace filter
  const { name } = parse.data;
  const workspaceId = ctx.activeWorkspace.id;

  try {
    const result = await db.insert(/* table */).values({
      workspaceId,
      name,
    }).returning();

    return NextResponse.json({ ok: true, data: result[0] });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}
```

## Conversation API contract v1

Per-task conversation (replaces comments). Web and a future mobile app share these JSON routes. There is no `/api/v1` prefix; this document is the versioned contract.

Auth: same as the rest of TaskPilot. The web app uses HTTP-only Supabase session cookies via `getServerUser()`. Mobile should use the same Supabase session the product already uses (cookie or Bearer if the client library attaches it). Do not scrape RSC or `?tab=` query params.

Realtime is not in this cut. Clients may poll `GET .../messages?updatedSince=<ISO>`. A future channel may be `task:{taskId}:conversation`.

### Endpoints

| Method | Path | Notes |
|---|---|---|
| GET | `/api/tasks/:taskId/conversation/messages` | Query: `limit` (default/max 50), `before`, `after` (opaque cursors), `updatedSince` |
| POST | `/api/tasks/:taskId/conversation/messages` | JSON `{ body, attachments? }`. Optional `Idempotency-Key` header. Empty `body` allowed if attachments present. |
| PATCH | `/api/tasks/:taskId/conversation/messages/:messageId` | Author only. `{ body }` |
| DELETE | `/api/tasks/:taskId/conversation/messages/:messageId` | Author or workspace manager |
| GET | `/api/tasks/:taskId/conversation/messages/:messageId/history` | Revisions |
| POST | `/api/tasks/:taskId/conversation/upload` | `multipart/form-data` field `file` → staging token |
| GET | `/api/tasks/:taskId/conversation/attachments/:attachmentId` | Download; `?inline=1` for previewable types |
| DELETE | `/api/tasks/:taskId/conversation/attachments/:attachmentId` | Remove file |

Cursors are keyset on `(createdAt, id)`, base64url of `ISO|uuid`. Default list returns the **latest** page in chronological (ascending) order. Use `before` to load older messages.

### Message DTO

```json
{
  "id": "uuid",
  "taskId": "uuid",
  "author": { "id": "uuid", "displayName": "Ada", "avatarUrl": null },
  "body": "<p>sanitized HTML rich text</p>",
  "bodyPlain": "plain excerpt",
  "createdAt": "2026-08-15T10:00:00.000Z",
  "updatedAt": null,
  "edited": false,
  "attachments": [
    {
      "id": "uuid",
      "fileName": "spec.pdf",
      "contentType": "application/pdf",
      "sizeBytes": 12000,
      "downloadUrl": "/api/tasks/{taskId}/conversation/attachments/{id}"
    }
  ]
}
```

`body` is server-sanitized HTML (same pipeline as task descriptions). Mobile should render HTML with the same allowlist or display `bodyPlain`. Prefix `downloadUrl` with the API origin.

Limits: rich-text plain max 8000 / HTML max 50000; attachment MIME and size follow `src/lib/storage/policy`.

Errors: `{ "ok": false, "error": "..." }` with 401 / 403 / 404 / 400 as elsewhere.

### Mobile vs web-only

Mobile must implement list/create/edit/delete/download. Sticky composer, bubbles, and `?tab=conversation` deep links are web UX. Mobile deep link: `taskId` + `messageId`.

## Related Documentation

- [Architecture](/technical/architecture) - System overview
- [Database](/technical/database) - Schema and queries
- [Security](/technical/security) - Authentication details

