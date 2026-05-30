import { db } from "@/data/store";
import { boards, workspaces } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { getUtcWorkloadBounds } from "@/lib/workload/bucketing";
import type { ReportGranularity, ReportRangePreset } from "@/lib/reports/types";

const RANGE_DAYS: Record<Exclude<ReportRangePreset, "custom">, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
  "365d": 365,
};

export type ResolvedRange = {
  rangeStart: Date;
  rangeEnd: Date;
  startOfTodayUtc: Date;
  windowEndUtc: Date;
};

/**
 * All organization-type workspace IDs for the org (for cross-workspace reporting).
 */
export async function listOrgWorkspaceIds(orgId: string): Promise<string[]> {
  const rows = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(and(eq(workspaces.orgId, orgId), eq(workspaces.type, "organization")));
  return rows.map((r) => r.id);
}

export function resolveReportRange(params: {
  rangePreset: ReportRangePreset;
  fromIso: string | null;
  toIso: string | null;
  now: Date;
}): ResolvedRange {
  const { rangePreset, fromIso, toIso, now } = params;
  const { startOfTodayUtc, windowEndUtc } = getUtcWorkloadBounds(now);

  if (rangePreset === "custom" && fromIso && toIso) {
    const rangeStart = new Date(fromIso);
    const rangeEnd = new Date(toIso);
    return { rangeStart, rangeEnd, startOfTodayUtc, windowEndUtc };
  }

  const days = RANGE_DAYS[rangePreset === "custom" ? "30d" : rangePreset];
  const rangeEnd = new Date(now);
  const rangeStart = new Date(now);
  rangeStart.setUTCDate(rangeStart.getUTCDate() - (days - 1));
  rangeStart.setUTCHours(0, 0, 0, 0);
  rangeEnd.setUTCHours(23, 59, 59, 999);
  return { rangeStart, rangeEnd, startOfTodayUtc, windowEndUtc };
}

export function intervalSqlForGranularity(granularity: ReportGranularity): string {
  return granularity === "week" ? "'7 days'" : "'1 day'";
}

export function formatBucketLabel(bucketStart: string, granularity: ReportGranularity): string {
  const date = new Date(bucketStart);
  const formatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
  return formatter.format(date);
}

/** Validate workspaceId belongs to org; returns null if invalid or not in list. */
export function normalizeWorkspaceScope(
  workspaceId: string | null,
  orgWorkspaceIds: string[]
): string[] {
  if (!workspaceId) return orgWorkspaceIds;
  if (!orgWorkspaceIds.includes(workspaceId)) return [];
  return [workspaceId];
}

/** True if the board belongs to an organization workspace under `orgId`. */
export async function validateBoardInOrg(boardId: string, orgId: string): Promise<boolean> {
  const rows = await db
    .select({ id: boards.id })
    .from(boards)
    .innerJoin(workspaces, eq(workspaces.id, boards.workspaceId))
    .where(
      and(eq(boards.id, boardId), eq(workspaces.orgId, orgId), eq(workspaces.type, "organization"))
    )
    .limit(1);
  return rows.length > 0;
}

/** True if the workspace is an org workspace for `orgId`. */
export async function validateWorkspaceInOrg(workspaceId: string, orgId: string): Promise<boolean> {
  const rows = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(
      and(
        eq(workspaces.id, workspaceId),
        eq(workspaces.orgId, orgId),
        eq(workspaces.type, "organization")
      )
    )
    .limit(1);
  return rows.length > 0;
}
