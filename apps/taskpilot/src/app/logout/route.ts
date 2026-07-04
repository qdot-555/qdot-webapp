import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServer } from "@/lib/supabase/server";
import { clearWorkspaceCookie } from "@/lib/workspace-middleware";

/** Unified logout endpoint used by the header "Log out" button. */
export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServer();
  await supabase.auth.signOut();
  await clearWorkspaceCookie();

  const origin = request.nextUrl.origin;
  return NextResponse.redirect(new URL("/login", origin), 303);
}
