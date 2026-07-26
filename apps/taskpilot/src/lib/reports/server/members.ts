import { db } from "@/data/store";
import { sql } from "drizzle-orm";
import { resolveReportRange } from "@/lib/reports/utils";
import type { MembersReportData, ReportCommonFilters } from "@/lib/reports/types";

export async function fetchMembersReport(params: {
  orgId: string;
  filters: ReportCommonFilters;
  now: Date;
}): Promise<{ data: MembersReportData; meta: { rangeStart: string; rangeEnd: string } }> {
  const { orgId, filters, now } = params;
  const range = resolveReportRange({ rangePreset: filters.rangePreset, fromIso: filters.from, toIso: filters.to, now });
  const rangeStartIso = range.rangeStart.toISOString();
  const rangeEndIso = range.rangeEnd.toISOString();

  const rowsRes = await db.execute<any>(sql`
    SELECT
      m.user_id::text AS user_id,
      m.id::text AS membership_id,
      p.display_name AS display_name,
      p.email AS email,
      m.role::text AS role,
      m.status::text AS status,
      COUNT(DISTINCT bm.id)::int AS branch_count,
      COUNT(DISTINCT t.id) FILTER (WHERE t.completed_at IS NULL)::int AS open_tasks_assigned,
      COUNT(DISTINCT t.id) FILTER (WHERE t.completed_at IS NOT NULL)::int AS completed_tasks_assigned,
      COALESCE(SUM(w.minutes_spent),0)::int AS logged_minutes,
      MAX(a.created_at)::text AS last_audit_at
    FROM memberships m
    LEFT JOIN profiles p ON p.user_id = m.user_id
    LEFT JOIN branch_memberships bm ON bm.membership_id = m.id
    LEFT JOIN task_assignees ta ON ta.user_id = m.user_id
    LEFT JOIN tasks t ON t.id = ta.task_id
    LEFT JOIN boards b ON b.id = t.board_id
    LEFT JOIN workspaces ws ON ws.id = b.workspace_id
    LEFT JOIN task_worklogs w ON w.author_user_id = m.user_id
      AND w.started_at >= ${rangeStartIso}::timestamptz
      AND w.started_at <= ${rangeEndIso}::timestamptz
    LEFT JOIN audit_log a ON a.actor_user_id = m.user_id
      AND a.created_at >= ${rangeStartIso}::timestamptz
      AND a.created_at <= ${rangeEndIso}::timestamptz
    WHERE m.org_id = ${orgId}::uuid
      ${filters.workspaceId ? sql`AND (ws.id = ${filters.workspaceId}::uuid OR ws.id IS NULL)` : sql``}
      ${filters.assigneeUserId ? sql`AND m.user_id = ${filters.assigneeUserId}::uuid` : sql``}
      ${filters.priority ? sql`AND (t.priority = ${filters.priority} OR t.id IS NULL)` : sql``}
      ${filters.customerId ? sql`AND (t.id IS NULL OR EXISTS (SELECT 1 FROM task_customers tc WHERE tc.task_id = t.id AND tc.customer_id = ${filters.customerId}::uuid))` : sql``}
      ${filters.boardId ? sql`AND (b.id = ${filters.boardId}::uuid OR b.id IS NULL)` : sql``}
      AND m.status IN ('active','pending')
    GROUP BY m.user_id, m.id, p.display_name, p.email, m.role, m.status
    ORDER BY m.role ASC, p.display_name ASC
  `);

  return {
    meta: { rangeStart: rangeStartIso, rangeEnd: rangeEndIso },
    data: {
      rows: (Array.from(rowsRes) as any[]).map((r) => ({
        userId: r.user_id,
        membershipId: r.membership_id,
        displayName: r.display_name,
        email: r.email,
        role: r.role,
        status: r.status,
        branchCount: Number(r.branch_count ?? 0),
        openTasksAssigned: Number(r.open_tasks_assigned ?? 0),
        completedTasksAssigned: Number(r.completed_tasks_assigned ?? 0),
        loggedMinutes: Number(r.logged_minutes ?? 0),
        lastAuditAt: r.last_audit_at,
      })),
    },
  };
}
