import { format, formatDistanceToNowStrict } from "date-fns";
import type {
  WorkloadAssigneeRow,
  WorkloadBucketKey,
  WorkloadBreakdownItem,
  WorkloadCapacityRow,
  WorkloadFilters,
  WorkloadPriorityKey,
  WorkloadRangePreset,
  WorkloadSuccessResponse,
  WorkloadTaskPreview,
  WorkloadTrendGranularity,
} from "@/lib/workload/types";

export const WORKLOAD_DEFAULT_FILTERS: WorkloadFilters = {
  boardId: null,
  assigneeUserId: null,
  priority: null,
  includeZeroTaskMembers: false,
  includeCompleted: false,
  rangePreset: "30d",
  granularity: "day",
};

export const RANGE_PRESET_OPTIONS: { value: WorkloadRangePreset; label: string }[] = [
  { value: "7d", label: "Last 7d" },
  { value: "14d", label: "Last 14d" },
  { value: "30d", label: "Last 30d" },
  { value: "90d", label: "Last 90d" },
];

export const GRANULARITY_OPTIONS: { value: WorkloadTrendGranularity; label: string }[] = [
  { value: "day", label: "Daily" },
  { value: "week", label: "Weekly" },
];

export const PRIORITY_OPTIONS: { value: WorkloadPriorityKey; label: string }[] = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "urgent", label: "Urgent" },
];

export const URGENCY_COLORS = {
  overdue: "#ef4444",
  dueWithin7Days: "#f59e0b",
  dueLater: "#3b82f6",
  noDueDate: "#94a3b8",
} as const;

export const PRIORITY_COLORS = {
  low: "#22c55e",
  medium: "#3b82f6",
  high: "#f59e0b",
  urgent: "#ef4444",
} as const;

export function parseWorkloadFilters(searchParams: URLSearchParams): WorkloadFilters {
  const rangePreset = searchParams.get("rangePreset");
  const granularity = searchParams.get("granularity");
  const priority = searchParams.get("priority");
  return {
    boardId: searchParams.get("boardId") || null,
    assigneeUserId: searchParams.get("assigneeUserId") || null,
    priority: isPriority(priority) ? priority : null,
    includeZeroTaskMembers: searchParams.get("includeZeroTaskMembers") === "true",
    includeCompleted: searchParams.get("includeCompleted") === "true",
    rangePreset: isRangePreset(rangePreset) ? rangePreset : WORKLOAD_DEFAULT_FILTERS.rangePreset,
    granularity: isGranularity(granularity) ? granularity : WORKLOAD_DEFAULT_FILTERS.granularity,
  };
}

export function toSearchParams(filters: WorkloadFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.boardId) params.set("boardId", filters.boardId);
  if (filters.assigneeUserId) params.set("assigneeUserId", filters.assigneeUserId);
  if (filters.priority) params.set("priority", filters.priority);
  if (filters.includeZeroTaskMembers) params.set("includeZeroTaskMembers", "true");
  if (filters.includeCompleted) params.set("includeCompleted", "true");
  if (filters.rangePreset !== WORKLOAD_DEFAULT_FILTERS.rangePreset) params.set("rangePreset", filters.rangePreset);
  if (filters.granularity !== WORKLOAD_DEFAULT_FILTERS.granularity) params.set("granularity", filters.granularity);
  return params;
}

export function isWorkloadFiltersEqual(a: WorkloadFilters, b: WorkloadFilters): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function getRiskBadgeVariant(riskLevel: WorkloadCapacityRow["riskLevel"]) {
  switch (riskLevel) {
    case "overloaded":
      return "destructive" as const;
    case "watch":
      return "secondary" as const;
    default:
      return "outline" as const;
  }
}

export function getRiskLabel(riskLevel: WorkloadCapacityRow["riskLevel"]) {
  switch (riskLevel) {
    case "overloaded":
      return "Overloaded";
    case "watch":
      return "Watch";
    default:
      return "Balanced";
  }
}

export function formatWorkloadTimestamp(iso: string): string {
  return format(new Date(iso), "MMM d, yyyy h:mm a");
}

export function formatDueDate(iso: string | null): string {
  if (!iso) return "No due date";
  return format(new Date(iso), "MMM d");
}

export function formatRelativeTimestamp(iso: string): string {
  return `${formatDistanceToNowStrict(new Date(iso), { addSuffix: true })}`;
}

export function getBucketValue(row: WorkloadAssigneeRow, bucket: WorkloadBucketKey): number {
  switch (bucket) {
    case "overdue":
      return row.overdue;
    case "dueWithin7Days":
      return row.dueWithin7Days;
    case "dueLater":
      return row.dueLater;
    case "noDueDate":
      return row.noDueDate;
    case "completed":
      return row.completed;
    case "allOpen":
    default:
      return row.total;
  }
}

export function getDrilldownHeadline(bucket: WorkloadBucketKey): string {
  switch (bucket) {
    case "overdue":
      return "Overdue tasks";
    case "dueWithin7Days":
      return "Tasks due in the next 7 days";
    case "dueLater":
      return "Tasks due later";
    case "noDueDate":
      return "Tasks without a due date";
    case "completed":
      return "Completed tasks";
    case "allOpen":
    default:
      return "Open workload";
  }
}

export function sumBreakdown(items: WorkloadBreakdownItem[]) {
  return items.reduce((sum, item) => sum + item.value, 0);
}

export function buildDistributionChartData(rows: WorkloadAssigneeRow[]) {
  return rows.map((row) => ({
    name: row.displayName ?? "Unknown",
    userId: row.userId,
    overdue: row.overdue,
    dueWithin7Days: row.dueWithin7Days,
    dueLater: row.dueLater,
    noDueDate: row.noDueDate,
    total: row.total,
    utilizationPercent: row.utilizationPercent,
  }));
}

export function buildPriorityChartData(items: WorkloadBreakdownItem[]) {
  return items.filter((item) => item.value > 0);
}

export function buildUrgencyChartData(items: WorkloadBreakdownItem[]) {
  return items.filter((item) => item.value > 0);
}

export function buildCapacityChartData(rows: WorkloadCapacityRow[]) {
  return rows.map((row) => ({
    name: row.displayName ?? "Unknown",
    userId: row.userId,
    assignedOpenTasks: row.assignedOpenTasks,
    effectiveCapacity: row.effectiveCapacity,
    utilizationPercent: row.utilizationPercent,
  }));
}

export function topRiskyTasks(data: WorkloadSuccessResponse): WorkloadTaskPreview[] {
  return data.drilldownPreview.flatMap((item) => item.tasks).slice(0, 6);
}

function isRangePreset(value: string | null): value is WorkloadRangePreset {
  return value === "7d" || value === "14d" || value === "30d" || value === "90d";
}

function isGranularity(value: string | null): value is WorkloadTrendGranularity {
  return value === "day" || value === "week";
}

function isPriority(value: string | null): value is WorkloadPriorityKey {
  return value === "low" || value === "medium" || value === "high" || value === "urgent";
}
