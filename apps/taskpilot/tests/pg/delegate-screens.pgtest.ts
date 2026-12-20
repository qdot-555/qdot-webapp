import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";

// Collaboration Stage 6 — the Time and Escalate tabs of the task panel, on real PostgreSQL.
// Tree A→B→C. Each org's people stay with that org:
// - Escalation recipients are the caller org's own assignees plus the next organization down (never another
//   org's people, names or emails), and a guessed recipient from another org is refused.
// - Worklogs: delegates may not log time (unchanged) and do not receive the owner's (or another
//   org's) time entries, authors or time summary.

const h = vi.hoisted(() => ({
  user: null as null | { id: string; email: string },
  ctx: null as null | Record<string, unknown>,
  emails: [] as Array<Record<string, unknown>>,
}));
vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  getServerUser: async () => h.user,
  getUserContext: async () => h.ctx,
}));
vi.mock("@/lib/notifications/create", () => ({ createNotification: async () => {}, createNotifications: async () => {} }));
vi.mock("@/lib/email", () => ({ sendTaskEscalationEmail: async (m: Record<string, unknown>) => { h.emails.push(m); return { success: true }; } }));

const db = openTestDb();
let orgs: Awaited<ReturnType<typeof seedOrgs>>;
let board: Awaited<ReturnType<typeof seedBoard>>;
const U: Record<string, string> = {};
const EMAIL: Record<string, string> = {};
const W: Record<string, string> = {};
const ROLE: Record<string, [string, string]> = {};
let taskId = "";

function as(label: string) {
  const [org, role] = ROLE[label];
  h.user = { id: U[label], email: EMAIL[label] };
  h.ctx = { id: U[label], email: EMAIL[label], activeWorkspace: { id: W[org], type: "organization", name: org, slug: null, role, orgId: orgs[org].orgId } };
}
const req = (body?: unknown) => ({ json: async () => body, get body() { return body === undefined ? null : new Response(JSON.stringify(body)).body; }, nextUrl: new URL("http://x/api"), url: "http://x/api", headers: new Headers() }) as never;
const params = () => ({ params: Promise.resolve({ taskId }) });

beforeAll(async () => {
  orgs = await seedOrgs(db.raw, ["A", "B", "C"]);
  for (const [s, t] of [["A", "B"], ["B", "C"]]) await approveLink(db.raw, orgs[s].orgId, orgs[t].orgId);
  board = await seedBoard(db.raw, orgs.A.orgId);
  W.A = board.workspaceId;
  for (const k of ["B", "C"]) W[k] = (await db.raw`insert into workspaces (type, name, org_id) values ('organization', ${`Org ${k}`}, ${orgs[k].orgId}) returning id`)[0].id;
  for (const k of ["A", "B", "C"]) {
    U[`admin${k}`] = orgs[k].adminUserId;
    EMAIL[`admin${k}`] = (await db.raw`select email from profiles where user_id = ${orgs[k].adminUserId}`)[0].email;
    ROLE[`admin${k}`] = [k, "admin"];
    await db.raw`update memberships set workspace_id = ${W[k]} where org_id = ${orgs[k].orgId}`;
  }
  for (const [label, org] of [["staffA", "A"], ["staffB", "B"], ["staffB2", "B"], ["staffC", "C"]] as const) {
    const id = crypto.randomUUID();
    EMAIL[label] = `${label}-${id.slice(0, 6)}@example.test`;
    await db.raw`insert into profiles (user_id, email, display_name) values (${id}, ${EMAIL[label]}, ${`Person ${label}`})`;
    await db.raw`insert into memberships (org_id, user_id, role, status, workspace_id) values (${orgs[org].orgId}, ${id}, 'member', 'active', ${W[org]})`;
    U[label] = id;
    ROLE[label] = [org, "member"];
  }
  taskId = await board.newTask("Screens task");
  const AB = (await db.raw`insert into task_delegations (task_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
    values (${taskId}, ${orgs.A.orgId}, ${orgs.B.orgId}, ${U.adminA}, 'active') returning id`)[0].id;
  const BC = (await db.raw`insert into task_delegations (task_id, parent_delegation_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
    values (${taskId}, ${AB}, ${orgs.B.orgId}, ${orgs.C.orgId}, ${U.adminA}, 'active') returning id`)[0].id;
  for (const [user, edge, org] of [["staffA", null, "A"], ["staffB", AB, "B"], ["staffB2", AB, "B"], ["staffC", BC, "C"]] as const) {
    await db.raw`insert into task_assignees (task_id, user_id, delegation_id, source_org_id) values (${taskId}, ${U[user]}, ${edge}, ${orgs[org].orgId})`;
  }
  // Time logged in the owner org and (directly, as legacy data) by a C member.
  for (const author of ["staffA", "staffC"]) {
    await db.raw`insert into task_worklogs (task_id, org_id, author_user_id, started_at, minutes_spent, description)
      values (${taskId}, ${orgs.A.orgId}, ${U[author]}, now(), 95, ${`Private time note by ${author}`})`;
  }
});
afterAll(() => db.end());

describe("escalation recipients: own team's assignees and the next organization down", () => {
  // A → B → C. Recipients: own assignees, plus the contacts (assignees) of the org one level down.
  const CAN: Record<string, string[]> = {
    adminA: ["staffA", "staffB", "staffB2"],
    staffB: ["staffB2", "staffC"],
    staffB2: ["staffB", "staffC"],
    staffC: [],
  };
  for (const [label, can] of Object.entries(CAN)) {
    it(`${label}: ${can.join(", ") || "nobody"}; never upward; other orgs' emails never shown`, async () => {
      as(label);
      const { GET } = await import("@/app/api/tasks/[taskId]/escalate/route");
      const res = (await GET(req(), params())) as Response;
      expect(res.status).toBe(200);
      const text = await res.text();
      const body = JSON.parse(text);
      expect((body.eligibleRecipients as Array<{ userId: string }>).map((r) => r.userId).sort()).toEqual(can.map((k) => U[k]).sort());
      const ownOrg = label === "adminA" ? ["staffA"] : label === "staffC" ? ["staffC"] : ["staffB", "staffB2"];
      for (const other of ["staffA", "staffB", "staffB2", "staffC"].filter((k) => !ownOrg.includes(k))) {
        expect(text, `${label} sees ${other}'s email`).not.toContain(EMAIL[other]);
      }
      if (label !== "adminA") expect(text).not.toContain("Person staffA"); // the root's staff never reach below
    });
  }

  it("a collaborator organization's unassigned admin can escalate too (anyone who can open the task)", async () => {
    const { GET } = await import("@/app/api/tasks/[taskId]/escalate/route");
    as("adminB");
    const b = (await GET(req(), params())) as Response;
    expect(b.status).toBe(200);
    as("adminC");
    expect(((await GET(req(), params())) as Response).status).toBe(200);
  });

  it("escalating upward (guessed id) is refused; the own team and the next org down work", async () => {
    as("staffB");
    const { POST } = await import("@/app/api/tasks/[taskId]/escalate/route");
    h.emails.length = 0;
    expect(((await POST(req({ recipientUserId: U.staffA, urgencyLevel: "urgent" }), params())) as Response).status).toBe(400);
    expect(h.emails).toEqual([]);
    expect(((await POST(req({ recipientUserId: U.staffB2, urgencyLevel: "urgent", message: "Need help" }), params())) as Response).status).toBe(200);
    expect(((await POST(req({ recipientUserId: U.staffC, urgencyLevel: "urgent" }), params())) as Response).status).toBe(200);
    expect(h.emails.map((m) => m.recipientEmail)).toEqual([EMAIL.staffB2, EMAIL.staffC]);
    // The emails name the caller's own organization, not the owner, and link to the projection.
    for (const m of h.emails) {
      expect(m.organizationName).toBe("Org B");
      expect(m.taskPath).toBe(`/collaborations/board/${board.boardId}?task=${taskId}`);
    }
  });
});

describe("delegates do not receive time entries or the owner's time summary", () => {
  for (const label of ["adminB", "staffB", "adminC"]) {
    it(`${label}: no entries, authors or summary from another org`, async () => {
      as(label);
      const { GET } = await import("@/app/api/tasks/[taskId]/worklogs/route");
      const res = (await GET(req(), params())) as Response;
      const text = await res.text();
      expect(res.status).toBe(200);
      const body = JSON.parse(text);
      expect(body.summary).toBeNull();
      expect(text).not.toContain("Private time note by staffA");
      expect(text).not.toContain(U.staffA);
      if (label !== "adminC") expect(text).not.toContain("Private time note by staffC");
    });
  }

  it("the owner still sees its time entries and summary (unchanged)", async () => {
    as("adminA");
    const { GET } = await import("@/app/api/tasks/[taskId]/worklogs/route");
    const body = await ((await GET(req(), params())) as Response).json();
    expect(JSON.stringify(body.worklogs)).toContain("Private time note by staffA");
    expect(body.summary).not.toBeNull();
  });

  it("delegates still cannot log time (unchanged)", async () => {
    as("adminB");
    const { POST } = await import("@/app/api/tasks/[taskId]/worklogs/route");
    const res = (await POST(req({ minutesSpent: 30, startedAt: new Date().toISOString(), description: "x" }), params())) as Response;
    expect([400, 403]).toContain(res.status);
    expect((await db.raw`select count(*)::int n from task_worklogs where task_id = ${taskId} and author_user_id = ${U.adminB}`)[0].n).toBe(0);
  });
});
