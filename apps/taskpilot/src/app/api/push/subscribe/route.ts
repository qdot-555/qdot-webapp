import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser } from "@/lib/auth";
import { getNotificationClient } from "@/lib/notifications/client";
import { isAllowedPushEndpoint } from "@/lib/push/endpoint";

export const runtime = "nodejs";

const SubscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

const UnsubscribeSchema = z.union([
  z.object({ endpoint: z.string().url(), all: z.undefined().optional() }),
  z.object({ all: z.literal(true), endpoint: z.undefined().optional() }),
]);

/**
 * POST /api/push/subscribe — session auth, proxies to notification service.
 */
export async function POST(req: NextRequest) {
  const user = await getServerUser();
  if (!user?.id) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const client = getNotificationClient();
  if (!client) {
    return NextResponse.json(
      { ok: false, error: "Notification service not configured" },
      { status: 503 }
    );
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = SubscribeSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Invalid subscription" }, { status: 400 });
  }

  if (!isAllowedPushEndpoint(parsed.data.endpoint)) {
    return NextResponse.json(
      { ok: false, error: "Push endpoint not allowed" },
      { status: 400 }
    );
  }

  const ok = await client.upsertSubscription({
    userId: user.id,
    endpoint: parsed.data.endpoint,
    p256dh: parsed.data.keys.p256dh,
    auth: parsed.data.keys.auth,
    userAgent: req.headers.get("user-agent")?.slice(0, 512) ?? null,
  });

  if (!ok) {
    return NextResponse.json(
      { ok: false, error: "Failed to save subscription" },
      { status: 502 }
    );
  }
  return NextResponse.json({ ok: true });
}

/**
 * DELETE /api/push/subscribe — session auth, proxies to notification service.
 */
export async function DELETE(req: NextRequest) {
  const user = await getServerUser();
  if (!user?.id) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const client = getNotificationClient();
  if (!client) {
    return NextResponse.json(
      { ok: false, error: "Notification service not configured" },
      { status: 503 }
    );
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = UnsubscribeSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
  }

  const ok = await client.deleteSubscription({
    userId: user.id,
    endpoint:
      "endpoint" in parsed.data ? parsed.data.endpoint : undefined,
    all: "all" in parsed.data ? parsed.data.all : undefined,
  });

  if (!ok) {
    return NextResponse.json(
      { ok: false, error: "Failed to remove subscription" },
      { status: 502 }
    );
  }
  return NextResponse.json({ ok: true });
}
