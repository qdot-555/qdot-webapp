import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";

// Escalation down the delegation tree, on real PostgreSQL, through the real route (emails are
// captured, never sent). Tree: A (owner) → B → X, A → C (sibling). A task customer belongs to A.
//
// Each organization escalates to its own team's assignees and to the contacts of the
// organizations it delegated the task to (their assignees, else their owners/admins) — never to
// the organization above, a sibling, or further down than the next level. Customers escalate to
// the task owner's owners/admins. Another organization's contact is shown without email.

const h = vi.hoisted(() => ({ user: null as null | { id: string; email: string }, emails: [] as Array<Record<string, any>> }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<Record<string, unknown>>()), getServerUser: async () => h.user }));
vi.mock("@/lib/email", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  sendTaskEscalationEmail: async (m: Record<string, unknown>) => { h.emails.push(m); return { success: true }; },
}));

const db = openTestDb();
let orgs: Awaited<ReturnType<typeof seedOrgs>>;
let board: Awaited<ReturnType<typeof seedBoard>>;
const U: Record<string, string> = {};
const E: Record<string, string> = {};
let taskId = "";

const req = (body?: unknown) => ({ json: async () => body, get body() { return body === undefined ? null : new Response(JSON.stringify(body)).body; }, nextUrl: new URL("http://x/api"), url: "http://x/api", headers: new Headers() }) as never;
const as = (label: string) => { h.user = { id: U[label], email: `${label}@example.test` }; };
async function recipients(label: string) {
  as(label);
  const { GET } = await import("@/app/api/tasks/[taskId]/escalate/route");
  const res = (await GET(req(), { params: Promise.resolve({ taskId }) })) as Response;
  const body = await res.json();
  return { status: res.status, list: (body.eligibleRecipients ?? []) as Array<{ userId: string; email: string; roleLabel: string; external?: boolean }>, body };
}
const ids = (r: Awaited<ReturnType<typeof recipients>>) => new Set(r.list.map((x) => x.userId));
async function escalate(label: string, recipientUserId?: string) {
  as(label);
  const { POST } = await import("@/app/api/tasks/[taskId]/escalate/route");
  const res = (await POST(req({ urgencyLevel: "urgent", recipientUserId, message: "please" }), { params: Promise.resolve({ taskId }) })) as Response;
  return { status: res.status, body: await res.json() };
}

async function person(label: string, org: string, role: string, assignedVia?: string | null) {
  const id = crypto.randomUUID();
  await db.raw`insert into profiles (user_id, email, display_name) values (${id}, ${`${label}-${id.slice(0, 6)}@example.test`}, ${`Person ${label}`})`;
  await db.raw`insert into memberships (org_id, user_id, role, status, workspace_id) values (${orgs[org].orgId}, ${id}, ${role}, 'active', ${org === "A" ? board.workspaceId : null})`;
  U[label] = id;
  if (assignedVia !== undefined) await db.raw`insert into task_assignees (task_id, user_id, source_org_id, delegation_id) values (${taskId}, ${id}, ${orgs[org].orgId}, ${assignedVia})`;
}

beforeAll(async () => {
  orgs = await seedOrgs(db.raw, ["A", "B", "X", "C"]);
  for (const [s, t] of [["A", "B"], ["B", "X"], ["A", "C"]]) await approveLink(db.raw, orgs[s].orgId, orgs[t].orgId);
  board = await seedBoard(db.raw, orgs.A.orgId);
  taskId = await board.newTask("Escalation tree");
  for (const k of ["A", "B", "X", "C"]) U[`admin${k}`] = orgs[k].adminUserId;
  await db.raw`update memberships set workspace_id = ${board.workspaceId} where org_id = ${orgs.A.orgId}`;
  const edge = async (by: string, to: string, parent: string | null) =>
    (await db.raw`insert into task_delegations (task_id, parent_delegation_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
      values (${taskId}, ${parent}, ${orgs[by].orgId}, ${orgs[to].orgId}, ${U.adminA}, 'active') returning id`)[0].id as string;
  E.AB = await edge("A", "B", null);
  E.BX = await edge("B", "X", E.AB);
  E.AC = await edge("A", "C", null);
  await person("staffA", "A", "member", null);     // A's assignee
  await person("staffB", "B", "member", E.AB);     // B's assignee
  await person("otherB", "B", "member");           // B, not assigned
  await person("staffX", "X", "member", E.BX);     // X's assignee
  // C assigned nobody: its owners/admins (adminC) are its contact.
  U.customer = crypto.randomUUID();
  await db.raw`insert into profiles (user_id, email) values (${U.customer}, ${`cust-${U.customer.slice(0, 6)}@example.test`})`;
  const [c] = await db.raw`insert into customers (org_id, customer_name, phone_number, email, user_id, created_by_user_id)
    values (${orgs.A.orgId}, 'Acme Customer', '1', 'cust@example.test', ${U.customer}, ${U.adminA}) returning id`;
  await db.raw`insert into task_customers (task_id, customer_id) values (${taskId}, ${c.id})`;
});
afterAll(() => db.end());

describe("who each organization can escalate to", () => {
  it("owner: its own assignees and the next collaborators (B's assignee, C's admin) — never X", async () => {
    const a = await recipients("adminA");
    expect(a.status).toBe(200);
    expect(ids(a)).toEqual(new Set([U.staffA, U.staffB, U.adminC]));
  });

  it("middle collaborator B: its own assignees and X — never A or C", async () => {
    const b = await recipients("adminB");
    expect(b.status).toBe(200);
    expect(ids(b)).toEqual(new Set([U.staffB, U.staffX]));
  });

  it("a B member not assigned to the shared task cannot escalate on it", async () => {
    expect((await recipients("otherB")).status).not.toBe(200);
  });

  it("deepest collaborator X: its own assignees only — nobody above", async () => {
    const x = await recipients("adminX");
    expect(x.status).toBe(200);
    expect(ids(x)).toEqual(new Set([U.staffX]));
  });

  it("sibling C: its own team only (nobody assigned) — never A, B or X", async () => {
    const c = await recipients("adminC");
    expect(c.status).toBe(200);
    expect(ids(c)).toEqual(new Set());
  });

  it("customer: the task owner's owners/admins", async () => {
    const cu = await recipients("customer");
    expect(cu.status).toBe(200);
    expect(ids(cu)).toEqual(new Set([U.adminA]));
  });

  it("own team is labelled 'Your team' with email; another org's contact by org name, no email", async () => {
    const a = await recipients("adminA");
    const own = a.list.find((r) => r.userId === U.staffA)!;
    const b = a.list.find((r) => r.userId === U.staffB)!;
    expect(own.roleLabel).toBe("Your team");
    expect(own.email).toContain("staffA");
    expect(b.roleLabel).toBe("Org B");
    expect(b.external).toBe(true);
    expect(b.email).toBe("");
    expect(JSON.stringify(a.body)).not.toContain("staffB-");
  });
});

describe("sending", () => {
  it("down the tree works; up the tree, sideways and two levels down are refused", async () => {
    h.emails.length = 0;
    expect((await escalate("adminA", U.staffB)).status).toBe(200);
    expect((await escalate("adminB", U.staffX)).status).toBe(200);
    expect((await escalate("adminB", U.staffA)).status).toBe(400);  // up
    expect((await escalate("adminX", U.staffB)).status).toBe(400);  // up
    expect((await escalate("adminA", U.staffX)).status).toBe(400);  // two levels down
    expect((await escalate("adminC", U.staffB)).status).toBe(400);  // sibling
    expect((await escalate("customer", U.staffB)).status).toBe(400); // customer → collaborator
    expect((await escalate("customer", U.adminA)).status).toBe(200);
  });

  it("each email links the recipient to their own view of the task and names the escalating org", async () => {
    h.emails.length = 0;
    await escalate("adminA", U.staffB);
    await escalate("adminA", U.staffA);
    const toB = h.emails.find((e) => String(e.recipientEmail).includes("staffB"))!;
    const toA = h.emails.find((e) => String(e.recipientEmail).includes("staffA"))!;
    expect(toB.taskPath).toBe(`/collaborations/board/${board.boardId}?task=${taskId}`);
    expect(toB.organizationName).toBe("Org A");
    expect(toA.taskPath).toBeUndefined(); // the owner's own board
  });

  it("the sender's history shows another org's recipient without email; the recipient sees it too", async () => {
    const a = await recipients("adminA");
    const toB = (a.body.escalations as Array<{ recipientName: string; recipientEmail: string }>).find((e) => e.recipientName === "Person staffB")!;
    expect(toB.recipientEmail).toBe("");
    const b = await recipients("staffB");
    expect((b.body.escalations as unknown[]).length).toBeGreaterThan(0);
  });

  it("unrelated users and revoked collaborators cannot escalate", async () => {
    const [y] = Object.values(await seedOrgs(db.raw, ["Y"]));
    U.adminY = y.adminUserId;
    expect((await recipients("adminY")).status).toBe(403);
    await db.raw`update task_delegations set status = 'revoked', revoked_at = now() where id = ${E.BX}`;
    expect((await recipients("adminX")).status).toBe(403);
    expect((await escalate("adminX", U.staffX)).status).toBe(403);
    expect(ids(await recipients("adminB"))).toEqual(new Set([U.staffB])); // X gone from B's list
  });
});
