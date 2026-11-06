import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";

// The partner list behind the workspace dropdown, on real PostgreSQL. Chain A → B → X plus A → C.
// Each org's list names only its immediate partners; the ids that let the dropdown follow an open
// task are the tasks delegated *to* that org, filed under the partner that delegated them — for X
// that is B, even though the board belongs to A. Nothing names A to X.

const db = openTestDb();
let orgs: Awaited<ReturnType<typeof seedOrgs>>;
let board: Awaited<ReturnType<typeof seedBoard>>;
let chain = "";
let side = "";

beforeAll(async () => {
  orgs = await seedOrgs(db.raw, ["A", "B", "X", "C"]);
  for (const [s, t] of [["A", "B"], ["B", "X"], ["A", "C"]]) await approveLink(db.raw, orgs[s].orgId, orgs[t].orgId);
  board = await seedBoard(db.raw, orgs.A.orgId);
  chain = await board.newTask("Chain task");
  side = await board.newTask("Side task");
  const edge = async (task: string, by: string, to: string, parent: string | null) =>
    (await db.raw`insert into task_delegations (task_id, parent_delegation_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
      values (${task}, ${parent}, ${orgs[by].orgId}, ${orgs[to].orgId}, ${orgs.A.adminUserId}, 'active') returning id`)[0].id as string;
  const ab = await edge(chain, "A", "B", null);
  await edge(chain, "B", "X", ab);
  await edge(side, "A", "C", null);
});
afterAll(() => db.end());

const list = async (org: string) => {
  const { listCollaborationPartners } = await import("@/lib/tasks/collaboration-partners");
  const { db: appDb } = await import("@/data/store");
  return (await listCollaborationPartners(appDb, { userId: orgs[org].adminUserId, callerOrgId: orgs[org].orgId })) ?? [];
};

describe("partner list for the dropdown", () => {
  it("a deeper collaborator (X) sees only B, with A's board and the task filed under B", async () => {
    const x = await list("X");
    expect(x.map((p) => p.name)).toEqual(["Org B"]);
    expect(x[0].incomingTaskIds).toEqual([chain]);
    expect(x[0].incomingBoardIds).toEqual([board.boardId]);
    expect(JSON.stringify(x)).not.toContain("Org A");
    expect(JSON.stringify(x)).not.toContain(orgs.A.orgId);
  });

  it("the middle org (B) sees A (delegated to it) and X (delegated by it); only A carries incoming ids", async () => {
    const b = await list("B");
    const byName = Object.fromEntries(b.map((p) => [p.name, p]));
    expect(Object.keys(byName).sort()).toEqual(["Org A", "Org X"]);
    expect(byName["Org A"].incomingTaskIds).toEqual([chain]);
    expect(byName["Org X"].incomingTaskIds).toEqual([]);
    expect(byName["Org X"].incomingBoardIds).toEqual([]);
  });

  it("the owner (A) gets its partners with no incoming ids (its own tasks never switch the dropdown)", async () => {
    const a = await list("A");
    expect(a.map((p) => p.name).sort()).toEqual(["Org B", "Org C"]);
    for (const p of a) {
      expect(p.incomingTaskIds).toEqual([]);
      expect(p.incomingBoardIds).toEqual([]);
    }
  });

  it("a sibling branch (C) never sees B or X", async () => {
    const c = await list("C");
    expect(c.map((p) => p.name)).toEqual(["Org A"]);
    expect(c[0].incomingTaskIds).toEqual([side]);
  });
});
