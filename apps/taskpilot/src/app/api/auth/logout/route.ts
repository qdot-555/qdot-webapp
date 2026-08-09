import { NextResponse } from "next/server";
import { createSupabaseServer } from "@/lib/supabase/server";
import { clearWorkspaceCookie } from "@/lib/workspace-middleware";

/**
 * POST /api/auth/logout
 *
 * Signs out the Supabase session and clears the workspace context cookie.
 */
export async function POST() {
  try {
    const supabase = await createSupabaseServer();
    await supabase.auth.signOut();
    await clearWorkspaceCookie();
  } catch (err) {
    console.error("[api/auth/logout] failed to clear session", err);
    return NextResponse.json(
      { ok: false, error: "Failed to clear session" },
      { status: 500 }
    );
  }
  return NextResponse.json({ ok: true });
}
