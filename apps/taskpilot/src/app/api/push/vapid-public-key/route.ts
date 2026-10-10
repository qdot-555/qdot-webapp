import { NextResponse } from "next/server";

export const runtime = "nodejs";

/**
 * GET /api/push/vapid-public-key
 * Public VAPID key for PushManager.subscribe (safe to expose).
 */
export async function GET() {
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
