import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  isMfaChallengeExemptPath,
  mfaChallengePath,
  sessionNeedsMfaChallengeFromLevels,
} from "@/lib/auth/mfa";

/**
 * App middleware — refreshes the Supabase SSR session on each request.
 *
 * Non-blocking except optional MFA: if a verified factor exists and the
 * session is still aal1, send the user to the TOTP challenge (APIs get 401).
 * Other route-level access checks remain in pages/API handlers via getServerUser().
 */
export async function middleware(request: NextRequest) {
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

  const {
    data: { user },
  } = await supabase.auth.getUser();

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
