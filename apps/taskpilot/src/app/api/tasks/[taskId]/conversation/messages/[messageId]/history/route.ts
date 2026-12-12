import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { sql } from "drizzle-orm";
import { db } from "@/data/store";
import { getServerUser } from "@/lib/auth";
import { getTaskAccessContext } from "@/lib/conversation/server";
import { canUserReadMessage, resolveViewerSeat } from "@/lib/conversation/audience";
import { buildMentionMasker } from "@/lib/conversation/neighbors";

const ParamsSchema = z.object({
  taskId: z.string().uuid(),
  messageId: z.string().uuid(),
});

type RouteContext = { params: Promise<{ taskId: string; messageId: string }> };

export async function GET(_req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const { taskId, messageId } = ParamsSchema.parse(await context.params);
    const access = await getTaskAccessContext(taskId, user.id);
    if (!access) {
      return NextResponse.json({ ok: false, error: "Task not found or access denied" }, { status: 404 });
    }
    // The edit history is the message's own content: only someone who can read the message.
    if (!(await canUserReadMessage(db, { taskId, userId: user.id, messageId, taskOrgId: access.task.orgId ?? null }))) {
      return NextResponse.json({ ok: false, error: "Message not found" }, { status: 404 });
    }

    const rows = await db.execute(sql`
      SELECT
        h.id,
        h.task_id,
        h.message_id,
        h.edited_by_user_id,
        h.action,
        h.previous_body,
        h.next_body,
        h.created_at,
        ep.display_name AS editor_display_name,
        ep.avatar_url AS editor_avatar_url
      FROM task_conversation_message_history h
      LEFT JOIN profiles ep ON ep.user_id = h.edited_by_user_id
      WHERE h.task_id = ${taskId} AND h.message_id = ${messageId}
      ORDER BY h.created_at DESC
    `);

    // Earlier versions carry the same mention chips: masked for this reader like the message.
    const seat = access.task.orgId ? await resolveViewerSeat(db, taskId, user.id) : null;
    const bodies = rows.flatMap((r: Record<string, unknown>) => [r.previous_body, r.next_body].filter((b): b is string => typeof b === "string"));
    const mask = seat ? await buildMentionMasker(db, taskId, seat, bodies) : (b: string) => b;
    const history = rows.map((r: Record<string, unknown>) => ({
      id: r.id,
      taskId: r.task_id,
      messageId: r.message_id ?? null,
      editedByUserId: r.edited_by_user_id,
      action: String(r.action),
      previousBody: r.previous_body != null ? mask(String(r.previous_body)) : null,
      nextBody: r.next_body != null ? mask(String(r.next_body)) : null,
      createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      editorDisplayName: r.editor_display_name ?? null,
      editorAvatarUrl: r.editor_avatar_url ?? null,
    }));

    return NextResponse.json({ ok: true, history });
  } catch (e) {
    console.error("[conversation-history] GET error:", e);
    return handleApiError(e, "An unexpected error occurred", 400);
  }
}
import { handleApiError } from "@/lib/api-error";
