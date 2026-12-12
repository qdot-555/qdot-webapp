import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { taskDescriptionAttachment } from "@/db/schema";
import { inArray, sql } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { getTaskAccessContext } from "@/lib/worklog/server";
import { historyEntryInScope, loadAssignmentHistoryScope } from "@/lib/tasks/assignment-history-scope";

const IdParams = z.object({ taskId: z.string().uuid() });

type RouteContext = { params: Promise<{ taskId: string }> };

export async function GET(_req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const { taskId } = IdParams.parse(await context.params);

    const access = await getTaskAccessContext(taskId, user.id);
    if (!access) {
      return NextResponse.json({ ok: false, error: "Task not found" }, { status: 404 });
    }

    // The description is shared content: every authorized viewer keeps every entry. Who edited it
    // is private to the editor's own organization (same scope as the assignment history).
    const scope = await loadAssignmentHistoryScope(db, { taskId, taskOrgId: access.task.orgId, userId: user.id });
    if (!scope) {
      return NextResponse.json({ ok: false, error: "Task not found" }, { status: 404 });
    }

    const rows = await db.execute(sql`
      SELECT
        h.id,
        h.task_id,
        h.edited_by_user_id,
        h.previous_text,
        h.next_text,
        h.created_at,
        ep.display_name AS editor_display_name,
        ep.avatar_url AS editor_avatar_url
      FROM task_description_history h
      LEFT JOIN profiles ep ON ep.user_id = h.edited_by_user_id
      WHERE h.task_id = ${taskId}
      ORDER BY h.created_at DESC
    `);

    const history = rows.map((r: Record<string, unknown>) => {
      const own = historyEntryInScope(scope, r.edited_by_user_id == null ? null : String(r.edited_by_user_id));
      return {
      id: r.id,
      taskId: r.task_id,
      editedByUserId: own ? r.edited_by_user_id : null,
      createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      editorDisplayName: own ? r.editor_display_name ?? null : null,
      editorAvatarUrl: own ? r.editor_avatar_url ?? null : null,
      /** Edited by someone outside the viewer's organization (identity withheld). */
      editorIsExternal: !own,
      previousText: r.previous_text != null ? String(r.previous_text) : null,
      nextText: r.next_text != null ? String(r.next_text) : null,
      attachments: [] as {
        id: string;
        fileName: string;
        downloadUrl: string;
        contentType?: string | null;
        sizeBytes?: number;
        storageProvider?: string;
        externalUrl?: string | null;
      }[],
      };
    });

    const historyIds = history.map((h) => h.id as string).filter(Boolean);
    if (historyIds.length > 0) {
      const atts = await db
        .select({
          id: taskDescriptionAttachment.id,
          descriptionHistoryId: taskDescriptionAttachment.descriptionHistoryId,
          fileName: taskDescriptionAttachment.fileName,
          contentType: taskDescriptionAttachment.contentType,
          sizeBytes: taskDescriptionAttachment.sizeBytes,
          storageProvider: taskDescriptionAttachment.storageProvider,
          externalUrl: taskDescriptionAttachment.externalUrl,
        })
        .from(taskDescriptionAttachment)
        .where(inArray(taskDescriptionAttachment.descriptionHistoryId, historyIds));

      const byHistory = new Map<string, typeof atts>();
      for (const a of atts) {
        const hid = a.descriptionHistoryId as string;
        const list = byHistory.get(hid) ?? [];
        list.push(a);
        byHistory.set(hid, list);
      }

      for (const h of history) {
        const list = byHistory.get(h.id as string) ?? [];
        h.attachments = list.map((a) => ({
          id: a.id as string,
          fileName: a.fileName,
          downloadUrl: `/api/tasks/${taskId}/description-attachments/${a.id}`,
          contentType: a.contentType,
          sizeBytes: Number(a.sizeBytes ?? 0),
          storageProvider: a.storageProvider ?? "supabase",
          externalUrl: a.externalUrl,
        }));
      }
    }

    return NextResponse.json({
      ok: true,
      history,
    });
  } catch (e) {
    console.error("[description-history] GET error:", e);
    return handleApiError(e, "An unexpected error occurred", 400);
  }
}
import { handleApiError } from "@/lib/api-error";
