# Security & Permissions

TaskPilot implements comprehensive security through authentication, authorization, role-based access control (RBAC), and database-level isolation. This document covers all security aspects of the application.

## Security Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           SECURITY LAYERS                                    │
└─────────────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────────────┐
│  Layer 1: Authentication (Supabase Auth)                                    │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │  • Email/Password authentication                                     │   │
│  │  • OAuth providers (Google, Microsoft)                              │   │
│  │  • JWT tokens in HTTP-only cookies                                  │   │
│  │  • Automatic session refresh                                        │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│  Layer 2: Authorization (Application Layer)                                 │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │  • Route protection via middleware                                  │   │
│  │  • API authentication checks                                        │   │
│  │  • Role-based permission checks                                     │   │
│  │  • Workspace context validation                                     │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│  Layer 3: Data Isolation (Row-Level Security)                               │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │  • Workspace-scoped RLS policies                                    │   │
│  │  • Role-based RLS policies                                          │   │
│  │  • Database-enforced isolation                                      │   │
│  │  • Defense in depth                                                 │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Authentication

### Authentication Methods

| Method | Description | Status |
|--------|-------------|--------|
| **Email/Password** | Traditional credentials | ✅ Enabled |
| **Google OAuth** | Sign in with Google | ✅ Enabled |
| **Microsoft OAuth** | Sign in with Microsoft | ✅ Enabled |
| **Magic Links** | Passwordless email | 🔮 Planned |

### Session Management

Sessions are managed by Supabase Auth with secure cookies:

```typescript
// Cookie configuration
{
  name: 'sb-access-token',
  options: {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 7  // 7 days
  }
}
```

### Authentication Flow

```
                            ┌──────────────┐
                            │  User Login  │
                            └──────┬───────┘
                                   │
                   ┌───────────────┼───────────────┐
                   │               │               │
                   ▼               ▼               ▼
            ┌────────────┐ ┌────────────┐ ┌────────────┐
            │  Email/    │ │  Google    │ │ Microsoft  │
            │  Password  │ │  OAuth     │ │   OAuth    │
            └─────┬──────┘ └─────┬──────┘ └─────┬──────┘
                  │              │              │
                  └──────────────┼──────────────┘
                                 │
                                 ▼
                         ┌──────────────┐
                         │  Supabase    │
                         │  Validates   │
                         └──────┬───────┘
                                │
                                ▼
                         ┌──────────────┐
                         │ Session JWT  │
                         │ Created      │
                         └──────┬───────┘
                                │
                   ┌────────────┼────────────┐
                   │            │            │
                   ▼            ▼            ▼
            ┌────────────┐ ┌────────────┐
            │ New User   │ │ Existing   │
            │ → Profile  │ │ User       │
            │ → Workspace│ │ → Dashboard│
            └────────────┘ └────────────┘
```

### Auth Utilities

```typescript
// src/lib/auth.ts

// Get current authenticated user
export async function getServerUser(): Promise<User | null> {
  const supabase = await createSupabaseServer();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return null;
  return user;
}

// Get user with workspace context
export async function getUserContext(): Promise<UserContext | null> {
  const user = await getServerUser();
  if (!user) return null;
  
  // Get profile with active workspace
  const profile = await db.query.profiles.findFirst({
    where: eq(profiles.userId, user.id),
    with: { activeWorkspace: true }
  });
  
  return {
    user,
    profile,
    activeWorkspace: profile?.activeWorkspace,
    isAuthenticated: true
  };
}

// Check if user has access to workspace
export async function hasWorkspaceAccess(
  userId: string,
  workspaceId: string
): Promise<boolean> {
  // Personal workspace check
  const personal = await db.query.workspaces.findFirst({
    where: and(
      eq(workspaces.id, workspaceId),
      eq(workspaces.type, 'personal'),
      eq(workspaces.ownerUserId, userId)
    )
  });
  if (personal) return true;
  
  // Organization workspace check via membership
  const membership = await db.query.memberships.findFirst({
    where: and(
      eq(memberships.workspaceId, workspaceId),
      eq(memberships.userId, userId),
      eq(memberships.status, 'active')
    )
  });
  return !!membership;
}
```

## Role-Based Access Control (RBAC)

### Membership Roles

| Role | Description | Typical User |
|------|-------------|--------------|
| **Owner** | Full control, created the organization | Founder/CEO |
| **Admin** | Manage members and settings | Department Head |
| **Member** | Full task operations | Team Member |
| **Viewer** | Read-only access | Stakeholder |

### Permission Matrix

| Permission | Owner | Admin | Member | Viewer |
|------------|:-----:|:-----:|:------:|:------:|
| **Organization** |
| View organization | ✅ | ✅ | ✅ | ✅ |
| Edit org settings | ✅ | ✅ | ❌ | ❌ |
| Delete organization | ✅ | ❌ | ❌ | ❌ |
| **Members** |
| View members | ✅ | ✅ | ✅ | ✅ |
| Invite members | ✅ | ✅ | ❌ | ❌ |
| Remove members | ✅ | ✅ | ❌ | ❌ |
| Change roles | ✅ | ✅* | ❌ | ❌ |
| **Boards & Tasks** |
| View boards | ✅ | ✅ | ✅ | ✅ |
| Create boards | ✅ | ✅ | ✅ | ❌ |
| Edit boards | ✅ | ✅ | ✅ | ❌ |
| Delete boards | ✅ | ✅ | ❌ | ❌ |
| Create tasks | ✅ | ✅ | ✅ | ❌ |
| Edit tasks | ✅ | ✅ | ✅ | ❌ |
| Delete tasks | ✅ | ✅ | ✅ | ❌ |
| **Branches** |
| View branches | ✅ | ✅ | ✅ | ✅ |
| Create branches | ✅ | ✅ | ❌ | ❌ |
| Edit branches | ✅ | ✅ | ❌ | ❌ |
| Delete branches | ✅ | ✅ | ❌ | ❌ |

*Admins can only promote to Admin or below, not Owner

### Branch Roles

Within branches, additional roles provide granular control:

| Role | Description | Permissions |
|------|-------------|-------------|
| **Branch Admin** | Manages branch | Add/remove members, edit branch |
| **Branch Member** | Regular member | View branch, participate |

### Permission Check Implementation

```typescript
// Check if user can perform action
export function canPerformAction(
  role: MembershipRole,
  action: Permission
): boolean {
  const permissions: Record<MembershipRole, Permission[]> = {
    owner: ['*'],  // All permissions
    admin: [
      'org:view', 'org:edit',
      'members:view', 'members:invite', 'members:remove', 'members:role',
      'boards:*', 'tasks:*', 'branches:*'
    ],
    member: [
      'org:view',
      'members:view',
      'boards:view', 'boards:create', 'boards:edit',
      'tasks:*'
    ],
    viewer: [
      'org:view', 'members:view', 'boards:view', 'tasks:view'
    ]
  };

  const rolePerms = permissions[role];
  return rolePerms.includes('*') || rolePerms.includes(action);
}
```

## Row-Level Security (RLS)

RLS provides database-level security, ensuring data isolation even if application code has bugs.

### RLS Policy Structure

```sql
-- Enable RLS on all tables
ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE boards ENABLE ROW LEVEL SECURITY;
-- ... all tables

-- Force RLS for table owners too
ALTER TABLE workspaces FORCE ROW LEVEL SECURITY;
```

### Workspace Access Policies

```sql
-- Helper function: Check workspace access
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

-- Workspaces: Users see only accessible workspaces
CREATE POLICY workspaces_select ON workspaces
  FOR SELECT
  USING (has_workspace_access(id));

-- Workspaces: Only owner can update personal workspace
CREATE POLICY workspaces_update_personal ON workspaces
  FOR UPDATE
  USING (type = 'personal' AND owner_user_id = auth.uid())
  WITH CHECK (type = 'personal' AND owner_user_id = auth.uid());

-- Workspaces: Admins can update org workspace
CREATE POLICY workspaces_update_org ON workspaces
  FOR UPDATE
  USING (
    type = 'organization' AND
    EXISTS (
      SELECT 1 FROM memberships m
      WHERE m.org_id = workspaces.org_id
        AND m.user_id = auth.uid()
        AND m.role IN ('owner', 'admin')
        AND m.status = 'active'
    )
  );
```

### Task Policies

```sql
-- Tasks: View if workspace access
CREATE POLICY tasks_select ON tasks
  FOR SELECT
  USING (has_workspace_access(workspace_id));

-- Tasks: Create if write access
CREATE POLICY tasks_insert ON tasks
  FOR INSERT
  WITH CHECK (can_write_workspace(workspace_id));

-- Tasks: Update if write access
CREATE POLICY tasks_update ON tasks
  FOR UPDATE
  USING (can_write_workspace(workspace_id))
  WITH CHECK (can_write_workspace(workspace_id));

-- Tasks: Delete if write access
CREATE POLICY tasks_delete ON tasks
  FOR DELETE
  USING (can_write_workspace(workspace_id));
```

### Organization Policies

```sql
-- Organizations: View if member
CREATE POLICY org_select ON organizations
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM memberships m
      WHERE m.org_id = organizations.id
        AND m.user_id = auth.uid()
        AND m.status = 'active'
    )
  );

-- Organizations: Update if admin
CREATE POLICY org_update ON organizations
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM memberships m
      WHERE m.org_id = organizations.id
        AND m.user_id = auth.uid()
        AND m.role IN ('owner', 'admin')
        AND m.status = 'active'
    )
  );

-- Organizations: Delete only by owner
CREATE POLICY org_delete ON organizations
  FOR DELETE
  USING (owner_user_id = auth.uid());
```

## Proxy Protection

TaskPilot uses the Next.js 16 App Proxy (`src/proxy.ts`) for seamless session refresh and MFA challenge interception.

### Route Interception & Session Refresh

```typescript
// src/proxy.ts
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  isMfaChallengeExemptPath,
  mfaChallengePath,
  sessionNeedsMfaChallengeFromLevels,
} from "@/lib/auth/mfa";

export async function proxy(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Enforce TOTP MFA challenge if enrolled
  if (user) {
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    const needsMfa = sessionNeedsMfaChallengeFromLevels(
      aal?.currentLevel,
      aal?.nextLevel
    );
    const pathname = request.nextUrl.pathname;

    if (needsMfa && !isMfaChallengeExemptPath(pathname)) {
      if (pathname.startsWith("/api/")) {
        return NextResponse.json({ ok: false, error: "MFA required" }, { status: 401 });
      }
      const intended = `${pathname}${request.nextUrl.search}`;
      const redirectUrl = new URL(mfaChallengePath(intended), request.url);
      return NextResponse.redirect(redirectUrl);
    }
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
```

> For detailed information on third-party proxies and integrations, see [Proxies & Integrations Architecture](/technical/proxies).

### API Route Protection

```typescript
// Standard pattern for protected API routes
export async function GET(req: NextRequest) {
  // 1. Verify authentication
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 }
    );
  }

  // 2. Get workspace context
  const ctx = await getUserContext();
  if (!ctx?.activeWorkspace) {
    return NextResponse.json(
      { ok: false, error: "No active workspace" },
      { status: 400 }
    );
  }

  // 3. Check role-based permissions
  const role = ctx.activeWorkspace.role;
  if (!canPerformAction(role, 'tasks:create')) {
    return NextResponse.json(
      { ok: false, error: "Insufficient permissions" },
      { status: 403 }
    );
  }

  // 4. Proceed with workspace-scoped query
  const tasks = await db.query.tasks.findMany({
    where: eq(tasks.workspaceId, ctx.activeWorkspace.id)
  });

  return NextResponse.json({ ok: true, tasks });
}
```

## Rate Limiting

Rate limiting protects against abuse and DoS attacks.

### Configuration

```typescript
// src/lib/ratelimit.ts
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

export const ratelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.slidingWindow(100, "1 m"),  // 100 requests per minute
  analytics: true,
});

// Stricter limit for auth endpoints
export const authRatelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.slidingWindow(10, "1 m"),  // 10 requests per minute
});

// Invitation-specific limit
export const inviteRatelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.slidingWindow(10, "1 h"),  // 10 invites per hour
});
```

### Usage in API Routes

```typescript
export async function POST(req: NextRequest) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  // Apply rate limit
  const { success, limit, remaining, reset } = await ratelimit.limit(
    `api_${user.id}`
  );

  if (!success) {
    return NextResponse.json(
      { ok: false, error: "Rate limit exceeded. Try again later." },
      {
        status: 429,
        headers: {
          "X-RateLimit-Limit": limit.toString(),
          "X-RateLimit-Remaining": remaining.toString(),
          "X-RateLimit-Reset": reset.toString(),
        },
      }
    );
  }

  // Continue with request...
}
```

## Input Validation

All user input is validated using Zod schemas.

### Validation Patterns

```typescript
import { z } from "zod";

// Task creation schema
const CreateTaskSchema = z.object({
  title: z.string()
    .min(1, "Title is required")
    .max(200, "Title too long"),
  description: z.string()
    .max(4000, "Description too long")
    .optional()
    .nullable(),
  priority: z.enum(["low", "medium", "high", "urgent"])
    .optional()
    .default("medium"),
  columnId: z.string().uuid("Invalid column ID"),
  boardId: z.string().uuid("Invalid board ID"),
  dueDate: z.string().datetime().optional().nullable(),
});

// Organization codes are generated, never accepted from clients (src/lib/organization-code.ts):
// country (ISO alpha-2) + 12 random digits + Luhn check digit. Searches validate the check digit
// (isValidOrganizationCode) and match the whole code only, so codes cannot be enumerated by prefix.
const CountrySchema = z.string()
  .transform((v) => v.trim().toUpperCase())
  .refine(isIsoCountryCode, "Choose a valid country");

// Email validation
const EmailSchema = z.string()
  .email("Invalid email address")
  .max(255, "Email too long");
```

## Security Headers

Security headers are configured in `next.config.ts`:

```typescript
const securityHeaders = [
  {
    key: "X-DNS-Prefetch-Control",
    value: "on",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  {
    key: "X-Frame-Options",
    value: "SAMEORIGIN",
  },
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  {
    key: "Referrer-Policy",
    value: "origin-when-cross-origin",
  },
];
```

## Security Best Practices

### Do's

✅ Always use `getServerUser()` for authentication checks
✅ Always use `getUserContext()` for workspace-scoped operations
✅ Always validate input with Zod schemas
✅ Always use parameterized queries (Drizzle handles this)
✅ Always check role permissions before sensitive operations
✅ Always use HTTPS in production
✅ Always log security-relevant events

### Don'ts

❌ Never trust client-side data without validation
❌ Never expose internal error details to users
❌ Never store sensitive data in localStorage
❌ Never bypass RLS with service role key in client code
❌ Never hardcode secrets in source code
❌ Never disable RLS in production

## Audit Logging

Security events are logged for audit purposes:

```typescript
// Log security events
async function logSecurityEvent(event: {
  type: 'login' | 'logout' | 'permission_denied' | 'data_access';
  userId: string;
  details: Record<string, unknown>;
}) {
  await db.insert(auditLog).values({
    eventType: event.type,
    userId: event.userId,
    details: event.details,
    ipAddress: getClientIP(),
    userAgent: getUserAgent(),
    timestamp: new Date(),
  });
}
```

## Related Documentation

- [Architecture](/technical/architecture) - System overview
- [Database](/technical/database) - RLS policy details
- [API Reference](/technical/api) - Endpoint security

