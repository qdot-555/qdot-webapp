import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServer } from "@/lib/supabase/server";
import { clearAuthSessionCookie } from "@/lib/auth/cookies";
import { clearWorkspaceCookie } from "@/lib/workspace-middleware";

/**
 * Unified logout endpoint used by the header "Log out" button.
 *
 * The app supports two authentication providers (Supabase OAuth/password and
 * MSG91 OTP with a first-party signed session cookie). `getServerUser()`
 * checks the first-party cookie BEFORE Supabase, so we must clear BOTH on
 * logout — otherwise a leftover MSG91 cookie shadows any subsequent OAuth or
 * password login and the user sees the stale OTP identity.
 */
export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServer();
  await supabase.auth.signOut();

  await clearAuthSessionCookie();
  await clearWorkspaceCookie();

  const origin = request.nextUrl.origin;
  // 303 See Other: after POST logout the client must follow up with GET /login.
  // Default 307 preserves POST, but /login is a static page on Vercel (GET only).
  return NextResponse.redirect(new URL("/login", origin), 303);
}

