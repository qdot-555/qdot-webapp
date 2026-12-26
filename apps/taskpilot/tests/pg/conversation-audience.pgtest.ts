import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";
import { revokeTaskDelegation, type LifecycleDb } from "@/lib/tasks/delegation-service";

// Conversation audiences over the canonical delegation tree, on real PostgreSQL, through the
// real routes. Tree: A (owner) → B → D, A → C (sibling branch), A → R (revoked mid-test).
// A also has a legacy collaborator-role member and a task customer.
//
// Each case posts as one person and reads as everyone: the author's seat, the audience and the
// viewer's seat decide; mentions never widen it; attachments and history follow their message.

const h = vi.hoisted(() => ({
  user: null as null | { id: string; email: string },
  sent: [] as Array<Record<string, any>>,
}));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<Record<string, unknown>>()), getServerUser: async () => h.user }));
vi.mock("@/lib/notifications/create", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  createNotification: async (n: Record<string, any>) => { h.sent.push(n); },
  createNotifications: async (ns: Array<Record<string, any>>) => { h.sent.push(...ns); },
}));
vi.mock("@/lib/files/index-writer", () => ({
  indexAttachmentsAfterCommit: async () => {},
  deleteExplorerEntriesForAttachment: async () => {},
}));
vi.mock("@/lib/storage/resolver", () => ({
  resolveReadAdapter: async () => ({
    createDownload: async () => ({ kind: "stream", body: "file-bytes", contentType: "text/plain", fileName: "f.txt", contentLength: 10 }),
    remove: async () => {},
  }),
}));

const db = openTestDb();
let orgs: Awaited<ReturnType<typeof seedOrgs>>;
let board: Awaited<ReturnType<typeof seedBoard>>;
const U: Record<string, string> = {};
const E: Record<string, string> = {};
let taskId = "";
let customerId = "";

const req = (body?: unknown, url = "http://x/api") =>
  ({ json: async () => body, get body() { return body === undefined ? null : new Response(JSON.stringify(body)).body; }, nextUrl: new URL(url), url, headers: new Headers() }) as never;
const as = (label: string) => { h.user = { id: U[label], email: `${label}@example.test` }; };
const mention = (id: string, type = "member") => `<span data-mention data-type="${type}" data-id="${id}">@x</span>`;

async function post(label: string, body: Record<string, unknown>) {
  as(label);
  const { POST } = await import("@/app/api/tasks/[taskId]/conversation/messages/route");
  const res = (await POST(req({ body: "<p>hello</p>", ...body }), { params: Promise.resolve({ taskId }) })) as Response;
  const json = await res.json();
  return { status: res.status, id: json.message?.id as string | undefined, error: json.error as string | undefined };
}
async function list(label: string) {
  as(label);
  const { GET } = await import("@/app/api/tasks/[taskId]/conversation/messages/route");
  const res = (await GET(req(undefined, "http://x/api?limit=100"), { params: Promise.resolve({ taskId }) })) as Response;
  const json = await res.json();
  return {
    status: res.status,
    ids: new Set<string>((json.messages ?? []).map((m: { id: string }) => m.id)),
    options: (json.audienceOptions ?? []).map((o: { value: string }) => o.value) as string[],
    text: JSON.stringify(json),
  };
}

async function person(label: string, org: string, role: string, opts: { assigned?: boolean; workspace?: boolean } = {}) {
  const id = crypto.randomUUID();
  await db.raw`insert into profiles (user_id, email, display_name) values (${id}, ${`${label}-${id.slice(0, 6)}@example.test`}, ${`Person ${label}`})`;
  await db.raw`insert into memberships (org_id, user_id, role, status, workspace_id)
    values (${orgs[org].orgId}, ${id}, ${role}, 'active', ${opts.workspace ? board.workspaceId : null})`;
  U[label] = id;
  if (opts.assigned) await db.raw`insert into task_assignees (task_id, user_id, source_org_id) values (${taskId}, ${id}, ${orgs[org].orgId})`;
}
const edge = async (by: string, to: string, parent: string | null) =>
  (await db.raw`insert into task_delegations (task_id, parent_delegation_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
    values (${taskId}, ${parent}, ${orgs[by].orgId}, ${orgs[to].orgId}, ${orgs.A.adminUserId}, 'active') returning id`)[0].id as string;

beforeAll(async () => {
  orgs = await seedOrgs(db.raw, ["A", "B", "C", "D", "R"]);
  for (const [s, t] of [["A", "B"], ["B", "D"], ["A", "C"], ["A", "R"]]) await approveLink(db.raw, orgs[s].orgId, orgs[t].orgId);
  board = await seedBoard(db.raw, orgs.A.orgId);
  taskId = await board.newTask("Audience task");
  for (const k of ["A", "B", "C", "D", "R"]) U[`admin${k}`] = orgs[k].adminUserId;
  await db.raw`update memberships set workspace_id = ${board.workspaceId} where org_id = ${orgs.A.orgId}`;
  await person("staffA", "A", "member", { assigned: true, workspace: true });
  await person("legacyA", "A", "collaborator", { assigned: true, workspace: true });
  await person("staffB", "B", "member");                     // not assigned: no access to the shared task
  await person("assignedB", "B", "member", { assigned: true });
  await person("staffD", "D", "member", { assigned: true });
  E.AB = await edge("A", "B", null);
  E.BD = await edge("B", "D", E.AB);
  E.AC = await edge("A", "C", null);
  E.AR = await edge("A", "R", null);
  // A task customer with a portal user.
  U.customer = crypto.randomUUID();
  await db.raw`insert into profiles (user_id, email) values (${U.customer}, ${`cust-${U.customer.slice(0, 6)}@example.test`})`;
  customerId = (await db.raw`insert into customers (org_id, workspace_id, customer_name, phone_number, email, user_id, created_by_user_id)
    values (${orgs.A.orgId}, ${board.workspaceId}, 'Acme', '1', 'acme@example.test', ${U.customer}, ${U.adminA}) returning id`)[0].id;
  await db.raw`insert into task_customers (task_id, customer_id) values (${taskId}, ${customerId})`;
});
afterAll(() => db.end());

// staffB (a partner member not assigned to the shared task) does not reach it at all: see below.
const VIEWERS = ["adminA", "staffA", "legacyA", "adminB", "assignedB", "adminD", "staffD", "adminC"] as const;
const M: Record<string, string> = {};

/** Who (besides the author) reads each message. */
const EXPECT: Record<string, { by: string; audience: string; readers: string[] }> = {
  ownerAll: { by: "adminA", audience: "all", readers: ["staffA", "legacyA", "adminB", "assignedB", "adminC"] },
  ownerInternal: { by: "adminA", audience: "internal", readers: ["staffA", "legacyA", "adminB", "assignedB", "adminC"] },
  ownerCustomer: { by: "adminA", audience: "customer", readers: ["staffA"] },
  ownerToCollaborators: { by: "adminA", audience: "downstream", readers: ["staffA", "legacyA", "adminB", "assignedB", "adminC"] },
  bAll: { by: "adminB", audience: "all", readers: ["adminA", "staffA", "assignedB", "adminD", "staffD"] },
  bToLead: { by: "adminB", audience: "upstream", readers: ["adminA", "staffA"] },
  bToAssigned: { by: "adminB", audience: "downstream", readers: ["adminD", "staffD"] },
  dAll: { by: "staffD", audience: "all", readers: ["adminD", "adminB", "assignedB"] },
  dToLead: { by: "staffD", audience: "upstream", readers: ["adminB", "assignedB"] },
  cAll: { by: "adminC", audience: "all", readers: ["adminA", "staffA"] },
  legacyAll: { by: "legacyA", audience: "all", readers: ["adminA", "staffA"] },
};

describe("posting: each audience reaches exactly its readers", () => {
  it("every message is accepted from a seat that is offered its audience", async () => {
    for (const [key, m] of Object.entries(EXPECT)) {
      const r = await post(m.by, { targetAudience: m.audience });
      expect(r.status, `${key}: ${r.error}`).toBe(200);
      M[key] = r.id!;
    }
  });

  for (const viewer of VIEWERS) {
    it(`${viewer} reads only the messages addressed to their seat`, async () => {
      const r = await list(viewer);
      expect(r.status).toBe(200);
      for (const [key, m] of Object.entries(EXPECT)) {
        const should = m.by === viewer || m.readers.includes(viewer);
        expect(r.ids.has(M[key]), `${viewer} / ${key}`).toBe(should);
      }
    });
  }

  it("owner staff get the four owner options; collaborators get To Assigned Collaborators only when they have some", async () => {
    expect((await list("adminA")).options).toEqual(["all", "internal", "customer", "downstream"]);
    expect((await list("adminB")).options).toEqual(["all", "upstream", "downstream"]);
    expect((await list("legacyA")).options).toEqual(["all", "upstream"]);
    expect((await list("staffD")).options).toEqual(["all", "upstream"]);
  });

  it("an audience the sender is not offered is refused", async () => {
    expect((await post("adminB", { targetAudience: "internal" })).status).toBe(400);
    expect((await post("adminB", { targetAudience: "customer" })).status).toBe(400);
    expect((await post("adminA", { targetAudience: "upstream" })).status).toBe(400);
  });

  it("a downstream reader learns nothing of the root: no root staff names in D's list", async () => {
    const r = await list("staffD");
    expect(r.text).not.toContain("Person staffA");
    expect(r.text).not.toContain(U.adminA);
    expect(r.text).not.toContain("Acme");
  });

  it("a partner member not assigned to the shared task cannot open its conversation", async () => {
    expect((await list("staffB")).status).toBe(404);
  });

  it("a customer has no task access through the conversation API (portal has no conversation)", async () => {
    expect((await list("customer")).status).toBe(404);
  });
});

describe("@mentions", () => {
  const search = async (label: string, audience?: string) => {
    as(label);
    const { GET } = await import("@/app/api/mentions/search/route");
    const url = `http://x/api/mentions/search?taskId=${taskId}&limit=20${audience ? `&audience=${audience}` : ""}`;
    const res = (await GET(req(undefined, url))) as Response;
    const json = await res.json();
    return { status: res.status, members: (json.members ?? []).map((m: { id: string }) => m.id) as string[], customers: (json.customers ?? []).map((c: { id: string }) => c.id) as string[] };
  };

  it("suggestions: own people, plus the contacts of directly linked organizations who will read it", async () => {
    // Contacts: an org's assignees on the task, else its owners/admins (C and R assigned nobody).
    const a = await search("adminA", "all");
    expect(new Set(a.members)).toEqual(new Set([U.staffA, U.legacyA, U.assignedB, U.adminC, U.adminR]));
    expect(a.customers).toEqual([customerId]);
    const aCustomer = await search("adminA", "customer");
    expect(aCustomer.members).toEqual([U.staffA]);       // no collaborator, no legacy collaborator reads it
    expect(aCustomer.customers).toEqual([customerId]);
    expect((await search("adminA", "internal")).customers).toEqual([]);
    const b = await search("adminB", "all");
    expect(new Set(b.members)).toEqual(new Set([U.staffB, U.assignedB, U.staffA, U.staffD])); // own + A's assignee + D's
    expect(b.customers).toEqual([]);
    expect((await search("adminB", "upstream")).members).toEqual([U.staffA]);
    expect(new Set((await search("staffD", "all")).members)).toEqual(new Set([U.adminD, U.assignedB])); // never A's people
    expect((await search("legacyA", "all")).customers).toEqual([]);
  });

  it("the description picker (no audience) is the same own-org boundary", async () => {
    const b = await search("adminB");
    expect(b.members).not.toContain(U.adminA);
    expect(b.members).not.toContain(U.staffA);
  });

  it("a revoked collaborator cannot search", async () => {
    const tmp = crypto.randomUUID();
    U.tmpOut = tmp;
    await db.raw`insert into profiles (user_id, email) values (${tmp}, ${`out-${tmp.slice(0, 6)}@example.test`})`;
    expect((await search("tmpOut", "all")).status).toBe(404);
  });

  it("the server validates every mention against the audience", async () => {
    expect((await post("adminA", { targetAudience: "all", body: `<p>${mention(U.staffA)}</p>` })).status).toBe(200);
    expect((await post("adminA", { targetAudience: "all", body: `<p>${mention(customerId, "customer")}</p>` })).status).toBe(200);
    expect((await post("adminA", { targetAudience: "all", body: `<p>${mention(U.adminB)}</p>` })).status).toBe(400);   // other org
    expect((await post("adminA", { targetAudience: "customer", body: `<p>${mention(U.legacyA)}</p>` })).status).toBe(400);
    expect((await post("adminA", { targetAudience: "internal", body: `<p>${mention(customerId, "customer")}</p>` })).status).toBe(400);
    expect((await post("adminB", { targetAudience: "upstream", body: `<p>${mention(U.staffB)}</p>` })).status).toBe(400);
    expect((await post("adminB", { targetAudience: "all", body: `<p>${mention(crypto.randomUUID())}</p>` })).status).toBe(400); // forged
  });

  it("a stored mention does not grant access to a message", async () => {
    // Historical row: an owner customer-channel message that mentions D's member.
    const [m] = await db.raw`insert into task_conversation_messages (task_id, author_user_id, body, target_audience)
      values (${taskId}, ${U.adminA}, ${"<p>secret</p>"}, 'customer') returning id`;
    await db.raw`insert into mentions (org_id, task_id, source_type, source_id, mentioned_type, mentioned_user_id, created_by_user_id)
      values (${orgs.A.orgId}, ${taskId}, 'conversation_message', ${m.id}, 'member', ${U.staffD}, ${U.adminA})`;
    expect((await list("staffD")).ids.has(m.id)).toBe(false);
  });
});

describe("notifications", () => {
  it("only assignees who read the message are notified, with its preview", async () => {
    h.sent.length = 0;
    expect((await post("adminB", { targetAudience: "downstream", body: "<p>for D only</p>" })).status).toBe(200);
    const to = h.sent.filter((n) => n.type === "task_conversation_message").map((n) => n.recipientUserId);
    expect(to).toEqual([U.staffD]);

    h.sent.length = 0;
    expect((await post("adminA", { targetAudience: "customer", body: "<p>customer only</p>" })).status).toBe(200);
    const to2 = h.sent.filter((n) => n.type === "task_conversation_message").map((n) => n.recipientUserId);
    expect(to2).toEqual([U.staffA]);
    expect(JSON.stringify(h.sent)).not.toContain(U.assignedB);
  });

  it("a mention notification goes only to a validated reader", async () => {
    h.sent.length = 0;
    expect((await post("adminB", { targetAudience: "all", body: `<p>${mention(U.staffB)} hi</p>` })).status).toBe(200);
    const mentioned = h.sent.filter((n) => n.type === "mention_conversation_message").map((n) => n.recipientUserId);
    expect(mentioned).toEqual([U.staffB]);
  });
});

describe("attachments and history follow their message", () => {
  const attach = async (messageId: string) =>
    (await db.raw`insert into task_conversation_attachment (message_id, storage_path, file_name, size_bytes, uploaded_by_user_id)
      values (${messageId}, 'p/f.txt', 'secret-plan.txt', 10, ${U.adminA}) returning id`)[0].id as string;
  const download = async (label: string, attachmentId: string, forTask = taskId) => {
    as(label);
    const { GET } = await import("@/app/api/tasks/[taskId]/conversation/attachments/[attachmentId]/route");
    const res = (await GET(req(undefined), { params: Promise.resolve({ taskId: forTask, attachmentId }) })) as Response;
    return { status: res.status, text: await res.text() };
  };

  it("download only by a reader of the parent message; others get a bare not-found", async () => {
    const customerAtt = await attach(M.ownerCustomer);
    expect((await download("staffA", customerAtt)).status).toBe(200);
    const denied = await download("adminB", customerAtt);
    expect(denied.status).toBe(404);
    expect(denied.text).not.toContain("secret-plan");
    const bAtt = await attach(M.bToAssigned);
    expect((await download("staffD", bAtt)).status).toBe(200);
    expect((await download("adminA", bAtt)).status).toBe(404);  // hidden from the project lead
    expect((await download("adminC", bAtt)).status).toBe(404);  // sibling branch
  });

  it("guessed ids and ids from another task are not found", async () => {
    expect((await download("adminA", crypto.randomUUID())).status).toBe(404);
    const other = await board.newTask("Other task");
    const customerAtt = await attach(M.ownerCustomer);
    expect((await download("adminA", customerAtt, other)).status).toBe(404);
  });

  it("attachment metadata is listed only inside readable messages", async () => {
    const att = await attach(M.ownerInternal);
    expect((await list("adminB")).text).toContain(att);
    expect((await list("staffD")).text).not.toContain(att);
  });

  it("edit history only for readers of the message", async () => {
    const history = async (label: string, messageId: string) => {
      as(label);
      const { GET } = await import("@/app/api/tasks/[taskId]/conversation/messages/[messageId]/history/route");
      return ((await GET(req(undefined), { params: Promise.resolve({ taskId, messageId }) })) as Response).status;
    };
    expect(await history("staffA", M.ownerCustomer)).toBe(200);
    expect(await history("adminB", M.ownerCustomer)).toBe(404);
    expect(await history("adminA", M.bToAssigned)).toBe(404);
  });

  it("editing returns only the editor's readable messages", async () => {
    as("adminB");
    const { PATCH } = await import("@/app/api/tasks/[taskId]/conversation/messages/[messageId]/route");
    const res = (await PATCH(req({ body: "<p>edited</p>" }), { params: Promise.resolve({ taskId, messageId: M.bAll }) })) as Response;
    expect(res.status).toBe(200);
    const ids = new Set(((await res.json()).messages as Array<{ id: string }>).map((m) => m.id));
    expect(ids.has(M.bAll)).toBe(true);
    expect(ids.has(M.ownerCustomer)).toBe(false);
    expect(ids.has(M.cAll)).toBe(false);
  });

  it("a manager cannot delete a message they cannot read", async () => {
    as("adminA");
    const { DELETE } = await import("@/app/api/tasks/[taskId]/conversation/messages/[messageId]/route");
    const res = (await DELETE(req(undefined), { params: Promise.resolve({ taskId, messageId: M.bToAssigned }) })) as Response;
    expect(res.status).toBe(404);
    expect((await db.raw`select 1 from task_conversation_messages where id = ${M.bToAssigned}`).length).toBe(1);
  });
});

describe("counts and the owner's File Explorer", () => {
  it("board counts are per viewer", async () => {
    const { countVisibleConversationMessages } = await import("@/lib/conversation/audience");
    const count = async (label: string) => (await countVisibleConversationMessages((await import("@/data/store")).db as never, { userId: U[label], taskIds: [taskId] })).get(taskId) ?? 0;
    const a = await count("adminA");
    const legacy = await count("legacyA");
    const d = await count("staffD");
    expect((await list("adminA")).ids.size).toBe(a);
    expect((await list("legacyA")).ids.size).toBe(legacy);
    expect((await list("staffD")).ids.size).toBe(d);
    expect(a).toBeGreaterThan(legacy);
  });

  it("only messages the owner's staff read are indexed for its explorer", async () => {
    const { ownerStaffVisibleMessageIds } = await import("@/lib/conversation/audience");
    const ids = await ownerStaffVisibleMessageIds((await import("@/data/store")).db as never, taskId);
    for (const key of ["ownerAll", "ownerInternal", "ownerCustomer", "ownerToCollaborators", "bAll", "bToLead", "cAll", "legacyAll"]) {
      expect(ids.has(M[key]), key).toBe(true);
    }
    for (const key of ["bToAssigned", "dAll", "dToLead"]) expect(ids.has(M[key]), key).toBe(false);
  });
});

describe("paging over hidden messages", () => {
  it("pages stay full and complete when hidden messages are interleaved", async () => {
    const t = await board.newTask("Paging task");
    const base = Date.now() - 10_000_000;
    const visibleIds: string[] = [];
    for (let i = 0; i < 300; i++) {
      const hidden = i % 4 !== 0; // 3 of 4 are B→D only, unreadable for A's staff
      const [m] = await db.raw`insert into task_conversation_messages (task_id, author_user_id, body, target_audience, created_at)
        values (${t}, ${hidden ? U.adminB : U.staffA}, ${"<p>p</p>"}, ${hidden ? "downstream" : "all"}, ${new Date(base + i * 1000)}) returning id`;
      if (!hidden) visibleIds.push(m.id);
    }
    await db.raw`insert into task_delegations (task_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
      values (${t}, ${orgs.A.orgId}, ${orgs.B.orgId}, ${U.adminA}, 'active')`;
    as("adminA"); // sees every task of A (staffA is not assigned to this one)
    const { GET } = await import("@/app/api/tasks/[taskId]/conversation/messages/route");
    const seen: string[] = [];
    let before: string | null = null;
    for (let page = 0; page < 20; page++) {
      const url: string = `http://x/api?limit=20${before ? `&before=${encodeURIComponent(before)}` : ""}`;
      const json: { messages: Array<{ id: string }>; hasMoreBefore: boolean; nextBefore: string | null } = await (
        (await GET(req(undefined, url), { params: Promise.resolve({ taskId: t }) })) as Response
      ).json();
      const ids = (json.messages as Array<{ id: string }>).map((m) => m.id);
      if (json.hasMoreBefore) expect(ids.length).toBe(20);
      seen.unshift(...ids);
      if (!json.hasMoreBefore) break;
      before = json.nextBefore;
    }
    expect(seen).toEqual(visibleIds);
  });
});

describe("historical rows and revocation", () => {
  const insertMsg = async (author: string, audience: string | null, createdAt = new Date()) =>
    (await db.raw`insert into task_conversation_messages (task_id, author_user_id, body, target_audience, created_at)
      values (${taskId}, ${U[author]}, ${"<p>old</p>"}, ${audience}, ${createdAt}) returning id`)[0].id as string;

  it("stored values map safely: null is 'all'; a collaborator's internal/customer/unknown stays in its org", async () => {
    const nul = await insertMsg("adminA", null);
    const bInternal = await insertMsg("adminB", "internal");
    const bCustomer = await insertMsg("adminB", "customer");
    const weird = await insertMsg("adminA", "everyone-legacy");
    const viewers: Record<string, Set<string>> = {};
    for (const v of VIEWERS) viewers[v] = (await list(v)).ids; // one at a time: the signed-in user is shared
    expect(viewers.adminB.has(nul) && viewers.adminC.has(nul) && !viewers.staffD.has(nul)).toBe(true);
    for (const v of VIEWERS) {
      const inB = v === "adminB" || v === "assignedB";
      expect(viewers[v].has(bInternal), `${v} internal`).toBe(inB);
      expect(viewers[v].has(bCustomer), `${v} customer`).toBe(inB);
      expect(viewers[v].has(weird), `${v} unknown`).toBe(v === "adminA" || v === "staffA");
    }
  });

  it("a customer's historical message reaches the owner's staff only", async () => {
    const m = await insertMsg("customer", "all");
    expect((await list("staffA")).ids.has(m)).toBe(true);
    expect((await list("legacyA")).ids.has(m)).toBe(false);
    expect((await list("adminB")).ids.has(m)).toBe(false);
  });

  it("an author removed from their organization is shown to no one (fails closed)", async () => {
    await person("leaver", "B", "member");
    const m = await insertMsg("leaver", "all");
    expect((await list("adminB")).ids.has(m)).toBe(true);
    await db.raw`delete from memberships where user_id = ${U.leaver}`;
    expect((await list("adminB")).ids.has(m)).toBe(false);
    expect((await list("adminA")).ids.has(m)).toBe(false);
  });

  it("a message is judged by the author's seat when written (re-delegation from another parent)", async () => {
    // E was delegated by B (revoked), then by C. E's old message belongs to B's branch, the new one to C's.
    const extra = await seedOrgs(db.raw, ["E"]);
    orgs.E = extra.E;
    U.adminE = extra.E.adminUserId;
    const t0 = new Date(Date.now() - 3_600_000);
    const t1 = new Date(Date.now() - 1_800_000);
    await db.raw`insert into task_delegations (task_id, parent_delegation_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status, created_at, revoked_at)
      values (${taskId}, ${E.AB}, ${orgs.B.orgId}, ${orgs.E.orgId}, ${U.adminB}, 'revoked', ${t0}, ${t1})`;
    await edge("C", "E", E.AC);
    const old = await insertMsg("adminE", "all", new Date(t0.getTime() + 60_000));
    const now = await insertMsg("adminE", "all");
    const b = (await list("adminB")).ids;
    const c = (await list("adminC")).ids;
    expect(b.has(old) && !b.has(now)).toBe(true);
    expect(c.has(now) && !c.has(old)).toBe(true);
    expect((await list("adminE")).ids.has(old)).toBe(true);  // own message
  });

  it("a revoked collaborator loses the conversation at once; its earlier messages stay with the owner", async () => {
    const r = await post("adminR", { targetAudience: "all", body: "<p>from R</p>" });
    expect(r.status).toBe(200);
    expect((await list("adminR")).ids.has(M.ownerAll)).toBe(true);
    const c = db.scopedConnection();
    expect((await revokeTaskDelegation(c.db as unknown as LifecycleDb, { taskId, delegationId: E.AR, actorUserId: U.adminA })).ok).toBe(true);
    await c.end();
    expect((await list("adminR")).status).toBe(404);
    expect((await post("adminR", { targetAudience: "all" })).status).toBe(404);
    expect((await list("adminA")).ids.has(r.id!)).toBe(true);
    expect((await list("adminC")).ids.has(r.id!)).toBe(false);
  });
});
