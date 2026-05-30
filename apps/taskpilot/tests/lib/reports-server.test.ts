import { beforeEach, describe, expect, it, vi } from "vitest";

const { executeMock } = vi.hoisted(() => ({ executeMock: vi.fn() }));

vi.mock("@/data/store", () => ({
  db: { execute: executeMock },
}));

import { fetchTasksReport } from "@/lib/reports/server/tasks";
import { fetchWorklogReport } from "@/lib/reports/server/worklog";
import { fetchProductivityReport } from "@/lib/reports/server/productivity";
import { fetchAuditReport } from "@/lib/reports/server/audit";
import { fetchCustomersReport } from "@/lib/reports/server/customers";
import { fetchMembersReport } from "@/lib/reports/server/members";

describe("reports server fetchers", () => {
  beforeEach(() => {
    executeMock.mockReset();
  });

  it("fetchTasksReport returns data envelope", async () => {
    executeMock
      .mockResolvedValueOnce([{ total_open: 1, total_completed: 2, overdue: 0, due_7: 1, unassigned_open: 0, created_in_range: 2, completed_in_range: 1, p_low: 0, p_medium: 1, p_high: 0, p_urgent: 0 }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    const result = await fetchTasksReport({
      orgId: "00000000-0000-0000-0000-000000000000",
      now: new Date("2026-01-10T00:00:00.000Z"),
      filters: {
        workspaceId: null, boardId: null, assigneeUserId: null, authorUserId: null, customerId: null, priority: null,
        rangePreset: "30d", from: null, to: null, granularity: "day", status: "all",
      },
    });
    expect(result.data.kpis.totalOpen).toBe(1);
    expect(result.data.tasksPageSize).toBe(100);
  });

  it("fetchWorklogReport returns summary", async () => {
    executeMock.mockResolvedValueOnce([{ total_logged_minutes: 60, worklog_count: 2, task_count_with_logged_time: 1 }]).mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    const result = await fetchWorklogReport({
      orgId: "00000000-0000-0000-0000-000000000000",
      now: new Date("2026-01-10T00:00:00.000Z"),
      filters: { workspaceId: null, boardId: null, assigneeUserId: null, authorUserId: null, customerId: null, priority: null, rangePreset: "30d", from: null, to: null, granularity: "day" },
    });
    expect(result.data.summary.totalLoggedMinutes).toBe(60);
  });

  it("fetchProductivityReport returns summary", async () => {
    executeMock.mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([{ created_in_range: 3, completed_in_range: 2, avg_cycle_hours: 5 }]);
    const result = await fetchProductivityReport({
      orgId: "00000000-0000-0000-0000-000000000000",
      now: new Date("2026-01-10T00:00:00.000Z"),
      filters: { workspaceId: null, boardId: null, assigneeUserId: null, authorUserId: null, customerId: null, priority: null, rangePreset: "30d", from: null, to: null, granularity: "day" },
    });
    expect(result.data.summary.completedInRange).toBe(2);
  });

  it("fetchAuditReport returns paging", async () => {
    executeMock.mockResolvedValueOnce([]).mockResolvedValueOnce([{ c: 0 }]).mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    const result = await fetchAuditReport({
      orgId: "00000000-0000-0000-0000-000000000000",
      now: new Date("2026-01-10T00:00:00.000Z"),
      filters: { workspaceId: null, boardId: null, assigneeUserId: null, authorUserId: null, customerId: null, priority: null, rangePreset: "30d", from: null, to: null, granularity: "day", entityType: null, action: null, page: 1, pageSize: 20 },
    });
    expect(result.data.page).toBe(1);
  });

  it("fetchCustomersReport returns rows", async () => {
    executeMock.mockResolvedValueOnce([]);
    const result = await fetchCustomersReport({
      orgId: "00000000-0000-0000-0000-000000000000",
      now: new Date("2026-01-10T00:00:00.000Z"),
      filters: { workspaceId: null, boardId: null, assigneeUserId: null, authorUserId: null, customerId: null, priority: null, rangePreset: "30d", from: null, to: null, granularity: "day" },
    });
    expect(Array.isArray(result.data.rows)).toBe(true);
  });

  it("fetchMembersReport returns rows", async () => {
    executeMock.mockResolvedValueOnce([]);
    const result = await fetchMembersReport({
      orgId: "00000000-0000-0000-0000-000000000000",
      now: new Date("2026-01-10T00:00:00.000Z"),
      filters: { workspaceId: null, boardId: null, assigneeUserId: null, authorUserId: null, customerId: null, priority: null, rangePreset: "30d", from: null, to: null, granularity: "day" },
    });
    expect(Array.isArray(result.data.rows)).toBe(true);
  });
});
