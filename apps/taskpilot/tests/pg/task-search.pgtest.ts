import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { taskSearchProvider } from "@/lib/search/server/providers/tasks";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";

// Task search must return exactly the tasks the caller could open:
// - in their own org: owners/admins every task, members/viewers only assigned ones;
// - delegated to their org: only through an active edge whose ancestors are all active;
// - nothing from unrelated orgs, sibling branches, pending or revoked delegations.
// Every task title and description carries the same search term, so a missing
// filter shows up as an extra result (and its description snippet).

const TERM = "zebra";

describe("task search obeys task access (real PostgreSQL)", () => {
  const db = openTestDb();
  const T: Record<string, string> = {};
  const U: Record<string, string> = {};
  let orgs: Awaited<ReturnType<typeof seedOrgs>>;
  let wsA = "";

  async function user(orgId: string, role: string, label: string) {
    const id = crypto.randomUUID();
    await db.raw`insert into profiles (user_id, email) values (${id}, ${`${label}-${id.slice(0, 8)}@example.test`})`;
    await db.raw`insert into memberships (org_id, user_id, role, status) values (${orgId}, ${id}, ${role}, 'active')`;
    U[label] = id;
  }
  async function edge(taskId: string, by: string, to: string, status: string, parent: string | null = null) {
    const [d] = await db.raw`insert into task_delegations (task_id, parent_delegation_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
      values (${taskId}, ${parent}, ${by}, ${to}, ${U.adminA}, ${status}) returning id`;
    return d.id as string;
  }
  const search = (label: string, orgId: string, role: string, workspaceId: string) =>
    taskSearchProvider
      .search({ workspaceId, workspaceType: "organization", orgId, userId: U[label], role } as never, TERM, 50)
      .then((rows) => rows.map((r) => r.id).sort());
  const ids = (...names: string[]) => names.map((n) => T[n]).sort();

  beforeAll(async () => {
    orgs = await seedOrgs(db.raw, ["A", "B", "C", "D", "X"]);
    U.adminA = orgs.A.adminUserId; U.adminB = orgs.B.adminUserId; U.adminC = orgs.C.adminUserId; U.adminX = orgs.X.adminUserId;
    await user(orgs.A.orgId, "member", "memberA");
    await user(orgs.A.orgId, "viewer", "viewerA");
    await user(orgs.B.orgId, "member", "memberB");
    for (const [s, t] of [["A", "B"], ["B", "C"], ["A", "D"]]) await approveLink(db.raw, orgs[s].orgId, orgs[t].orgId);

    const boardA = await seedBoard(db.raw, orgs.A.orgId);
    wsA = boardA.workspaceId;
    for (const n of ["assignedToMember", "assignedToViewer", "internal", "delegatedToB", "pendingToB", "revokedToB", "toD", "orphanToC"]) {
      T[n] = await boardA.newTask(`${TERM} ${n}`);
      await db.raw`update tasks set description = ${`${TERM} confidential ${n}`} where id = ${T[n]}`;
    }
    await db.raw`insert into task_assignees (task_id, user_id) values (${T.assignedToMember}, ${U.memberA}), (${T.assignedToViewer}, ${U.viewerA})`;

    const ab = await edge(T.delegatedToB, orgs.A.orgId, orgs.B.orgId, "active");
    await edge(T.delegatedToB, orgs.B.orgId, orgs.C.orgId, "active", ab);       // live chain A→B→C
    await edge(T.pendingToB, orgs.A.orgId, orgs.B.orgId, "pending");
    await edge(T.revokedToB, orgs.A.orgId, orgs.B.orgId, "revoked");
    await edge(T.toD, orgs.A.orgId, orgs.D.orgId, "active");                    // sibling branch, not B's
    const revokedParent = await edge(T.orphanToC, orgs.A.orgId, orgs.B.orgId, "revoked");
    await edge(T.orphanToC, orgs.B.orgId, orgs.C.orgId, "active", revokedParent); // live child under revoked parent
  });
  afterAll(() => db.end());

  it("owner-org admin finds every task of the org", async () => {
    expect(await search("adminA", orgs.A.orgId, "admin", wsA)).toEqual(Object.values(T).sort());
  });

  it("owner-org member finds only the task assigned to them", async () => {
    expect(await search("memberA", orgs.A.orgId, "member", wsA)).toEqual(ids("assignedToMember"));
  });

  it("owner-org viewer finds only the task assigned to them", async () => {
    expect(await search("viewerA", orgs.A.orgId, "viewer", wsA)).toEqual(ids("assignedToViewer"));
  });

  it("delegate org (admin and plain member) finds only actively delegated tasks — no pending, revoked or sibling", async () => {
    const wsB = (await seedBoard(db.raw, orgs.B.orgId)).workspaceId;
    expect(await search("adminB", orgs.B.orgId, "admin", wsB)).toEqual(ids("delegatedToB"));
    expect(await search("memberB", orgs.B.orgId, "member", wsB)).toEqual(ids("delegatedToB"));
  });

  it("downstream org finds the live chain but not a child under a revoked parent", async () => {
    const wsC = (await seedBoard(db.raw, orgs.C.orgId)).workspaceId;
    expect(await search("adminC", orgs.C.orgId, "admin", wsC)).toEqual(ids("delegatedToB"));
  });

  it("an unrelated org finds nothing", async () => {
    const wsX = (await seedBoard(db.raw, orgs.X.orgId)).workspaceId;
    expect(await search("adminX", orgs.X.orgId, "admin", wsX)).toEqual([]);
  });

  it("a description-only match does not leak an unassigned task's snippet", async () => {
    const rows = await taskSearchProvider.search(
      { workspaceId: wsA, workspaceType: "organization", orgId: orgs.A.orgId, userId: U.memberA, role: "member" } as never,
      "confidential internal", 50
    );
    expect(rows).toEqual([]);
  });

  it("fails closed when the caller is unknown", async () => {
    const rows = await taskSearchProvider.search(
      { workspaceId: wsA, workspaceType: "organization", orgId: orgs.A.orgId } as never, TERM, 50
    );
    expect(rows).toEqual([]);
  });
});
