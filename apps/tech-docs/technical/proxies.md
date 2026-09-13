# Proxies & Integrations Architecture

This document details all proxy layers, network interceptors, and third-party gateway endpoints operating within TaskPilot.

---

## 1. Next.js 16 Request Proxy (`src/proxy.ts`)

In Next.js 16, edge middleware conventions evolved into the **App Proxy** (`src/proxy.ts`). The TaskPilot proxy executes on every incoming HTTP request before routing to server components or API handlers.

### Architectural Role

The proxy performs two critical operations without blocking standard application traffic:
1. **Supabase SSR Session Synchronization**: Uses `createServerClient` from `@supabase/ssr` to read request cookies (`getAll`), validate access tokens, refresh expired sessions, and write updated tokens directly to the downstream response headers (`setAll`).
2. **MFA Assurance Level Enforcement**: Checks the Authenticator Assurance Level (`aal`). If a user has enrolled and verified a TOTP factor and the current session is only `aal1`, the proxy intercepts the request:
   - For browser page navigations: Redirects user to `/login/mfa?redirect=...`.
   - For API requests (`/api/*`): Immediately terminates the request with `401 Unauthorized` and JSON body `{ ok: false, error: "MFA required" }`.

### What the Proxy Does NOT Do (Design Rationale)

> [!NOTE]
> The proxy is **intentionally non-blocking** for basic route authorization. Route protection is NOT enforced through a fragile static list of public routes at the proxy level.
> 
> Instead, route-level authorization is decentralized to Server Components and API route handlers via `getServerUser()` and `getUserContext()`. This ensures granular Role-Based Access Control (RBAC), multi-tenant workspace isolation, and avoids redirect loops or SSR hydration mismatches.

### Source Code Implementation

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

  // Refresh auth session
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Enforce MFA challenge if factor enrolled
  if (user) {
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    const needsMfa = sessionNeedsMfaChallengeFromLevels(
      aal?.currentLevel,
      aal?.nextLevel
    );
    const pathname = request.nextUrl.pathname;

    if (needsMfa && !isMfaChallengeExemptPath(pathname)) {
      const withCookies = (response: NextResponse) => {
        supabaseResponse.cookies.getAll().forEach((cookie) => {
          response.cookies.set(cookie.name, cookie.value);
        });
        return response;
      };

      if (pathname.startsWith("/api/")) {
        return withCookies(
          NextResponse.json(
            { ok: false, error: "MFA required" },
            { status: 401 }
          )
        );
      }

      const intended = `${pathname}${request.nextUrl.search}`;
      const redirectUrl = new URL(mfaChallengePath(intended), request.url);
      return withCookies(NextResponse.redirect(redirectUrl));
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

---

## 2. Upstream & Third-Party Integration Proxies

TaskPilot encapsulates third-party external integrations behind secure server-side proxy routes to safeguard API keys, sanitize inputs, enforce rate limits, and provide offline fallbacks:

### A. Google Gemini AI Proxy (`/api/help/ask`)
- **Upstream Target**: Google Generative AI API (`gemini-2.5-flash`).
- **Function**: Receives user questions from the dashboard search bar, attaches relevant documentation extracts from `src/lib/help/registry.ts`, and forwards to Gemini.
- **Resilience**: If the Gemini API key is missing or rates out, it automatically falls back to an internal BM25-like keyword search, guaranteeing the user never sees an uncaught error.

### B. Indian Postal PIN Code Proxy (`/api/pincode/[pincode]`)
- **Upstream Target**: Indian Postal Service Directory (`https://api.postalpincode.in/pincode/`).
- **Function**: Automatically populates City, District, and State on customer and organization address forms upon entering a 6-digit PIN code.
- **Caching**: Results are cached in memory to reduce upstream latency and avoid rate limits.

### C. Setu KYC & Tax Verification Proxies
- **Upstream Targets**: Setu PAN & GSTIN Verification Gateway APIs.
- **Endpoints**:
  - `/api/company-profile/pan-verification/start`
  - `/api/company-profile/identity-verification/start`
- **Function**: Verifies business tax credentials against the official Indian income tax and GST registries, returning legal entity name and registration active status.

### D. Google Drive BYOS Proxy (`/api/integrations/storage/google/*`)
- **Upstream Target**: Google Drive REST API v3.
- **Function**: Manages OAuth 2.0 token refreshes and orchestrates folder creation and file link resolution using restricted `drive.file` permissions.

---

## 3. Scheduled Vercel Cron Proxies

Vercel's global edge network acts as a scheduled HTTP proxy calling TaskPilot's background API routes based on `vercel.json`:

```json
{
  "crons": [
    {
      "path": "/api/cron/recurring-tasks",
      "schedule": "0 0 * * *"
    },
    {
      "path": "/api/cron/storage-maintenance",
      "schedule": "0 */6 * * *"
    },
    {
      "path": "/api/cron/file-explorer-sync",
      "schedule": "*/5 * * * *"
    }
  ]
}
```

### Security Validation
All cron calls verify authorization through `isCronAuthorized()` (`src/lib/cron-auth.ts`), validating that incoming requests bear the `CRON_SECRET` bearer token.
