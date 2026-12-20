import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { resolveViewerSeat } from "@/lib/conversation/audience";
import type { LifecycleDb } from "@/lib/tasks/delegation-service";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";

// Collaboration subtasks through the real routes (Phase 2): the Collaborate API, the delegation
// routes for collaborations (reasons required), the partner's columns, board lists, deletion,
// and conversation privacy between the two organizations of each collaboration.

const h = vi.hoisted(() => ({
  user: null as null | { id: string; email: string },
  ctx: null as null | Record<string, unknown>,
  notified: [] as Array<{ type: string; recipientUserId: string }>,
  removed: [] as string[],
}));
vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  getServerUser: async () => h.user,
  getUserContext: async () => h.ctx,
}));
vi.mock("@/lib/notifications/create", () => ({
  createNotification: async () => {},
  createNotifications: async (rows: Array<{ type: string; recipientUserId: string }>) => {
    h.notified.push(...rows);
  },
}));
// Storage is outside this test: record which stored objects would be removed.
vi.mock("@/lib/storage/resolver", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  resolveReadAdapter: async () => ({ remove: async (ref: { storagePath?: string }) => void h.removed.push(ref.storagePath ?? "") }),
}));
vi.mock("@/lib/files/index-writer", () => ({
  deleteExplorerEntriesForTask: async () => {}, deleteExplorerEntriesForBoard: async () => {}, deleteExplorerEntriesForAttachment: async () => {},
  indexAttachmentsAfterCommit: async () => {}, syncExplorerForTaskCustomers: async () => {},
}));

const db = openTestDb();
let orgs: Awaited<ReturnType<typeof seedOrgs>>;
let ownerBoard: Awaited<ReturnType<typeof seedBoard>>;
const W: Record<string, string> = {};
let ownerMember: string;

function as(orgKey: string, userId = orgs[orgKey].adminUserId, role = "admin") {
  h.user = { id: userId, email: `${userId}@example.test` };
  h.ctx = {
    id: userId,
    email: `${userId}@example.test`,
    activeWorkspace: { id: W[orgKey], type: "organization", name: `Org ${orgKey}`, slug: null, role, orgId: orgs[orgKey].orgId },
  };
}
const req = (body?: unknown) => ({ json: async () => body, get body() { return body === undefined ? null : new Response(JSON.stringify(body)).body; }, nextUrl: new URL("http://x/api"), url: "http://x/api", headers: new Headers() }) as never;
const ok = async (res: Response) => ({ status: res.status, body: await res.json() });

async function collaborate(parentTaskId: string, by: string, to: string, extra: Record<string, unknown> = {}) {
  as(by);
  const { POST } = await import("@/app/api/tasks/[taskId]/collaborations/route");
  return ok(await POST(req({ targetOrgId: orgs[to].orgId, ...extra }), { params: Promise.resolve({ taskId: parentTaskId }) }));
}
async function delegationAction(subtaskId: string, delegationId: string, action: "accept" | "decline" | "revoke", body?: unknown) {
  const { POST } = await import(`@/app/api/tasks/[taskId]/delegations/[delegationId]/${action}/route`);
  return ok(await POST(req(body), { params: Promise.resolve({ taskId: subtaskId, delegationId }) }));
}

beforeAll(async () => {
  orgs = await seedOrgs(db.raw, ["Owner", "C1", "C2", "D1", "Stranger"]);
  for (const [a, b] of [["Owner", "C1"], ["Owner", "C2"], ["C1", "D1"]]) await approveLink(db.raw, orgs[a].orgId, orgs[b].orgId);
  ownerBoard = await seedBoard(db.raw, orgs.Owner.orgId);
  W.Owner = ownerBoard.workspaceId;
  for (const n of ["C1", "C2", "D1", "Stranger"]) {
    const [ws] = await db.raw`insert into workspaces (type, name, org_id) values ('organization', ${n}, ${orgs[n].orgId}) returning id`;
    W[n] = ws.id;
  }
  for (const n of Object.keys(orgs)) {
    await db.raw`update memberships set workspace_id = ${W[n]} where org_id = ${orgs[n].orgId}`;
  }
  ownerMember = crypto.randomUUID();
  await db.raw`insert into profiles (user_id, email) values (${ownerMember}, ${"member-" + ownerMember.slice(0, 6) + "@example.test"})`;
  await db.raw`insert into memberships (org_id, user_id, role, status, workspace_id) values (${orgs.Owner.orgId}, ${ownerMember}, 'member', 'active', ${W.Owner})`;
  await db.raw`update columns set column_kind = 'backlog', name = 'To Do' where id = ${ownerBoard.columnId}`;
  await db.raw`insert into columns (board_id, name, column_kind, position) values (${ownerBoard.boardId}, 'Done', 'done', 1)`;
});
afterAll(() => db.end());

/**
 * A new collaborator organization, partnered with Owner: its own partnership board (migration
 * 0080 keeps one board per owner → partner direction, shared by every test using that pair).
 */
let freshSeq = 0;
async function freshPartner(): Promise<string> {
  const key = `P${++freshSeq}`;
  const made = await seedOrgs(db.raw, [key]);
  orgs[key] = made[key];
  await approveLink(db.raw, orgs.Owner.orgId, orgs[key].orgId);
  const [ws] = await db.raw`insert into workspaces (type, name, org_id) values ('organization', ${key}, ${orgs[key].orgId}) returning id`;
  W[key] = ws.id;
  await db.raw`update memberships set workspace_id = ${ws.id} where org_id = ${orgs[key].orgId}`;
  return key;
}

describe("collaboration routes on real PostgreSQL", () => {
  it("GET offers the dialog to owners and admins only, with circle partners and the task's columns", async () => {
    const taskId = await ownerBoard.newTask("Road project");
    as("Owner");
    const { GET } = await import("@/app/api/tasks/[taskId]/collaborations/route");
    const r = await ok(await GET(req(), { params: Promise.resolve({ taskId }) }));
    expect(r.body).toMatchObject({ ok: true, canCollaborate: true, collaborations: [] });
    expect(r.body.candidateOrgs.map((o: { name: string }) => o.name).sort()).toEqual(["Org C1", "Org C2"]);
    expect(r.body.defaultColumns).toEqual([
      { name: "To Do", columnKind: "backlog" },
      { name: "Done", columnKind: "done" },
    ]);
    expect(r.body.infoText).toMatch(/linked task/);

    as("Owner", ownerMember, "member");
    const m = await ok(await GET(req(), { params: Promise.resolve({ taskId }) }));
    expect(m.body.canCollaborate).toBe(false);
    const { POST } = await import("@/app/api/tasks/[taskId]/collaborations/route");
    const denied = await ok(await POST(req({ targetOrgId: orgs.C1.orgId }), { params: Promise.resolve({ taskId }) }));
    expect(denied.status).toBe(403);
  });

  it("POST creates the collaboration, notifies the partner, and lists it as a chip", async () => {
    const taskId = await ownerBoard.newTask("Road project");
    h.notified.length = 0;
    const r = await collaborate(taskId, "Owner", "C1", { columns: [{ name: "To Do", columnKind: "backlog" }, { name: "Billing", columnKind: "active" }] });
    expect(r.status).toBe(201);
    expect(h.notified.map((n) => n.recipientUserId)).toEqual([orgs.C1.adminUserId]);

    as("Owner");
    const { GET } = await import("@/app/api/tasks/[taskId]/collaborations/route");
    const list = await ok(await GET(req(), { params: Promise.resolve({ taskId }) }));
    expect(list.body.collaborations).toMatchObject([{ partnerOrgName: "Org C1", status: "pending", subtaskId: r.body.subtaskId }]);
    expect(list.body.candidateOrgs.map((o: { name: string }) => o.name)).toEqual(["Org C2"]);

    // On hold: nobody is told until it is started.
    h.notified.length = 0;
    const held = await collaborate(taskId, "Owner", "C2", { onHold: true, waitingNote: "Waiting on materials" });
    expect(held.body.delegation.status).toBe("on_hold");
    expect(h.notified).toHaveLength(0);
    const { POST: act } = await import("@/app/api/tasks/[taskId]/collaborations/[delegationId]/route");
    const started = await ok(await act(req({ action: "start" }), { params: Promise.resolve({ taskId, delegationId: held.body.delegation.id }) }));
    expect(started.body.delegation.status).toBe("pending");
    expect(h.notified.map((n) => n.recipientUserId)).toEqual([orgs.C2.adminUserId]);
  });

  it("before accepting, the invited organization sees the invitation but cannot open the task or its board", async () => {
    const P = await freshPartner();
    const { findPendingCollaborationInvitation } = await import("@/lib/tasks/collaboration-invitation");
    const { loadTaskDetailView } = await import("@/app/tasks/[taskId]/load-task-detail");
    const orm = db.connection();
    const taskId = await ownerBoard.newTask("Bridge repair");
    const r = await collaborate(taskId, "Owner", P, { waitingNote: "Drawings on Monday" });
    const subtaskId: string = r.body.subtaskId;
    const [{ board_id: boardId }] = await db.raw`select board_id from tasks where id = ${subtaskId}`;

    as(P);
    expect((await loadTaskDetailView(h.ctx as never, subtaskId)).kind).toBe("denied");
    const byTask = await findPendingCollaborationInvitation(orm, { userId: orgs[P].adminUserId, orgId: orgs[P].orgId, taskId: subtaskId });
    expect(byTask).toMatchObject({ taskId: subtaskId, boardId, taskTitle: "Bridge repair", fromOrgName: "Org Owner", waitingNote: "Drawings on Monday", canRespond: true });
    const byBoard = await findPendingCollaborationInvitation(orm, { userId: orgs[P].adminUserId, orgId: orgs[P].orgId, boardId });
    expect(byBoard?.delegationId).toBe(byTask?.delegationId);
    // Not for another organization, and not once it is accepted.
    expect(await findPendingCollaborationInvitation(orm, { userId: orgs.C2.adminUserId, orgId: orgs.C2.orgId, taskId: subtaskId })).toBeNull();
    expect(await findPendingCollaborationInvitation(orm, { userId: orgs.C2.adminUserId, orgId: orgs[P].orgId, taskId: subtaskId })).toBeNull();
    expect((await delegationAction(subtaskId, byTask!.delegationId, "accept")).status).toBe(200);
    expect(await findPendingCollaborationInvitation(orm, { userId: orgs[P].adminUserId, orgId: orgs[P].orgId, taskId: subtaskId })).toBeNull();
    expect((await loadTaskDetailView(h.ctx as never, subtaskId)).kind).toBe("ok");

    // An on-hold collaboration is not shown to the partner at all.
    const held = await collaborate(taskId, "Owner", "C2", { onHold: true });
    expect(await findPendingCollaborationInvitation(orm, { userId: orgs.C2.adminUserId, orgId: orgs.C2.orgId, taskId: held.body.subtaskId })).toBeNull();
  });

  it("the incoming queue marks collaborations and shows the waiting note", async () => {
    const taskId = await ownerBoard.newTask("Road project");
    const r = await collaborate(taskId, "Owner", "C2", { waitingNote: "After the cement arrives" });
    as("C2");
    const { GET } = await import("@/app/api/organizations/[orgId]/delegations/incoming/route");
    const q = await ok(await GET(req(), { params: Promise.resolve({ orgId: orgs.C2.orgId }) }));
    const item = q.body.delegations.find((d: { id: string }) => d.id === r.body.delegation.id);
    expect(item).toMatchObject({ isCollaboration: true, waitingNote: "After the cement arrives", taskId: r.body.subtaskId });
  });

  it("declining a collaboration needs a reason; the inviter is told why", async () => {
    const taskId = await ownerBoard.newTask("Road project");
    const r = await collaborate(taskId, "Owner", "C1");
    as("C1");
    const bare = await delegationAction(r.body.subtaskId, r.body.delegation.id, "decline");
    expect(bare).toMatchObject({ status: 400, body: { code: "REASON_REQUIRED" } });
    h.notified.length = 0;
    const declined = await delegationAction(r.body.subtaskId, r.body.delegation.id, "decline", { reason: "Fully booked this month" });
    expect(declined.status).toBe(200);
    expect(h.notified).toMatchObject([{ type: "collaboration_declined", recipientUserId: orgs.Owner.adminUserId }]);
  });

  it("the partner works on the subtask: it is a collaboration task, not delegable, not deletable", async () => {
    const taskId = await ownerBoard.newTask("Road project");
    const r = await collaborate(taskId, "Owner", "C1");
    as("C1");
    expect((await delegationAction(r.body.subtaskId, r.body.delegation.id, "accept")).status).toBe(200);

    const { GET } = await import("@/app/api/tasks/[taskId]/delegations/route");
    const d = await ok(await GET(req(), { params: Promise.resolve({ taskId: r.body.subtaskId }) }));
    expect(d.body).toMatchObject({ isCollaborationTask: true, canDelegate: false, relationship: "DIRECT_DELEGATE" });

    // C1 collaborates further from its collaboration task.
    const { GET: collabGet } = await import("@/app/api/tasks/[taskId]/collaborations/route");
    const c = await ok(await collabGet(req(), { params: Promise.resolve({ taskId: r.body.subtaskId }) }));
    expect(c.body.canCollaborate).toBe(true);
    expect(c.body.candidateOrgs.map((o: { name: string }) => o.name)).toEqual(["Org D1"]);

    as("Owner");
    const { DELETE } = await import("@/app/api/tasks/[taskId]/route");
    const del = await ok(await DELETE(req(), { params: Promise.resolve({ taskId: r.body.subtaskId }) }));
    expect(del.status).toBe(409);
    const delParent = await ok(await DELETE(req(), { params: Promise.resolve({ taskId }) }));
    expect(delParent.status).toBe(409);
  });

  it("either side stops with a reason; the other side is told", async () => {
    const taskId = await ownerBoard.newTask("Road project");
    const r = await collaborate(taskId, "Owner", "C1");
    as("C1");
    await delegationAction(r.body.subtaskId, r.body.delegation.id, "accept");
    expect((await delegationAction(r.body.subtaskId, r.body.delegation.id, "revoke")).body.code).toBe("REASON_REQUIRED");
    h.notified.length = 0;
    const stopped = await delegationAction(r.body.subtaskId, r.body.delegation.id, "revoke", { reason: "Site closed" });
    expect(stopped.body.delegation).toMatchObject({ status: "revoked", endedReason: "Site closed" });
    expect(h.notified).toMatchObject([{ type: "collaboration_stopped", recipientUserId: orgs.Owner.adminUserId }]);
  });

  it("a stopped collaboration stays the partner's read-only record; a declined or withdrawn one leaves none", async () => {
    const P = await freshPartner();
    const { getTaskRelationshipContext, editableTaskFields } = await import("@/lib/tasks/task-access");
    const { loadTaskDetailView } = await import("@/app/tasks/[taskId]/load-task-detail");
    const { loadDelegatedBoardProjection } = await import("@/lib/tasks/delegated-board");
    const { loadPartnerCollaboration } = await import("@/lib/tasks/collaboration-partners");
    const orm = db.connection();
    const taskId = await ownerBoard.newTask("Road project");
    const r = await collaborate(taskId, "Owner", P);
    const sub: string = r.body.subtaskId;
    const p = { params: Promise.resolve({ taskId: sub }) };
    as(P);
    expect((await delegationAction(sub, r.body.delegation.id, "accept")).status).toBe(200);
    const { POST: postMessage, GET: getMessages } = await import("@/app/api/tasks/[taskId]/conversation/messages/route");
    expect((await postMessage(req({ body: "<p>Quote attached</p>", targetAudience: "all", attachments: [] }), p)).status).toBeLessThan(300);
    const logs = await import("@/app/api/tasks/[taskId]/worklogs/route");
    expect((await logs.POST(req({ startedAt: new Date().toISOString(), minutesSpent: 45, description: null }), p)).status).toBe(200);

    as("Owner");
    expect((await delegationAction(sub, r.body.delegation.id, "revoke", { reason: "Budget cut" })).status).toBe(200);

    // The partner can still open and read it: the brief, the conversation, its own time.
    as(P);
    const ctx = await getTaskRelationshipContext(orm, sub, orgs[P].adminUserId);
    expect(ctx).toMatchObject({ canViewTask: true, canModifyTask: false, canComment: false, endedCollaborationRecord: true });
    expect(editableTaskFields(ctx).size).toBe(0);
    const view = await loadTaskDetailView(h.ctx as never, sub);
    expect(view.kind).toBe("ok");
    if (view.kind === "ok") {
      expect(view.props.collaborationRecord).toMatchObject({ reason: "Budget cut", endedByOrgName: "Org Owner" });
      expect(view.props.editableFields).toEqual([]);
    }
    const read = await ok(await getMessages(req(), p));
    expect(JSON.stringify(read.body)).toContain("Quote attached");
    const mine = await ok(await logs.GET(req(), p));
    expect(mine.body.worklogs.map((w: { minutesSpent: number }) => w.minutesSpent)).toEqual([45]);
    // Found where it was: its board and the inviting organization's screen, marked stopped.
    const board = await loadDelegatedBoardProjection(orm, { userId: orgs[P].adminUserId, callerOrgId: orgs[P].orgId, boardId: r.body.boardId });
    expect(board?.tasks.map((t) => t.id)).toEqual([sub]);
    const screen = await loadPartnerCollaboration(orm, { userId: orgs[P].adminUserId, callerOrgId: orgs[P].orgId, partnerOrgId: orgs.Owner.orgId });
    expect(screen?.tasks.find((t) => t.id === sub)?.ended).toBe(true);

    // …but nothing changes on it any more.
    const { PATCH } = await import("@/app/api/tasks/[taskId]/route");
    expect((await PATCH(req({ priority: "low" }), p)).status).toBeGreaterThanOrEqual(400);
    expect((await postMessage(req({ body: "<p>Late reply</p>", targetAudience: "all", attachments: [] }), p)).status).toBeGreaterThanOrEqual(400);
    expect((await logs.POST(req({ startedAt: new Date().toISOString(), minutesSpent: 10, description: null }), p)).status).toBe(403);
    const { POST: escalate } = await import("@/app/api/tasks/[taskId]/escalate/route");
    expect((await escalate(req({ urgencyLevel: "urgent", message: "Please" }), p)).status).toBe(409);

    // Declined, or withdrawn before it was accepted: the partner never had it, and keeps nothing.
    const declined = await collaborate(await ownerBoard.newTask("Bridge"), "Owner", "C2");
    as("C2");
    expect((await delegationAction(declined.body.subtaskId, declined.body.delegation.id, "decline", { reason: "No capacity" })).status).toBe(200);
    expect((await loadTaskDetailView(h.ctx as never, declined.body.subtaskId)).kind).toBe("denied");
    const withdrawn = await collaborate(await ownerBoard.newTask("Tunnel"), "Owner", "C2");
    as("Owner");
    expect((await delegationAction(withdrawn.body.subtaskId, withdrawn.body.delegation.id, "revoke", { reason: "Wrong partner" })).status).toBe(200);
    as("C2");
    expect((await loadTaskDetailView(h.ctx as never, withdrawn.body.subtaskId)).kind).toBe("denied");
  });

  it("stopped upstream: the collaborator still decides about the collaborations it started further down", async () => {
    const taskId = await ownerBoard.newTask("Road project");
    const top = await collaborate(taskId, "Owner", "C1");
    as("C1");
    expect((await delegationAction(top.body.subtaskId, top.body.delegation.id, "accept")).status).toBe(200);
    const down = await collaborate(top.body.subtaskId, "C1", "D1");
    as("D1");
    expect((await delegationAction(down.body.subtaskId, down.body.delegation.id, "accept")).status).toBe(200);

    as("Owner");
    expect((await delegationAction(top.body.subtaskId, top.body.delegation.id, "revoke", { reason: "Budget cut" })).status).toBe(200);

    // C1's own task is now a record, but its collaboration with D1 is still C1's to manage.
    as("C1");
    const { GET, POST } = await import("@/app/api/tasks/[taskId]/collaborations/route");
    const list = await ok(await GET(req(), { params: Promise.resolve({ taskId: top.body.subtaskId }) }));
    expect(list.body).toMatchObject({ canCollaborate: false, canManage: true, stoppedTask: true, candidateOrgs: [] });
    expect(list.body.collaborations).toMatchObject([{ subtaskId: down.body.subtaskId, status: "active" }]);
    // …no new collaboration starts from a stopped task…
    expect((await POST(req({ targetOrgId: orgs.C2.orgId }), { params: Promise.resolve({ taskId: top.body.subtaskId }) })).status).toBe(403);
    // …but it can tell D1 (waiting note), and stop it when it decides to.
    const { POST: act } = await import("@/app/api/tasks/[taskId]/collaborations/[delegationId]/route");
    const note = await act(req({ action: "waiting_note", note: "Govt stopped the project; on hold" }), { params: Promise.resolve({ taskId: top.body.subtaskId, delegationId: down.body.delegation.id }) });
    expect(note.status).toBe(200);
    const stopped = await delegationAction(down.body.subtaskId, down.body.delegation.id, "revoke", { reason: "Upstream stopped" });
    expect(stopped.body.delegation).toMatchObject({ status: "revoked", endedReason: "Upstream stopped" });
    // The owner, two levels up, never acts on it.
    as("Owner");
    expect((await delegationAction(down.body.subtaskId, down.body.delegation.id, "revoke", { reason: "x" })).status).toBeGreaterThanOrEqual(400);
  });

  it("updates pass down one direct neighbour at a time, only where the upper side chooses", async () => {
    const taskId = await ownerBoard.newTask("Road project");
    const toC1 = await collaborate(taskId, "Owner", "C1");
    const toC2 = await collaborate(taskId, "Owner", "C2");
    as("C1");
    expect((await delegationAction(toC1.body.subtaskId, toC1.body.delegation.id, "accept")).status).toBe(200);
    as("C2");
    expect((await delegationAction(toC2.body.subtaskId, toC2.body.delegation.id, "accept")).status).toBe(200);
    const down = await collaborate(toC1.body.subtaskId, "C1", "D1");
    as("D1");
    expect((await delegationAction(down.body.subtaskId, down.body.delegation.id, "accept")).status).toBe(200);
    const { PATCH } = await import("@/app/api/tasks/[taskId]/route");
    const update = await import("@/app/api/tasks/[taskId]/collaboration-update/route");
    const on = (id: string) => ({ params: Promise.resolve({ taskId: id }) });
    const pendingOf = async (id: string) => (await ok(await update.GET(req(), on(id)))).body.update;

    // A collaborator cannot change what it was given.
    as("C1");
    expect((await PATCH(req({ description: "<p>Mine</p>" }), on(toC1.body.subtaskId))).status).toBeGreaterThanOrEqual(400);

    // Govt edits its task: the update waits for Govt to choose who gets it.
    as("Owner");
    expect((await PATCH(req({ description: "<p>Lay 3 km</p>", dueDate: "2026-12-24" }), on(taskId))).status).toBe(200);
    const mine = await pendingOf(taskId);
    expect(mine).toMatchObject({ fromOrgName: null, canDecide: true });
    expect([...mine.fields].sort()).toEqual(["description", "dueDate"]);
    expect(mine.targets.map((t: { partnerName: string }) => t.partnerName).sort()).toEqual(["Org C1", "Org C2"]);

    // Shared with C1 only.
    h.notified.length = 0;
    const c1Delegation = mine.targets.find((t: { partnerName: string }) => t.partnerName === "Org C1").delegationId;
    expect((await update.POST(req({ action: "share", delegationIds: [c1Delegation] }), on(taskId))).status).toBe(200);
    expect(await pendingOf(taskId)).toBeNull();
    const [c1Copy] = await db.raw`select description, due_date from tasks where id = ${toC1.body.subtaskId}`;
    expect(c1Copy.description).toContain("Lay 3 km");
    expect(String(c1Copy.due_date.toISOString?.() ?? c1Copy.due_date)).toContain("2026-12-24");
    const [c2Copy] = await db.raw`select description from tasks where id = ${toC2.body.subtaskId}`;
    expect(c2Copy.description ?? "").not.toContain("Lay 3 km");
    expect(h.notified.map((n) => [n.type, n.recipientUserId])).toEqual([["collaboration_updated", orgs.C1.adminUserId]]);

    // C1 sees it highlighted, from Govt, and may pass it on to its own collaborator.
    as("C1");
    const atC1 = await pendingOf(toC1.body.subtaskId);
    expect(atC1).toMatchObject({ fromOrgName: "Org Owner", canDecide: true });
    expect(atC1.targets.map((t: { partnerName: string }) => t.partnerName)).toEqual(["Org D1"]);
    expect((await update.POST(req({ action: "share", delegationIds: [down.body.delegation.id] }), on(toC1.body.subtaskId))).status).toBe(200);

    // D1 only ever hears of C1: never of Govt.
    as("D1");
    const atD1 = await pendingOf(down.body.subtaskId);
    expect(atD1).toMatchObject({ fromOrgName: "Org C1", targets: [] });
    const [d1Copy] = await db.raw`select description from tasks where id = ${down.body.subtaskId}`;
    expect(d1Copy.description).toContain("Lay 3 km");
    // With nobody to pass it to: "Got it".
    expect((await update.POST(req({ action: "dismiss" }), on(down.body.subtaskId))).status).toBe(200);
    expect(await pendingOf(down.body.subtaskId)).toBeNull();

    // Govt cannot share with organizations that are not its direct collaborators.
    as("Owner");
    expect((await PATCH(req({ priority: "urgent" }), on(taskId))).status).toBe(200);
    expect((await update.POST(req({ action: "share", delegationIds: [down.body.delegation.id] }), on(taskId))).status).toBe(403);

    // An organization with no collaborations on a task gets nothing to pass on.
    const lone = await ownerBoard.newTask("Lone task");
    expect((await PATCH(req({ description: "<p>Changed</p>" }), on(lone))).status).toBe(200);
    expect(await pendingOf(lone)).toBeNull();
  });

  it("one board per partnership: the owner sees every collaboration on it, the partner what it accepted", async () => {
    const P = await freshPartner();
    const { loadOwnerPartnershipBoard, loadPartnershipNav } = await import("@/lib/tasks/partnership-boards");
    const { loadDelegatedBoardProjection } = await import("@/lib/tasks/delegated-board");
    const orm = db.connection();
    const a = await collaborate(await ownerBoard.newTask("Bridge"), "Owner", P);
    const b = await collaborate(await ownerBoard.newTask("Tunnel"), "Owner", P);
    expect(b.body.boardId).toBe(a.body.boardId);
    as(P);
    expect((await delegationAction(a.body.subtaskId, a.body.delegation.id, "accept")).status).toBe(200);

    const owner = await loadOwnerPartnershipBoard(orm, { userId: orgs.Owner.adminUserId, callerOrgId: orgs.Owner.orgId, boardId: a.body.boardId });
    expect(owner?.partnerName).toBe(`Org ${P}`);
    expect(owner?.tasks.map((t) => [t.title, t.stateLabel]).sort()).toEqual([["Bridge", null], ["Tunnel", "Invited"]]);
    // Each card opens next to its original, coming back to this board.
    expect(owner?.taskHrefs[a.body.subtaskId]).toContain(`/split?with=${a.body.subtaskId}&back=`);

    const partner = await loadDelegatedBoardProjection(orm, { userId: orgs[P].adminUserId, callerOrgId: orgs[P].orgId, boardId: a.body.boardId });
    expect(partner?.title).toBe("Shared by Org Owner");
    expect(partner?.tasks.map((t) => t.title)).toEqual(["Bridge"]);
    // The partner is not the owner of the board; another organization sees nothing.
    expect(await loadOwnerPartnershipBoard(orm, { userId: orgs[P].adminUserId, callerOrgId: orgs[P].orgId, boardId: a.body.boardId })).toBeNull();
    expect(await loadDelegatedBoardProjection(orm, { userId: orgs.C2.adminUserId, callerOrgId: orgs.C2.orgId, boardId: a.body.boardId })).toBeNull();

    const nav = await loadPartnershipNav(orm, { callerOrgId: orgs[P].orgId, partnerOrgId: orgs.Owner.orgId, partnerName: "Org Owner", current: "incoming" });
    expect(nav).toMatchObject({ incomingHref: `/collaborations/board/${a.body.boardId}`, outgoingHref: null, detailsHref: null });
    // An owner or admin also gets the collaborator's details in settings.
    const asAdmin = await loadPartnershipNav(orm, {
      callerOrgId: orgs[P].orgId,
      partnerOrgId: orgs.Owner.orgId,
      partnerName: "Org Owner",
      current: "incoming",
      userId: orgs[P].adminUserId,
    });
    expect(asAdmin.detailsHref).toMatch(/^\/settings\/team\/collaborators\/[0-9a-f-]{36}$/);
  });

  it("the partner adds columns to the collaboration board; nobody else can", async () => {
    const P = await freshPartner();
    const taskId = await ownerBoard.newTask("Road project");
    const r = await collaborate(taskId, "Owner", P);
    const { POST } = await import("@/app/api/collaborations/board/[boardId]/columns/route");
    const add = async () => ok(await POST(req({ name: "Quotation" }), { params: Promise.resolve({ boardId: r.body.boardId }) }));

    as(P);
    expect((await add()).status).toBe(403); // not accepted yet
    await delegationAction(r.body.subtaskId, r.body.delegation.id, "accept");
    const added = await add();
    expect(added).toMatchObject({ status: 201, body: { column: { name: "Quotation", columnKind: "active" } } });
    expect((await add()).status).toBe(400); // same name twice

    as("Stranger");
    expect((await ok(await POST(req({ name: "Other" }), { params: Promise.resolve({ boardId: r.body.boardId }) }))).status).toBe(403);

    const [ev] = await db.raw`select actor_org_id, details from task_delegation_events where delegation_id = ${r.body.delegation.id} and event = 'column_added'`;
    expect(ev).toMatchObject({ actor_org_id: orgs[P].orgId, details: { name: "Quotation" } });
  });

  it("columns: both sides add, only the creator renames or removes, never the task's column", async () => {
    const P = await freshPartner();
    const taskId = await ownerBoard.newTask("Road project");
    const r = await collaborate(taskId, "Owner", P);
    as(P);
    await delegationAction(r.body.subtaskId, r.body.delegation.id, "accept");
    const cols = await import("@/app/api/collaborations/board/[boardId]/columns/route");
    const one = await import("@/app/api/collaborations/board/[boardId]/columns/[columnId]/route");
    const p = { params: Promise.resolve({ boardId: r.body.boardId }) };
    const pc = (columnId: string) => ({ params: Promise.resolve({ boardId: r.body.boardId, columnId }) });
    const list = async () => (await ok(await cols.GET(req(), p))).body.columns as Array<{ id: string; name: string; mine: boolean; current: boolean }>;

    // The owner adds a column for this collaborator; the partner sees it, not as its own.
    as("Owner");
    const ownerCol = (await ok(await cols.POST(req({ name: "Billing" }), p))).body.column;
    as(P);
    const partnerCol = (await ok(await cols.POST(req({ name: "Site visit" }), p))).body.column;
    const seenByPartner = await list();
    // New working columns go before Done, so the board still ends with its Done column.
    expect(seenByPartner[seenByPartner.length - 1].name).toBe("Done");
    expect(seenByPartner.find((c) => c.name === "Billing")?.mine).toBe(false);
    expect(seenByPartner.find((c) => c.name === "Site visit")?.mine).toBe(true);

    // Neither renames or removes the other's column.
    expect((await one.PATCH(req({ name: "Invoices" }), pc(ownerCol.id))).status).toBe(403);
    expect((await one.DELETE(req(), pc(ownerCol.id))).status).toBe(403);
    as("Owner");
    expect((await one.DELETE(req(), pc(partnerCol.id))).status).toBe(403);

    // The creator may; and either side reorders.
    expect((await ok(await one.PATCH(req({ name: "Invoices" }), pc(ownerCol.id)))).body.column.name).toBe("Invoices");
    as(P);
    const order = (await list()).map((c) => c.id).reverse();
    expect((await cols.PUT(req({ columnIds: order }), p)).status).toBe(200);
    expect((await list()).map((c) => c.id)).toEqual(order);
    expect((await one.DELETE(req(), pc(partnerCol.id))).status).toBe(200);

    // The column the task is in cannot be removed, even by its creator.
    as("Owner");
    const current = (await list()).find((c) => c.current)!;
    expect((await one.DELETE(req(), pc(current.id))).status).toBe(400);

    const events = (await db.raw`select event from task_delegation_events where delegation_id = ${r.body.delegation.id} and event like 'column%'`).map((e) => e.event);
    expect(events.sort()).toEqual(["column_added", "column_added", "column_removed", "column_renamed", "columns_reordered"].sort());
  });

  it("the ordinary board routes cannot change a collaboration board, and nothing moves on or off one", async () => {
    const taskId = await ownerBoard.newTask("Road project");
    const r = await collaborate(taskId, "Owner", "C1");
    as("Owner");
    const boardCols = await import("@/app/api/boards/[boardId]/columns/route");
    expect((await boardCols.POST(req({ name: "Sneaky" }), { params: Promise.resolve({ boardId: r.body.boardId }) })).status).toBe(409);
    const [col] = await db.raw`select id from columns where board_id = ${r.body.boardId} limit 1`;
    const boardCol = await import("@/app/api/boards/[boardId]/columns/[columnId]/route");
    expect((await boardCol.DELETE(req(), { params: Promise.resolve({ boardId: r.body.boardId, columnId: col.id }) })).status).toBe(409);

    const { POST: relocate } = await import("@/app/api/tasks/[taskId]/relocate/route");
    const off = await relocate(req({ targetBoardId: ownerBoard.boardId, toColumnId: ownerBoard.columnId }), { params: Promise.resolve({ taskId: r.body.subtaskId }) });
    expect(off.status).toBe(409);
    const other = await ownerBoard.newTask("Ordinary");
    const on = await relocate(req({ targetBoardId: r.body.boardId, toColumnId: col.id }), { params: Promise.resolve({ taskId: other }) });
    expect(on.status).toBe(409);
  });

  it("a column move is recorded in the pair's history and tells the other side; Move to Done is offered, never applied", async () => {
    const P = await freshPartner();
    const taskId = await ownerBoard.newTask("Road project");
    const r = await collaborate(taskId, "Owner", P, { columns: [{ name: "To Do", columnKind: "backlog" }, { name: "Billing", columnKind: "active" }, { name: "Done", columnKind: "done" }] });
    const subtaskId: string = r.body.subtaskId;
    as(P);
    expect((await delegationAction(subtaskId, r.body.delegation.id, "accept")).status).toBe(200);
    const cols = await db.raw`select id, name from columns where board_id = ${r.body.boardId} order by position`;
    const colId = (n: string) => cols.find((c: { name: string }) => c.name === n).id;
    const { PATCH } = await import("@/app/api/tasks/[taskId]/route");
    const patch = (body: unknown) => PATCH(req(body), { params: Promise.resolve({ taskId: subtaskId }) });

    // The partner moves it: Govt's owners and admins are told, and nobody else.
    as(P);
    h.notified.length = 0;
    expect((await patch({ columnId: colId("Billing") })).status).toBe(200);
    expect(h.notified.map((n) => [n.type, n.recipientUserId])).toEqual([["collaboration_column_changed", orgs.Owner.adminUserId]]);

    // Govt moves it: BuildCo is told.
    as("Owner");
    h.notified.length = 0;
    expect((await patch({ columnId: colId("Done") })).status).toBe(200);
    expect(h.notified.map((n) => n.recipientUserId)).toEqual([orgs[P].adminUserId]);

    // Both sides read the same history; a third organization does not.
    const { GET: history } = await import("@/app/api/tasks/[taskId]/collaboration-history/route");
    const read = async () => ok(await history(req(), { params: Promise.resolve({ taskId: subtaskId }) }));
    as("Owner");
    const ownerView = (await read()).body.history.map((e: { text: string }) => e.text);
    expect(ownerView).toEqual(expect.arrayContaining(["Collaboration created", "Invitation accepted", "Moved to Billing", "Moved to Done"]));
    as(P);
    expect((await read()).body.history.map((e: { text: string }) => e.text)).toEqual(ownerView);
    as("Stranger");
    expect((await read()).status).toBe(403);

    // Every running collaboration is done: the original is offered Done (and stays where it is).
    as("Owner");
    const { GET } = await import("@/app/api/tasks/[taskId]/collaborations/route");
    const list = await ok(await GET(req(), { params: Promise.resolve({ taskId }) }));
    expect(list.body.collaborations[0]).toMatchObject({ columnName: "Done", columnKind: "done" });
    expect(list.body.doneSuggestion).toMatchObject({ columnName: "Done" });
    const [original] = await db.raw`select c.column_kind from tasks t join columns c on c.id = t.column_id where t.id = ${taskId}`;
    expect(original.column_kind).not.toBe("done");
  });

  it("time on a collaboration is each side's own: the partner logs it, and only the partner sees or counts it", async () => {
    const taskId = await ownerBoard.newTask("Road project");
    const r = await collaborate(taskId, "Owner", "C1");
    const subtaskId: string = r.body.subtaskId;
    as("C1");
    expect((await delegationAction(subtaskId, r.body.delegation.id, "accept")).status).toBe(200);
    const logs = await import("@/app/api/tasks/[taskId]/worklogs/route");
    const one = await import("@/app/api/tasks/[taskId]/worklogs/[worklogId]/route");
    const p = { params: Promise.resolve({ taskId: subtaskId }) };
    const entry = (minutesSpent: number) => ({ startedAt: new Date().toISOString(), minutesSpent, description: null });

    as("C1");
    expect((await logs.POST(req(entry(90)), p)).status).toBe(200);
    as("Owner");
    expect((await logs.POST(req(entry(30)), p)).status).toBe(200);

    as("C1");
    const partner = await ok(await logs.GET(req(), p));
    expect(partner.body.worklogs.map((w: { minutesSpent: number }) => w.minutesSpent)).toEqual([90]);
    expect(partner.body.summary.loggedMinutes).toBe(90);
    as("Owner");
    const owner = await ok(await logs.GET(req(), p));
    expect(owner.body.worklogs.map((w: { minutesSpent: number }) => w.minutesSpent)).toEqual([30]);
    expect(owner.body.summary.loggedMinutes).toBe(30);

    // The owner cannot change or remove the partner's hours (they do not exist for it).
    const [partnerLog] = await db.raw`select id, org_id from task_worklogs where task_id = ${subtaskId} and minutes_spent = 90`;
    expect(partnerLog.org_id).toBe(orgs.C1.orgId);
    const wp = { params: Promise.resolve({ taskId: subtaskId, worklogId: partnerLog.id }) };
    expect((await one.PATCH(req(entry(1)), wp)).status).toBe(404);
    expect((await one.DELETE(req(), wp)).status).toBe(404);

    // Reports: each organization counts its own hours only.
    const { fetchWorklogReport } = await import("@/lib/reports/server/worklog");
    const filters = { workspaceId: null, boardId: null, assigneeUserId: null, authorUserId: null, customerId: null, priority: null, rangePreset: "30d", from: null, to: null, granularity: "day" } as never;
    const total = async (orgId: string) => (await fetchWorklogReport({ orgId, filters, now: new Date(Date.now() + 60_000) })).data.summary.totalLoggedMinutes;
    const ownerBefore = await total(orgs.Owner.orgId);
    const partnerTotal = await total(orgs.C1.orgId);
    expect(partnerTotal).toBeGreaterThanOrEqual(90);
    await db.raw`delete from task_worklogs where id = ${partnerLog.id}`;
    expect(await total(orgs.Owner.orgId)).toBe(ownerBefore);
    expect(await total(orgs.C1.orgId)).toBe(partnerTotal - 90);
  });

  it("edits to the shared fields are in the pair's history", async () => {
    const taskId = await ownerBoard.newTask("Road project");
    const r = await collaborate(taskId, "Owner", "C1");
    const subtaskId: string = r.body.subtaskId;
    as("C1");
    expect((await delegationAction(subtaskId, r.body.delegation.id, "accept")).status).toBe(200);
    const { PATCH } = await import("@/app/api/tasks/[taskId]/route");
    as("Owner");
    expect((await PATCH(req({ priority: "urgent", dueDate: "2026-12-20", description: "<p>Lay 3 km</p>" }), { params: Promise.resolve({ taskId: subtaskId }) })).status).toBe(200);
    const { GET: history } = await import("@/app/api/tasks/[taskId]/collaboration-history/route");
    as("C1");
    const texts = (await ok(await history(req(), { params: Promise.resolve({ taskId: subtaskId }) }))).body.history.map((e: { text: string }) => e.text);
    expect(texts.find((t: string) => t.startsWith("Priority"))).toMatch(/Priority \w+ → urgent · Due date .* → 2026-12-20 · Brief description changed/);
    // An ordinary task records nothing there.
    const [{ count }] = await db.raw`select count(*)::int from task_delegation_events where task_id = ${taskId}`;
    expect(count).toBe(0);
  });

  it("the starting organization never opens a collaboration as a task or board of its own: its original opens on its board", async () => {
    const { delegatingSideHref } = await import("@/lib/boards/board-kind");
    const taskId = await ownerBoard.newTask("Road project");
    const r = await collaborate(taskId, "Owner", "C1");
    const onBoard = `/board/${ownerBoard.boardId}?task=${taskId}`;
    expect(await delegatingSideHref({ taskId: r.body.subtaskId, viewerOrgId: orgs.Owner.orgId })).toBe(onBoard);
    // The partner works on it as its own; an ordinary task is not redirected.
    expect(await delegatingSideHref({ taskId: r.body.subtaskId, viewerOrgId: orgs.C1.orgId })).toBeNull();
    expect(await delegatingSideHref({ taskId, viewerOrgId: orgs.Owner.orgId })).toBeNull();

    // Further down the chain the original is the partner's shared task: it opens over that board.
    as("C1");
    expect((await delegationAction(r.body.subtaskId, r.body.delegation.id, "accept")).status).toBe(200);
    const deeper = await collaborate(r.body.subtaskId, "C1", "D1");
    expect(deeper.status).toBe(201);
    expect(await delegatingSideHref({ taskId: deeper.body.subtaskId, viewerOrgId: orgs.C1.orgId })).toBe(
      `/collaborations/board/${r.body.boardId}?task=${r.body.subtaskId}`
    );
  });

  it("collaboration boards stay out of the owner's board list", async () => {
    const taskId = await ownerBoard.newTask("Road project");
    const r = await collaborate(taskId, "Owner", "C1");
    as("Owner");
    const { GET } = await import("@/app/api/boards/route");
    const list = await ok(await GET(req() as never));
    const ids = (list.body.boards ?? list.body.data ?? []).map((b: { id: string }) => b.id);
    expect(ids).toContain(ownerBoard.boardId);
    expect(ids).not.toContain(r.body.boardId);
  });

  it("the partner works on its collaboration task as its own; the title and customer stay with the delegating side", async () => {
    const taskId = await ownerBoard.newTask("Road project");
    const r = await collaborate(taskId, "Owner", "C1");
    as("C1");
    await delegationAction(r.body.subtaskId, r.body.delegation.id, "accept");
    const { PATCH, GET } = await import("@/app/api/tasks/[taskId]/route");
    const patch = async (body: Record<string, unknown>) =>
      (await PATCH(req(body), { params: Promise.resolve({ taskId: r.body.subtaskId }) })).status;

    const view = await ok(await GET(req(), { params: Promise.resolve({ taskId: r.body.subtaskId }) }));
    // Its own work (status, assignees, estimates); never what it was given (the upper side's).
    expect([...view.body.editableFields].sort()).toEqual(
      ["assigneeUserIds", "columnId", "delegationAttachments", "delegationReason", "originalEstimateMinutes", "remainingEstimateMinutes"].sort()
    );
    expect(await patch({ originalEstimateMinutes: 120 })).toBe(200);
    const [row] = await db.raw`select original_estimate_minutes from tasks where id = ${r.body.subtaskId}`;
    expect(row).toMatchObject({ original_estimate_minutes: 120 });
    for (const body of [{ priority: "urgent" }, { description: "<p>Partner plan</p>" }, { dueDate: "2026-12-31" }]) {
      expect(await patch(body)).toBe(403);
    }
    expect(await patch({ title: "Renamed by partner" })).toBe(403);
    expect(await patch({ customerIds: [] })).toBe(403);

    // The original stays the owner's, and an old-model delegated task keeps the narrow set.
    const legacyTask = await ownerBoard.newTask("Old model task");
    await db.raw`insert into task_delegations (task_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
      values (${legacyTask}, ${orgs.Owner.orgId}, ${orgs.C1.orgId}, ${orgs.Owner.adminUserId}, 'active')`;
    expect((await PATCH(req({ priority: "low" }), { params: Promise.resolve({ taskId: legacyTask }) })).status).toBe(403);
  });

  it("a collaboration task is reached through its original: not in the owner's search, task list or task reports", async () => {
    const term = `Bridge-${crypto.randomUUID().slice(0, 8)}`;
    const { fetchTasksReport } = await import("@/lib/reports/server/tasks");
    const filters = {
      workspaceId: null, boardId: null, assigneeUserId: null, authorUserId: null, customerId: null,
      priority: null, rangePreset: "30d" as const, from: null, to: null, granularity: "day" as const, status: "all" as const,
    };
    const totals = async () =>
      (await fetchTasksReport({ orgId: orgs.Owner.orgId, filters, now: new Date() })).data.kpis.totalOpen;
    const before = await totals();
    const taskId = await ownerBoard.newTask(`${term} works`);
    const r = await collaborate(taskId, "Owner", "C1");
    as("C1");
    await delegationAction(r.body.subtaskId, r.body.delegation.id, "accept");

    const { taskSearchProvider } = await import("@/lib/search/server/providers/tasks");
    const search = (org: string) =>
      taskSearchProvider
        .search({ workspaceId: W[org], workspaceType: "organization", orgId: orgs[org].orgId, userId: orgs[org].adminUserId, role: "owner" } as never, term, 50)
        .then((rows) => rows.map((x) => x.id));
    expect(await search("Owner")).toEqual([taskId]);
    // The partner finds the collaboration it works on.
    expect(await search("C1")).toEqual([r.body.subtaskId]);

    as("Owner");
    const { GET } = await import("@/app/api/organizations/[orgId]/tasks/route");
    const list = await ok(await GET(req(), { params: Promise.resolve({ orgId: orgs.Owner.orgId }) }));
    const listed = JSON.stringify(list.body);
    expect(listed).toContain(taskId);
    expect(listed).not.toContain(r.body.subtaskId);

    // One new task in the owner's reports, not two.
    expect(await totals()).toBe(before + 1);
  });

  it("hand over: the owner passes chosen files and a note from one collaboration to another, and nothing else", async () => {
    const taskId = await ownerBoard.newTask("Road project");
    const s1 = await collaborate(taskId, "Owner", "C1");
    const s2 = await collaborate(taskId, "Owner", "C2", { onHold: true, waitingNote: "Waiting on materials" });
    as("C1");
    await delegationAction(s1.body.subtaskId, s1.body.delegation.id, "accept");

    // C1 posts in its collaboration: one message for both organizations. A collaboration offers no
    // other audience, so an older message for C1's downstream partners only (which the owner
    // cannot read) is written directly.
    const { POST: postMessage } = await import("@/app/api/tasks/[taskId]/conversation/messages/route");
    const post = async (text: string, targetAudience: string) => {
      const res = await postMessage(req({ body: `<p>${text}</p>`, targetAudience, attachments: [] }), { params: Promise.resolve({ taskId: s1.body.subtaskId }) });
      const body = await res.json();
      expect(res.status, JSON.stringify(body)).toBeLessThan(300);
      return body.message.id as string;
    };
    const shared = await post("Delivery note attached", "all");
    const notOffered = await postMessage(req({ body: "<p>Our margin sheet</p>", targetAudience: "downstream", attachments: [] }), {
      params: Promise.resolve({ taskId: s1.body.subtaskId }),
    });
    expect(notOffered.status).toBe(400);
    const internal = (
      await db.raw`insert into task_conversation_messages (task_id, author_user_id, body, target_audience)
        values (${s1.body.subtaskId}, ${orgs.C1.adminUserId}, '<p>Our margin sheet</p>', 'downstream') returning id`
    )[0].id as string;
    const attach = async (messageId: string, fileName: string) =>
      (await db.raw`insert into task_conversation_attachment (message_id, storage_path, file_name, size_bytes, uploaded_by_user_id)
        values (${messageId}, ${`p/${crypto.randomUUID()}.pdf`}, ${fileName}, 2048, ${orgs.C1.adminUserId}) returning id`)[0].id as string;
    const deliveryNote = await attach(shared, "delivery-note.pdf");
    await attach(internal, "margins.xlsx");

    const { GET, POST } = await import("@/app/api/tasks/[taskId]/collaborations/[delegationId]/route");
    const params = { params: Promise.resolve({ taskId, delegationId: s2.body.delegation.id }) };

    // Only the delegating side's owners/admins see what can be handed over; never files the owner cannot read.
    as("C1");
    expect((await GET(req(), params)).status).toBe(403);
    as("Owner");
    const sources = await ok(await GET(req(), params));
    expect(sources.body.sources).toMatchObject([{ delegationId: s1.body.delegation.id, partnerOrgName: "Org C1" }]);
    expect(sources.body.sources[0].files.map((f: { fileName: string }) => f.fileName)).toEqual(["delivery-note.pdf"]);

    // Handing over a file the owner cannot read is refused as if it did not exist.
    const [secret] = await db.raw`select a.id from task_conversation_attachment a where a.message_id = ${internal}`;
    const refused = await ok(await POST(req({ action: "hand_over", fromDelegationId: s1.body.delegation.id, attachmentIds: [secret.id] }), params));
    expect(refused.status).toBe(404);

    const handed = await ok(
      await POST(req({ action: "hand_over", fromDelegationId: s1.body.delegation.id, note: "<p>Materials delivered.</p>", attachmentIds: [deliveryNote] }), params)
    );
    expect(handed).toMatchObject({ status: 201, body: { fileCount: 1 } });
    const [msg] = await db.raw`select task_id, body from task_conversation_messages where id = ${handed.body.messageId}`;
    expect(msg.task_id).toBe(s2.body.subtaskId);
    expect(msg.body).toContain("Handed over");
    expect(msg.body).toContain("Materials delivered.");
    const files = await db.raw`select file_name, storage_path from task_conversation_attachment where message_id = ${handed.body.messageId}`;
    const [original] = await db.raw`select storage_path from task_conversation_attachment where id = ${deliveryNote}`;
    expect(files).toEqual([{ file_name: "delivery-note.pdf", storage_path: original.storage_path }]);
    const [ev] = await db.raw`select event, details from task_delegation_events where delegation_id = ${s2.body.delegation.id} and event = 'handed_over'`;
    expect(ev.details).toMatchObject({ fromDelegationId: s1.body.delegation.id, fileCount: 1 });

    // The copy shares the stored file: deleting one keeps the file for the other; the last one removes it.
    const [copy] = await db.raw`select id, storage_path from task_conversation_attachment where message_id = ${handed.body.messageId}`;
    const { DELETE: deleteAttachment } = await import("@/app/api/tasks/[taskId]/conversation/attachments/[attachmentId]/route");
    h.removed.length = 0;
    as("Owner");
    expect((await deleteAttachment(req(), { params: Promise.resolve({ taskId: s2.body.subtaskId, attachmentId: copy.id }) })).status).toBeLessThan(300);
    expect(h.removed).toEqual([]);
    expect((await deleteAttachment(req(), { params: Promise.resolve({ taskId: s1.body.subtaskId, attachmentId: deliveryNote }) })).status).toBeLessThan(300);
    expect(h.removed).toEqual([copy.storage_path]);

    // C2 reads it once started; C1 never sees C2's collaboration.
    const x = db.connection() as unknown as LifecycleDb;
    const { startCollaboration } = await import("@/lib/tasks/collaboration-service");
    await startCollaboration(x, { delegationId: s2.body.delegation.id, actorUserId: orgs.Owner.adminUserId });
    as("C2");
    await delegationAction(s2.body.subtaskId, s2.body.delegation.id, "accept");
    const { canUserReadMessage } = await import("@/lib/conversation/audience");
    expect(await canUserReadMessage(x, { taskId: s2.body.subtaskId, userId: orgs.C2.adminUserId, messageId: handed.body.messageId, taskOrgId: orgs.Owner.orgId })).toBe(true);
    expect(await resolveViewerSeat(x, s2.body.subtaskId, orgs.C1.adminUserId)).toBeNull();
  });

  it("escalation reaches the partner on the collaboration task, and only there", async () => {
    const taskId = await ownerBoard.newTask("Road project");
    const s1 = await collaborate(taskId, "Owner", "C1");
    as("C1");
    await delegationAction(s1.body.subtaskId, s1.body.delegation.id, "accept");
    const { GET } = await import("@/app/api/tasks/[taskId]/escalate/route");
    const recipients = async (task: string) => {
      const res = await GET(req(), { params: Promise.resolve({ taskId: task }) });
      const body = await res.json();
      return JSON.stringify(body);
    };
    as("Owner");
    expect(await recipients(s1.body.subtaskId)).toContain(orgs.C1.adminUserId);
    expect(await recipients(taskId)).not.toContain(orgs.C1.adminUserId);
    // The partner does not escalate upwards to the owner.
    as("C1");
    expect(await recipients(s1.body.subtaskId)).not.toContain(orgs.Owner.adminUserId);
  });

  it("the partner may attach files to its conversation, not to the description it was given; an old-model delegate to neither", async () => {
    const taskId = await ownerBoard.newTask("Road project");
    const r = await collaborate(taskId, "Owner", "C1");
    as("C1");
    await delegationAction(r.body.subtaskId, r.body.delegation.id, "accept");
    const legacyTask = await ownerBoard.newTask("Old model task");
    await db.raw`insert into task_delegations (task_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
      values (${legacyTask}, ${orgs.Owner.orgId}, ${orgs.C1.orgId}, ${orgs.Owner.adminUserId}, 'active')`;
    // An empty form: past authorization the route answers "Missing file" (400); refused is 403.
    const form = () => ({ formData: async () => new FormData(), headers: new Headers(), url: "http://x", nextUrl: new URL("http://x") }) as never;
    const { POST: conversationUpload } = await import("@/app/api/tasks/[taskId]/conversation/upload/route");
    const { POST: descriptionUpload } = await import("@/app/api/tasks/[taskId]/description-upload/route");
    const status = async (route: typeof conversationUpload, task: string) => (await route(form(), { params: Promise.resolve({ taskId: task }) })).status;
    expect(await status(conversationUpload, r.body.subtaskId)).toBe(400);
    expect(await status(descriptionUpload, r.body.subtaskId)).toBe(403);
    expect(await status(conversationUpload, legacyTask)).toBe(403);
    expect(await status(descriptionUpload, legacyTask)).toBe(403);
  });

  it("each collaboration's conversation is between its two organizations only", async () => {
    const taskId = await ownerBoard.newTask("Road project");
    const s1 = await collaborate(taskId, "Owner", "C1");
    as("C1");
    await delegationAction(s1.body.subtaskId, s1.body.delegation.id, "accept");
    const s2 = await collaborate(s1.body.subtaskId, "C1", "D1");
    as("D1");
    await delegationAction(s2.body.subtaskId, s2.body.delegation.id, "accept");

    const x = db.connection() as unknown as LifecycleDb;
    const seat = (task: string, user: string) => resolveViewerSeat(x, task, user);
    // Owner ↔ C1 on S1.
    expect(await seat(s1.body.subtaskId, orgs.Owner.adminUserId)).not.toBeNull();
    expect(await seat(s1.body.subtaskId, orgs.C1.adminUserId)).not.toBeNull();
    expect(await seat(s1.body.subtaskId, orgs.D1.adminUserId)).toBeNull();
    // C1 ↔ D1 on S2.
    expect(await seat(s2.body.subtaskId, orgs.C1.adminUserId)).not.toBeNull();
    expect(await seat(s2.body.subtaskId, orgs.D1.adminUserId)).not.toBeNull();
    expect(await seat(s2.body.subtaskId, orgs.Owner.adminUserId)).toBeNull();
    // The original stays the owner's.
    expect(await seat(taskId, orgs.C1.adminUserId)).toBeNull();
  });
});
