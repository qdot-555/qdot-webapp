import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";

// Removing a member of a collaborator organization ends the internal assignments that org made
// for them on tasks delegated to it (no stale assignee left on another org's task). Assignments
// made by other orgs, and the person's other memberships, are untouched.

const h = vi.hoisted(() => ({ user: null as null | { id: string; email: string } }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<Record<string, unknown>>()), getServerUser: async () => h.user }));
vi.mock("@/lib/notifications/create", () => ({ createNotification: async () => {}, createNotifications: async () => {} }));

const db = openTestDb();
let orgs: Awaited<ReturnType<typeof seedOrgs>>;
const U: Record<string, string> = {};
let taskA = "";
let taskB = "";
let membershipB = "";

beforeAll(async () => {
  orgs = await seedOrgs(db.raw, ["A", "B"]);
  await approveLink(db.raw, orgs.A.orgId, orgs.B.orgId);
  const boardA = await seedBoard(db.raw, orgs.A.orgId);
  const boardB = await seedBoard(db.raw, orgs.B.orgId);
  taskA = await boardA.newTask("A's delegated task");
  taskB = await boardB.newTask("B's own task");
  const person = crypto.randomUUID();
  U.person = person;
  await db.raw`insert into profiles (user_id, email) values (${person}, ${`p-${person.slice(0, 6)}@example.test`})`;
  membershipB = (await db.raw`insert into memberships (org_id, user_id, role, status) values (${orgs.B.orgId}, ${person}, 'member', 'active') returning id`)[0].id;
  await db.raw`insert into memberships (org_id, user_id, role, status) values (${orgs.A.orgId}, ${person}, 'member', 'active')`; // also in A
  const [edge] = await db.raw`insert into task_delegations (task_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
    values (${taskA}, ${orgs.A.orgId}, ${orgs.B.orgId}, ${orgs.A.adminUserId}, 'active') returning id`;
  await db.raw`insert into task_assignees (task_id, user_id, source_org_id, delegation_id) values (${taskA}, ${person}, ${orgs.B.orgId}, ${edge.id})`;
  await db.raw`insert into task_assignees (task_id, user_id, source_org_id) values (${taskB}, ${person}, ${orgs.B.orgId})`;
});
afterAll(() => db.end());

describe("removing a collaborator org's member", () => {
  it("ends B's assignments for them on A's task and on B's own task; A's membership stays", async () => {
    h.user = { id: orgs.B.adminUserId, email: "b@example.test" };
    const { DELETE } = await import("@/app/api/organizations/[orgId]/members/[memberId]/route");
    const res = (await DELETE({ json: async () => ({}), nextUrl: new URL("http://x"), url: "http://x", headers: new Headers() } as never, {
      params: Promise.resolve({ orgId: orgs.B.orgId, memberId: membershipB }),
    })) as Response;
    expect(res.status).toBe(200);
    const rows = await db.raw`select task_id from task_assignees where user_id = ${U.person}`;
    expect(rows).toEqual([]);
    const mems = await db.raw`select org_id from memberships where user_id = ${U.person}`;
    expect(mems.map((m) => m.org_id)).toEqual([orgs.A.orgId]);
  });

  it("an assignment A made for the same person is kept", async () => {
    const [m] = await db.raw`select id from memberships where user_id = ${U.person} and org_id = ${orgs.A.orgId}`;
    await db.raw`insert into memberships (org_id, user_id, role, status) values (${orgs.B.orgId}, ${U.person}, 'member', 'active')`;
    const [again] = await db.raw`select id from memberships where user_id = ${U.person} and org_id = ${orgs.B.orgId}`;
    await db.raw`insert into task_assignees (task_id, user_id, source_org_id) values (${taskA}, ${U.person}, ${orgs.A.orgId})`;
    h.user = { id: orgs.B.adminUserId, email: "b@example.test" };
    const { DELETE } = await import("@/app/api/organizations/[orgId]/members/[memberId]/route");
    await DELETE({ json: async () => ({}), nextUrl: new URL("http://x"), url: "http://x", headers: new Headers() } as never, {
      params: Promise.resolve({ orgId: orgs.B.orgId, memberId: again.id }),
    });
    const rows = await db.raw`select source_org_id from task_assignees where user_id = ${U.person}`;
    expect(rows.map((r) => r.source_org_id)).toEqual([orgs.A.orgId]);
    expect(m.id).toBeTruthy();
  });
});
