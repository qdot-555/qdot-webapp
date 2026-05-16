import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isMsg91AuthEnabled } from "@/lib/auth/feature-flags";
import {
  AUTH_SESSION_COOKIE_NAME,
  deleteAuthSessionCookieOnResponse,
} from "@/lib/auth/cookies";
import { verifySession } from "@/lib/auth/session";

/**
 * App middleware.
 *
 * Two modes, switched by the `AUTH_PROVIDER` env var:
 *
 *  - `msg91_custom`: validates the first-party signed session cookie issued by
 *    `/api/auth/msg91/verify`. We do NOT refresh a Supabase session, since the
 *    MSG91 flow does not produce one.
 *
 *  - default (`supabase`): keeps the legacy behavior of calling
 *    `supabase.auth.getUser()` to refresh the SSR session.
 *
 * In either mode the middleware is non-blocking - it never short-circuits
 * navigation. Route-level access checks remain the responsibility of pages
 * and API handlers via `getServerUser()` / `getUserContext()`.
 */
export async function middleware(request: NextRequest) {
  if (isMsg91AuthEnabled()) {
    const sessionCookie = request.cookies.get(AUTH_SESSION_COOKIE_NAME)?.value;
    const response = NextResponse.next({ request });
    if (sessionCookie) {
      const payload = await verifySession(sessionCookie);
      if (!payload) {
        // Stale or tampered token: clear it (with the same path used at set
        // time) so subsequent requests look unauthenticated.
        deleteAuthSessionCookieOnResponse(response);
      }
    }
    return response;
  }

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

  // IMPORTANT: Avoid writing any logic between createServerClient and
  // supabase.auth.getUser(). A simple mistake could make it very hard to debug
  // issues with users being randomly logged out.

  // Refresh session if expired - required for Server Components
  await supabase.auth.getUser();

  return supabaseResponse;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public files (images, etc.)
     * Feel free to modify this pattern to include more paths.
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
