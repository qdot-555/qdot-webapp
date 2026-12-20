import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";

// Collaboration Stage 2 — owner-side duplicates (task duplicate, board clone) of a delegated
// task copy only the owner org's own assignees, never a delegate org's people; and the copies
// are new owner tasks with no delegation edges (no task copy for collaborators).
// Plus: the owner's own customers stay linkable and visible to the owner org only.

const h = vi.hoisted(() => ({
  user: null as null | { id: string; email: string },
  ctx: null as null | Record<string, unknown>,
}));
vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  getServerUser: async () => h.user,
  getUserContext: async () => h.ctx,
}));
vi.mock("@/lib/notifications/create", () => ({ createNotification: async () => {}, createNotifications: async () => {} }));
vi.mock("@/lib/files/index-writer", () => ({
  deleteExplorerEntriesForTask: async () => {}, indexAttachmentsAfterCommit: async () => {}, syncExplorerForTaskCustomers: async () => {},
}));
vi.mock("@/app/tasks/[taskId]/TaskDetailClient", () => ({ TaskDetailClient: (p: unknown) => p }));

const db = openTestDb();
let orgs: Awaited<ReturnType<typeof seedOrgs>>;
let board: Awaited<ReturnType<typeof seedBoard>>;
const U: Record<string, string> = {};
const W: Record<string, string> = {};
const ROLE: Record<string, [string, string]> = {};
let customerId = "";

async function addUser(label: string, orgKey: string, role: string) {
  const id = crypto.randomUUID();
  await db.raw`insert into profiles (user_id, email, display_name) values (${id}, ${`${label}-${id.slice(0, 6)}@example.test`}, ${`Person ${label}`})`;
  await db.raw`insert into memberships (org_id, user_id, role, status, workspace_id) values (${orgs[orgKey].orgId}, ${id}, ${role}, 'active', ${W[orgKey]})`;
  U[label] = id;
  ROLE[label] = [orgKey, role];
}
function as(label: string) {
  const [orgKey, role] = ROLE[label];
  h.user = { id: U[label], email: `${label}@example.test` };
  h.ctx = { id: U[label], email: `${label}@example.test`, activeWorkspace: { id: W[orgKey], type: "organization", name: orgKey, slug: null, role, orgId: orgs[orgKey].orgId } };
}
const req = (body?: unknown, url = "http://x/api") => ({ json: async () => body, get body() { return body === undefined ? null : new Response(JSON.stringify(body)).body; }, nextUrl: new URL(url), url, headers: new Headers() }) as never;

async function delegatedTask(title: string) {
  const taskId = await board.newTask(title);
  const ins = async (by: string, to: string, parent: string | null = null) =>
    (await db.raw`insert into task_delegations (task_id, parent_delegation_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
      values (${taskId}, ${parent}, ${orgs[by].orgId}, ${orgs[to].orgId}, ${U.adminA}, 'active') returning id`)[0].id as string;
  const AB = await ins("A", "B");
  const BC = await ins("B", "C", AB);
  for (const [user, edge, org] of [["staffA", null, "A"], ["staffB", AB, "B"], ["staffC", BC, "C"]] as const) {
    await db.raw`insert into task_assignees (task_id, user_id, delegation_id, source_org_id) values (${taskId}, ${U[user]}, ${edge}, ${orgs[org].orgId})`;
  }
  // A legacy untagged row a delegate org once added (no edge, source = B): not the owner's either.
  await db.raw`insert into task_assignees (task_id, user_id, delegation_id, source_org_id) values (${taskId}, ${U.staffB2}, null, ${orgs.B.orgId})`;
  await db.raw`insert into task_customers (task_id, customer_id) values (${taskId}, ${customerId})`;
  return taskId;
}
const assigneesOf = async (taskId: string) =>
  (await db.raw`select user_id from task_assignees where task_id = ${taskId} order by user_id`).map((r) => r.user_id as string);
const edgesOf = async (taskId: string) => Number((await db.raw`select count(*)::int n from task_delegations where task_id = ${taskId}`)[0].n);

beforeAll(async () => {
  orgs = await seedOrgs(db.raw, ["A", "B", "C"]);
  for (const [s, t] of [["A", "B"], ["B", "C"]]) await approveLink(db.raw, orgs[s].orgId, orgs[t].orgId);
  board = await seedBoard(db.raw, orgs.A.orgId);
  W.A = board.workspaceId;
  await db.raw`update columns set column_kind = 'backlog', name = 'To Do' where id = ${board.columnId}`;
  for (const k of ["B", "C"]) W[k] = (await db.raw`insert into workspaces (type, name, org_id) values ('organization', ${k}, ${orgs[k].orgId}) returning id`)[0].id;
  for (const k of ["A", "B", "C"]) {
    U[`admin${k}`] = orgs[k].adminUserId;
    ROLE[`admin${k}`] = [k, "admin"];
    await db.raw`update memberships set workspace_id = ${W[k]} where org_id = ${orgs[k].orgId}`;
  }
  for (const [label, org] of [["staffA", "A"], ["staffB", "B"], ["staffB2", "B"], ["staffC", "C"]] as const) await addUser(label, org, "member");
  customerId = (await db.raw`insert into customers (org_id, workspace_id, customer_name, phone_number, email, created_by_user_id)
    values (${orgs.A.orgId}, ${W.A}, 'Secret Customer Ltd', '+10000000000', 'buyer@secret-customer.test', ${U.adminA}) returning id`)[0].id;
});
afterAll(() => db.end());

describe("owner duplicates copy only the owner's own assignees", () => {
  it("task duplicate: staffA only; no delegate staff; no delegation edges", async () => {
    const taskId = await delegatedTask(`Dup source ${crypto.randomUUID()}`);
    as("adminA");
    const { POST } = await import("@/app/api/tasks/[taskId]/clone/route");
    const res = (await POST(req({}), { params: Promise.resolve({ taskId }) })) as Response;
    expect(res.status).toBe(201);
    const { taskId: copyId } = await res.json();
    expect(copyId).not.toBe(taskId);
    expect(await assigneesOf(copyId)).toEqual([U.staffA]);
    expect(await edgesOf(copyId)).toBe(0);
    // The source keeps every org's own rows.
    expect((await assigneesOf(taskId)).sort()).toEqual([U.staffA, U.staffB, U.staffB2, U.staffC].sort());
  });

  it("board clone: every copied task carries only owner-scoped assignees", async () => {
    const taskId = await delegatedTask(`Board clone source ${crypto.randomUUID()}`);
    as("adminA");
    const { POST } = await import("@/app/api/boards/[boardId]/clone/route");
    const res = (await POST(req({ name: `Clone ${crypto.randomUUID().slice(0, 6)}`, includeTasks: true }), { params: Promise.resolve({ boardId: board.boardId }) })) as Response;
    expect(res.status).toBe(201);
    const { boardId: newBoard } = await res.json();
    const rows = await db.raw`select ta.user_id from tasks t join task_assignees ta on ta.task_id = t.id where t.board_id = ${newBoard}`;
    const copied = new Set(rows.map((r) => r.user_id as string));
    for (const foreign of [U.staffB, U.staffB2, U.staffC]) expect(copied.has(foreign)).toBe(false);
    expect(copied.has(U.staffA)).toBe(true);
    const edges = await db.raw`select count(*)::int n from task_delegations d join tasks t on t.id = d.task_id where t.board_id = ${newBoard}`;
    expect(edges[0].n).toBe(0);
    expect(taskId).toBeTruthy();
  });

  it("a delegate cannot duplicate the owner's task at all (unchanged)", async () => {
    const taskId = await delegatedTask(`Dup by delegate ${crypto.randomUUID()}`);
    as("adminB");
    const { POST } = await import("@/app/api/tasks/[taskId]/clone/route");
    expect([403, 404]).toContain(((await POST(req({}), { params: Promise.resolve({ taskId }) })) as Response).status);
  });
});

describe("the owner's own customers", () => {
  it("the owner links and sees its customers; delegates never receive them", async () => {
    const taskId = await delegatedTask(`Customer task ${crypto.randomUUID()}`);
    as("adminA");
    const { PATCH, GET } = await import("@/app/api/tasks/[taskId]/route");
    const p = { params: Promise.resolve({ taskId }) };
    expect(((await PATCH(req({ customerIds: [customerId] }), p)) as Response).status).toBe(200);
    const aBody = await ((await GET(req(), { params: Promise.resolve({ taskId }) })) as Response).json();
    expect(aBody.task.customers.map((c: { id: string }) => c.id)).toEqual([customerId]);
    for (const label of ["adminB", "staffB", "adminC"]) {
      as(label);
      const text = await ((await GET(req(), { params: Promise.resolve({ taskId }) })) as Response).text();
      expect(JSON.parse(text).task.customers).toEqual([]);
      expect(text).not.toContain("Secret Customer");
      expect(text).not.toContain("secret-customer.test");
      expect(text).not.toContain(customerId);
      const { default: Page } = await import("@/app/tasks/[taskId]/page");
      const el = (await Page({ params: Promise.resolve({ taskId }) })) as { props: Record<string, unknown> };
      expect(JSON.stringify(el.props)).not.toContain("Secret Customer");
    }
  });

  it("an owner admin cannot link another org's customer", async () => {
    const taskId = await delegatedTask(`Foreign customer ${crypto.randomUUID()}`);
    const foreign = (await db.raw`insert into customers (org_id, workspace_id, customer_name, phone_number, email, created_by_user_id)
      values (${orgs.B.orgId}, ${W.B}, 'B Private Customer', '+10000000001', 'b@private.test', ${U.adminB}) returning id`)[0].id;
    as("adminA");
    const { PATCH } = await import("@/app/api/tasks/[taskId]/route");
    expect(((await PATCH(req({ customerIds: [foreign] }), { params: Promise.resolve({ taskId }) })) as Response).status).toBe(400);
  });
});
