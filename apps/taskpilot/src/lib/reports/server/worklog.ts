import { db } from "@/data/store";
import { sql } from "drizzle-orm";
import { formatBucketLabel, intervalSqlForGranularity, resolveReportRange } from "@/lib/reports/utils";
import type { ReportCommonFilters, WorklogReportData } from "@/lib/reports/types";

export async function fetchWorklogReport(params: {
  orgId: string;
  filters: ReportCommonFilters;
  now: Date;
}): Promise<{ data: WorklogReportData; meta: { rangeStart: string; rangeEnd: string } }> {
  const { orgId, filters, now } = params;
  const range = resolveReportRange({ rangePreset: filters.rangePreset, fromIso: filters.from, toIso: filters.to, now });
  const rangeStartIso = range.rangeStart.toISOString();
  const rangeEndIso = range.rangeEnd.toISOString();
  const intervalSql = intervalSqlForGranularity(filters.granularity);

  const [summaryRes, assigneesRes, topTasksRes, trendRes] = await Promise.all([
    db.execute<any>(sql`
      SELECT COALESCE(SUM(w.minutes_spent),0)::int AS total_logged_minutes,
        COUNT(w.id)::int AS worklog_count,
        COUNT(DISTINCT w.task_id)::int AS task_count_with_logged_time
      FROM task_worklogs w
      INNER JOIN tasks t ON t.id = w.task_id
      INNER JOIN boards b ON b.id = t.board_id
      INNER JOIN workspaces ws ON ws.id = b.workspace_id
      WHERE coalesce(w.org_id, ws.org_id) = ${orgId}::uuid
        ${filters.workspaceId ? sql`AND ws.id = ${filters.workspaceId}::uuid` : sql``}
        ${filters.boardId ? sql`AND b.id = ${filters.boardId}::uuid` : sql``}
        ${filters.authorUserId ? sql`AND w.author_user_id = ${filters.authorUserId}::uuid` : sql``}
        ${filters.customerId ? sql`AND EXISTS (SELECT 1 FROM task_customers tc WHERE tc.task_id = t.id AND tc.customer_id = ${filters.customerId}::uuid)` : sql``}
        ${filters.priority ? sql`AND t.priority = ${filters.priority}` : sql``}
        AND w.started_at >= ${rangeStartIso}::timestamptz
        AND w.started_at <= ${rangeEndIso}::timestamptz
    `),

    db.execute<any>(sql`
      SELECT w.author_user_id::text AS user_id, p.display_name AS display_name,
        COALESCE(SUM(w.minutes_spent),0)::int AS logged_minutes,
        COUNT(w.id)::int AS worklog_count
      FROM task_worklogs w
      INNER JOIN tasks t ON t.id = w.task_id
      INNER JOIN boards b ON b.id = t.board_id
      INNER JOIN workspaces ws ON ws.id = b.workspace_id
      LEFT JOIN profiles p ON p.user_id = w.author_user_id
      WHERE coalesce(w.org_id, ws.org_id) = ${orgId}::uuid
        ${filters.workspaceId ? sql`AND ws.id = ${filters.workspaceId}::uuid` : sql``}
        ${filters.boardId ? sql`AND b.id = ${filters.boardId}::uuid` : sql``}
        ${filters.authorUserId ? sql`AND w.author_user_id = ${filters.authorUserId}::uuid` : sql``}
        ${filters.customerId ? sql`AND EXISTS (SELECT 1 FROM task_customers tc WHERE tc.task_id = t.id AND tc.customer_id = ${filters.customerId}::uuid)` : sql``}
        ${filters.priority ? sql`AND t.priority = ${filters.priority}` : sql``}
        AND w.started_at >= ${rangeStartIso}::timestamptz
        AND w.started_at <= ${rangeEndIso}::timestamptz
      GROUP BY w.author_user_id, p.display_name
      ORDER BY logged_minutes DESC
      LIMIT 20
    `),

    db.execute<any>(sql`
      SELECT t.id::text AS task_id, t.title AS task_title, b.id::text AS board_id, b.name AS board_name,
        COALESCE(SUM(w.minutes_spent),0)::int AS logged_minutes,
        COUNT(w.id)::int AS worklog_count,
        MAX(w.started_at)::text AS last_logged_at
      FROM task_worklogs w
      INNER JOIN tasks t ON t.id = w.task_id
      INNER JOIN boards b ON b.id = t.board_id
      INNER JOIN workspaces ws ON ws.id = b.workspace_id
      WHERE coalesce(w.org_id, ws.org_id) = ${orgId}::uuid
        ${filters.workspaceId ? sql`AND ws.id = ${filters.workspaceId}::uuid` : sql``}
        ${filters.boardId ? sql`AND b.id = ${filters.boardId}::uuid` : sql``}
        ${filters.authorUserId ? sql`AND w.author_user_id = ${filters.authorUserId}::uuid` : sql``}
        ${filters.customerId ? sql`AND EXISTS (SELECT 1 FROM task_customers tc WHERE tc.task_id = t.id AND tc.customer_id = ${filters.customerId}::uuid)` : sql``}
        ${filters.priority ? sql`AND t.priority = ${filters.priority}` : sql``}
        AND w.started_at >= ${rangeStartIso}::timestamptz
        AND w.started_at <= ${rangeEndIso}::timestamptz
      GROUP BY t.id, t.title, b.id, b.name
      ORDER BY logged_minutes DESC
      LIMIT 8
    `),

    db.execute<any>(sql`
      WITH date_buckets AS (
        SELECT generate_series(
          ${rangeStartIso}::timestamptz,
          ${rangeEndIso}::timestamptz,
          ${sql.raw(intervalSql)}::interval
        ) AS bucket_start
      ),
      worklog_agg AS (
        SELECT
          date_bin(${sql.raw(intervalSql)}::interval, w.started_at, ${rangeStartIso}::timestamptz) AS bucket_start,
          COALESCE(SUM(w.minutes_spent), 0)::int AS logged_minutes
        FROM task_worklogs w
        INNER JOIN tasks t ON t.id = w.task_id
        INNER JOIN boards b ON b.id = t.board_id
        INNER JOIN workspaces ws ON ws.id = b.workspace_id
        WHERE coalesce(w.org_id, ws.org_id) = ${orgId}::uuid
          ${filters.workspaceId ? sql`AND ws.id = ${filters.workspaceId}::uuid` : sql``}
          ${filters.boardId ? sql`AND b.id = ${filters.boardId}::uuid` : sql``}
          ${filters.authorUserId ? sql`AND w.author_user_id = ${filters.authorUserId}::uuid` : sql``}
          ${filters.customerId ? sql`AND EXISTS (SELECT 1 FROM task_customers tc WHERE tc.task_id = t.id AND tc.customer_id = ${filters.customerId}::uuid)` : sql``}
          ${filters.priority ? sql`AND t.priority = ${filters.priority}` : sql``}
          AND w.started_at >= ${rangeStartIso}::timestamptz
          AND w.started_at <= ${rangeEndIso}::timestamptz
        GROUP BY 1
      )
      SELECT
        gs.bucket_start::text AS bucket_start,
        COALESCE(wa.logged_minutes, 0)::int AS logged_minutes
      FROM date_buckets gs
      LEFT JOIN worklog_agg wa ON wa.bucket_start = gs.bucket_start
      ORDER BY gs.bucket_start ASC
    `),
  ]);

  const summary = (Array.from(summaryRes)[0] as any) ?? {};
  const worklogCount = Number(summary.worklog_count ?? 0);
  const totalLoggedMinutes = Number(summary.total_logged_minutes ?? 0);
  return {
    meta: { rangeStart: rangeStartIso, rangeEnd: rangeEndIso },
    data: {
      summary: {
        totalLoggedMinutes,
        worklogCount,
        taskCountWithLoggedTime: Number(summary.task_count_with_logged_time ?? 0),
        averageMinutesPerEntry: worklogCount > 0 ? Math.round(totalLoggedMinutes / worklogCount) : 0,
      },
      assignees: (Array.from(assigneesRes) as any[]).map((r) => ({
        userId: r.user_id,
        displayName: r.display_name,
        loggedMinutes: Number(r.logged_minutes ?? 0),
        worklogCount: Number(r.worklog_count ?? 0),
      })),
      topTasks: (Array.from(topTasksRes) as any[]).map((r) => ({
        taskId: r.task_id,
        taskTitle: r.task_title,
        boardId: r.board_id,
        boardName: r.board_name,
        loggedMinutes: Number(r.logged_minutes ?? 0),
        worklogCount: Number(r.worklog_count ?? 0),
        lastLoggedAt: r.last_logged_at,
      })),
      trendSeries: (Array.from(trendRes) as any[]).map((r) => ({
        bucketStart: r.bucket_start,
        bucketLabel: formatBucketLabel(r.bucket_start, filters.granularity),
        loggedMinutes: Number(r.logged_minutes ?? 0),
      })),
    },
  };
}
