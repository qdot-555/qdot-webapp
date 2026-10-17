import { NextResponse } from "next/server";
import { getNotificationClient } from "@/lib/notifications/client";

export const runtime = "nodejs";

/**
 * GET /api/push/vapid-public-key — proxies to notification service.
 */
export async function GET() {
  const client = getNotificationClient();
  if (!client) {
    // Fallback: allow local public key if service not wired yet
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

  const publicKey = await client.getVapidPublicKey();
  if (!publicKey) {
    return NextResponse.json(
      { ok: false, error: "Web Push is not configured" },
      { status: 503 }
    );
  }
  return NextResponse.json({ ok: true, publicKey });
}
