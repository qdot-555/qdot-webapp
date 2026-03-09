import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { notifications } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";

const IdParams = z.object({ id: z.string().uuid() });

/**
 * PATCH /api/notifications/[id]
 * Mark a notification as read (or unread)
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
    const readAt = json.readAt === null || json.readAt === false ? null : new Date();

    const [updated] = await db
      .update(notifications)
      .set({ readAt })
      .where(and(eq(notifications.id, id), eq(notifications.recipientUserId, user.id)))
      .returning({ id: notifications.id });

    if (!updated) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 400 });
  }
}
