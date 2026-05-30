import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { sql } from "drizzle-orm";
import { db } from "@/data/store";
import { getServerUser } from "@/lib/auth";
import { getTaskAccessContext } from "@/lib/comments/server";

const IdParams = z.object({ taskId: z.string().uuid() });

const QuerySchema = z.object({
  commentId: z.string().uuid().optional(),
});

type RouteContext = { params: Promise<{ taskId: string }> };

export async function GET(req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const { taskId } = IdParams.parse(await context.params);
    const access = await getTaskAccessContext(taskId, user.id);
    if (!access) {
      return NextResponse.json({ ok: false, error: "Task not found or access denied" }, { status: 404 });
    }

    const { searchParams } = new URL(req.url);
    const { commentId } = QuerySchema.parse({
      commentId: searchParams.get("commentId") ?? undefined,
    });

    const rows = commentId
      ? await db.execute(sql`
          SELECT
            h.id,
            h.task_id,
            h.comment_id,
            h.edited_by_user_id,
            h.action,
            h.previous_body,
            h.next_body,
            h.created_at,
            ep.display_name AS editor_display_name,
            ep.avatar_url AS editor_avatar_url
          FROM task_comment_history h
          LEFT JOIN profiles ep ON ep.user_id = h.edited_by_user_id
          WHERE h.task_id = ${taskId} AND h.comment_id = ${commentId}
          ORDER BY h.created_at DESC
        `)
      : await db.execute(sql`
          SELECT
            h.id,
            h.task_id,
            h.comment_id,
            h.edited_by_user_id,
            h.action,
            h.previous_body,
            h.next_body,
            h.created_at,
            ep.display_name AS editor_display_name,
            ep.avatar_url AS editor_avatar_url
          FROM task_comment_history h
          LEFT JOIN profiles ep ON ep.user_id = h.edited_by_user_id
          WHERE h.task_id = ${taskId}
          ORDER BY h.created_at DESC
        `);

    const history = rows.map((r: Record<string, unknown>) => ({
      id: r.id,
      taskId: r.task_id,
      commentId: r.comment_id ?? null,
      editedByUserId: r.edited_by_user_id,
      action: String(r.action),
      previousBody: r.previous_body != null ? String(r.previous_body) : null,
      nextBody: r.next_body != null ? String(r.next_body) : null,
      createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      editorDisplayName: r.editor_display_name ?? null,
      editorAvatarUrl: r.editor_avatar_url ?? null,
    }));

    return NextResponse.json({ ok: true, history });
  } catch (e) {
    console.error("[comment-history] GET error:", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 400 });
  }
}
