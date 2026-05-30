/**
 * Shared types for org-scoped Reports API and UI.
 */

export const REPORTS_SCHEMA_VERSION = 1 as const;

export type ReportRangePreset = "7d" | "30d" | "90d" | "365d" | "custom";

export type ReportGranularity = "day" | "week";

export type ReportPriorityKey = "low" | "medium" | "high" | "urgent";

export type TaskStatusFilter = "open" | "completed" | "all";

/** Common filters for task-oriented reports */
export type ReportCommonFilters = {
  workspaceId: string | null;
  boardId: string | null;
  assigneeUserId: string | null;
  authorUserId: string | null;
  customerId: string | null;
  priority: ReportPriorityKey | null;
  rangePreset: ReportRangePreset;
  from: string | null;
  to: string | null;
  granularity: ReportGranularity;
};

export type ReportMeta = {
  orgId: string;
  asOf: string;
  rangeStart: string;
  rangeEnd: string;
  granularity: ReportGranularity;
  filters: Record<string, unknown>;
};

export type ReportSuccessResponse<T> = {
  ok: true;
  schemaVersion: typeof REPORTS_SCHEMA_VERSION;
  meta: ReportMeta;
  data: T;
};

export type ReportErrorResponse = {
  ok: false;
  error: string;
  code: string;
};

export type BreakdownItem = { key: string; label: string; value: number };

/** --- Tasks report --- */

export type TasksReportKpis = {
  totalOpen: number;
  totalCompleted: number;
  overdue: number;
  dueWithin7Days: number;
  unassignedOpen: number;
  createdInRange: number;
  completedInRange: number;
};

export type TasksReportTrendPoint = {
  bucketStart: string;
  bucketLabel: string;
  created: number;
  completed: number;
};

export type TasksReportBoardRow = {
  boardId: string;
  boardName: string;
  openCount: number;
  completedCount: number;
};

export type TasksReportTaskRow = {
  id: string;
  title: string;
  boardId: string;
  boardName: string;
  workspaceId: string | null;
  workspaceName: string | null;
  columnName: string;
  priority: ReportPriorityKey;
  assigneeUserId: string | null;
  assigneeDisplayName: string | null;
  customerId: string | null;
  customerName: string | null;
  dueDate: string | null;
  completedAt: string | null;
  createdAt: string;
};

export type TasksReportData = {
  kpis: TasksReportKpis;
  priorityBreakdown: BreakdownItem[];
  dueBucketBreakdown: BreakdownItem[];
  trendSeries: TasksReportTrendPoint[];
  byBoard: TasksReportBoardRow[];
  tasks: TasksReportTaskRow[];
  tasksTotal: number;
  tasksPage: number;
  tasksPageSize: number;
};

/** --- Worklog report --- */

export type WorklogReportSummary = {
  totalLoggedMinutes: number;
  worklogCount: number;
  taskCountWithLoggedTime: number;
  averageMinutesPerEntry: number;
};

export type WorklogReportAssigneeRow = {
  userId: string;
  displayName: string | null;
  loggedMinutes: number;
  worklogCount: number;
};

export type WorklogReportTaskRow = {
  taskId: string;
  taskTitle: string;
  boardId: string;
  boardName: string;
  loggedMinutes: number;
  worklogCount: number;
  lastLoggedAt: string | null;
};

export type WorklogReportTrendPoint = {
  bucketStart: string;
  bucketLabel: string;
  loggedMinutes: number;
};

export type WorklogReportData = {
  summary: WorklogReportSummary;
  assignees: WorklogReportAssigneeRow[];
  topTasks: WorklogReportTaskRow[];
  trendSeries: WorklogReportTrendPoint[];
};

/** --- Productivity report --- */

export type ProductivityReportTrendPoint = {
  bucketStart: string;
  bucketLabel: string;
  created: number;
  completed: number;
};

export type ProductivityReportByAssignee = {
  userId: string;
  displayName: string | null;
  createdInRange: number;
  completedInRange: number;
  avgCycleTimeHours: number | null;
};

export type ProductivityReportData = {
  summary: {
    createdInRange: number;
    completedInRange: number;
    avgCycleTimeHours: number | null;
  };
  trendSeries: ProductivityReportTrendPoint[];
  byAssignee: ProductivityReportByAssignee[];
};

/** --- Audit report --- */

export type AuditReportRow = {
  id: string;
  actorUserId: string;
  actorDisplayName: string | null;
  entityType: string;
  entityId: string;
  action: string;
  meta: unknown;
  createdAt: string;
  workspaceId: string | null;
};

export type AuditReportData = {
  byAction: BreakdownItem[];
  byActor: BreakdownItem[];
  rows: AuditReportRow[];
  total: number;
  page: number;
  pageSize: number;
};

/** --- Customers report --- */

export type CustomersReportRow = {
  customerId: string;
  customerName: string;
  companyName: string | null;
  openTasks: number;
  completedTasks: number;
  overdueTasks: number;
  loggedMinutes: number;
  lastActivityAt: string | null;
};

export type CustomersReportData = {
  rows: CustomersReportRow[];
};

/** --- Members report --- */

export type MembersReportRow = {
  userId: string;
  membershipId: string;
  displayName: string | null;
  email: string | null;
  role: string;
  status: string;
  branchCount: number;
  openTasksAssigned: number;
  completedTasksAssigned: number;
  loggedMinutes: number;
  lastAuditAt: string | null;
};

export type MembersReportData = {
  rows: MembersReportRow[];
};
