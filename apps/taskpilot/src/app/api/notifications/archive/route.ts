import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { notifications } from "@/db/schema";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";

const ArchiveBody = z.object({
  ids: z.array(z.string().uuid()).optional(),
  all: z.boolean().optional(),
});

/**
 * POST /api/notifications/archive
 * Archive one or more notifications. If all: true, archive all non-archived.
 */
export async function POST(req: NextRequest) {
  const user = await getServerUser();
  if (!user?.id) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const json = await req.json().catch(() => ({}));
    const parsed = ArchiveBody.parse(json);

    const archivedAt = new Date();

    if (parsed.all) {
      await db
        .update(notifications)
        .set({ archivedAt })
        .where(and(eq(notifications.recipientUserId, user.id), isNull(notifications.archivedAt)));
    } else if (parsed.ids?.length) {
      await db
        .update(notifications)
        .set({ archivedAt })
        .where(
          and(
            eq(notifications.recipientUserId, user.id),
            inArray(notifications.id, parsed.ids)
          )
        );
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleApiError(e, "An unexpected error occurred", 400);
  }
}
import { handleApiError } from "@/lib/api-error";
