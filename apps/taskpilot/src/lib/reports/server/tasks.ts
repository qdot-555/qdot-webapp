import { db } from "@/data/store";
import { sql } from "drizzle-orm";
import { ownOrgAssigneeSql } from "@/lib/tasks/own-assignee-sql";
import { formatBucketLabel, intervalSqlForGranularity, resolveReportRange } from "@/lib/reports/utils";
import type { ReportCommonFilters, TasksReportData } from "@/lib/reports/types";
import { loadTaskAssigneesByTaskIds } from "@/lib/tasks/assignees";
import { isOwnOrgAssignee } from "@/lib/tasks/own-assignee-sql";
import { loadTaskCustomersByTaskIds } from "@/lib/tasks/customers";

type Ctx = { orgId: string; filters: ReportCommonFilters & { status: "open" | "completed" | "all" }; now: Date };

export async function fetchTasksReport({ orgId, filters, now }: Ctx): Promise<{ data: TasksReportData; meta: { rangeStart: string; rangeEnd: string } }> {
  const range = resolveReportRange({
    rangePreset: filters.rangePreset,
    fromIso: filters.from,
    toIso: filters.to,
    now,
  });
  const rangeStartIso = range.rangeStart.toISOString();
  const rangeEndIso = range.rangeEnd.toISOString();
  const intervalSql = intervalSqlForGranularity(filters.granularity);
  const statusFilter =
    filters.status === "open"
      ? sql`AND t.completed_at IS NULL`
      : filters.status === "completed"
        ? sql`AND t.completed_at IS NOT NULL`
        : sql``;

  const assigneeExistsFilter = filters.assigneeUserId
    ? sql`AND EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id AND ${ownOrgAssigneeSql} AND ta.user_id = ${filters.assigneeUserId}::uuid)`
    : sql``;

  const rows = await db.execute<{
    total_open: number; total_completed: number; overdue: number; due_7: number; unassigned_open: number; created_in_range: number; completed_in_range: number;
    p_low: number; p_medium: number; p_high: number; p_urgent: number;
  }>(sql`
    SELECT
      COUNT(*) FILTER (WHERE t.completed_at IS NULL)::int AS total_open,
      COUNT(*) FILTER (WHERE t.completed_at IS NOT NULL)::int AS total_completed,
      COUNT(*) FILTER (WHERE t.completed_at IS NULL AND t.due_date IS NOT NULL AND t.due_date < ${range.startOfTodayUtc.toISOString()}::timestamptz)::int AS overdue,
      COUNT(*) FILTER (WHERE t.completed_at IS NULL AND t.due_date IS NOT NULL AND t.due_date >= ${range.startOfTodayUtc.toISOString()}::timestamptz AND t.due_date < ${range.windowEndUtc.toISOString()}::timestamptz)::int AS due_7,
      COUNT(*) FILTER (WHERE t.completed_at IS NULL AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id AND ${ownOrgAssigneeSql}))::int AS unassigned_open,
      COUNT(*) FILTER (WHERE t.created_at >= ${rangeStartIso}::timestamptz AND t.created_at <= ${rangeEndIso}::timestamptz)::int AS created_in_range,
      COUNT(*) FILTER (WHERE t.completed_at IS NOT NULL AND t.completed_at >= ${rangeStartIso}::timestamptz AND t.completed_at <= ${rangeEndIso}::timestamptz)::int AS completed_in_range,
      COUNT(*) FILTER (WHERE t.completed_at IS NULL AND t.priority = 'low')::int AS p_low,
      COUNT(*) FILTER (WHERE t.completed_at IS NULL AND t.priority = 'medium')::int AS p_medium,
      COUNT(*) FILTER (WHERE t.completed_at IS NULL AND t.priority = 'high')::int AS p_high,
      COUNT(*) FILTER (WHERE t.completed_at IS NULL AND t.priority = 'urgent')::int AS p_urgent
    FROM tasks t
    INNER JOIN boards b ON b.id = t.board_id
    INNER JOIN workspaces w ON w.id = b.workspace_id
    WHERE w.org_id = ${orgId}::uuid AND t.parent_task_id IS NULL
      ${filters.workspaceId ? sql`AND b.workspace_id = ${filters.workspaceId}::uuid` : sql``}
      ${filters.boardId ? sql`AND b.id = ${filters.boardId}::uuid` : sql``}
      ${assigneeExistsFilter}
      ${filters.customerId ? sql`AND EXISTS (SELECT 1 FROM task_customers tc WHERE tc.task_id = t.id AND tc.customer_id = ${filters.customerId}::uuid)` : sql``}
      ${filters.priority ? sql`AND t.priority = ${filters.priority}` : sql``}
      ${statusFilter}
  `);
  const kpi = Array.from(rows)[0] as any;

  const trendRows = await db.execute<{ bucket_start: string; created: number; completed: number }>(sql`
    WITH date_buckets AS (
      SELECT generate_series(
        ${rangeStartIso}::timestamptz,
        ${rangeEndIso}::timestamptz,
        ${sql.raw(intervalSql)}::interval
      ) AS bucket_start
    ),
    created_agg AS (
      SELECT
        date_bin(${sql.raw(intervalSql)}::interval, t.created_at, ${rangeStartIso}::timestamptz) AS bucket_start,
        COUNT(*)::int AS created
      FROM tasks t
      INNER JOIN boards b ON b.id = t.board_id
      INNER JOIN workspaces w ON w.id = b.workspace_id
      WHERE w.org_id = ${orgId}::uuid AND t.parent_task_id IS NULL
        ${filters.workspaceId ? sql`AND b.workspace_id = ${filters.workspaceId}::uuid` : sql``}
        ${filters.boardId ? sql`AND b.id = ${filters.boardId}::uuid` : sql``}
        ${assigneeExistsFilter}
        ${filters.customerId ? sql`AND EXISTS (SELECT 1 FROM task_customers tc WHERE tc.task_id = t.id AND tc.customer_id = ${filters.customerId}::uuid)` : sql``}
        ${filters.priority ? sql`AND t.priority = ${filters.priority}` : sql``}
        AND t.created_at >= ${rangeStartIso}::timestamptz
        AND t.created_at <= ${rangeEndIso}::timestamptz
      GROUP BY 1
    ),
    completed_agg AS (
      SELECT
        date_bin(${sql.raw(intervalSql)}::interval, t.completed_at, ${rangeStartIso}::timestamptz) AS bucket_start,
        COUNT(*)::int AS completed
      FROM tasks t
      INNER JOIN boards b ON b.id = t.board_id
      INNER JOIN workspaces w ON w.id = b.workspace_id
      WHERE w.org_id = ${orgId}::uuid AND t.parent_task_id IS NULL
        ${filters.workspaceId ? sql`AND b.workspace_id = ${filters.workspaceId}::uuid` : sql``}
        ${filters.boardId ? sql`AND b.id = ${filters.boardId}::uuid` : sql``}
        ${assigneeExistsFilter}
        ${filters.customerId ? sql`AND EXISTS (SELECT 1 FROM task_customers tc WHERE tc.task_id = t.id AND tc.customer_id = ${filters.customerId}::uuid)` : sql``}
        ${filters.priority ? sql`AND t.priority = ${filters.priority}` : sql``}
        AND t.completed_at IS NOT NULL
        AND t.completed_at >= ${rangeStartIso}::timestamptz
        AND t.completed_at <= ${rangeEndIso}::timestamptz
      GROUP BY 1
    )
    SELECT
      gs.bucket_start::text AS bucket_start,
      COALESCE(c.created, 0)::int AS created,
      COALESCE(comp.completed, 0)::int AS completed
    FROM date_buckets gs
    LEFT JOIN created_agg c ON c.bucket_start = gs.bucket_start
    LEFT JOIN completed_agg comp ON comp.bucket_start = gs.bucket_start
    ORDER BY gs.bucket_start ASC
  `);

  const boardRows = await db.execute<{ board_id: string; board_name: string; open_count: number; completed_count: number }>(sql`
    SELECT
      b.id::text AS board_id,
      b.name AS board_name,
      COUNT(*) FILTER (WHERE t.completed_at IS NULL)::int AS open_count,
      COUNT(*) FILTER (WHERE t.completed_at IS NOT NULL)::int AS completed_count
    FROM tasks t
    INNER JOIN boards b ON b.id = t.board_id
    INNER JOIN workspaces w ON w.id = b.workspace_id
    WHERE w.org_id = ${orgId}::uuid AND t.parent_task_id IS NULL
      ${filters.workspaceId ? sql`AND b.workspace_id = ${filters.workspaceId}::uuid` : sql``}
      ${filters.boardId ? sql`AND b.id = ${filters.boardId}::uuid` : sql``}
      ${assigneeExistsFilter}
      ${filters.customerId ? sql`AND EXISTS (SELECT 1 FROM task_customers tc WHERE tc.task_id = t.id AND tc.customer_id = ${filters.customerId}::uuid)` : sql``}
      ${filters.priority ? sql`AND t.priority = ${filters.priority}` : sql``}
      ${statusFilter}
    GROUP BY b.id, b.name
    ORDER BY open_count DESC, completed_count DESC, b.name ASC
    LIMIT 20
  `);

  const taskRows = await db.execute<any>(sql`
    SELECT
      t.id::text AS id,
      t.title AS title,
      b.id::text AS board_id,
      b.name AS board_name,
      w.id::text AS workspace_id,
      w.name AS workspace_name,
      c.name AS column_name,
      t.priority::text AS priority,
      t.due_date::text AS due_date,
      t.completed_at::text AS completed_at,
      t.created_at::text AS created_at
    FROM tasks t
    INNER JOIN boards b ON b.id = t.board_id
    INNER JOIN columns c ON c.id = t.column_id
    INNER JOIN workspaces w ON w.id = b.workspace_id
    WHERE w.org_id = ${orgId}::uuid AND t.parent_task_id IS NULL
      ${filters.workspaceId ? sql`AND b.workspace_id = ${filters.workspaceId}::uuid` : sql``}
      ${filters.boardId ? sql`AND b.id = ${filters.boardId}::uuid` : sql``}
      ${assigneeExistsFilter}
      ${filters.customerId ? sql`AND EXISTS (SELECT 1 FROM task_customers tc WHERE tc.task_id = t.id AND tc.customer_id = ${filters.customerId}::uuid)` : sql``}
      ${filters.priority ? sql`AND t.priority = ${filters.priority}` : sql``}
      ${statusFilter}
    ORDER BY t.updated_at DESC
    LIMIT 100
  `);

  const rawTasks = Array.from(taskRows) as any[];
  const taskIds = rawTasks.map((t) => t.id);
  const [assigneesByTaskId, customersByTaskId] = await Promise.all([
    loadTaskAssigneesByTaskIds(db, taskIds),
    loadTaskCustomersByTaskIds(db, taskIds),
  ]);

  const dueBucketBreakdown = [
    { key: "overdue", label: "Overdue", value: Number(kpi?.overdue ?? 0) },
    { key: "dueWithin7Days", label: "Due next 7d", value: Number(kpi?.due_7 ?? 0) },
    { key: "otherOpen", label: "Other open", value: Math.max(0, Number(kpi?.total_open ?? 0) - Number(kpi?.overdue ?? 0) - Number(kpi?.due_7 ?? 0)) },
  ];
  const priorityBreakdown = [
    { key: "low", label: "Low", value: Number(kpi?.p_low ?? 0) },
    { key: "medium", label: "Medium", value: Number(kpi?.p_medium ?? 0) },
    { key: "high", label: "High", value: Number(kpi?.p_high ?? 0) },
    { key: "urgent", label: "Urgent", value: Number(kpi?.p_urgent ?? 0) },
  ];

  return {
    meta: { rangeStart: rangeStartIso, rangeEnd: rangeEndIso },
    data: {
      kpis: {
        totalOpen: Number(kpi?.total_open ?? 0),
        totalCompleted: Number(kpi?.total_completed ?? 0),
        overdue: Number(kpi?.overdue ?? 0),
        dueWithin7Days: Number(kpi?.due_7 ?? 0),
        unassignedOpen: Number(kpi?.unassigned_open ?? 0),
        createdInRange: Number(kpi?.created_in_range ?? 0),
        completedInRange: Number(kpi?.completed_in_range ?? 0),
      },
      priorityBreakdown,
      dueBucketBreakdown,
      trendSeries: (Array.from(trendRows) as any[]).map((r) => ({
        bucketStart: r.bucket_start,
        bucketLabel: formatBucketLabel(r.bucket_start, filters.granularity),
        created: Number(r.created ?? 0),
        completed: Number(r.completed ?? 0),
      })),
      byBoard: (Array.from(boardRows) as any[]).map((r) => ({
        boardId: r.board_id,
        boardName: r.board_name,
        openCount: Number(r.open_count ?? 0),
        completedCount: Number(r.completed_count ?? 0),
      })),
      tasks: rawTasks.map((r) => {
        // Only the organization's own assignees; a collaborator org's staff stay private to it.
        const assignees = (assigneesByTaskId.get(r.id) ?? []).filter((a) => isOwnOrgAssignee(a, orgId));
        const customersList = customersByTaskId.get(r.id) ?? [];
        return {
          id: r.id,
          title: r.title,
          boardId: r.board_id,
          boardName: r.board_name,
          workspaceId: r.workspace_id,
          workspaceName: r.workspace_name,
          columnName: r.column_name,
          priority: r.priority,
          assigneeUserId: assignees[0]?.userId ?? null,
          assigneeDisplayName: assignees.map((a) => a.displayName).filter(Boolean).join(", ") || null,
          customerId: customersList[0]?.id ?? null,
          customerName: customersList.map((c) => c.customerName).filter(Boolean).join(", ") || null,
          dueDate: r.due_date,
          completedAt: r.completed_at,
          createdAt: r.created_at,
        };
      }),
      tasksTotal: rawTasks.length,
      tasksPage: 1,
      tasksPageSize: 100,
    },
  };
}
