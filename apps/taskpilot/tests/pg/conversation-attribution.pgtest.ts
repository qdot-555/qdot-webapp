import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";

// Recorded conversation authorship (migration 0075) on real PostgreSQL, through the real routes.
// Runs only once 0075 has been applied to the race database; otherwise the whole file is
// skipped (the app treats every message as legacy until then).
//
// Tree: A (owner) → B → D, A → C. The author's seat is recorded when the message is written, so
// removing the author, changing their role or replacing their delegation edge does not change
// who reads it; the viewer's seat still comes only from the live tree.

const h = vi.hoisted(() => ({ user: null as null | { id: string; email: string }, sent: [] as Array<Record<string, any>> }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<Record<string, unknown>>()), getServerUser: async () => h.user }));
vi.mock("@/lib/notifications/create", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  createNotification: async (n: Record<string, any>) => { h.sent.push(n); },
  createNotifications: async (ns: Array<Record<string, any>>) => { h.sent.push(...ns); },
}));
vi.mock("@/lib/files/index-writer", () => ({ indexAttachmentsAfterCommit: async () => {}, deleteExplorerEntriesForAttachment: async () => {} }));
vi.mock("@/lib/storage/resolver", () => ({
  resolveReadAdapter: async () => ({
    createDownload: async () => ({ kind: "stream", body: "x", contentType: "text/plain", fileName: "f.txt", contentLength: 1 }),
    remove: async () => {},
  }),
}));

const db = openTestDb();
const [{ n: attributionColumns }] = await db.raw`
  select count(*)::int as n from information_schema.columns
  where table_name = 'task_conversation_messages' and column_name in ('author_org_id', 'author_seat', 'author_delegation_id')`;
const migrated = attributionColumns === 3;

let orgs: Awaited<ReturnType<typeof seedOrgs>>;
let board: Awaited<ReturnType<typeof seedBoard>>;
const U: Record<string, string> = {};
const E: Record<string, string> = {};
let taskId = "";

const req = (body?: unknown, url = "http://x/api?limit=100") => ({ json: async () => body, get body() { return body === undefined ? null : new Response(JSON.stringify(body)).body; }, nextUrl: new URL(url), url, headers: new Headers() }) as never;
const as = (label: string) => { h.user = { id: U[label], email: `${label}@example.test` }; };
async function post(label: string, targetAudience: string, extra: Record<string, unknown> = {}) {
  as(label);
  const { POST } = await import("@/app/api/tasks/[taskId]/conversation/messages/route");
  const res = (await POST(req({ body: "<p>m</p>", targetAudience, ...extra }), { params: Promise.resolve({ taskId }) })) as Response;
  return { status: res.status, id: (await res.json()).message?.id as string | undefined };
}
async function readers(messageId: string) {
  const out: string[] = [];
  for (const label of ["adminA", "staffA", "adminB", "staffB", "adminD", "adminC"]) {
    as(label);
    const { GET } = await import("@/app/api/tasks/[taskId]/conversation/messages/route");
    const res = (await GET(req(undefined), { params: Promise.resolve({ taskId }) })) as Response;
    if (res.status !== 200) continue;
    if (((await res.json()).messages as Array<{ id: string }>).some((m) => m.id === messageId)) out.push(label);
  }
  return out;
}
const attributionOf = async (id: string) =>
  (await db.raw`select author_org_id, author_seat, author_delegation_id from task_conversation_messages where id = ${id}`)[0];

describe.skipIf(!migrated)("recorded authorship (requires migration 0075 on the race database)", () => {
  beforeAll(async () => {
    orgs = await seedOrgs(db.raw, ["A", "B", "C", "D"]);
    for (const [s, t] of [["A", "B"], ["B", "D"], ["A", "C"], ["C", "B"]]) await approveLink(db.raw, orgs[s].orgId, orgs[t].orgId);
    board = await seedBoard(db.raw, orgs.A.orgId);
    taskId = await board.newTask("Attribution task");
    for (const k of ["A", "B", "C", "D"]) U[`admin${k}`] = orgs[k].adminUserId;
    for (const [label, org, role] of [["staffA", "A", "member"], ["staffB", "B", "member"], ["leaver", "B", "member"], ["promoted", "A", "collaborator"]] as const) {
      const id = crypto.randomUUID();
      await db.raw`insert into profiles (user_id, email) values (${id}, ${`${label}-${id.slice(0, 6)}@example.test`})`;
      await db.raw`insert into memberships (org_id, user_id, role, status) values (${orgs[org].orgId}, ${id}, ${role}, 'active')`;
      await db.raw`insert into task_assignees (task_id, user_id, source_org_id) values (${taskId}, ${id}, ${orgs[org].orgId})`;
      U[label] = id;
    }
    const ins = async (by: string, to: string, parent: string | null) =>
      (await db.raw`insert into task_delegations (task_id, parent_delegation_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
        values (${taskId}, ${parent}, ${orgs[by].orgId}, ${orgs[to].orgId}, ${U.adminA}, 'active') returning id`)[0].id as string;
    E.AB = await ins("A", "B", null);
    E.BD = await ins("B", "D", E.AB);
    E.AC = await ins("A", "C", null);
  });

  it("each new message records the server-resolved seat", async () => {
    const a = await post("staffA", "all");
    const b = await post("staffB", "upstream");
    expect(await attributionOf(a.id!)).toEqual({ author_org_id: orgs.A.orgId, author_seat: "owner", author_delegation_id: null });
    expect(await attributionOf(b.id!)).toEqual({ author_org_id: orgs.B.orgId, author_seat: "delegate", author_delegation_id: E.AB });
  });

  it("client-supplied attribution is refused", async () => {
    expect((await post("staffB", "all", { authorOrgId: orgs.A.orgId, authorSeat: "owner" })).status).toBe(400);
  });

  it("attribution is write-once in the database", async () => {
    const m = await post("staffA", "all");
    await expect(db.raw`update task_conversation_messages set author_seat = 'customer' where id = ${m.id!}`).rejects.toThrow(/write-once/);
    await expect(db.raw`update task_conversation_messages set author_org_id = null, author_seat = null where id = ${m.id!}`).rejects.toThrow();
    await db.raw`update task_conversation_messages set body = '<p>edited</p>' where id = ${m.id!}`; // other columns stay editable
  });

  it("a removed member's messages keep exactly their audience", async () => {
    const all = await post("leaver", "all");
    const up = await post("leaver", "upstream");
    const down = await post("leaver", "downstream");
    await db.raw`delete from memberships where user_id = ${U.leaver}`;
    expect(await readers(all.id!)).toEqual(["adminA", "staffA", "adminB", "staffB", "adminD"]);
    expect(await readers(up.id!)).toEqual(["adminA", "staffA"]);
    expect(await readers(down.id!)).toEqual(["adminD"]);
  });

  it("a role change does not reinterpret old messages", async () => {
    const m = await post("promoted", "all"); // written as a legacy collaborator: owner staff only
    await db.raw`update memberships set role = 'member' where user_id = ${U.promoted}`;
    expect(await readers(m.id!)).toEqual(["adminA", "staffA"]);
  });

  it("edits, history and attachments of a removed member's message follow the recorded seat", async () => {
    const m = await post("staffB", "upstream");
    await db.raw`insert into task_conversation_attachment (message_id, storage_path, file_name, size_bytes, uploaded_by_user_id)
      values (${m.id!}, 'p', 'f.txt', 1, ${U.staffB})`;
    const [att] = await db.raw`select id from task_conversation_attachment where message_id = ${m.id!}`;
    const download = async (label: string) => {
      as(label);
      const { GET } = await import("@/app/api/tasks/[taskId]/conversation/attachments/[attachmentId]/route");
      return ((await GET(req(undefined), { params: Promise.resolve({ taskId, attachmentId: att.id }) })) as Response).status;
    };
    const history = async (label: string) => {
      as(label);
      const { GET } = await import("@/app/api/tasks/[taskId]/conversation/messages/[messageId]/history/route");
      return ((await GET(req(undefined), { params: Promise.resolve({ taskId, messageId: m.id! }) })) as Response).status;
    };
    await db.raw`delete from memberships where user_id = ${U.staffB}`;
    expect(await download("adminA")).toBe(200);
    expect(await download("adminD")).toBe(404);
    expect(await download("adminC")).toBe(404);
    expect(await history("adminA")).toBe(200);
    expect(await history("adminC")).toBe(404);
    const { ownerStaffVisibleMessageIds } = await import("@/lib/conversation/audience");
    expect((await ownerStaffVisibleMessageIds((await import("@/data/store")).db as never, taskId)).has(m.id!)).toBe(true);
  });

  it("revoked and re-created edge: the old message stays with its parent; access still needs a live seat", async () => {
    const old = await post("adminB", "upstream");
    const { revokeTaskDelegation, createTaskDelegation, acceptTaskDelegation } = await import("@/lib/tasks/delegation-service");
    const { db: appDb } = await import("@/data/store");
    expect((await revokeTaskDelegation(appDb as never, { taskId, delegationId: E.AB, actorUserId: U.adminA })).ok).toBe(true);
    as("adminB");
    const { GET } = await import("@/app/api/tasks/[taskId]/conversation/messages/route");
    expect(((await GET(req(undefined), { params: Promise.resolve({ taskId }) })) as Response).status).toBe(404); // revoked: no access
    const again = await createTaskDelegation(appDb as never, { taskId, actorUserId: U.adminC, targetOrgId: orgs.B.orgId, parentDelegationId: E.AC });
    expect(again.ok).toBe(true);
    expect((await acceptTaskDelegation(appDb as never, { taskId, delegationId: again.ok ? again.data.id : "", actorUserId: U.adminB })).ok).toBe(true);
    const fresh = await post("adminB", "upstream");
    expect((await readers(old.id!)).filter((r) => r !== "adminB")).toEqual(["adminA", "staffA"]);
    expect((await readers(fresh.id!)).filter((r) => r !== "adminB")).toEqual(["adminC"]);
  });

  it("legacy (unattributed) messages are unchanged: a removed author stays hidden", async () => {
    const id = crypto.randomUUID();
    await db.raw`insert into profiles (user_id, email) values (${id}, ${`gone-${id.slice(0, 6)}@example.test`})`;
    const [m] = await db.raw`insert into task_conversation_messages (task_id, author_user_id, body, target_audience) values (${taskId}, ${id}, '<p>old</p>', 'all') returning id`;
    expect(await readers(m.id)).toEqual([]);
  });
});

afterAll(() => db.end());
