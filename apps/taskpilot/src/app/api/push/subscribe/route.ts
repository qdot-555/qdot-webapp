import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { db } from "@/data/store";
import { pushSubscriptions } from "@/db/schema";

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
 * POST /api/push/subscribe
 * Upsert the browser push subscription for the current user.
 */
export async function POST(req: NextRequest) {
  const user = await getServerUser();
  if (!user?.id) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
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

  const { endpoint, keys } = parsed.data;
  const userAgent = req.headers.get("user-agent")?.slice(0, 512) ?? null;
  const now = new Date();

  try {
    await db
      .insert(pushSubscriptions)
      .values({
        userId: user.id,
        endpoint,
        p256dh: keys.p256dh,
        auth: keys.auth,
        userAgent,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: pushSubscriptions.endpoint,
        set: {
          userId: user.id,
          p256dh: keys.p256dh,
          auth: keys.auth,
          userAgent,
          updatedAt: now,
        },
      });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[Push] subscribe failed:", err);
    return NextResponse.json(
      { ok: false, error: "Failed to save subscription" },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/push/subscribe
 * Remove one endpoint (owned by session) or all subscriptions for the user.
 */
export async function DELETE(req: NextRequest) {
  const user = await getServerUser();
  if (!user?.id) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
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

  try {
    if ("all" in parsed.data && parsed.data.all) {
      await db
        .delete(pushSubscriptions)
        .where(eq(pushSubscriptions.userId, user.id));
    } else if ("endpoint" in parsed.data && parsed.data.endpoint) {
      await db
        .delete(pushSubscriptions)
        .where(
          and(
            eq(pushSubscriptions.userId, user.id),
            eq(pushSubscriptions.endpoint, parsed.data.endpoint)
          )
        );
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[Push] unsubscribe failed:", err);
    return NextResponse.json(
      { ok: false, error: "Failed to remove subscription" },
      { status: 500 }
    );
  }
}
