import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { notifications } from "@/db/schema";
import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";

/**
 * GET /api/notifications
 * List current user's notifications (newest first).
 * Query: ?archived=true|false (default: false = active only)
 */
export async function GET(req: NextRequest) {
  const user = await getServerUser();
  if (!user?.id) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const limit = Math.min(parseInt(searchParams.get("limit") ?? "50", 10), 100);
    const archived = searchParams.get("archived") === "true";

    const archivedCondition = archived ? isNotNull(notifications.archivedAt) : isNull(notifications.archivedAt);

    const [list, unreadResult] = await Promise.all([
      db
        .select()
        .from(notifications)
        .where(and(eq(notifications.recipientUserId, user.id), archivedCondition))
        .orderBy(desc(notifications.createdAt))
        .limit(limit),
      // Unread count: only non-archived notifications
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(notifications)
        .where(
          and(
            eq(notifications.recipientUserId, user.id),
            isNull(notifications.archivedAt),
            isNull(notifications.readAt)
          )
        ),
    ]);
    const unreadCount = unreadResult[0]?.count ?? 0;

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
        archivedAt: n.archivedAt?.toISOString() ?? null,
        createdAt: n.createdAt.toISOString(),
      })),
      unreadCount,
    });
  } catch (e) {
    console.error("[Notifications] GET error:", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}
