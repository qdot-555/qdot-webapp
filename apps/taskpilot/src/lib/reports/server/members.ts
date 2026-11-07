import { db } from "@/data/store";
import { sql } from "drizzle-orm";
import { ownOrgAssigneeSql } from "@/lib/tasks/own-assignee-sql";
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
    WITH member_branches AS (
      SELECT bm.membership_id, COUNT(bm.id)::int AS branch_count
      FROM branch_memberships bm
      GROUP BY bm.membership_id
    ),
    member_tasks AS (
      SELECT
        ta.user_id,
        COUNT(DISTINCT t.id) FILTER (WHERE t.completed_at IS NULL)::int AS open_tasks_assigned,
        COUNT(DISTINCT t.id) FILTER (WHERE t.completed_at IS NOT NULL)::int AS completed_tasks_assigned
      FROM task_assignees ta
      INNER JOIN tasks t ON t.id = ta.task_id AND ${ownOrgAssigneeSql}
      INNER JOIN boards b ON b.id = t.board_id
      INNER JOIN workspaces ws ON ws.id = b.workspace_id
      WHERE ws.org_id = ${orgId}::uuid AND t.parent_task_id IS NULL
        ${filters.workspaceId ? sql`AND ws.id = ${filters.workspaceId}::uuid` : sql``}
        ${filters.boardId ? sql`AND b.id = ${filters.boardId}::uuid` : sql``}
        ${filters.priority ? sql`AND t.priority = ${filters.priority}` : sql``}
        ${filters.customerId ? sql`AND EXISTS (SELECT 1 FROM task_customers tc WHERE tc.task_id = t.id AND tc.customer_id = ${filters.customerId}::uuid)` : sql``}
      GROUP BY ta.user_id
    ),
    member_worklogs AS (
      SELECT
        w.author_user_id AS user_id,
        COALESCE(SUM(w.minutes_spent), 0)::int AS logged_minutes
      FROM task_worklogs w
      INNER JOIN tasks t ON t.id = w.task_id
      INNER JOIN boards b ON b.id = t.board_id
      INNER JOIN workspaces ws ON ws.id = b.workspace_id
      WHERE coalesce(w.org_id, ws.org_id) = ${orgId}::uuid
        ${filters.workspaceId ? sql`AND ws.id = ${filters.workspaceId}::uuid` : sql``}
        ${filters.boardId ? sql`AND b.id = ${filters.boardId}::uuid` : sql``}
        ${filters.priority ? sql`AND t.priority = ${filters.priority}` : sql``}
        ${filters.customerId ? sql`AND EXISTS (SELECT 1 FROM task_customers tc WHERE tc.task_id = t.id AND tc.customer_id = ${filters.customerId}::uuid)` : sql``}
        AND w.started_at >= ${rangeStartIso}::timestamptz
        AND w.started_at <= ${rangeEndIso}::timestamptz
      GROUP BY w.author_user_id
    ),
    member_audit AS (
      SELECT
        a.actor_user_id AS user_id,
        MAX(a.created_at)::text AS last_audit_at
      FROM audit_log a
      WHERE a.org_id = ${orgId}::uuid
        ${filters.workspaceId ? sql`AND a.workspace_id = ${filters.workspaceId}::uuid` : sql``}
        AND a.created_at >= ${rangeStartIso}::timestamptz
        AND a.created_at <= ${rangeEndIso}::timestamptz
      GROUP BY a.actor_user_id
    )
    SELECT
      m.user_id::text AS user_id,
      m.id::text AS membership_id,
      p.display_name AS display_name,
      p.email AS email,
      m.role::text AS role,
      m.status::text AS status,
      COALESCE(mb.branch_count, 0)::int AS branch_count,
      COALESCE(mt.open_tasks_assigned, 0)::int AS open_tasks_assigned,
      COALESCE(mt.completed_tasks_assigned, 0)::int AS completed_tasks_assigned,
      COALESCE(mw.logged_minutes, 0)::int AS logged_minutes,
      ma.last_audit_at
    FROM memberships m
    LEFT JOIN profiles p ON p.user_id = m.user_id
    LEFT JOIN member_branches mb ON mb.membership_id = m.id
    LEFT JOIN member_tasks mt ON mt.user_id = m.user_id
    LEFT JOIN member_worklogs mw ON mw.user_id = m.user_id
    LEFT JOIN member_audit ma ON ma.user_id = m.user_id
    WHERE m.org_id = ${orgId}::uuid
      ${filters.assigneeUserId ? sql`AND m.user_id = ${filters.assigneeUserId}::uuid` : sql``}
      AND m.status IN ('active','pending')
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
