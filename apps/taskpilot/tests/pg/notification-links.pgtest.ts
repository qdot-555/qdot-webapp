import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";

// Follow-up 3 — direct links for every recipient, on real PostgreSQL. A task notification's
// stored link is the real board for members of the task's workspace (or org) and the
// collaborator projection for everyone else; the incoming-delegation request points to the
// dashboard (where pending requests are accepted), and acceptance notices are not hard-wired to
// the owner's board.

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
vi.mock("@/lib/email", () => ({ sendInvitationEmail: async () => ({ success: true }), sendTaskEscalationEmail: async () => ({ success: true }) }));

const db = openTestDb();
let orgs: Awaited<ReturnType<typeof seedOrgs>>;
let board: Awaited<ReturnType<typeof seedBoard>>;
const U: Record<string, string> = {};
let taskId = "";

const as = (label: string) => { h.user = { id: U[label], email: `${label}@example.test` }; };
const req = (body?: unknown) => ({ json: async () => body, get body() { return body === undefined ? null : new Response(JSON.stringify(body)).body; }, nextUrl: new URL("http://x/api"), url: "http://x/api", headers: new Headers() }) as never;

beforeAll(async () => {
  orgs = await seedOrgs(db.raw, ["A", "B", "Y"]);
  await approveLink(db.raw, orgs.A.orgId, orgs.B.orgId);
  board = await seedBoard(db.raw, orgs.A.orgId);
  for (const k of ["A", "B", "Y"]) U[`admin${k}`] = orgs[k].adminUserId;
  await db.raw`update memberships set workspace_id = ${board.workspaceId} where org_id = ${orgs.A.orgId}`;
  const member = async (label: string, org: string, role: string, workspaceId: string | null) => {
    const id = crypto.randomUUID();
    await db.raw`insert into profiles (user_id, email) values (${id}, ${`${label}-${id.slice(0, 6)}@example.test`})`;
    await db.raw`insert into memberships (org_id, user_id, role, status, workspace_id) values (${orgs[org].orgId}, ${id}, ${role}, 'active', ${workspaceId})`;
    U[label] = id;
  };
  await member("staffA", "A", "member", board.workspaceId);
  await member("orgOnlyA", "A", "viewer", null);            // org membership without a workspace id
  await member("legacyA", "A", "collaborator", board.workspaceId); // legacy collaborator in the owner workspace
  await member("staffB", "B", "member", null);
  taskId = await board.newTask("Links task");
});
afterAll(() => db.end());

describe("stored links are chosen per recipient", () => {
  it("members of the task's workspace or org get the board; everyone else the projection", async () => {
    const { prepareNotificationHrefs } = await import("@/lib/notifications/create");
    const rows = ["adminA", "staffA", "orgOnlyA", "legacyA", "adminB", "staffB", "adminY"].map((label) => ({
      recipientUserId: U[label],
      type: "task_conversation_message",
      title: "x",
      entityType: "task",
      entityId: taskId,
      recipientKind: "member" as const,
      meta: { taskId, boardId: board.boardId, tab: "conversation" },
    }));
    const prepared = await prepareNotificationHrefs(rows);
    const hrefs = Object.fromEntries(prepared.map((r, i) => [["adminA", "staffA", "orgOnlyA", "legacyA", "adminB", "staffB", "adminY"][i], r.meta!.href]));
    const boardLink = `/board/${board.boardId}?task=${taskId}&tab=conversation`;
    const projection = `/collaborations/board/${board.boardId}?task=${taskId}&tab=conversation`;
    expect(hrefs).toEqual({
      adminA: boardLink, staffA: boardLink, orgOnlyA: boardLink, legacyA: boardLink,
      adminB: projection, staffB: projection, adminY: projection,
    });
  });

  it("a link the sender stored is kept, and non-task notifications are unchanged", async () => {
    const { prepareNotificationHrefs } = await import("@/lib/notifications/create");
    const [kept, invite] = await prepareNotificationHrefs([
      { recipientUserId: U.adminB, type: "task_delegation", title: "x", meta: { taskId, boardId: board.boardId, href: "/dashboard" } },
      { recipientUserId: U.adminB, type: "invitation", title: "x", meta: { token: "tok" } },
    ]);
    expect(kept.meta!.href).toBe("/dashboard");
    expect(invite.meta!.href).toBe("/invite/tok");
  });
});

describe("delegation notifications", () => {
  it("the incoming request points to the dashboard (pending requests are answered there); acceptance is not hard-wired", async () => {
    h.sent.length = 0;
    as("adminA");
    const { POST } = await import("@/app/api/tasks/[taskId]/delegations/route");
    const res = (await POST(req({ targetOrgId: orgs.B.orgId }), { params: Promise.resolve({ taskId }) })) as Response;
    expect(res.status).toBe(201);
    const delegationId = (await res.json()).delegation.id;
    const request = h.sent.find((n) => n.type === "task_delegation")!;
    expect(request.meta.href).toBe("/dashboard");

    h.sent.length = 0;
    as("adminB");
    const { POST: accept } = await import("@/app/api/tasks/[taskId]/delegations/[delegationId]/accept/route");
    expect(((await accept(req({}), { params: Promise.resolve({ taskId, delegationId }) })) as Response).status).toBe(200);
    const accepted = h.sent.find((n) => n.type === "task_delegation_accepted")!;
    expect(accepted.meta.href).toBeUndefined();          // resolved per recipient at creation
    expect(accepted.meta.boardId).toBe(board.boardId);
    const { prepareNotificationHrefs } = await import("@/lib/notifications/create");
    expect((await prepareNotificationHrefs([accepted as never]))[0].meta!.href).toBe(`/board/${board.boardId}?task=${taskId}`);
  });
});
