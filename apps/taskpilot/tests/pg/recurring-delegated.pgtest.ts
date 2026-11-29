import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";

// Collaboration Stage 6 (Decision F) — a recurring task that has been delegated is due for its
// next occurrence. The occurrence is a NEW owner-org task copying the template's content, the
// owner's customers and only the owner org's own assignees (loadOwnerScopedAssigneeUserIds), with
// NO delegation edges — it stays with the owner. The delegated template is left exactly as it was:
// same id, still delegated, no delegation or assignment changes. Re-running the job the same day
// creates nothing more.

const h = vi.hoisted(() => ({ user: null as null | { id: string; email: string }, ctx: null as null | Record<string, unknown> }));
vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  getServerUser: async () => h.user,
  getUserContext: async () => h.ctx,
}));
vi.mock("@/lib/notifications/create", () => ({ createNotification: async () => {}, createNotifications: async () => {} }));

const db = openTestDb();
let orgs: Awaited<ReturnType<typeof seedOrgs>>;
let board: Awaited<ReturnType<typeof seedBoard>>;
const U: Record<string, string> = {};
const W: Record<string, string> = {};
let template = "";
let customerId = "";

const as = (label: string, org: string) => {
  h.user = { id: U[label], email: `${label}@example.test` };
  h.ctx = { id: U[label], email: `${label}@example.test`, activeWorkspace: { id: W[org], type: "organization", name: org, slug: null, role: "admin", orgId: orgs[org].orgId } };
};
const req = (url: string) => ({ json: async () => ({}), nextUrl: new URL(url), url, headers: new Headers() }) as never;

beforeAll(async () => {
  delete process.env.CRON_SECRET; // non-production: the job accepts ?test=1
  orgs = await seedOrgs(db.raw, ["A", "B", "C"]);
  for (const [s, t] of [["A", "B"], ["B", "C"]]) await approveLink(db.raw, orgs[s].orgId, orgs[t].orgId);
  board = await seedBoard(db.raw, orgs.A.orgId);
  W.A = board.workspaceId;
  for (const k of ["B", "C"]) W[k] = (await db.raw`insert into workspaces (type, name, org_id) values ('organization', ${k}, ${orgs[k].orgId}) returning id`)[0].id;
  for (const k of ["A", "B", "C"]) {
    U[`admin${k}`] = orgs[k].adminUserId;
    await db.raw`update memberships set workspace_id = ${W[k]} where org_id = ${orgs[k].orgId}`;
  }
  for (const [label, org] of [["staffA", "A"], ["staffB", "B"]] as const) {
    const id = crypto.randomUUID();
    await db.raw`insert into profiles (user_id, email) values (${id}, ${`${label}-${id.slice(0, 6)}@example.test`})`;
    await db.raw`insert into memberships (org_id, user_id, role, status, workspace_id) values (${orgs[org].orgId}, ${id}, 'member', 'active', ${W[org]})`;
    U[label] = id;
  }
  template = await board.newTask(`Recurring delegated ${crypto.randomUUID().slice(0, 8)}`);
  const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000);
  await db.raw`update tasks set recurrence_type = 'daily', recurrence_config = ${JSON.stringify({ interval: 1 })}::jsonb,
    due_date = ${twoDaysAgo}, recurrence_last_generated_at = ${twoDaysAgo} where id = ${template}`;
  const AB = (await db.raw`insert into task_delegations (task_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
    values (${template}, ${orgs.A.orgId}, ${orgs.B.orgId}, ${U.adminA}, 'active') returning id`)[0].id;
  await db.raw`insert into task_delegations (task_id, parent_delegation_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
    values (${template}, ${AB}, ${orgs.B.orgId}, ${orgs.C.orgId}, ${U.adminA}, 'active')`;
  await db.raw`insert into task_assignees (task_id, user_id, delegation_id, source_org_id) values (${template}, ${U.staffA}, null, ${orgs.A.orgId})`;
  await db.raw`insert into task_assignees (task_id, user_id, delegation_id, source_org_id) values (${template}, ${U.staffB}, ${AB}, ${orgs.B.orgId})`;
  customerId = (await db.raw`insert into customers (org_id, workspace_id, customer_name, phone_number, email, created_by_user_id)
    values (${orgs.A.orgId}, ${W.A}, 'Owner Customer', '+10000000000', 'c@owner.test', ${U.adminA}) returning id`)[0].id;
  await db.raw`insert into task_customers (task_id, customer_id) values (${template}, ${customerId})`;
});
afterAll(() => db.end());

describe("a delegated recurring task that is due", () => {
  it("the job creates one owner-org occurrence and leaves the delegated template and its relationships as they were", async () => {
    const before = {
      tasks: Number((await db.raw`select count(*)::int n from tasks where board_id = ${board.boardId}`)[0].n),
      edges: (await db.raw`select id, status from task_delegations where task_id = ${template} order by id`).map((r) => `${r.id}:${r.status}`),
      assignees: (await db.raw`select user_id from task_assignees where task_id = ${template} order by user_id`).map((r) => r.user_id),
    };
    const { GET } = await import("@/app/api/cron/recurring-tasks/route");
    const res = (await GET(req("http://x/api/cron/recurring-tasks?test=1"))) as Response;
    expect(res.status).toBe(200);

    const instances = await db.raw`select id, org_id, title, due_date from tasks where recurrence_template_id = ${template}`;
    expect(instances).toHaveLength(1);
    const [instance] = instances;
    expect(instance.org_id).toBe(orgs.A.orgId);
    expect(new Date(instance.due_date).toISOString().slice(0, 10)).toBe(new Date().toISOString().slice(0, 10));
    expect((await db.raw`select user_id from task_assignees where task_id = ${instance.id}`).map((r) => r.user_id)).toEqual([U.staffA]);
    expect((await db.raw`select customer_id from task_customers where task_id = ${instance.id}`).map((r) => r.customer_id)).toEqual([customerId]);
    expect((await db.raw`select count(*)::int n from task_delegations where task_id = ${instance.id}`)[0].n).toBe(0);
    expect(Number((await db.raw`select count(*)::int n from tasks where board_id = ${board.boardId}`)[0].n)).toBe(before.tasks + 1);

    const again = (await GET(req("http://x/api/cron/recurring-tasks?test=1"))) as Response;
    expect(again.status).toBe(200);
    expect((await db.raw`select count(*)::int n from tasks where recurrence_template_id = ${template}`)[0].n).toBe(1);

    expect((await db.raw`select id, status from task_delegations where task_id = ${template} order by id`).map((r) => `${r.id}:${r.status}`)).toEqual(before.edges);
    expect((await db.raw`select user_id from task_assignees where task_id = ${template} order by user_id`).map((r) => r.user_id)).toEqual(before.assignees);

    // The delegated template itself stays open to its delegates.
    const { GET: taskGet } = await import("@/app/api/tasks/[taskId]/route");
    const open = async (label: string, org: string) => {
      as(label, org);
      return ((await taskGet(req("http://x/api/tasks/t"), { params: Promise.resolve({ taskId: template }) })) as Response).status;
    };
    expect(await open("adminB", "B")).toBe(200);
    expect(await open("adminC", "C")).toBe(200);
    expect(customerId).toBeTruthy();
  });
});
