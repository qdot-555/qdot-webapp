# Authentication

TaskPilot uses Supabase Auth for secure, flexible authentication supporting multiple methods including email/password and OAuth providers.

## Overview

The authentication system provides:
- **Email/Password** authentication
- **OAuth** with Google and Microsoft
- **Session management** via secure HTTP-only cookies
- **Role-based access control** within workspaces

## Authentication Methods

### Email/Password

Users can sign up and log in with their email address and password:

1. Navigate to `/login`
2. Enter email address
3. Enter password (or create account on signup)
4. Submit to authenticate

### OAuth Providers

TaskPilot supports OAuth authentication with:

| Provider | Status | Description |
|----------|--------|-------------|
| **Google** | ✅ Supported | Sign in with Google account |
| **Microsoft (Azure AD)** | ✅ Supported | Sign in with Microsoft account |

OAuth flow:
1. Click "Continue with Google/Microsoft"
2. Redirected to provider's consent screen
3. Authorize TaskPilot
4. Redirected back with session established

## User Flows

### Login Flow

```
┌──────────┐    ┌──────────┐    ┌───────────┐    ┌───────────┐
│  Login   │───▶│ Supabase │───▶│  Profile  │───▶│ Dashboard │
│   Page   │    │   Auth   │    │   Check   │    │           │
└──────────┘    └──────────┘    └───────────┘    └───────────┘
                                      │
                                      ▼ (if no profile)
                               ┌───────────┐
                               │Onboarding │
                               └───────────┘
```

### OAuth Callback Flow

After OAuth authentication:
1. **Existing user** (has profile) → Redirect to `/dashboard`
2. **New user** (no profile) → Redirect to `/onboarding`

## Session Management

Sessions are managed by Supabase Auth with secure cookies:

```typescript
// Server-side session check
import { getServerUser } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 }
    );
  }
  // User is authenticated
}
```

### Session Properties

| Property | Value |
|----------|-------|
| Storage | HTTP-only cookies |
| Expiry | Configured in Supabase |
| Refresh | Automatic token refresh |
| Security | Secure + SameSite=Lax |

## Protected Routes

Routes requiring authentication use Next.js middleware and server-side checks:

```typescript
// Server component protection
import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth";

export default async function DashboardPage() {
  const user = await getServerUser();
  if (!user) redirect("/login");
  
  return <Dashboard />;
}
```

### Protected Areas

| Route Pattern | Protection Level |
|---------------|-----------------|
| `/dashboard/*` | Authenticated |
| `/board/*` | Authenticated |
| `/settings/*` | Authenticated |
| `/api/*` | Authenticated (most) |
| `/login` | Public |
| `/` | Public |

## Role-Based Access Control

Within organization workspaces, users have specific roles:

| Role | Description | Capabilities |
|------|-------------|--------------|
| **Owner** | Organization creator | Full access, manage members, delete org |
| **Admin** | Elevated privileges | Manage members, all board operations |
| **Member** | Standard access | Create/edit tasks, view all boards |
| **Viewer** | Read-only access | View boards and tasks only |

## Technical Implementation

### Auth Utilities

```typescript
// src/lib/auth.ts

// Get current user (server-side)
export async function getServerUser(): Promise<User | null>;

// Get user context with workspace
export async function getUserContext(): Promise<UserContext | null>;

// Check workspace access
export async function hasWorkspaceAccess(
  userId: string,
  workspaceId: string
): Promise<boolean>;
```

### Supabase Clients

```typescript
// Browser client
import { createSupabaseBrowser } from "@/lib/supabase/client";
const supabase = createSupabaseBrowser();

// Server client  
import { createSupabaseServer } from "@/lib/supabase/server";
const supabase = await createSupabaseServer();
```

## Configuration

### Environment Variables

```env
# Supabase Configuration
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
```

### OAuth Setup (Supabase Dashboard)

1. Go to Supabase Dashboard → Authentication → Providers
2. Enable Google/Microsoft providers
3. Configure OAuth credentials from provider console
4. Set callback URL: `https://your-app.com/auth/callback`

## API Endpoints

### Check Email

Verify if an email is associated with an existing account:

```http
POST /api/auth/check-email
Content-Type: application/json

{
  "email": "user@example.com"
}
```

**Response:**
```json
{
  "ok": true,
  "exists": true,
  "hasPassword": true
}
```

## Error Handling

| Error | Status | Description |
|-------|--------|-------------|
| `Unauthorized` | 401 | No valid session |
| `Forbidden` | 403 | Insufficient permissions |
| `Invalid credentials` | 401 | Wrong email/password |

## Security Best Practices

1. **Always use `getServerUser()`** for authentication checks
2. **Validate workspace access** before serving workspace data
3. **Use HTTPS** in production
4. **Never expose** service role key to client

## Related Documentation

- [Workspaces](/features/workspaces) - Workspace-based access control
- [API Reference](/api/authentication) - Auth API details
- [Technical Overview](https://github.com/your-org/task-management/blob/main/apps/taskpilot/docs/TECHNICAL_OVERVIEW.md) - Architecture details

