import { NextResponse } from "next/server";
import { clearAuthSessionCookie } from "@/lib/auth/cookies";
import { clearWorkspaceCookie } from "@/lib/workspace-middleware";

/**
 * POST /api/auth/logout
 *
 * Invalidates the first-party auth session by clearing the session cookie
 * and the workspace context cookie. Safe to call when no session exists -
 * the call is idempotent.
 *
 * Note: this does NOT touch Supabase session cookies. OAuth/email-password
 * users still rely on `supabase.auth.signOut()` from the client.
 */
export async function POST() {
  try {
    await clearAuthSessionCookie();
    await clearWorkspaceCookie();
  } catch (err) {
    console.error("[api/auth/logout] failed to clear cookies", err);
    return NextResponse.json(
      { ok: false, error: "Failed to clear session" },
      { status: 500 }
    );
  }
  return NextResponse.json({ ok: true });
}
