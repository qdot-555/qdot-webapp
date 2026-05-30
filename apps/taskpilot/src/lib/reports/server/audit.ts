import { db } from "@/data/store";
import { sql } from "drizzle-orm";
import { resolveReportRange } from "@/lib/reports/utils";
import type { AuditReportData, ReportCommonFilters } from "@/lib/reports/types";

export async function fetchAuditReport(params: {
  orgId: string;
  filters: ReportCommonFilters & { entityType: string | null; action: string | null; page: number; pageSize: number };
  now: Date;
}): Promise<{ data: AuditReportData; meta: { rangeStart: string; rangeEnd: string } }> {
  const { orgId, filters, now } = params;
  const range = resolveReportRange({ rangePreset: filters.rangePreset, fromIso: filters.from, toIso: filters.to, now });
  const rangeStartIso = range.rangeStart.toISOString();
  const rangeEndIso = range.rangeEnd.toISOString();
  const offset = Math.max(0, (filters.page - 1) * filters.pageSize);

  const rowsRes = await db.execute<any>(sql`
    SELECT a.id::text AS id, a.actor_user_id::text AS actor_user_id, p.display_name AS actor_display_name,
      a.entity_type AS entity_type, a.entity_id::text AS entity_id, a.action AS action, a.meta AS meta,
      a.created_at::text AS created_at, a.workspace_id::text AS workspace_id
    FROM audit_log a
    LEFT JOIN profiles p ON p.user_id = a.actor_user_id
    WHERE a.org_id = ${orgId}::uuid
      ${filters.workspaceId ? sql`AND a.workspace_id = ${filters.workspaceId}::uuid` : sql``}
      ${filters.assigneeUserId ? sql`AND a.actor_user_id = ${filters.assigneeUserId}::uuid` : sql``}
      ${filters.entityType ? sql`AND a.entity_type = ${filters.entityType}` : sql``}
      ${filters.action ? sql`AND a.action = ${filters.action}` : sql``}
      AND a.created_at >= ${rangeStartIso}::timestamptz
      AND a.created_at <= ${rangeEndIso}::timestamptz
    ORDER BY a.created_at DESC
    LIMIT ${filters.pageSize}
    OFFSET ${offset}
  `);

  const totalRes = await db.execute<any>(sql`
    SELECT COUNT(*)::int AS c
    FROM audit_log a
    WHERE a.org_id = ${orgId}::uuid
      ${filters.workspaceId ? sql`AND a.workspace_id = ${filters.workspaceId}::uuid` : sql``}
      ${filters.assigneeUserId ? sql`AND a.actor_user_id = ${filters.assigneeUserId}::uuid` : sql``}
      ${filters.entityType ? sql`AND a.entity_type = ${filters.entityType}` : sql``}
      ${filters.action ? sql`AND a.action = ${filters.action}` : sql``}
      AND a.created_at >= ${rangeStartIso}::timestamptz
      AND a.created_at <= ${rangeEndIso}::timestamptz
  `);

  const byActionRes = await db.execute<any>(sql`
    SELECT a.action AS key, a.action AS label, COUNT(*)::int AS value
    FROM audit_log a
    WHERE a.org_id = ${orgId}::uuid
      AND a.created_at >= ${rangeStartIso}::timestamptz
      AND a.created_at <= ${rangeEndIso}::timestamptz
    GROUP BY a.action
    ORDER BY value DESC
    LIMIT 12
  `);

  const byActorRes = await db.execute<any>(sql`
    SELECT a.actor_user_id::text AS key, COALESCE(p.display_name, a.actor_user_id::text) AS label, COUNT(*)::int AS value
    FROM audit_log a
    LEFT JOIN profiles p ON p.user_id = a.actor_user_id
    WHERE a.org_id = ${orgId}::uuid
      AND a.created_at >= ${rangeStartIso}::timestamptz
      AND a.created_at <= ${rangeEndIso}::timestamptz
    GROUP BY a.actor_user_id, p.display_name
    ORDER BY value DESC
    LIMIT 12
  `);

  return {
    meta: { rangeStart: rangeStartIso, rangeEnd: rangeEndIso },
    data: {
      byAction: (Array.from(byActionRes) as any[]).map((r) => ({ key: r.key, label: r.label, value: Number(r.value ?? 0) })),
      byActor: (Array.from(byActorRes) as any[]).map((r) => ({ key: r.key, label: r.label, value: Number(r.value ?? 0) })),
      rows: (Array.from(rowsRes) as any[]).map((r) => ({
        id: r.id,
        actorUserId: r.actor_user_id,
        actorDisplayName: r.actor_display_name,
        entityType: r.entity_type,
        entityId: r.entity_id,
        action: r.action,
        meta: r.meta,
        createdAt: r.created_at,
        workspaceId: r.workspace_id,
      })),
      total: Number((Array.from(totalRes)[0] as any)?.c ?? 0),
      page: filters.page,
      pageSize: filters.pageSize,
    },
  };
}
