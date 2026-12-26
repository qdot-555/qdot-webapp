import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";

// @mentions across directly linked organizations, on real PostgreSQL, through the real routes.
// Tree: A (owner) → B → X, and A → C (sibling branch). A task customer belongs to A.
//
// In a conversation each organization may mention its own people, the contacts of the org that
// delegated the task to it (its assignees on the task, else its owners/admins) and the contacts of
// the orgs it delegated to — when they would read the chosen audience. Never siblings or orgs
// further away, never in the description. A mentioned name is shown only to readers in that
// person's org or a directly linked one; everyone else sees a neutral chip.

const h = vi.hoisted(() => ({ user: null as null | { id: string; email: string }, sent: [] as Array<Record<string, any>> }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<Record<string, unknown>>()), getServerUser: async () => h.user }));
vi.mock("@/lib/notifications/create", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  createNotification: async (n: Record<string, any>) => { h.sent.push(n); },
  createNotifications: async (ns: Array<Record<string, any>>) => { h.sent.push(...ns); },
}));
vi.mock("@/lib/files/index-writer", () => ({ indexAttachmentsAfterCommit: async () => {}, deleteExplorerEntriesForAttachment: async () => {} }));

const db = openTestDb();
let orgs: Awaited<ReturnType<typeof seedOrgs>>;
const U: Record<string, string> = {};
const E: Record<string, string> = {};
let taskId = "";
let customerId = "";

const req = (body?: unknown, url = "http://x/api?limit=100") => ({ json: async () => body, get body() { return body === undefined ? null : new Response(JSON.stringify(body)).body; }, nextUrl: new URL(url), url, headers: new Headers() }) as never;
const as = (label: string) => { h.user = { id: U[label], email: `${label}@example.test` }; };
const span = (id: string, label: string, type = "member") => `<span data-mention data-type="${type}" data-id="${id}">@${label}</span>`;

async function search(label: string, audience?: string) {
  as(label);
  const { GET } = await import("@/app/api/mentions/search/route");
  const url = `http://x/api/mentions/search?taskId=${taskId}&limit=20${audience ? `&audience=${audience}` : ""}`;
  const json = await ((await GET(req(undefined, url))) as Response).json();
  return { members: (json.members ?? []) as Array<{ id: string; email: string; organizationName?: string }>, customers: (json.customers ?? []).map((c: { id: string }) => c.id) as string[] };
}
const ids = (r: Awaited<ReturnType<typeof search>>) => new Set(r.members.map((m) => m.id));
async function post(label: string, targetAudience: string, body: string) {
  as(label);
  const { POST } = await import("@/app/api/tasks/[taskId]/conversation/messages/route");
  const res = (await POST(req({ body, targetAudience }), { params: Promise.resolve({ taskId }) })) as Response;
  const json = await res.json();
  return { status: res.status, id: json.message?.id as string | undefined };
}
async function bodyAs(label: string, messageId: string) {
  as(label);
  const { GET } = await import("@/app/api/tasks/[taskId]/conversation/messages/route");
  const json = await ((await GET(req(undefined), { params: Promise.resolve({ taskId }) })) as Response).json();
  return ((json.messages ?? []) as Array<{ id: string; body: string }>).find((m) => m.id === messageId)?.body ?? null;
}

async function person(label: string, org: string, role: string, assignedVia?: string | null) {
  const id = crypto.randomUUID();
  await db.raw`insert into profiles (user_id, email, display_name) values (${id}, ${`${label}-${id.slice(0, 6)}@example.test`}, ${`Person ${label}`})`;
  await db.raw`insert into memberships (org_id, user_id, role, status) values (${orgs[org].orgId}, ${id}, ${role}, 'active')`;
  U[label] = id;
  if (assignedVia !== undefined) {
    await db.raw`insert into task_assignees (task_id, user_id, source_org_id, delegation_id) values (${taskId}, ${id}, ${orgs[org].orgId}, ${assignedVia})`;
  }
}

beforeAll(async () => {
  orgs = await seedOrgs(db.raw, ["A", "B", "X", "C"]);
  for (const [s, t] of [["A", "B"], ["B", "X"], ["A", "C"]]) await approveLink(db.raw, orgs[s].orgId, orgs[t].orgId);
  const board = await seedBoard(db.raw, orgs.A.orgId);
  taskId = await board.newTask("Neighbour mentions");
  for (const k of ["A", "B", "X", "C"]) U[`admin${k}`] = orgs[k].adminUserId;
  const edge = async (by: string, to: string, parent: string | null) =>
    (await db.raw`insert into task_delegations (task_id, parent_delegation_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
      values (${taskId}, ${parent}, ${orgs[by].orgId}, ${orgs[to].orgId}, ${U.adminA}, 'active') returning id`)[0].id as string;
  E.AB = await edge("A", "B", null);
  E.BX = await edge("B", "X", E.AB);
  E.AC = await edge("A", "C", null);
  await person("staffA", "A", "member", null);       // A's assignee
  await person("staffB", "B", "member", E.AB);       // B's assignee
  await person("otherB", "B", "member");             // B, not assigned
  await person("staffC", "C", "member", E.AC);       // C's assignee
  // X assigned nobody: its owners/admins are its contacts (adminX).
  U.customer = crypto.randomUUID();
  await db.raw`insert into profiles (user_id, email) values (${U.customer}, ${`cust-${U.customer.slice(0, 6)}@example.test`})`;
  customerId = (await db.raw`insert into customers (org_id, customer_name, phone_number, email, user_id, created_by_user_id)
    values (${orgs.A.orgId}, 'Acme Customer', '1', 'cust@example.test', ${U.customer}, ${U.adminA}) returning id`)[0].id;
  await db.raw`insert into task_customers (task_id, customer_id) values (${taskId}, ${customerId})`;
});
afterAll(() => db.end());

describe("who can be mentioned", () => {
  it("owner: own people, each collaborator's assignees, and customers — per audience", async () => {
    expect(ids(await search("adminA", "all"))).toEqual(new Set([U.staffA, U.staffB, U.staffC]));
    expect((await search("adminA", "all")).customers).toEqual([customerId]);
    expect(ids(await search("adminA", "internal"))).toEqual(new Set([U.staffA, U.staffB, U.staffC]));
    expect(ids(await search("adminA", "customer"))).toEqual(new Set([U.staffA]));   // hidden from collaborators
    expect(ids(await search("adminA", "downstream"))).toEqual(new Set([U.staffA, U.staffB, U.staffC]));
  });

  it("middle collaborator (B): own people, its owner's assignees, and its collaborator's contacts — never the sibling", async () => {
    expect(ids(await search("adminB", "all"))).toEqual(new Set([U.staffB, U.otherB, U.staffA, U.adminX]));
    expect(ids(await search("adminB", "upstream"))).toEqual(new Set([U.staffA]));
    expect(ids(await search("adminB", "downstream"))).toEqual(new Set([U.adminX]));
    expect((await search("adminB", "all")).customers).toEqual([]);
  });

  it("deeper collaborator (X): its owner B's assignees only — never A's people", async () => {
    const x = await search("adminX", "all");
    expect(ids(x)).toEqual(new Set([U.staffB]));
    expect(ids(await search("adminX", "upstream"))).toEqual(new Set([U.staffB]));
  });

  it("sibling (C): A's assignees, never B or X", async () => {
    expect(ids(await search("adminC", "all"))).toEqual(new Set([U.staffC, U.staffA]));
  });

  it("other organizations' people come with their organization, never their email", async () => {
    const b = await search("adminB", "all");
    const a = b.members.find((m) => m.id === U.staffA)!;
    expect(a.organizationName).toBe("Org A");
    expect(a.email).toBe("");
    expect(b.members.find((m) => m.id === U.otherB)?.organizationName).toBeUndefined();
  });

  it("the task description keeps to the own organization", async () => {
    expect(ids(await search("adminB"))).toEqual(new Set([U.staffB, U.otherB]));
    expect(ids(await search("adminA"))).toEqual(new Set([U.staffA]));
  });
});

describe("the server checks every mention", () => {
  it("neighbours are accepted; siblings and organizations further away are refused", async () => {
    expect((await post("adminB", "all", `<p>${span(U.staffA, "staffA")} ok?</p>`)).status).toBe(200);
    expect((await post("adminB", "all", `<p>${span(U.staffC, "staffC")}</p>`)).status).toBe(400);
    expect((await post("adminX", "all", `<p>${span(U.staffA, "staffA")}</p>`)).status).toBe(400);
    expect((await post("adminA", "customer", `<p>${span(U.staffB, "staffB")}</p>`)).status).toBe(400);
  });

  it("a mentioned neighbour is notified (an assignee by the message notice, others by a mention notice); previews carry no names", async () => {
    h.sent.length = 0;
    // staffA is assigned to the task: like any assignee, it gets the "new message" notice (no duplicate mention notice).
    expect((await post("adminB", "all", `<p>${span(U.staffA, "Person staffA")} can you confirm?</p>`)).status).toBe(200);
    expect(h.sent.filter((n) => n.type === "task_conversation_message").map((n) => n.recipientUserId)).toContain(U.staffA);
    expect(h.sent.filter((n) => n.type === "mention_conversation_message")).toEqual([]);
    // adminX is not an assignee: it gets the mention notice.
    h.sent.length = 0;
    expect((await post("adminB", "downstream", `<p>${span(U.adminX, "Person adminX")} over to you</p>`)).status).toBe(200);
    expect(h.sent.filter((n) => n.type === "mention_conversation_message").map((n) => n.recipientUserId)).toEqual([U.adminX]);
    h.sent.length = 0;
    expect((await post("adminB", "all", `<p>${span(U.staffA, "Person staffA")} again</p>`)).status).toBe(200);
    const previews = h.sent.filter((n) => n.type === "task_conversation_message").map((n) => String(n.body ?? ""));
    expect(previews.length).toBeGreaterThan(0);
    for (const p of previews) expect(p).not.toContain("Person staffA");
  });
});

describe("names are shown only to linked organizations", () => {
  it("A mentions B's assignee in 'Everyone': A and B read the name; sibling C sees a neutral chip", async () => {
    const m = await post("adminA", "all", `<p>${span(U.staffB, "Person staffB")} please check</p>`);
    expect(m.status).toBe(200);
    expect(await bodyAs("adminA", m.id!)).toContain("Person staffB");
    expect(await bodyAs("adminB", m.id!)).toContain("Person staffB");
    const c = await bodyAs("adminC", m.id!);
    expect(c).not.toBeNull();
    expect(c).not.toContain("Person staffB");
    expect(c).not.toContain(U.staffB);
    expect(c).toContain("@someone from another organization");
  });

  it("B mentions A's assignee in 'Everyone': X (deeper) reads the message but not the root's staff name", async () => {
    const m = await post("adminB", "all", `<p>${span(U.staffA, "Person staffA")} question</p>`);
    expect(await bodyAs("adminA", m.id!)).toContain("Person staffA");
    const x = await bodyAs("adminX", m.id!);
    expect(x).not.toBeNull();
    expect(x).not.toContain("Person staffA");
    expect(x).not.toContain(U.staffA);
  });

  it("A mentions its customer in 'Everyone': collaborators see '@a customer', never the name", async () => {
    const m = await post("adminA", "all", `<p>${span(customerId, "Acme Customer", "customer")} approved</p>`);
    expect(await bodyAs("adminA", m.id!)).toContain("Acme Customer");
    const b = await bodyAs("adminB", m.id!);
    expect(b).not.toContain("Acme Customer");
    expect(b).toContain("@a customer");
  });

  it("the edit history is masked the same way", async () => {
    const m = await post("adminA", "all", `<p>${span(U.staffB, "Person staffB")} v1</p>`);
    as("adminA");
    const { PATCH } = await import("@/app/api/tasks/[taskId]/conversation/messages/[messageId]/route");
    await PATCH(req({ body: `<p>${span(U.staffB, "Person staffB")} v2</p>` }), { params: Promise.resolve({ taskId, messageId: m.id! }) });
    as("adminC");
    const { GET } = await import("@/app/api/tasks/[taskId]/conversation/messages/[messageId]/history/route");
    const text = JSON.stringify(await ((await GET(req(undefined), { params: Promise.resolve({ taskId, messageId: m.id! }) })) as Response).json());
    expect(text).not.toContain("Person staffB");
    as("adminB");
    const textB = JSON.stringify(await ((await GET(req(undefined), { params: Promise.resolve({ taskId, messageId: m.id! }) })) as Response).json());
    expect(textB).toContain("Person staffB");
  });
});
