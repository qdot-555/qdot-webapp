import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { assertServiceAuth } from "@/lib/auth";
import { db } from "@/db/store";
import { pushSubscriptions } from "@/db/schema";
import { isAllowedPushEndpoint } from "@/lib/push-endpoint";

export const runtime = "nodejs";

const UpsertSchema = z.object({
  userId: z.string().uuid(),
  endpoint: z.string().url(),
  p256dh: z.string().min(1),
  auth: z.string().min(1),
  userAgent: z.string().max(512).nullable().optional(),
});

const DeleteSchema = z.object({
  userId: z.string().uuid(),
  endpoint: z.string().url().optional(),
  all: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  if (!assertServiceAuth(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = UpsertSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Invalid subscription" }, { status: 400 });
  }

  if (!isAllowedPushEndpoint(parsed.data.endpoint)) {
    return NextResponse.json(
      { ok: false, error: "Push endpoint not allowed" },
      { status: 400 }
    );
  }

  const { userId, endpoint, p256dh, auth, userAgent } = parsed.data;
  const now = new Date();

  try {
    await db
      .insert(pushSubscriptions)
      .values({
        userId,
        endpoint,
        p256dh,
        auth,
        userAgent: userAgent ?? null,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: pushSubscriptions.endpoint,
        set: {
          userId,
          p256dh,
          auth,
          userAgent: userAgent ?? null,
          updatedAt: now,
        },
      });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[notify] subscribe failed:", err);
    return NextResponse.json({ ok: false, error: "Failed" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  if (!assertServiceAuth(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = DeleteSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
  }

  const { userId, endpoint, all } = parsed.data;
  if (!all && !endpoint) {
    return NextResponse.json(
      { ok: false, error: "endpoint or all required" },
      { status: 400 }
    );
  }

  try {
    if (all) {
      await db
        .delete(pushSubscriptions)
        .where(eq(pushSubscriptions.userId, userId));
    } else if (endpoint) {
      await db
        .delete(pushSubscriptions)
        .where(
          and(
            eq(pushSubscriptions.userId, userId),
            eq(pushSubscriptions.endpoint, endpoint)
          )
        );
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[notify] unsubscribe failed:", err);
    return NextResponse.json({ ok: false, error: "Failed" }, { status: 500 });
  }
}
