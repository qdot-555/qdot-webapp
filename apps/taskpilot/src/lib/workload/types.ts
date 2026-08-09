/**
 * API contract for GET /api/workspaces/[workspaceId]/workload
 * schemaVersion bumps when adding hours, done exclusion, or breaking shape changes.
 */

export const WORKLOAD_SCHEMA_VERSION = 2 as const;

export type WorkloadTimezoneMode = "utc";

export type WorkloadErrorCode =
  | "UNAUTHORIZED"
  | "WORKSPACE_NOT_FOUND"
  | "INVALID_QUERY"
  | "INTERNAL";

export type WorkloadPriorityKey = "low" | "medium" | "high" | "urgent";

export type WorkloadBucketKey =
  | "allOpen"
  | "overdue"
  | "dueWithin7Days"
  | "dueLater"
  | "noDueDate"
  | "completed";

export type WorkloadRangePreset = "7d" | "14d" | "30d" | "90d";

export type WorkloadTrendGranularity = "day" | "week";

export type WorkloadFilters = {
  boardId: string | null;
  assigneeUserId: string | null;
  priority: WorkloadPriorityKey | null;
  includeZeroTaskMembers: boolean;
  includeCompleted: boolean;
  rangePreset: WorkloadRangePreset;
  granularity: WorkloadTrendGranularity;
};

export type WorkloadTaskPreview = {
  id: string;
  title: string;
  boardId: string;
  boardName: string;
  columnId: string;
  columnName: string;
  assigneeUserId: string | null;
  assigneeDisplayName: string | null;
  priority: WorkloadPriorityKey;
  dueDate: string | null;
  completedAt: string | null;
};

export type WorkloadDrilldownAssignee = {
  userId: string | null;
  displayName: string | null;
  avatarUrl: string | null;
};

export type WorkloadAssigneeRow = {
  userId: string;
  displayName: string | null;
  avatarUrl: string | null;
  total: number;
  overdue: number;
  dueWithin7Days: number;
  dueLater: number;
  noDueDate: number;
  completed: number;
  priority: Record<WorkloadPriorityKey, number>;
  highPriorityCount: number;
  utilizationPercent: number;
  riskLevel: "balanced" | "watch" | "overloaded";
  capacity: {
    weeklyTaskCapacity: number;
    availabilityPercent: number;
    effectiveCapacity: number;
  };
  previewTasks: WorkloadTaskPreview[];
};

export type WorkloadSummaryCard = {
  key:
    | "totalAssigned"
    | "overdue"
    | "dueWithin7Days"
    | "unassigned"
    | "highPriority"
    | "capacityRisk";
  label: string;
  value: number;
  helper: string;
  tone: "default" | "warning" | "danger";
};

export type WorkloadSummary = {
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
  cards: WorkloadSummaryCard[];
};

export type WorkloadBreakdownItem = {
  key: string;
  label: string;
  value: number;
};

export type WorkloadTrendPoint = {
  bucketStart: string;
  bucketLabel: string;
  openTasks: number;
  overdueTasks: number;
  completedTasks: number;
  createdTasks: number;
};

export type WorkloadTimeSummary = {
  totalLoggedMinutes: number;
  worklogCount: number;
  taskCountWithLoggedTime: number;
  averageMinutesPerEntry: number;
};

export type WorkloadTimeAssigneeRow = {
  userId: string;
  displayName: string | null;
  avatarUrl: string | null;
  loggedMinutes: number;
  worklogCount: number;
};

export type WorkloadTimeTrendPoint = {
  bucketStart: string;
  bucketLabel: string;
  loggedMinutes: number;
};

export type WorkloadTimeTaskRow = {
  taskId: string;
  taskTitle: string;
  boardId: string;
  boardName: string;
  loggedMinutes: number;
  worklogCount: number;
  lastLoggedAt: string | null;
};

export type WorkloadTimeReport = {
  summary: WorkloadTimeSummary;
  assignees: WorkloadTimeAssigneeRow[];
  trendSeries: WorkloadTimeTrendPoint[];
  topTasks: WorkloadTimeTaskRow[];
};

export type WorkloadCapacityRow = {
  userId: string;
  displayName: string | null;
  avatarUrl: string | null;
  assignedOpenTasks: number;
  weeklyTaskCapacity: number;
  availabilityPercent: number;
  effectiveCapacity: number;
  utilizationPercent: number;
  remainingCapacity: number;
  riskLevel: "balanced" | "watch" | "overloaded";
};

export type WorkloadDrilldownPreview = {
  assignee: WorkloadDrilldownAssignee;
  bucket: WorkloadBucketKey;
  label: string;
  tasks: WorkloadTaskPreview[];
};

export type WorkloadDrilldownResponse = {
  ok: true;
  schemaVersion: typeof WORKLOAD_SCHEMA_VERSION;
  meta: {
    workspaceId: string;
    boardId: string | null;
    assigneeUserId: string | null;
    bucket: WorkloadBucketKey;
    includeCompleted: boolean;
    priority: WorkloadPriorityKey | null;
  };
  assignee: WorkloadDrilldownAssignee;
  tasks: WorkloadTaskPreview[];
};

export type WorkloadSuccessResponse = {
  ok: true;
  schemaVersion: typeof WORKLOAD_SCHEMA_VERSION;
  meta: {
    timezoneMode: WorkloadTimezoneMode;
    /** ISO timestamp used as “now” for bucket boundaries (UTC). */
    asOf: string;
    /** Start of UTC day used for overdue vs due-soon (ISO). */
    startOfTodayUtc: string;
    /** startOfTodayUtc + 7 days (ISO). */
    windowEndUtc: string;
    workspaceId: string;
    filters: WorkloadFilters;
    /** True when the viewer only sees their own assigned workload. */
    selfScoped?: boolean;
  };
  summary: WorkloadSummary;
  urgencyBreakdown: WorkloadBreakdownItem[];
  priorityBreakdown: WorkloadBreakdownItem[];
  assignees: WorkloadAssigneeRow[];
  trendSeries: WorkloadTrendPoint[];
  capacity: {
    unit: "tasks";
    defaultWeeklyTaskCapacity: number;
    members: WorkloadCapacityRow[];
  };
  drilldownPreview: WorkloadDrilldownPreview[];
  time: WorkloadTimeReport;
};

export type WorkloadErrorResponse = {
  ok: false;
  error: string;
  code?: WorkloadErrorCode;
};
