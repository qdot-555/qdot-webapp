import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { notifications } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";

/**
 * GET /api/notifications
 * List current user's notifications (newest first)
 */
export async function GET(req: NextRequest) {
  const user = await getServerUser();
  if (!user?.id) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const limit = Math.min(parseInt(searchParams.get("limit") ?? "50", 10), 100);

    const list = await db
      .select()
      .from(notifications)
      .where(eq(notifications.recipientUserId, user.id))
      .orderBy(desc(notifications.createdAt))
      .limit(limit);

    const unreadCount = list.filter((n) => !n.readAt).length;

    return NextResponse.json({
      ok: true,
      notifications: list.map((n) => ({
        id: n.id,
        type: n.type,
        title: n.title,
        body: n.body,
        meta: n.meta,
        entityType: n.entityType,
        entityId: n.entityId,
        readAt: n.readAt?.toISOString() ?? null,
        createdAt: n.createdAt.toISOString(),
      })),
      unreadCount,
    });
  } catch (e) {
    console.error("[Notifications] GET error:", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}
