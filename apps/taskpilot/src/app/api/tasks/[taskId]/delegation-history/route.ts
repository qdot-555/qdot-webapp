import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { memberships, profiles, taskDelegationAttachment } from "@/db/schema";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { getTaskAccessContext } from "@/lib/worklog/server";
import { getTaskRelationshipContext } from "@/lib/tasks/task-access";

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

function withoutCustomers(
  changes: ReturnType<typeof parseRelatedChanges>,
  canViewCustomer: boolean
): ReturnType<typeof parseRelatedChanges> {
  if (!changes || canViewCustomer) return changes;
  const { customers: _hidden, ...rest } = changes;
  return Object.keys(rest).length ? rest : null;
}

function asUuidArray(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
  return [];
}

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

    const rows = await db.execute(sql`
      SELECT
        h.id,
        h.task_id,
        h.from_assignee_user_ids,
        h.to_assignee_user_ids,
        h.delegated_by_user_id,
        h.reason,
        h.related_changes,
        h.created_at,
        bp.display_name AS by_display_name,
        bp.avatar_url AS by_avatar_url
      FROM task_delegation_history h
      LEFT JOIN profiles bp ON bp.user_id = h.delegated_by_user_id
      WHERE h.task_id = ${taskId}
      ORDER BY h.created_at DESC
    `);

    let historyRows = Array.from(rows) as unknown as Record<string, unknown>[];

    // Each organization sees only its own assignment history: entries its own people made,
    // naming only its own people. Customer names only for callers allowed to see customers.
    // Tasks without an owning organization keep the full history.
    let canViewCustomer = true;
    const relCtx = access.task.orgId ? await getTaskRelationshipContext(db, taskId, user.id) : null;
    if (access.task.orgId) {
      if (!relCtx?.canViewTask) {
        return NextResponse.json({ ok: false, error: "Task not found" }, { status: 404 });
      }
      canViewCustomer = relCtx.canViewCustomer;
      const scopeOrgId = relCtx.relationship === "OWNER" ? relCtx.taskOwnerOrgId : relCtx.callerOrgId;
      const memberRows = scopeOrgId
        ? await db
            .select({ userId: memberships.userId })
            .from(memberships)
            .where(and(eq(memberships.orgId, scopeOrgId), ne(memberships.role, "collaborator")))
        : [];
      const ownPeople = new Set(memberRows.map((m) => m.userId));
      historyRows = historyRows
        .filter((r) => ownPeople.has(String(r.delegated_by_user_id)))
        .map((r) => ({
          ...r,
          from_assignee_user_ids: asUuidArray(r.from_assignee_user_ids).filter((id) => ownPeople.has(id)),
          to_assignee_user_ids: asUuidArray(r.to_assignee_user_ids).filter((id) => ownPeople.has(id)),
        }));
    }

    const allUserIds = new Set<string>();
    for (const r of historyRows) {
      for (const id of asUuidArray(r.from_assignee_user_ids)) allUserIds.add(id);
      for (const id of asUuidArray(r.to_assignee_user_ids)) allUserIds.add(id);
    }

    const profileById = new Map<
      string,
      { displayName: string | null; avatarUrl: string | null }
    >();
    if (allUserIds.size > 0) {
      const profs = await db
        .select({
          userId: profiles.userId,
          displayName: profiles.displayName,
          avatarUrl: profiles.avatarUrl,
        })
        .from(profiles)
        .where(inArray(profiles.userId, [...allUserIds]));
      for (const p of profs) {
        profileById.set(p.userId, {
          displayName: p.displayName,
          avatarUrl: p.avatarUrl,
        });
      }
    }

    const toPeople = (ids: string[]) =>
      ids.map((userId) => {
        const p = profileById.get(userId);
        return {
          userId,
          displayName: p?.displayName ?? null,
          avatarUrl: p?.avatarUrl ?? null,
        };
      });

    const history = historyRows.map((r) => ({
      id: r.id,
      taskId: r.task_id,
      fromAssignees: toPeople(asUuidArray(r.from_assignee_user_ids)),
      toAssignees: toPeople(asUuidArray(r.to_assignee_user_ids)),
      delegatedByUserId: r.delegated_by_user_id,
      createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      byDisplayName: r.by_display_name ?? null,
      byAvatarUrl: r.by_avatar_url ?? null,
      reason: (r.reason != null ? String(r.reason) : null) as string | null,
      relatedChanges: withoutCustomers(parseRelatedChanges(r.related_changes), canViewCustomer),
      attachments: [] as {
        id: string;
        fileName: string;
        downloadUrl: string;
        contentType?: string | null;
        sizeBytes?: number;
        storageProvider?: string;
        externalUrl?: string | null;
      }[],
    }));

    const historyIds = history.map((h) => h.id as string).filter(Boolean);
    if (historyIds.length > 0) {
      const atts = await db
        .select({
          id: taskDelegationAttachment.id,
          delegationHistoryId: taskDelegationAttachment.delegationHistoryId,
          fileName: taskDelegationAttachment.fileName,
          contentType: taskDelegationAttachment.contentType,
          sizeBytes: taskDelegationAttachment.sizeBytes,
          storageProvider: taskDelegationAttachment.storageProvider,
          externalUrl: taskDelegationAttachment.externalUrl,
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
    console.error("[DelegationHistory] GET error:", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 400 });
  }
}
