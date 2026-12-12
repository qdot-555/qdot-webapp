import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { notifications } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";

const IdParams = z.object({ id: z.string().uuid() });

/**
 * PATCH /api/notifications/[id]
 * Mark a notification as read/unread and/or archive/unarchive
 */
export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getServerUser();
  if (!user?.id) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = IdParams.parse(await context.params);
    const json = await req.json().catch(() => ({}));

    const updates: Partial<{ readAt: Date | null; archivedAt: Date | null }> = {};

    if (json.readAt !== undefined) {
      updates.readAt = json.readAt === null || json.readAt === false ? null : new Date();
    }
    if (json.archivedAt !== undefined) {
      updates.archivedAt = json.archivedAt === true ? new Date() : null;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ ok: false, error: "No updates provided" }, { status: 400 });
    }

    const [updated] = await db
      .update(notifications)
      .set(updates)
      .where(and(eq(notifications.id, id), eq(notifications.recipientUserId, user.id)))
      .returning({ id: notifications.id });

    if (!updated) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleApiError(e, "An unexpected error occurred", 400);
  }
}
import { handleApiError } from "@/lib/api-error";
