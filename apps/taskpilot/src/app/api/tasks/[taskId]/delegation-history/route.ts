import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { taskDelegationAttachment, tasks } from "@/db/schema";
import { eq, inArray, sql } from "drizzle-orm";
import { getServerUser, validateWorkspaceAccess } from "@/lib/auth";

const IdParams = z.object({ taskId: z.string().uuid() });

type RouteContext = { params: Promise<{ taskId: string }> };

function parseRelatedChanges(raw: unknown): Record<string, { from: string | null; to: string | null }> | null {
  if (raw == null) return null;
  if (typeof raw === "string") {
    try {
      return parseRelatedChanges(JSON.parse(raw));
    } catch {
      return null;
    }
  }
  if (typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const out: Record<string, { from: string | null; to: string | null }> = {};
  for (const [k, v] of Object.entries(o)) {
    if (!v || typeof v !== "object" || Array.isArray(v)) continue;
    const pair = v as Record<string, unknown>;
    const from = pair.from != null ? String(pair.from) : null;
    const to = pair.to != null ? String(pair.to) : null;
    out[k] = { from, to };
  }
  return Object.keys(out).length ? out : null;
}

export async function GET(_req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const { taskId } = IdParams.parse(await context.params);

    const [task] = await db
      .select({
        id: tasks.id,
        workspaceId: tasks.workspaceId,
        boardId: tasks.boardId,
      })
      .from(tasks)
      .where(eq(tasks.id, taskId))
      .limit(1);

    if (!task) {
      return NextResponse.json({ ok: false, error: "Task not found" }, { status: 404 });
    }

    if (task.workspaceId) {
      const workspace = await validateWorkspaceAccess(user.id, task.workspaceId);
      if (!workspace) {
        return NextResponse.json({ ok: false, error: "Access denied" }, { status: 403 });
      }
    }

    const rows = await db.execute(sql`
      SELECT
        h.id,
        h.task_id,
        h.from_assignee_user_id,
        h.to_assignee_user_id,
        h.delegated_by_user_id,
        h.reason,
        h.related_changes,
        h.created_at,
        fp.display_name AS from_display_name,
        fp.avatar_url AS from_avatar_url,
        tp.display_name AS to_display_name,
        tp.avatar_url AS to_avatar_url,
        bp.display_name AS by_display_name,
        bp.avatar_url AS by_avatar_url
      FROM task_delegation_history h
      LEFT JOIN profiles fp ON fp.user_id = h.from_assignee_user_id
      LEFT JOIN profiles tp ON tp.user_id = h.to_assignee_user_id
      LEFT JOIN profiles bp ON bp.user_id = h.delegated_by_user_id
      WHERE h.task_id = ${taskId}
      ORDER BY h.created_at DESC
    `);

    const history = rows.map((r: Record<string, unknown>) => ({
      id: r.id,
      taskId: r.task_id,
      fromAssigneeUserId: r.from_assignee_user_id ?? null,
      toAssigneeUserId: r.to_assignee_user_id ?? null,
      delegatedByUserId: r.delegated_by_user_id,
      createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      fromDisplayName: r.from_display_name ?? null,
      fromAvatarUrl: r.from_avatar_url ?? null,
      toDisplayName: r.to_display_name ?? null,
      toAvatarUrl: r.to_avatar_url ?? null,
      byDisplayName: r.by_display_name ?? null,
      byAvatarUrl: r.by_avatar_url ?? null,
      reason: (r.reason != null ? String(r.reason) : null) as string | null,
      relatedChanges: parseRelatedChanges(r.related_changes),
      attachments: [] as { id: string; fileName: string; downloadUrl: string }[],
    }));

    const historyIds = history.map((h) => h.id as string).filter(Boolean);
    if (historyIds.length > 0) {
      const atts = await db
        .select({
          id: taskDelegationAttachment.id,
          delegationHistoryId: taskDelegationAttachment.delegationHistoryId,
          fileName: taskDelegationAttachment.fileName,
        })
        .from(taskDelegationAttachment)
        .where(inArray(taskDelegationAttachment.delegationHistoryId, historyIds));

      const byHistory = new Map<string, typeof atts>();
      for (const a of atts) {
        const hid = a.delegationHistoryId as string;
        const list = byHistory.get(hid) ?? [];
        list.push(a);
        byHistory.set(hid, list);
      }

      for (const h of history) {
        const list = byHistory.get(h.id as string) ?? [];
        h.attachments = list.map((a) => ({
          id: a.id as string,
          fileName: a.fileName,
          downloadUrl: `/api/tasks/${taskId}/delegation-attachments/${a.id}`,
        }));
      }
    }

    return NextResponse.json({
      ok: true,
      history,
    });
  } catch (e) {
    console.error("[DelegationHistory] GET error:", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 400 });
  }
}
