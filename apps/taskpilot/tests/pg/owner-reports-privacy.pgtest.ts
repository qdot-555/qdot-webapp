import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";

// Owner reports and workload never show a collaborator organization's internal assignees, on
// real PostgreSQL. A delegates two tasks to B; B assigns its own staff. A's reports and workload
// list only A's assignees, count a task assigned only inside B as unassigned for A, and contain
// no trace of B's people.

const db = openTestDb();
let orgs: Awaited<ReturnType<typeof seedOrgs>>;
let board: Awaited<ReturnType<typeof seedBoard>>;
const U: Record<string, string> = {};
const T: Record<string, string> = {};

const reportFilters = {
  workspaceId: null, boardId: null, assigneeUserId: null, authorUserId: null, customerId: null,
  priority: null, rangePreset: "30d" as const, from: null, to: null, granularity: "day" as const,
};
const workloadFilters = {
  boardId: null, assigneeUserId: null, priority: null, includeZeroTaskMembers: false,
  includeCompleted: true, rangePreset: "30d" as const, granularity: "day" as const,
};

beforeAll(async () => {
  orgs = await seedOrgs(db.raw, ["A", "B"]);
  await approveLink(db.raw, orgs.A.orgId, orgs.B.orgId);
  board = await seedBoard(db.raw, orgs.A.orgId);
  U.adminA = orgs.A.adminUserId;
  for (const [label, org] of [["staffA", "A"], ["staffB", "B"]] as const) {
    const id = crypto.randomUUID();
    await db.raw`insert into profiles (user_id, email, display_name) values (${id}, ${`${label}-${id.slice(0, 6)}@example.test`}, ${`Person ${label}`})`;
    await db.raw`insert into memberships (org_id, user_id, role, status, workspace_id) values (${orgs[org].orgId}, ${id}, 'member', 'active', ${org === "A" ? board.workspaceId : null})`;
    U[label] = id;
  }
  T.shared = await board.newTask("Shared work");
  T.bOnly = await board.newTask("B-only assignment");
  for (const t of [T.shared, T.bOnly]) {
    const [e] = await db.raw`insert into task_delegations (task_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
      values (${t}, ${orgs.A.orgId}, ${orgs.B.orgId}, ${U.adminA}, 'active') returning id`;
    await db.raw`insert into task_assignees (task_id, user_id, source_org_id, delegation_id) values (${t}, ${U.staffB}, ${orgs.B.orgId}, ${e.id})`;
  }
  await db.raw`insert into task_assignees (task_id, user_id, source_org_id) values (${T.shared}, ${U.staffA}, ${orgs.A.orgId})`;
});
afterAll(() => db.end());

const noTraceOfB = (value: unknown) => {
  const text = JSON.stringify(value);
  expect(text).not.toContain(U.staffB);
  expect(text).not.toContain("Person staffB");
};

describe("owner reports", () => {
  it("tasks report: only A's assignees; a task assigned only inside B counts as unassigned", async () => {
    const { fetchTasksReport } = await import("@/lib/reports/server/tasks");
    const { data } = await fetchTasksReport({ orgId: orgs.A.orgId, filters: { ...reportFilters, status: "all" }, now: new Date() });
    const byId = new Map(data.tasks.map((t) => [t.id, t]));
    expect(byId.get(T.shared)?.assigneeDisplayName).toBe("Person staffA");
    expect(byId.get(T.bOnly)?.assigneeDisplayName).toBeNull();
    expect(data.kpis.unassignedOpen).toBe(1);
    noTraceOfB(data);
  });

  it("filtering by B's person finds nothing", async () => {
    const { fetchTasksReport } = await import("@/lib/reports/server/tasks");
    const { data } = await fetchTasksReport({ orgId: orgs.A.orgId, filters: { ...reportFilters, assigneeUserId: U.staffB, status: "all" }, now: new Date() });
    expect(data.tasks).toEqual([]);
  });

  it("productivity, customers and members reports carry no trace of B", async () => {
    const { fetchProductivityReport } = await import("@/lib/reports/server/productivity");
    const { fetchCustomersReport } = await import("@/lib/reports/server/customers");
    const { fetchMembersReport } = await import("@/lib/reports/server/members");
    const args = { orgId: orgs.A.orgId, filters: reportFilters, now: new Date() };
    noTraceOfB((await fetchProductivityReport(args)).data);
    noTraceOfB((await fetchCustomersReport(args)).data);
    const members = (await fetchMembersReport(args)).data;
    noTraceOfB(members);
    const a = members.rows.find((r: { userId: string }) => r.userId === U.staffA) as { openTasksAssigned?: number } | undefined;
    expect(a?.openTasksAssigned).toBe(1);
  });
});

describe("owner workload", () => {
  const workspace = () => ({ workspaceId: board.workspaceId, workspaceType: "organization" as const, workspaceName: "WS", role: "admin" as const, orgId: orgs.A.orgId });

  it("lists only A's assignees and counts the B-only task as unassigned", async () => {
    const { fetchWorkloadForWorkspace } = await import("@/lib/workload/server");
    const r = await fetchWorkloadForWorkspace({ workspace: workspace(), filters: workloadFilters, now: new Date(), viewerUserId: U.adminA });
    expect(r.assignees.map((a) => a.userId)).toEqual([U.staffA]);
    expect(r.summary.unassignedOpen).toBe(1);
    noTraceOfB(r);
  });

  it("drill-down by B's person is empty; the unassigned bucket includes the B-only task", async () => {
    const { fetchWorkloadDrilldown } = await import("@/lib/workload/server");
    const base = { workspace: workspace(), filters: { boardId: null, priority: null, includeCompleted: true }, now: new Date() };
    const byB = await fetchWorkloadDrilldown({ ...base, assigneeUserId: U.staffB, bucket: "allOpen" } as never);
    expect(byB.tasks).toEqual([]);
    expect(byB.assignee.displayName).toBeNull(); // the requested id is echoed, never resolved to a name
    expect(JSON.stringify(byB)).not.toContain("Person staffB");
    expect(JSON.stringify(byB)).not.toContain(T.shared);
    const unassigned = await fetchWorkloadDrilldown({ ...base, assigneeUserId: null, bucket: "allOpen" } as never);
    expect(JSON.stringify(unassigned)).toContain(T.bOnly);
    expect(JSON.stringify(unassigned)).not.toContain(T.shared);
  });
});
