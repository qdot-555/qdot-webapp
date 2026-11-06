import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";

// The partner-link list names the tasks delegated between an organization and
// each partner. It may only name tasks that are live-delegated (same rule as
// every other entry point), or it discloses titles of tasks the org cannot open.

const h = vi.hoisted(() => ({ user: null as null | { id: string; email: string } }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<Record<string, unknown>>()), getServerUser: async () => h.user }));

const db = openTestDb();
let orgs: Awaited<ReturnType<typeof seedOrgs>>;
const T: Record<string, string> = {};

beforeAll(async () => {
  orgs = await seedOrgs(db.raw, ["A", "B", "C"]);
  await approveLink(db.raw, orgs.A.orgId, orgs.B.orgId);
  await approveLink(db.raw, orgs.B.orgId, orgs.C.orgId);
  const board = await seedBoard(db.raw, orgs.A.orgId);
  for (const n of ["live", "revokedAt", "underRevoked"]) T[n] = await board.newTask(`link ${n}`);
  const ins = async (task: string, by: string, to: string, status: string, parent: string | null = null, revokedAt: Date | null = null) =>
    (await db.raw`insert into task_delegations (task_id, parent_delegation_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status, revoked_at)
      values (${task}, ${parent}, ${by}, ${to}, ${orgs.A.adminUserId}, ${status}, ${revokedAt}) returning id`)[0].id as string;
  const A = orgs.A.orgId, B = orgs.B.orgId, C = orgs.C.orgId;
  await ins(T.live, A, B, "active");
  await ins(T.revokedAt, A, B, "active", null, new Date());
  const revokedParent = await ins(T.underRevoked, A, B, "revoked", null, new Date());
  await ins(T.underRevoked, B, C, "active", revokedParent);
});
afterAll(() => db.end());

async function listFor(orgKey: "B" | "C") {
  h.user = { id: orgs[orgKey].adminUserId, email: "admin@example.test" };
  const { GET } = await import("@/app/api/organizations/[orgId]/delegation-links/route");
  const res = (await GET({} as never, { params: Promise.resolve({ orgId: orgs[orgKey].orgId }) })) as Response;
  expect(res.status).toBe(200);
  const body = await res.json();
  const byPartner: Record<string, string[]> = {};
  for (const l of body.links as Array<{ sourceOrgId: string; targetOrgId: string; delegatedTasks: Array<{ title: string }> }>) {
    const partner = l.sourceOrgId === orgs[orgKey].orgId ? l.targetOrgId : l.sourceOrgId;
    byPartner[partner] = l.delegatedTasks.map((t) => t.title).sort();
  }
  return byPartner;
}

describe("partner-link list names only live-delegated tasks", () => {
  it("B's link with A lists the live delegation, not the one with revoked_at", async () => {
    expect((await listFor("B"))[orgs.A.orgId]).toEqual(["link live"]);
  });

  it("B's link with C does not name a task whose B→C edge sits under a revoked parent", async () => {
    expect((await listFor("B"))[orgs.C.orgId]).toEqual([]);
  });

  it("C's link with B does not name it either", async () => {
    expect((await listFor("C"))[orgs.B.orgId]).toEqual([]);
  });
});
