import { db } from "@/data/store";
import { boards, columns, memberships, profiles, workloadCapacityProfiles, workspaces } from "@/db/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import { ownOrgAssigneeSql } from "@/lib/tasks/own-assignee-sql";
import type { WorkspaceContext } from "@/lib/auth";
import { canViewAllTasks } from "@/lib/auth/roles";
import { getUtcWorkloadBounds } from "@/lib/workload/bucketing";
import type {
  WorkloadAssigneeRow,
  WorkloadBreakdownItem,
  WorkloadBucketKey,
  WorkloadCapacityRow,
  WorkloadDrilldownAssignee,
  WorkloadDrilldownPreview,
  WorkloadFilters,
  WorkloadPriorityKey,
  WorkloadRangePreset,
  WorkloadTaskPreview,
  WorkloadTimeAssigneeRow,
  WorkloadTimeTaskRow,
  WorkloadTimeTrendPoint,
  WorkloadTrendGranularity,
  WorkloadTrendPoint,
} from "@/lib/workload/types";

type MemberRow = { userId: string; displayName: string | null; avatarUrl: string | null };

type SqlAggRow = {
  assignee_user_id: string;
  total_in_scope: number;
  open_total: number;
  overdue: number;
  no_due_date: number;
  due_within_7_days: number;
  due_later: number;
  completed: number;
  p_low: number;
  p_medium: number;
  p_high: number;
  p_urgent: number;
};

type SqlPreviewRow = {
  assignee_user_id: string;
  id: string;
  title: string;
  board_id: string;
  board_name: string;
  column_id: string;
  column_name: string;
  assignee_display_name: string | null;
  priority: WorkloadPriorityKey;
  due_date: string | null;
  completed_at: string | null;
};

type SqlTrendRow = {
  bucket_start: string;
  open_tasks: number;
  overdue_tasks: number;
  completed_tasks: number;
  created_tasks: number;
};

type SqlTimeSummaryRow = {
  total_logged_minutes: number;
  worklog_count: number;
  task_count_with_logged_time: number;
};

type SqlTimeAssigneeAggRow = {
  user_id: string;
  display_name: string | null;
  avatar_url: string | null;
  logged_minutes: number;
  worklog_count: number;
};

type SqlTimeTrendRow = {
  bucket_start: string;
  logged_minutes: number;
};

type SqlTimeTaskRow = {
  task_id: string;
  task_title: string;
  board_id: string;
  board_name: string;
  logged_minutes: number;
  worklog_count: number;
  last_logged_at: string | null;
};

type SqlDrilldownRow = {
  id: string;
  title: string;
  board_id: string;
  board_name: string;
  column_id: string;
  column_name: string;
  assignee_user_id: string | null;
  assignee_display_name: string | null;
  assignee_avatar_url: string | null;
  priority: WorkloadPriorityKey;
  due_date: string | null;
  completed_at: string | null;
};

const DEFAULT_WEEKLY_TASK_CAPACITY = 12;
const RANGE_DAYS: Record<WorkloadRangePreset, number> = {
  "7d": 7,
  "14d": 14,
  "30d": 30,
  "90d": 90,
};

async function listWorkspaceMembers(workspace: WorkspaceContext): Promise<MemberRow[]> {
  if (workspace.workspaceType === "personal") {
    const [ws] = await db
      .select({ ownerUserId: workspaces.ownerUserId })
      .from(workspaces)
      .where(eq(workspaces.id, workspace.workspaceId))
      .limit(1);
    if (!ws?.ownerUserId) return [];
    const [owner] = await db
      .select({
        userId: profiles.userId,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
      })
      .from(profiles)
      .where(eq(profiles.userId, ws.ownerUserId))
      .limit(1);
    return owner ? [{ userId: owner.userId, displayName: owner.displayName, avatarUrl: owner.avatarUrl }] : [];
  }

  const members = await db
    .select({
      userId: memberships.userId,
      displayName: profiles.displayName,
      avatarUrl: profiles.avatarUrl,
    })
    .from(memberships)
    .leftJoin(profiles, eq(profiles.userId, memberships.userId))
    .where(and(eq(memberships.orgId, workspace.orgId!), eq(memberships.status, "active")));

  return members.map((m) => ({
    userId: m.userId,
    displayName: m.displayName,
    avatarUrl: m.avatarUrl,
  }));
}

function getRangeStart(now: Date, rangePreset: WorkloadRangePreset): Date {
  const days = RANGE_DAYS[rangePreset];
  const start = new Date(now);
  start.setUTCDate(start.getUTCDate() - (days - 1));
  start.setUTCHours(0, 0, 0, 0);
  return start;
}

function effectiveCapacityFor(weeklyTaskCapacity: number, availabilityPercent: number): number {
  return Math.max(0, Math.round((weeklyTaskCapacity * availabilityPercent) / 100));
}

function utilizationFor(total: number, effectiveCapacity: number): number {
  if (effectiveCapacity <= 0) return total > 0 ? 100 : 0;
  return Math.round((total / effectiveCapacity) * 100);
}

function riskFor(utilizationPercent: number): "balanced" | "watch" | "overloaded" {
  if (utilizationPercent >= 100) return "overloaded";
  if (utilizationPercent >= 75) return "watch";
  return "balanced";
}

function metricLabelForBucket(bucket: WorkloadBucketKey): string {
  switch (bucket) {
    case "overdue":
      return "Overdue tasks";
    case "dueWithin7Days":
      return "Due in the next 7 days";
    case "dueLater":
      return "Due later";
    case "noDueDate":
      return "No due date";
    case "completed":
      return "Completed tasks";
    case "allOpen":
    default:
      return "Open assigned tasks";
  }
}

function buildTaskPreview(row: SqlPreviewRow): WorkloadTaskPreview {
  return {
    id: row.id,
    title: row.title,
    boardId: row.board_id,
    boardName: row.board_name,
    columnId: row.column_id,
    columnName: row.column_name,
    assigneeUserId: row.assignee_user_id,
    assigneeDisplayName: row.assignee_display_name,
    priority: row.priority,
    dueDate: row.due_date,
    completedAt: row.completed_at,
  };
}

async function ensureCapacityProfiles(workspaceId: string, memberIds: string[]) {
  if (memberIds.length === 0) return;
  await db
    .insert(workloadCapacityProfiles)
    .values(
      memberIds.map((userId) => ({
        workspaceId,
        userId,
        weeklyTaskCapacity: DEFAULT_WEEKLY_TASK_CAPACITY,
        availabilityPercent: 100,
      }))
    )
    .onConflictDoNothing();
}

function formatBucketLabel(bucketStart: string, granularity: WorkloadTrendGranularity): string {
  const date = new Date(bucketStart);
  const formatter =
    granularity === "week"
      ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" })
      : new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
  return formatter.format(date);
}

function buildBreakdowns(assignees: WorkloadAssigneeRow[]): {
  urgencyBreakdown: WorkloadBreakdownItem[];
  priorityBreakdown: WorkloadBreakdownItem[];
} {
  const totals = assignees.reduce(
    (acc, row) => {
      acc.overdue += row.overdue;
      acc.dueWithin7Days += row.dueWithin7Days;
      acc.dueLater += row.dueLater;
      acc.noDueDate += row.noDueDate;
      acc.low += row.priority.low;
      acc.medium += row.priority.medium;
      acc.high += row.priority.high;
      acc.urgent += row.priority.urgent;
      return acc;
    },
    {
      overdue: 0,
      dueWithin7Days: 0,
      dueLater: 0,
      noDueDate: 0,
      low: 0,
      medium: 0,
      high: 0,
      urgent: 0,
    }
  );

  return {
    urgencyBreakdown: [
      { key: "overdue", label: "Overdue", value: totals.overdue },
      { key: "dueWithin7Days", label: "Due next 7d", value: totals.dueWithin7Days },
      { key: "dueLater", label: "Later", value: totals.dueLater },
      { key: "noDueDate", label: "No due date", value: totals.noDueDate },
    ],
    priorityBreakdown: [
      { key: "low", label: "Low", value: totals.low },
      { key: "medium", label: "Medium", value: totals.medium },
      { key: "high", label: "High", value: totals.high },
      { key: "urgent", label: "Urgent", value: totals.urgent },
    ],
  };
}

export async function fetchWorkloadForWorkspace(params: {
  workspace: WorkspaceContext;
  filters: WorkloadFilters;
  now: Date;
  /** Authenticated viewer — used to self-scope members/viewers. */
  viewerUserId: string;
}): Promise<{
  assignees: WorkloadAssigneeRow[];
  summary: {
    totalAssignedOpen: number;
    totalAssignedInScope: number;
    overdue: number;
    dueWithin7Days: number;
    dueLater: number;
    noDueDate: number;
    completedInRange: number;
    highPriority: number;
    urgent: number;
    unassignedOpen: number;
    tasksCreatedInRange: number;
    membersInScope: number;
    overloadedMembers: number;
    averageUtilizationPercent: number;
    cards: {
      key: "totalAssigned" | "overdue" | "dueWithin7Days" | "unassigned" | "highPriority" | "capacityRisk";
      label: string;
      value: number;
      helper: string;
      tone: "default" | "warning" | "danger";
    }[];
  };
  urgencyBreakdown: WorkloadBreakdownItem[];
  priorityBreakdown: WorkloadBreakdownItem[];
  trendSeries: WorkloadTrendPoint[];
  drilldownPreview: WorkloadDrilldownPreview[];
  capacity: {
    unit: "tasks";
    defaultWeeklyTaskCapacity: number;
    members: WorkloadCapacityRow[];
  };
  time: {
    summary: {
      totalLoggedMinutes: number;
      worklogCount: number;
      taskCountWithLoggedTime: number;
      averageMinutesPerEntry: number;
    };
    assignees: WorkloadTimeAssigneeRow[];
    trendSeries: WorkloadTimeTrendPoint[];
    topTasks: WorkloadTimeTaskRow[];
  };
  meta: {
    asOf: string;
    startOfTodayUtc: string;
    windowEndUtc: string;
  };
}> {
  const { workspace, filters, now, viewerUserId } = params;
  const canSeeAll = canViewAllTasks(workspace.role);
  // Members/viewers are locked to their own assignee slice (cannot inspect peers or unassigned).
  const assigneeUserId = canSeeAll ? filters.assigneeUserId : viewerUserId;
  const { boardId, priority, includeCompleted, rangePreset, granularity } = filters;
  const includeZeroTaskMembers = canSeeAll ? filters.includeZeroTaskMembers : false;
  const { startOfTodayUtc, windowEndUtc } = getUtcWorkloadBounds(now);
  const startOfTodayIso = startOfTodayUtc.toISOString();
  const windowEndIso = windowEndUtc.toISOString();
  const rangeStart = getRangeStart(now, rangePreset);
  const rangeStartIso = rangeStart.toISOString();
  const trendEndIso = startOfTodayUtc.toISOString();
  const timeTrendEndIso = now.toISOString();
  const intervalSql = granularity === "week" ? sql.raw("'7 days'") : sql.raw("'1 day'");

  const boardFilter = boardId ? sql`AND b.id = ${boardId}::uuid` : sql``;
  const assigneeExistsFilter = assigneeUserId
    ? sql`AND EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id AND ${ownOrgAssigneeSql} AND ta.user_id = ${assigneeUserId}::uuid)`
    : sql``;
  const assigneeJoinFilter = assigneeUserId ? sql`AND ta.user_id = ${assigneeUserId}::uuid` : sql``;
  const priorityFilter = priority ? sql`AND t.priority = ${priority}` : sql``;
  const completionScopeFilter = includeCompleted ? sql`` : sql`AND t.completed_at IS NULL`;

  const aggResult = await db.execute<SqlAggRow>(sql`
    SELECT
      ta.user_id::text AS assignee_user_id,
      COUNT(*)::int AS total_in_scope,
      COUNT(*) FILTER (WHERE t.completed_at IS NULL)::int AS open_total,
      COUNT(*) FILTER (
        WHERE t.completed_at IS NULL
          AND t.due_date IS NOT NULL
          AND t.due_date < ${startOfTodayIso}::timestamptz
      )::int AS overdue,
      COUNT(*) FILTER (WHERE t.completed_at IS NULL AND t.due_date IS NULL)::int AS no_due_date,
      COUNT(*) FILTER (
        WHERE t.completed_at IS NULL
          AND t.due_date IS NOT NULL
          AND t.due_date >= ${startOfTodayIso}::timestamptz
          AND t.due_date < ${windowEndIso}::timestamptz
      )::int AS due_within_7_days,
      COUNT(*) FILTER (
        WHERE t.completed_at IS NULL
          AND t.due_date IS NOT NULL
          AND t.due_date >= ${windowEndIso}::timestamptz
      )::int AS due_later,
      COUNT(*) FILTER (WHERE t.completed_at IS NOT NULL)::int AS completed,
      COUNT(*) FILTER (WHERE t.completed_at IS NULL AND t.priority = 'low')::int AS p_low,
      COUNT(*) FILTER (WHERE t.completed_at IS NULL AND t.priority = 'medium')::int AS p_medium,
      COUNT(*) FILTER (WHERE t.completed_at IS NULL AND t.priority = 'high')::int AS p_high,
      COUNT(*) FILTER (WHERE t.completed_at IS NULL AND t.priority = 'urgent')::int AS p_urgent
    FROM tasks t
    INNER JOIN boards b ON b.id = t.board_id
    INNER JOIN task_assignees ta ON ta.task_id = t.id AND ${ownOrgAssigneeSql}
    WHERE b.workspace_id = ${workspace.workspaceId}::uuid
      ${boardFilter}
      ${assigneeJoinFilter}
      ${priorityFilter}
      ${completionScopeFilter}
    GROUP BY ta.user_id
  `);
  const aggRows = Array.from(aggResult) as unknown as SqlAggRow[];

  let unassignedOpen = 0;
  if (canSeeAll) {
    const unassignedResult = await db.execute<{ c: number }>(sql`
      SELECT COUNT(*) FILTER (WHERE t.completed_at IS NULL)::int AS c
      FROM tasks t
      INNER JOIN boards b ON b.id = t.board_id
      WHERE b.workspace_id = ${workspace.workspaceId}::uuid
        AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id AND ${ownOrgAssigneeSql})
        ${boardFilter}
        ${priorityFilter}
        ${completionScopeFilter}
    `);
    unassignedOpen = Number((Array.from(unassignedResult)[0] as { c: number } | undefined)?.c ?? 0);
  }

  const byUserId = new Map<string, SqlAggRow>();
  for (const row of aggRows) byUserId.set(row.assignee_user_id, row);

  const workspaceMembers = includeZeroTaskMembers || assigneeUserId ? await listWorkspaceMembers(workspace) : [];
  let memberIds = includeZeroTaskMembers ? workspaceMembers.map((m) => m.userId) : [...byUserId.keys()];
  if (assigneeUserId) {
    memberIds = includeZeroTaskMembers ? memberIds.filter((id) => id === assigneeUserId) : [assigneeUserId];
  }
  memberIds = [...new Set(memberIds)];

  const profileById = new Map<string, { displayName: string | null; avatarUrl: string | null }>();
  if (memberIds.length > 0) {
    const profs = await db
      .select({
        userId: profiles.userId,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
      })
      .from(profiles)
      .where(inArray(profiles.userId, memberIds));
    for (const p of profs) {
      profileById.set(p.userId, { displayName: p.displayName, avatarUrl: p.avatarUrl });
    }
  }

  await ensureCapacityProfiles(workspace.workspaceId, memberIds);
  const capacityProfiles =
    memberIds.length > 0
      ? await db
          .select({
            userId: workloadCapacityProfiles.userId,
            weeklyTaskCapacity: workloadCapacityProfiles.weeklyTaskCapacity,
            availabilityPercent: workloadCapacityProfiles.availabilityPercent,
          })
          .from(workloadCapacityProfiles)
          .where(
            and(
              eq(workloadCapacityProfiles.workspaceId, workspace.workspaceId),
              inArray(workloadCapacityProfiles.userId, memberIds)
            )
          )
      : [];
  const capacityProfileById = new Map(
    capacityProfiles.map((row) => [
      row.userId,
      {
        weeklyTaskCapacity: row.weeklyTaskCapacity,
        availabilityPercent: row.availabilityPercent,
      },
    ])
  );

  const previewResult = await db.execute<SqlPreviewRow>(sql`
    SELECT *
    FROM (
      SELECT
        ta.user_id::text AS assignee_user_id,
        t.id::text AS id,
        t.title AS title,
        b.id::text AS board_id,
        b.name AS board_name,
        c.id::text AS column_id,
        c.name AS column_name,
        p.display_name AS assignee_display_name,
        t.priority::text AS priority,
        t.due_date::text AS due_date,
        t.completed_at::text AS completed_at,
        ROW_NUMBER() OVER (
          PARTITION BY ta.user_id
          ORDER BY
            CASE
              WHEN t.completed_at IS NULL AND t.due_date IS NOT NULL AND t.due_date < ${startOfTodayIso}::timestamptz
              THEN 0
              WHEN t.priority = 'urgent' THEN 1
              WHEN t.priority = 'high' THEN 2
              ELSE 3
            END,
            t.due_date NULLS LAST,
            t.updated_at DESC
        ) AS row_num
      FROM tasks t
      INNER JOIN boards b ON b.id = t.board_id
      INNER JOIN columns c ON c.id = t.column_id
      INNER JOIN task_assignees ta ON ta.task_id = t.id AND ${ownOrgAssigneeSql}
      LEFT JOIN profiles p ON p.user_id = ta.user_id
      WHERE b.workspace_id = ${workspace.workspaceId}::uuid
        ${boardFilter}
        ${assigneeJoinFilter}
        ${priorityFilter}
        ${completionScopeFilter}
    ) ranked
    WHERE row_num <= 3
  `);

  const previewByUserId = new Map<string, WorkloadTaskPreview[]>();
  for (const row of Array.from(previewResult) as unknown as SqlPreviewRow[]) {
    const existing = previewByUserId.get(row.assignee_user_id) ?? [];
    existing.push(buildTaskPreview(row));
    previewByUserId.set(row.assignee_user_id, existing);
  }

  const assignees: WorkloadAssigneeRow[] = memberIds.map((userId) => {
    const row = byUserId.get(userId);
    const prof = profileById.get(userId);
    const capacityProfile = capacityProfileById.get(userId) ?? {
      weeklyTaskCapacity: DEFAULT_WEEKLY_TASK_CAPACITY,
      availabilityPercent: 100,
    };
    const effectiveCapacity = effectiveCapacityFor(
      capacityProfile.weeklyTaskCapacity,
      capacityProfile.availabilityPercent
    );
    const total = Number(row?.open_total ?? 0);
    const utilizationPercent = utilizationFor(total, effectiveCapacity);
    return {
      userId,
      displayName: prof?.displayName ?? null,
      avatarUrl: prof?.avatarUrl ?? null,
      total,
      overdue: Number(row?.overdue ?? 0),
      dueWithin7Days: Number(row?.due_within_7_days ?? 0),
      dueLater: Number(row?.due_later ?? 0),
      noDueDate: Number(row?.no_due_date ?? 0),
      completed: Number(row?.completed ?? 0),
      priority: {
        low: Number(row?.p_low ?? 0),
        medium: Number(row?.p_medium ?? 0),
        high: Number(row?.p_high ?? 0),
        urgent: Number(row?.p_urgent ?? 0),
      },
      highPriorityCount: Number(row?.p_high ?? 0) + Number(row?.p_urgent ?? 0),
      utilizationPercent,
      riskLevel: riskFor(utilizationPercent),
      capacity: {
        weeklyTaskCapacity: capacityProfile.weeklyTaskCapacity,
        availabilityPercent: capacityProfile.availabilityPercent,
        effectiveCapacity,
      },
      previewTasks: previewByUserId.get(userId) ?? [],
    };
  });

  assignees.sort((a, b) => {
    if (b.utilizationPercent !== a.utilizationPercent) return b.utilizationPercent - a.utilizationPercent;
    if (b.total !== a.total) return b.total - a.total;
    return (a.displayName ?? "").localeCompare(b.displayName ?? "");
  });

  const capacityMembers: WorkloadCapacityRow[] = assignees.map((row) => {
    const effectiveCapacity = row.capacity.effectiveCapacity;
    return {
      userId: row.userId,
      displayName: row.displayName,
      avatarUrl: row.avatarUrl,
      assignedOpenTasks: row.total,
      weeklyTaskCapacity: row.capacity.weeklyTaskCapacity,
      availabilityPercent: row.capacity.availabilityPercent,
      effectiveCapacity,
      utilizationPercent: row.utilizationPercent,
      remainingCapacity: Math.max(0, effectiveCapacity - row.total),
      riskLevel: row.riskLevel,
    };
  });

  const trendResult = await db.execute<SqlTrendRow>(sql`
    WITH date_buckets AS (
      SELECT generate_series(
        ${rangeStartIso}::timestamptz,
        ${trendEndIso}::timestamptz,
        ${intervalSql}::interval
      ) AS bucket_start
    ),
    created_agg AS (
      SELECT
        date_bin(${intervalSql}::interval, t.created_at, ${rangeStartIso}::timestamptz) AS bucket_start,
        COUNT(*)::int AS created_tasks
      FROM tasks t
      INNER JOIN boards b ON b.id = t.board_id
      WHERE b.workspace_id = ${workspace.workspaceId}::uuid
        ${boardFilter}
        ${assigneeExistsFilter}
        ${priorityFilter}
        AND t.created_at >= ${rangeStartIso}::timestamptz
        AND t.created_at <= ${trendEndIso}::timestamptz
      GROUP BY 1
    ),
    completed_agg AS (
      SELECT
        date_bin(${intervalSql}::interval, t.completed_at, ${rangeStartIso}::timestamptz) AS bucket_start,
        COUNT(*)::int AS completed_tasks
      FROM tasks t
      INNER JOIN boards b ON b.id = t.board_id
      WHERE b.workspace_id = ${workspace.workspaceId}::uuid
        ${boardFilter}
        ${assigneeExistsFilter}
        ${priorityFilter}
        AND t.completed_at IS NOT NULL
        AND t.completed_at >= ${rangeStartIso}::timestamptz
        AND t.completed_at <= ${trendEndIso}::timestamptz
      GROUP BY 1
    )
    SELECT
      gs.bucket_start::text AS bucket_start,
      (
        SELECT COUNT(*)::int
        FROM tasks t
        INNER JOIN boards b ON b.id = t.board_id
        WHERE b.workspace_id = ${workspace.workspaceId}::uuid
          ${boardFilter}
          ${assigneeExistsFilter}
          ${priorityFilter}
          AND t.created_at < gs.bucket_start + ${intervalSql}::interval
          AND (t.completed_at IS NULL OR t.completed_at >= gs.bucket_start + ${intervalSql}::interval)
      ) AS open_tasks,
      (
        SELECT COUNT(*)::int
        FROM tasks t
        INNER JOIN boards b ON b.id = t.board_id
        WHERE b.workspace_id = ${workspace.workspaceId}::uuid
          ${boardFilter}
          ${assigneeExistsFilter}
          ${priorityFilter}
          AND t.created_at < gs.bucket_start + ${intervalSql}::interval
          AND (t.completed_at IS NULL OR t.completed_at >= gs.bucket_start + ${intervalSql}::interval)
          AND t.due_date IS NOT NULL
          AND t.due_date < gs.bucket_start + ${intervalSql}::interval
      ) AS overdue_tasks,
      COALESCE(comp.completed_tasks, 0)::int AS completed_tasks,
      COALESCE(c.created_tasks, 0)::int AS created_tasks
    FROM date_buckets gs
    LEFT JOIN created_agg c ON c.bucket_start = gs.bucket_start
    LEFT JOIN completed_agg comp ON comp.bucket_start = gs.bucket_start
    ORDER BY gs.bucket_start ASC
  `);
  const trendSeries = (Array.from(trendResult) as unknown as SqlTrendRow[]).map((row) => ({
    bucketStart: row.bucket_start,
    bucketLabel: formatBucketLabel(row.bucket_start, granularity),
    openTasks: Number(row.open_tasks),
    overdueTasks: Number(row.overdue_tasks),
    completedTasks: Number(row.completed_tasks),
    createdTasks: Number(row.created_tasks),
  }));

  const [timeSummaryResult, timeAssigneeResult, timeTrendResult, timeTopTasksResult] = await Promise.all([
    db.execute<SqlTimeSummaryRow>(sql`
      SELECT
        COALESCE(SUM(w.minutes_spent), 0)::int AS total_logged_minutes,
        COUNT(w.id)::int AS worklog_count,
        COUNT(DISTINCT w.task_id)::int AS task_count_with_logged_time
      -- A partner's hours on a collaboration task are its own, not this workspace's.
      FROM task_worklogs w
      INNER JOIN tasks t ON t.id = w.task_id
      INNER JOIN boards b ON b.id = t.board_id
      WHERE b.workspace_id = ${workspace.workspaceId}::uuid
        AND (w.org_id IS NULL OR b.org_id IS NULL OR w.org_id = b.org_id)
        ${boardFilter}
        ${assigneeExistsFilter}
        ${priorityFilter}
        AND w.started_at >= ${rangeStartIso}::timestamptz
        AND w.started_at <= ${timeTrendEndIso}::timestamptz
    `),

    db.execute<SqlTimeAssigneeAggRow>(sql`
      SELECT
        w.author_user_id::text AS user_id,
        p.display_name AS display_name,
        p.avatar_url AS avatar_url,
        COALESCE(SUM(w.minutes_spent), 0)::int AS logged_minutes,
        COUNT(w.id)::int AS worklog_count
      FROM task_worklogs w
      INNER JOIN tasks t ON t.id = w.task_id
      INNER JOIN boards b ON b.id = t.board_id
      LEFT JOIN profiles p ON p.user_id = w.author_user_id
      WHERE b.workspace_id = ${workspace.workspaceId}::uuid
        AND (w.org_id IS NULL OR b.org_id IS NULL OR w.org_id = b.org_id)
        ${boardFilter}
        ${assigneeExistsFilter}
        ${priorityFilter}
        AND w.started_at >= ${rangeStartIso}::timestamptz
        AND w.started_at <= ${timeTrendEndIso}::timestamptz
      GROUP BY w.author_user_id, p.display_name, p.avatar_url
      ORDER BY logged_minutes DESC, worklog_count DESC, p.display_name ASC
    `),

    db.execute<SqlTimeTrendRow>(sql`
      WITH date_buckets AS (
        SELECT generate_series(
          ${rangeStartIso}::timestamptz,
          ${timeTrendEndIso}::timestamptz,
          ${intervalSql}::interval
        ) AS bucket_start
      ),
      worklog_agg AS (
        SELECT
          date_bin(${intervalSql}::interval, w.started_at, ${rangeStartIso}::timestamptz) AS bucket_start,
          COALESCE(SUM(w.minutes_spent), 0)::int AS logged_minutes
        FROM task_worklogs w
        INNER JOIN tasks t ON t.id = w.task_id
        INNER JOIN boards b ON b.id = t.board_id
        WHERE b.workspace_id = ${workspace.workspaceId}::uuid
        AND (w.org_id IS NULL OR b.org_id IS NULL OR w.org_id = b.org_id)
          ${boardFilter}
          ${assigneeExistsFilter}
          ${priorityFilter}
          AND w.started_at >= ${rangeStartIso}::timestamptz
          AND w.started_at <= ${timeTrendEndIso}::timestamptz
        GROUP BY 1
      )
      SELECT
        gs.bucket_start::text AS bucket_start,
        COALESCE(wa.logged_minutes, 0)::int AS logged_minutes
      FROM date_buckets gs
      LEFT JOIN worklog_agg wa ON wa.bucket_start = gs.bucket_start
      ORDER BY gs.bucket_start ASC
    `),

    db.execute<SqlTimeTaskRow>(sql`
      SELECT
        t.id::text AS task_id,
        t.title AS task_title,
        b.id::text AS board_id,
        b.name AS board_name,
        COALESCE(SUM(w.minutes_spent), 0)::int AS logged_minutes,
        COUNT(w.id)::int AS worklog_count,
        MAX(w.started_at)::text AS last_logged_at
      FROM task_worklogs w
      INNER JOIN tasks t ON t.id = w.task_id
      INNER JOIN boards b ON b.id = t.board_id
      WHERE b.workspace_id = ${workspace.workspaceId}::uuid
        AND (w.org_id IS NULL OR b.org_id IS NULL OR w.org_id = b.org_id)
        ${boardFilter}
        ${assigneeExistsFilter}
        ${priorityFilter}
        AND w.started_at >= ${rangeStartIso}::timestamptz
        AND w.started_at <= ${timeTrendEndIso}::timestamptz
      GROUP BY t.id, t.title, b.id, b.name
      ORDER BY logged_minutes DESC, worklog_count DESC, MAX(w.started_at) DESC
      LIMIT 8
    `),
  ]);

  const timeSummaryRow = (Array.from(timeSummaryResult)[0] as SqlTimeSummaryRow | undefined) ?? {
    total_logged_minutes: 0,
    worklog_count: 0,
    task_count_with_logged_time: 0,
  };

  const timeAssignees: WorkloadTimeAssigneeRow[] = (
    Array.from(timeAssigneeResult) as unknown as SqlTimeAssigneeAggRow[]
  ).map((row) => ({
    userId: row.user_id,
    displayName: row.display_name ?? null,
    avatarUrl: row.avatar_url ?? null,
    loggedMinutes: Number(row.logged_minutes ?? 0),
    worklogCount: Number(row.worklog_count ?? 0),
  }));

  const timeTrendSeries: WorkloadTimeTrendPoint[] = (
    Array.from(timeTrendResult) as unknown as SqlTimeTrendRow[]
  ).map((row) => ({
    bucketStart: row.bucket_start,
    bucketLabel: formatBucketLabel(row.bucket_start, granularity),
    loggedMinutes: Number(row.logged_minutes ?? 0),
  }));

  const timeTopTasks: WorkloadTimeTaskRow[] = (
    Array.from(timeTopTasksResult) as unknown as SqlTimeTaskRow[]
  ).map((row) => ({
    taskId: row.task_id,
    taskTitle: row.task_title,
    boardId: row.board_id,
    boardName: row.board_name,
    loggedMinutes: Number(row.logged_minutes ?? 0),
    worklogCount: Number(row.worklog_count ?? 0),
    lastLoggedAt: row.last_logged_at,
  }));

  const totalAssignedOpen = assignees.reduce((sum, row) => sum + row.total, 0);
  const totalAssignedInScope = assignees.reduce(
    (sum, row) => sum + row.total + (includeCompleted ? row.completed : 0),
    0
  );
  const overdue = assignees.reduce((sum, row) => sum + row.overdue, 0);
  const dueWithin7Days = assignees.reduce((sum, row) => sum + row.dueWithin7Days, 0);
  const dueLater = assignees.reduce((sum, row) => sum + row.dueLater, 0);
  const noDueDate = assignees.reduce((sum, row) => sum + row.noDueDate, 0);
  const highPriority = assignees.reduce((sum, row) => sum + row.highPriorityCount, 0);
  const urgent = assignees.reduce((sum, row) => sum + row.priority.urgent, 0);
  const completedInRange = trendSeries.reduce((sum, row) => sum + row.completedTasks, 0);
  const tasksCreatedInRange = trendSeries.reduce((sum, row) => sum + row.createdTasks, 0);
  const overloadedMembers = assignees.filter((row) => row.riskLevel === "overloaded").length;
  const averageUtilizationPercent =
    assignees.length > 0
      ? Math.round(assignees.reduce((sum, row) => sum + row.utilizationPercent, 0) / assignees.length)
      : 0;

  const cards = [
    {
      key: "totalAssigned" as const,
      label: "Assigned now",
      value: totalAssignedOpen,
      helper: `${assignees.length} people in scope`,
      tone: "default" as const,
    },
    {
      key: "overdue" as const,
      label: "Overdue",
      value: overdue,
      helper: "Needs immediate rebalance",
      tone: overdue > 0 ? ("danger" as const) : ("default" as const),
    },
    {
      key: "dueWithin7Days" as const,
      label: "Due next 7 days",
      value: dueWithin7Days,
      helper: "Short-term delivery pressure",
      tone: dueWithin7Days > 0 ? ("warning" as const) : ("default" as const),
    },
    {
      key: "unassigned" as const,
      label: "Unassigned",
      value: unassignedOpen,
      helper: "Tasks with no owner",
      tone: unassignedOpen > 0 ? ("warning" as const) : ("default" as const),
    },
    {
      key: "highPriority" as const,
      label: "High + urgent",
      value: highPriority,
      helper: `${urgent} urgent tasks`,
      tone: highPriority > 0 ? ("warning" as const) : ("default" as const),
    },
    {
      key: "capacityRisk" as const,
      label: "Overloaded members",
      value: overloadedMembers,
      helper: `${averageUtilizationPercent}% average utilization`,
      tone: overloadedMembers > 0 ? ("danger" as const) : ("default" as const),
    },
  ];

  const { urgencyBreakdown, priorityBreakdown } = buildBreakdowns(assignees);

  const drilldownPreview: WorkloadDrilldownPreview[] = assignees.slice(0, 3).map((row) => ({
    assignee: {
      userId: row.userId,
      displayName: row.displayName,
      avatarUrl: row.avatarUrl,
    },
    bucket: "allOpen",
    label: `${row.displayName ?? "Unknown"}: ${metricLabelForBucket("allOpen")}`,
    tasks: row.previewTasks,
  }));

  return {
    assignees,
    summary: {
      totalAssignedOpen,
      totalAssignedInScope,
      overdue,
      dueWithin7Days,
      dueLater,
      noDueDate,
      completedInRange,
      highPriority,
      urgent,
      unassignedOpen,
      tasksCreatedInRange,
      membersInScope: assignees.length,
      overloadedMembers,
      averageUtilizationPercent,
      cards,
    },
    urgencyBreakdown,
    priorityBreakdown,
    trendSeries,
    drilldownPreview,
    capacity: {
      unit: "tasks",
      defaultWeeklyTaskCapacity: DEFAULT_WEEKLY_TASK_CAPACITY,
      members: capacityMembers,
    },
    time: {
      summary: {
        totalLoggedMinutes: Number(timeSummaryRow.total_logged_minutes ?? 0),
        worklogCount: Number(timeSummaryRow.worklog_count ?? 0),
        taskCountWithLoggedTime: Number(timeSummaryRow.task_count_with_logged_time ?? 0),
        averageMinutesPerEntry:
          Number(timeSummaryRow.worklog_count ?? 0) > 0
            ? Math.round(
                Number(timeSummaryRow.total_logged_minutes ?? 0) /
                  Number(timeSummaryRow.worklog_count ?? 0)
              )
            : 0,
      },
      assignees: timeAssignees,
      trendSeries: timeTrendSeries,
      topTasks: timeTopTasks,
    },
    meta: {
      asOf: now.toISOString(),
      startOfTodayUtc: startOfTodayUtc.toISOString(),
      windowEndUtc: windowEndUtc.toISOString(),
    },
  };
}

export async function fetchWorkloadDrilldown(params: {
  workspace: WorkspaceContext;
  filters: Pick<WorkloadFilters, "boardId" | "priority" | "includeCompleted">;
  assigneeUserId: string | null;
  bucket: WorkloadBucketKey;
  now: Date;
  limit?: number;
}): Promise<{
  assignee: WorkloadDrilldownAssignee;
  tasks: WorkloadTaskPreview[];
}> {
  const { workspace, filters, assigneeUserId, bucket, now, limit = 50 } = params;
  const { startOfTodayUtc, windowEndUtc } = getUtcWorkloadBounds(now);
  const startOfTodayIso = startOfTodayUtc.toISOString();
  const windowEndIso = windowEndUtc.toISOString();

  const boardFilter = filters.boardId ? sql`AND b.id = ${filters.boardId}::uuid` : sql``;
  const assigneeFilter =
    assigneeUserId === null
      ? sql`AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id AND ${ownOrgAssigneeSql})`
      : sql`AND EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id AND ${ownOrgAssigneeSql} AND ta.user_id = ${assigneeUserId}::uuid)`;
  const priorityFilter = filters.priority ? sql`AND t.priority = ${filters.priority}` : sql``;
  const includeCompletedFilter = filters.includeCompleted ? sql`` : sql`AND t.completed_at IS NULL`;

  const bucketFilter = (() => {
    switch (bucket) {
      case "overdue":
        return sql`AND t.completed_at IS NULL AND t.due_date IS NOT NULL AND t.due_date < ${startOfTodayIso}::timestamptz`;
      case "dueWithin7Days":
        return sql`
          AND t.completed_at IS NULL
          AND t.due_date IS NOT NULL
          AND t.due_date >= ${startOfTodayIso}::timestamptz
          AND t.due_date < ${windowEndIso}::timestamptz
        `;
      case "dueLater":
        return sql`AND t.completed_at IS NULL AND t.due_date IS NOT NULL AND t.due_date >= ${windowEndIso}::timestamptz`;
      case "noDueDate":
        return sql`AND t.completed_at IS NULL AND t.due_date IS NULL`;
      case "completed":
        return sql`AND t.completed_at IS NOT NULL`;
      case "allOpen":
      default:
        return sql`AND t.completed_at IS NULL`;
    }
  })();

  const result = await db.execute<Omit<SqlDrilldownRow, "assignee_user_id" | "assignee_display_name" | "assignee_avatar_url">>(sql`
    SELECT
      t.id::text AS id,
      t.title AS title,
      b.id::text AS board_id,
      b.name AS board_name,
      c.id::text AS column_id,
      c.name AS column_name,
      t.priority::text AS priority,
      t.due_date::text AS due_date,
      t.completed_at::text AS completed_at
    FROM tasks t
    INNER JOIN boards b ON b.id = t.board_id
    INNER JOIN columns c ON c.id = t.column_id
    WHERE b.workspace_id = ${workspace.workspaceId}::uuid
      ${boardFilter}
      ${assigneeFilter}
      ${priorityFilter}
      ${includeCompletedFilter}
      ${bucketFilter}
    ORDER BY
      CASE
        WHEN t.completed_at IS NULL AND t.due_date IS NOT NULL AND t.due_date < ${startOfTodayIso}::timestamptz THEN 0
        WHEN t.priority = 'urgent' THEN 1
        WHEN t.priority = 'high' THEN 2
        ELSE 3
      END,
      t.due_date NULLS LAST,
      t.updated_at DESC
    LIMIT ${limit}
  `);

  const rows = Array.from(result) as unknown as Omit<
    SqlDrilldownRow,
    "assignee_user_id" | "assignee_display_name" | "assignee_avatar_url"
  >[];

  let assignee: WorkloadDrilldownAssignee;
  if (assigneeUserId === null) {
    assignee = { userId: null, displayName: "Unassigned", avatarUrl: null };
  } else {
    // Named only when they are a member of this workspace: an arbitrary id (another
    // organization's staff, a collaborator org's assignee) must not reveal a profile.
    const prof = (await listWorkspaceMembers(workspace)).find((m) => m.userId === assigneeUserId);
    assignee = {
      userId: assigneeUserId,
      displayName: prof?.displayName ?? null,
      avatarUrl: prof?.avatarUrl ?? null,
    };
  }

  return {
    assignee,
    tasks: rows.map((row) => ({
      id: row.id,
      title: row.title,
      boardId: row.board_id,
      boardName: row.board_name,
      columnId: row.column_id,
      columnName: row.column_name,
      assigneeUserId: assignee.userId,
      assigneeDisplayName: assignee.displayName,
      priority: row.priority,
      dueDate: row.due_date,
      completedAt: row.completed_at,
    })),
  };
}
