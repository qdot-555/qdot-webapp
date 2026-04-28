import type {
  ReportCommonFilters,
  ReportGranularity,
  ReportPriorityKey,
  ReportRangePreset,
} from "@/lib/reports/types";

export const REPORTS_DEFAULT_FILTERS: ReportCommonFilters = {
  workspaceId: null,
  boardId: null,
  assigneeUserId: null,
  authorUserId: null,
  customerId: null,
  priority: null,
  rangePreset: "30d",
  from: null,
  to: null,
  granularity: "day",
};

function isRangePreset(v: string | null): v is ReportRangePreset {
  return v === "7d" || v === "30d" || v === "90d" || v === "365d" || v === "custom";
}

function isGranularity(v: string | null): v is ReportGranularity {
  return v === "day" || v === "week";
}

function isPriority(v: string | null): v is ReportPriorityKey {
  return v === "low" || v === "medium" || v === "high" || v === "urgent";
}

export function parseReportCommonFilters(searchParams: URLSearchParams): ReportCommonFilters {
  const rangePreset = searchParams.get("rangePreset");
  const granularity = searchParams.get("granularity");
  const priority = searchParams.get("priority");
  return {
    workspaceId: searchParams.get("workspaceId") || null,
    boardId: searchParams.get("boardId") || null,
    assigneeUserId: searchParams.get("assigneeUserId") || null,
    authorUserId: searchParams.get("authorUserId") || null,
    customerId: searchParams.get("customerId") || null,
    priority: isPriority(priority) ? priority : null,
    rangePreset: isRangePreset(rangePreset) ? rangePreset : REPORTS_DEFAULT_FILTERS.rangePreset,
    from: searchParams.get("from") || null,
    to: searchParams.get("to") || null,
    granularity: isGranularity(granularity) ? granularity : REPORTS_DEFAULT_FILTERS.granularity,
  };
}

export function reportCommonFiltersToSearchParams(filters: ReportCommonFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.workspaceId) params.set("workspaceId", filters.workspaceId);
  if (filters.boardId) params.set("boardId", filters.boardId);
  if (filters.assigneeUserId) params.set("assigneeUserId", filters.assigneeUserId);
  if (filters.authorUserId) params.set("authorUserId", filters.authorUserId);
  if (filters.customerId) params.set("customerId", filters.customerId);
  if (filters.priority) params.set("priority", filters.priority);
  if (filters.rangePreset !== REPORTS_DEFAULT_FILTERS.rangePreset) params.set("rangePreset", filters.rangePreset);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.granularity !== REPORTS_DEFAULT_FILTERS.granularity) params.set("granularity", filters.granularity);
  return params;
}

export function isReportFiltersEqual(a: ReportCommonFilters, b: ReportCommonFilters): boolean {
  return (
    a.workspaceId === b.workspaceId &&
    a.boardId === b.boardId &&
    a.assigneeUserId === b.assigneeUserId &&
    a.authorUserId === b.authorUserId &&
    a.customerId === b.customerId &&
    a.priority === b.priority &&
    a.rangePreset === b.rangePreset &&
    a.from === b.from &&
    a.to === b.to &&
    a.granularity === b.granularity
  );
}
