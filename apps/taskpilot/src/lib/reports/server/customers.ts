import { db } from "@/data/store";
import { sql } from "drizzle-orm";
import { ownOrgAssigneeSql } from "@/lib/tasks/own-assignee-sql";
import { resolveReportRange } from "@/lib/reports/utils";
import type { CustomersReportData, ReportCommonFilters } from "@/lib/reports/types";

export async function fetchCustomersReport(params: {
  orgId: string;
  filters: ReportCommonFilters;
  now: Date;
}): Promise<{ data: CustomersReportData; meta: { rangeStart: string; rangeEnd: string } }> {
  const { orgId, filters, now } = params;
  const range = resolveReportRange({ rangePreset: filters.rangePreset, fromIso: filters.from, toIso: filters.to, now });
  const rangeStartIso = range.rangeStart.toISOString();
  const rangeEndIso = range.rangeEnd.toISOString();

  const rowsRes = await db.execute<any>(sql`
    WITH customer_task_metrics AS (
      SELECT
        tc.customer_id,
        COUNT(t.id) FILTER (WHERE t.completed_at IS NULL)::int AS open_tasks,
        COUNT(t.id) FILTER (WHERE t.completed_at IS NOT NULL)::int AS completed_tasks,
        COUNT(t.id) FILTER (WHERE t.completed_at IS NULL AND t.due_date IS NOT NULL AND t.due_date < ${range.startOfTodayUtc.toISOString()}::timestamptz)::int AS overdue_tasks,
        MAX(t.updated_at) AS last_task_activity
      FROM task_customers tc
      INNER JOIN tasks t ON t.id = tc.task_id
      INNER JOIN boards b ON b.id = t.board_id
      INNER JOIN workspaces ws ON ws.id = b.workspace_id
      WHERE ws.org_id = ${orgId}::uuid
        ${filters.workspaceId ? sql`AND ws.id = ${filters.workspaceId}::uuid` : sql``}
        ${filters.boardId ? sql`AND b.id = ${filters.boardId}::uuid` : sql``}
        ${filters.assigneeUserId ? sql`AND EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id AND ${ownOrgAssigneeSql} AND ta.user_id = ${filters.assigneeUserId}::uuid)` : sql``}
        ${filters.customerId ? sql`AND tc.customer_id = ${filters.customerId}::uuid` : sql``}
        ${filters.priority ? sql`AND t.priority = ${filters.priority}` : sql``}
        AND (t.created_at >= ${rangeStartIso}::timestamptz OR t.updated_at >= ${rangeStartIso}::timestamptz)
      GROUP BY tc.customer_id
    ),
    customer_worklog_metrics AS (
      SELECT
        tc.customer_id,
        COALESCE(SUM(w.minutes_spent), 0)::int AS logged_minutes,
        MAX(w.started_at) AS last_worklog_activity
      FROM task_customers tc
      INNER JOIN tasks t ON t.id = tc.task_id
      INNER JOIN boards b ON b.id = t.board_id
      INNER JOIN workspaces ws ON ws.id = b.workspace_id
      INNER JOIN task_worklogs w ON w.task_id = t.id
      WHERE coalesce(w.org_id, ws.org_id) = ${orgId}::uuid
        ${filters.workspaceId ? sql`AND ws.id = ${filters.workspaceId}::uuid` : sql``}
        ${filters.boardId ? sql`AND b.id = ${filters.boardId}::uuid` : sql``}
        ${filters.assigneeUserId ? sql`AND EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id AND ${ownOrgAssigneeSql} AND ta.user_id = ${filters.assigneeUserId}::uuid)` : sql``}
        ${filters.customerId ? sql`AND tc.customer_id = ${filters.customerId}::uuid` : sql``}
        ${filters.priority ? sql`AND t.priority = ${filters.priority}` : sql``}
        AND w.started_at >= ${rangeStartIso}::timestamptz
        AND w.started_at <= ${rangeEndIso}::timestamptz
      GROUP BY tc.customer_id
    )
    SELECT
      cu.id::text AS customer_id,
      cu.customer_name AS customer_name,
      cu.company_name AS company_name,
      COALESCE(ctm.open_tasks, 0)::int AS open_tasks,
      COALESCE(ctm.completed_tasks, 0)::int AS completed_tasks,
      COALESCE(ctm.overdue_tasks, 0)::int AS overdue_tasks,
      COALESCE(cwm.logged_minutes, 0)::int AS logged_minutes,
      GREATEST(ctm.last_task_activity, cwm.last_worklog_activity)::text AS last_activity_at
    FROM customers cu
    LEFT JOIN customer_task_metrics ctm ON ctm.customer_id = cu.id
    LEFT JOIN customer_worklog_metrics cwm ON cwm.customer_id = cu.id
    WHERE cu.org_id = ${orgId}::uuid
      ${filters.customerId ? sql`AND cu.id = ${filters.customerId}::uuid` : sql``}
    ORDER BY open_tasks DESC, completed_tasks DESC, cu.customer_name ASC
  `);

  return {
    meta: { rangeStart: rangeStartIso, rangeEnd: rangeEndIso },
    data: {
      rows: (Array.from(rowsRes) as any[]).map((r) => ({
        customerId: r.customer_id,
        customerName: r.customer_name,
        companyName: r.company_name,
        openTasks: Number(r.open_tasks ?? 0),
        completedTasks: Number(r.completed_tasks ?? 0),
        overdueTasks: Number(r.overdue_tasks ?? 0),
        loggedMinutes: Number(r.logged_minutes ?? 0),
        lastActivityAt: r.last_activity_at,
      })),
    },
  };
}
