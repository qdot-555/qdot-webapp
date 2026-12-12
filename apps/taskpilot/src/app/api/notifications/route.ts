import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { notifications } from "@/db/schema";
import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";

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
    const rawLimit = searchParams.get("limit");
    const limit = rawLimit === null ? 50 : Number(rawLimit);
    if (
      rawLimit !== null &&
      (!/^\d+$/.test(rawLimit) ||
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > 100)
    ) {
      return NextResponse.json(
        { ok: false, error: "limit must be an integer between 1 and 100" },
        { status: 400 }
      );
    }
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
    return handleApiError(e, "Failed to fetch notifications");
  }
}
