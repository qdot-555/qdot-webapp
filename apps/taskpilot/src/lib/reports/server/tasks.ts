import { db } from "@/data/store";
import { sql } from "drizzle-orm";
import { formatBucketLabel, intervalSqlForGranularity, resolveReportRange } from "@/lib/reports/utils";
import type { ReportCommonFilters, TasksReportData } from "@/lib/reports/types";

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
    ? sql`AND EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id AND ta.user_id = ${filters.assigneeUserId}::uuid)`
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
      COUNT(*) FILTER (WHERE t.completed_at IS NULL AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id))::int AS unassigned_open,
      COUNT(*) FILTER (WHERE t.created_at >= ${rangeStartIso}::timestamptz AND t.created_at <= ${rangeEndIso}::timestamptz)::int AS created_in_range,
      COUNT(*) FILTER (WHERE t.completed_at IS NOT NULL AND t.completed_at >= ${rangeStartIso}::timestamptz AND t.completed_at <= ${rangeEndIso}::timestamptz)::int AS completed_in_range,
      COUNT(*) FILTER (WHERE t.completed_at IS NULL AND t.priority = 'low')::int AS p_low,
      COUNT(*) FILTER (WHERE t.completed_at IS NULL AND t.priority = 'medium')::int AS p_medium,
      COUNT(*) FILTER (WHERE t.completed_at IS NULL AND t.priority = 'high')::int AS p_high,
      COUNT(*) FILTER (WHERE t.completed_at IS NULL AND t.priority = 'urgent')::int AS p_urgent
    FROM tasks t
    INNER JOIN boards b ON b.id = t.board_id
    INNER JOIN workspaces w ON w.id = b.workspace_id
    WHERE w.org_id = ${orgId}::uuid
      ${filters.workspaceId ? sql`AND b.workspace_id = ${filters.workspaceId}::uuid` : sql``}
      ${filters.boardId ? sql`AND b.id = ${filters.boardId}::uuid` : sql``}
      ${assigneeExistsFilter}
      ${filters.customerId ? sql`AND EXISTS (SELECT 1 FROM task_customers tc WHERE tc.task_id = t.id AND tc.customer_id = ${filters.customerId}::uuid)` : sql``}
      ${filters.priority ? sql`AND t.priority = ${filters.priority}` : sql``}
      ${statusFilter}
  `);
  const kpi = Array.from(rows)[0] as any;

  const trendRows = await db.execute<{ bucket_start: string; created: number; completed: number }>(sql`
    SELECT
      gs.bucket_start::text AS bucket_start,
      (
        SELECT COUNT(*)::int FROM tasks t
        INNER JOIN boards b ON b.id = t.board_id
        INNER JOIN workspaces w ON w.id = b.workspace_id
        WHERE w.org_id = ${orgId}::uuid
          ${filters.workspaceId ? sql`AND b.workspace_id = ${filters.workspaceId}::uuid` : sql``}
          ${filters.boardId ? sql`AND b.id = ${filters.boardId}::uuid` : sql``}
          ${assigneeExistsFilter}
          ${filters.customerId ? sql`AND EXISTS (SELECT 1 FROM task_customers tc WHERE tc.task_id = t.id AND tc.customer_id = ${filters.customerId}::uuid)` : sql``}
          ${filters.priority ? sql`AND t.priority = ${filters.priority}` : sql``}
          AND t.created_at >= gs.bucket_start
          AND t.created_at < gs.bucket_start + ${sql.raw(intervalSql)}::interval
      ) AS created,
      (
        SELECT COUNT(*)::int FROM tasks t
        INNER JOIN boards b ON b.id = t.board_id
        INNER JOIN workspaces w ON w.id = b.workspace_id
        WHERE w.org_id = ${orgId}::uuid
          ${filters.workspaceId ? sql`AND b.workspace_id = ${filters.workspaceId}::uuid` : sql``}
          ${filters.boardId ? sql`AND b.id = ${filters.boardId}::uuid` : sql``}
          ${assigneeExistsFilter}
          ${filters.customerId ? sql`AND EXISTS (SELECT 1 FROM task_customers tc WHERE tc.task_id = t.id AND tc.customer_id = ${filters.customerId}::uuid)` : sql``}
          ${filters.priority ? sql`AND t.priority = ${filters.priority}` : sql``}
          AND t.completed_at IS NOT NULL
          AND t.completed_at >= gs.bucket_start
          AND t.completed_at < gs.bucket_start + ${sql.raw(intervalSql)}::interval
      ) AS completed
    FROM generate_series(
      ${rangeStartIso}::timestamptz,
      ${rangeEndIso}::timestamptz,
      ${sql.raw(intervalSql)}::interval
    ) AS gs(bucket_start)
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
    WHERE w.org_id = ${orgId}::uuid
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
      (
        SELECT ta2.user_id::text
        FROM task_assignees ta2
        WHERE ta2.task_id = t.id
        ORDER BY ta2.created_at ASC
        LIMIT 1
      ) AS assignee_user_id,
      (
        SELECT string_agg(p2.display_name, ', ' ORDER BY p2.display_name)
        FROM task_assignees ta2
        INNER JOIN profiles p2 ON p2.user_id = ta2.user_id
        WHERE ta2.task_id = t.id
      ) AS assignee_display_name,
      (
        SELECT tc2.customer_id::text
        FROM task_customers tc2
        WHERE tc2.task_id = t.id
        ORDER BY tc2.created_at ASC
        LIMIT 1
      ) AS customer_id,
      (
        SELECT string_agg(cu2.customer_name, ', ' ORDER BY cu2.customer_name)
        FROM task_customers tc2
        INNER JOIN customers cu2 ON cu2.id = tc2.customer_id
        WHERE tc2.task_id = t.id
      ) AS customer_name,
      t.due_date::text AS due_date,
      t.completed_at::text AS completed_at,
      t.created_at::text AS created_at
    FROM tasks t
    INNER JOIN boards b ON b.id = t.board_id
    INNER JOIN columns c ON c.id = t.column_id
    INNER JOIN workspaces w ON w.id = b.workspace_id
    WHERE w.org_id = ${orgId}::uuid
      ${filters.workspaceId ? sql`AND b.workspace_id = ${filters.workspaceId}::uuid` : sql``}
      ${filters.boardId ? sql`AND b.id = ${filters.boardId}::uuid` : sql``}
      ${assigneeExistsFilter}
      ${filters.customerId ? sql`AND EXISTS (SELECT 1 FROM task_customers tc WHERE tc.task_id = t.id AND tc.customer_id = ${filters.customerId}::uuid)` : sql``}
      ${filters.priority ? sql`AND t.priority = ${filters.priority}` : sql``}
      ${statusFilter}
    ORDER BY t.updated_at DESC
    LIMIT 100
  `);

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
      tasks: (Array.from(taskRows) as any[]).map((r) => ({
        id: r.id,
        title: r.title,
        boardId: r.board_id,
        boardName: r.board_name,
        workspaceId: r.workspace_id,
        workspaceName: r.workspace_name,
        columnName: r.column_name,
        priority: r.priority,
        assigneeUserId: r.assignee_user_id,
        assigneeDisplayName: r.assignee_display_name,
        customerId: r.customer_id,
        customerName: r.customer_name,
        dueDate: r.due_date,
        completedAt: r.completed_at,
        createdAt: r.created_at,
      })),
      tasksTotal: (Array.from(taskRows) as any[]).length,
      tasksPage: 1,
      tasksPageSize: 100,
    },
  };
}
