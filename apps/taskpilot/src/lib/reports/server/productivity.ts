import { db } from "@/data/store";
import { sql } from "drizzle-orm";
import { formatBucketLabel, intervalSqlForGranularity, resolveReportRange } from "@/lib/reports/utils";
import type { ProductivityReportData, ReportCommonFilters } from "@/lib/reports/types";

export async function fetchProductivityReport(params: {
  orgId: string;
  filters: ReportCommonFilters;
  now: Date;
}): Promise<{ data: ProductivityReportData; meta: { rangeStart: string; rangeEnd: string } }> {
  const { orgId, filters, now } = params;
  const range = resolveReportRange({ rangePreset: filters.rangePreset, fromIso: filters.from, toIso: filters.to, now });
  const rangeStartIso = range.rangeStart.toISOString();
  const rangeEndIso = range.rangeEnd.toISOString();
  const intervalSql = intervalSqlForGranularity(filters.granularity);

  const assigneeExistsFilter = filters.assigneeUserId
    ? sql`AND EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id AND ta.user_id = ${filters.assigneeUserId}::uuid)`
    : sql``;
  const assigneeJoinFilter = filters.assigneeUserId
    ? sql`AND ta.user_id = ${filters.assigneeUserId}::uuid`
    : sql``;

  const trendRes = await db.execute<any>(sql`
    SELECT gs.bucket_start::text AS bucket_start,
      (
        SELECT COUNT(*)::int FROM tasks t
        INNER JOIN boards b ON b.id = t.board_id
        INNER JOIN workspaces ws ON ws.id = b.workspace_id
        WHERE ws.org_id = ${orgId}::uuid
          ${filters.workspaceId ? sql`AND ws.id = ${filters.workspaceId}::uuid` : sql``}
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
        INNER JOIN workspaces ws ON ws.id = b.workspace_id
        WHERE ws.org_id = ${orgId}::uuid
          ${filters.workspaceId ? sql`AND ws.id = ${filters.workspaceId}::uuid` : sql``}
          ${filters.boardId ? sql`AND b.id = ${filters.boardId}::uuid` : sql``}
          ${assigneeExistsFilter}
          ${filters.customerId ? sql`AND EXISTS (SELECT 1 FROM task_customers tc WHERE tc.task_id = t.id AND tc.customer_id = ${filters.customerId}::uuid)` : sql``}
          ${filters.priority ? sql`AND t.priority = ${filters.priority}` : sql``}
          AND t.completed_at IS NOT NULL
          AND t.completed_at >= gs.bucket_start
          AND t.completed_at < gs.bucket_start + ${sql.raw(intervalSql)}::interval
      ) AS completed
    FROM generate_series(${rangeStartIso}::timestamptz, ${rangeEndIso}::timestamptz, ${sql.raw(intervalSql)}::interval) AS gs(bucket_start)
    ORDER BY gs.bucket_start ASC
  `);

  const assigneeRes = await db.execute<any>(sql`
    SELECT
      ta.user_id::text AS user_id,
      p.display_name AS display_name,
      COUNT(*) FILTER (WHERE t.created_at >= ${rangeStartIso}::timestamptz AND t.created_at <= ${rangeEndIso}::timestamptz)::int AS created_in_range,
      COUNT(*) FILTER (WHERE t.completed_at IS NOT NULL AND t.completed_at >= ${rangeStartIso}::timestamptz AND t.completed_at <= ${rangeEndIso}::timestamptz)::int AS completed_in_range,
      COALESCE(AVG(EXTRACT(EPOCH FROM (t.completed_at - t.created_at)) / 3600) FILTER (WHERE t.completed_at IS NOT NULL AND t.completed_at >= ${rangeStartIso}::timestamptz AND t.completed_at <= ${rangeEndIso}::timestamptz), 0)::numeric AS avg_cycle_hours
    FROM tasks t
    INNER JOIN boards b ON b.id = t.board_id
    INNER JOIN workspaces ws ON ws.id = b.workspace_id
    INNER JOIN task_assignees ta ON ta.task_id = t.id
    LEFT JOIN profiles p ON p.user_id = ta.user_id
    WHERE ws.org_id = ${orgId}::uuid
      ${filters.workspaceId ? sql`AND ws.id = ${filters.workspaceId}::uuid` : sql``}
      ${filters.boardId ? sql`AND b.id = ${filters.boardId}::uuid` : sql``}
      ${assigneeJoinFilter}
      ${filters.customerId ? sql`AND EXISTS (SELECT 1 FROM task_customers tc WHERE tc.task_id = t.id AND tc.customer_id = ${filters.customerId}::uuid)` : sql``}
      ${filters.priority ? sql`AND t.priority = ${filters.priority}` : sql``}
    GROUP BY ta.user_id, p.display_name
    ORDER BY completed_in_range DESC, created_in_range DESC
    LIMIT 25
  `);

  const summaryRes = await db.execute<any>(sql`
    SELECT
      COUNT(*) FILTER (WHERE t.created_at >= ${rangeStartIso}::timestamptz AND t.created_at <= ${rangeEndIso}::timestamptz)::int AS created_in_range,
      COUNT(*) FILTER (WHERE t.completed_at IS NOT NULL AND t.completed_at >= ${rangeStartIso}::timestamptz AND t.completed_at <= ${rangeEndIso}::timestamptz)::int AS completed_in_range,
      COALESCE(AVG(EXTRACT(EPOCH FROM (t.completed_at - t.created_at)) / 3600) FILTER (WHERE t.completed_at IS NOT NULL AND t.completed_at >= ${rangeStartIso}::timestamptz AND t.completed_at <= ${rangeEndIso}::timestamptz), 0)::numeric AS avg_cycle_hours
    FROM tasks t
    INNER JOIN boards b ON b.id = t.board_id
    INNER JOIN workspaces ws ON ws.id = b.workspace_id
    WHERE ws.org_id = ${orgId}::uuid
      ${filters.workspaceId ? sql`AND ws.id = ${filters.workspaceId}::uuid` : sql``}
      ${filters.boardId ? sql`AND b.id = ${filters.boardId}::uuid` : sql``}
      ${assigneeExistsFilter}
      ${filters.customerId ? sql`AND EXISTS (SELECT 1 FROM task_customers tc WHERE tc.task_id = t.id AND tc.customer_id = ${filters.customerId}::uuid)` : sql``}
      ${filters.priority ? sql`AND t.priority = ${filters.priority}` : sql``}
  `);
  const s = (Array.from(summaryRes)[0] as any) ?? {};

  return {
    meta: { rangeStart: rangeStartIso, rangeEnd: rangeEndIso },
    data: {
      summary: {
        createdInRange: Number(s.created_in_range ?? 0),
        completedInRange: Number(s.completed_in_range ?? 0),
        avgCycleTimeHours: Number(s.avg_cycle_hours ?? 0),
      },
      trendSeries: (Array.from(trendRes) as any[]).map((r) => ({
        bucketStart: r.bucket_start,
        bucketLabel: formatBucketLabel(r.bucket_start, filters.granularity),
        created: Number(r.created ?? 0),
        completed: Number(r.completed ?? 0),
      })),
      byAssignee: (Array.from(assigneeRes) as any[]).map((r) => ({
        userId: r.user_id,
        displayName: r.display_name,
        createdInRange: Number(r.created_in_range ?? 0),
        completedInRange: Number(r.completed_in_range ?? 0),
        avgCycleTimeHours: Number(r.avg_cycle_hours ?? 0),
      })),
    },
  };
}
