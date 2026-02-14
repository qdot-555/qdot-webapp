import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServer } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServer();
  await supabase.auth.signOut();

  // Use the request origin to ensure we redirect to the correct domain
  const origin = request.nextUrl.origin;
  return NextResponse.redirect(new URL("/login", origin));
}

