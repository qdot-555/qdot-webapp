import { NextRequest, NextResponse } from "next/server";
import { assertServiceAuth } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  if (!assertServiceAuth(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const publicKey =
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || process.env.VAPID_PUBLIC_KEY;
  if (!publicKey) {
    return NextResponse.json(
      { ok: false, error: "Web Push is not configured" },
      { status: 503 }
    );
  }
  return NextResponse.json({ ok: true, publicKey });
}
