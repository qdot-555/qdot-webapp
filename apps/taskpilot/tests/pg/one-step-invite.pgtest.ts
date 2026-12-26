import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";
import { resetTaskInvitationCapability } from "@/lib/invitations/task-invitation";
import { _resetRateLimitForTests } from "@/lib/auth/rate-limit";

// Inviting a collaborator from a task, on real PostgreSQL, through the real routes.
//
// * Not yet partners: the partnership request and the collaboration (a collaboration task under
//   the task, migration 0077) are sent together; ONE accept (of the collaboration, or of the
//   request in settings) approves both; declining or cancelling the last collaboration waiting on
//   the request withdraws the request too. Until then the invited org sees nothing, and the
//   inviter sees it on the task as "Invited organization", unnamed.
// * No organization yet (migration 0076): the invitation remembers the task, and the
//   collaboration starts and is accepted once the invitee has an organization.

const h = vi.hoisted(() => ({
  user: null as null | { id: string; email: string },
  orgId: null as null | string,
  // Runs right after the route looks up an open invitation (to race it with an accept).
  afterFindOpen: null as null | ((found: { id: string } | null) => Promise<void>),
}));
vi.mock("@/lib/invitations/task-invitation", async (orig) => {
  const actual = await orig<typeof import("@/lib/invitations/task-invitation")>();
  return {
    ...actual,
    findOpenCollaboratorInvitation: async (...args: Parameters<typeof actual.findOpenCollaboratorInvitation>) => {
      const found = await actual.findOpenCollaboratorInvitation(...args);
      await h.afterFindOpen?.(found);
      return found;
    },
  };
});
vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  getServerUser: async () => h.user,
  getUserContext: async () =>
    h.user ? { ...h.user, activeWorkspace: { id: null, type: "organization", name: "WS", slug: null, role: "admin", orgId: h.orgId } } : null,
}));
vi.mock("@/lib/notifications/create", () => ({ createNotification: async () => {}, createNotifications: async () => {} }));
vi.mock("@/lib/email", async (orig) => ({ ...(await orig<Record<string, unknown>>()), sendInvitationEmail: async () => ({ success: true }) }));
vi.mock("@/lib/workspace-middleware", async (orig) => ({ ...(await orig<Record<string, unknown>>()), setWorkspaceCookie: async () => {} }));

const db = openTestDb();
const [{ n: taskColumns }] = await db.raw`
  select count(*)::int as n from information_schema.columns
  where table_name = 'invitations' and column_name in ('task_id', 'parent_delegation_id')`;
const migrated = taskColumns === 2;

const req = (body?: unknown) => ({ json: async () => body, get body() { return body === undefined ? null : new Response(JSON.stringify(body)).body; }, nextUrl: new URL("http://x/api"), url: "http://x/api", headers: new Headers() }) as never;
let who: Record<string, { id: string; email: string }> = {};
// "adminX" acts as org X.
const as = (label: string) => {
  h.user = who[label];
  h.orgId = label.startsWith("admin") ? o[label.slice(5)]?.orgId ?? null : null;
};
const emailOf = async (userId: string) => (await db.raw`select email from profiles where user_id = ${userId}`)[0].email as string;

async function inviteByEmail(label: string, orgId: string, email: string, taskId: string) {
  as(label);
  _resetRateLimitForTests();
  await db.raw`delete from api_rate_limit_buckets`; // the limits are counted in the database now
  const { POST } = await import("@/app/api/organizations/[orgId]/delegation-links/route");
  const res = (await POST(req({ email, taskId }), { params: Promise.resolve({ orgId }) })) as Response;
  return { status: res.status, body: await res.json() };
}
/** Starts a collaboration from a task with an organization (the Collaborate dialog). */
async function collaborate(label: string, taskId: string, targetOrgId: string) {
  as(label);
  const { POST } = await import("@/app/api/tasks/[taskId]/collaborations/route");
  const res = (await POST(req({ targetOrgId }), { params: Promise.resolve({ taskId }) })) as Response;
  return { status: res.status, body: await res.json() };
}
/**
 * The task's "Invite by email": one request; the server starts a collaboration when it can. The
 * collaboration it created (if any) is read from the database, since the reply never names it.
 */
async function inviteFromTask(label: string, orgId: string, email: string, taskId: string) {
  const link = await inviteByEmail(label, orgId, email, taskId);
  if (!link.body.taskShared) return { link, delegation: null };
  const [d] = await db.raw`select d.id, d.task_id from task_delegations d join tasks s on s.id = d.task_id
    where s.parent_task_id = ${taskId} and d.delegated_by_org_id = ${orgId} and d.status = 'pending'
    order by d.created_at desc limit 1`;
  return { link, delegation: { status: 201, body: { delegation: { id: d.id as string }, subtaskId: d.task_id as string } } };
}
const invitationFor = async (email: string) =>
  (await db.raw`select id, token from invitations where email = ${email} order by created_at desc limit 1`)[0] as { id: string; token: string };
async function listOnTask(label: string, taskId: string) {
  as(label);
  const { GET } = await import("@/app/api/tasks/[taskId]/delegations/route");
  const res = (await GET(req(), { params: Promise.resolve({ taskId }) })) as Response;
  return { status: res.status, body: await res.json() };
}
/** The collaborations started from a task, as its chips list them (viewer: the caller's org). */
async function collaborationsOn(label: string, taskId: string) {
  as(label);
  const { GET } = await import("@/app/api/tasks/[taskId]/collaborations/route");
  const res = (await GET(req(), { params: Promise.resolve({ taskId }) })) as Response;
  return { status: res.status, body: await res.json() };
}
/** Accept / decline / stop a collaboration, on its collaboration task (decline and stop need a reason). */
async function answer(label: string, taskId: string, delegationId: string, verb: "accept" | "decline" | "revoke") {
  as(label);
  const mod =
    verb === "accept"
      ? await import("@/app/api/tasks/[taskId]/delegations/[delegationId]/accept/route")
      : verb === "decline"
        ? await import("@/app/api/tasks/[taskId]/delegations/[delegationId]/decline/route")
        : await import("@/app/api/tasks/[taskId]/delegations/[delegationId]/revoke/route");
  const res = (await mod.POST(req(verb === "accept" ? undefined : { reason: "Not this time" }), {
    params: Promise.resolve({ taskId, delegationId }),
  })) as Response;
  return { status: res.status, body: await res.json() };
}
async function patchLink(label: string, orgId: string, linkId: string, status: "approved" | "revoked") {
  as(label);
  const { PATCH } = await import("@/app/api/organizations/[orgId]/delegation-links/[linkId]/route");
  const res = (await PATCH(req({ status }), { params: Promise.resolve({ orgId, linkId }) })) as Response;
  return { status: res.status, body: await res.json() };
}
const link = async (s: string, t: string) =>
  (await db.raw`select id, status from org_delegation_links where source_org_id = ${s} and target_org_id = ${t}`)[0] as
    | { id: string; status: string }
    | undefined;
const delegationStatus = async (id: string) => (await db.raw`select status from task_delegations where id = ${id}`)[0].status as string;

let o: Awaited<ReturnType<typeof seedOrgs>>;
let board: Awaited<ReturnType<typeof seedBoard>>;

beforeAll(async () => {
  o = await seedOrgs(db.raw, ["A", "B", "C", "D", "E", "F", "R", "G"]);
  board = await seedBoard(db.raw, o.A.orgId);
  // A collaboration starts in To Do.
  await db.raw`update columns set column_kind = 'backlog' where id = ${board.columnId}`;
  who = {};
  for (const k of Object.keys(o)) who[`admin${k}`] = { id: o[k].adminUserId, email: await emailOf(o[k].adminUserId) };
});
afterAll(() => db.end());

describe("inviting an organization that is not a partner yet", () => {
  let taskId = "";
  let subtaskId = "";
  let delegationId = "";

  it("sends the request and the collaboration together; the task shows an invited organization, unnamed", async () => {
    taskId = await board.newTask("One-step invite");
    const sent = await inviteFromTask("adminA", o.A.orgId, who.adminB.email, taskId);
    expect(sent.link.status).toBe(200);
    expect(sent.delegation?.status).toBe(201);
    delegationId = sent.delegation!.body.delegation.id;
    subtaskId = sent.delegation!.body.subtaskId;
    expect(delegationId).toBeTruthy();
    expect((await link(o.A.orgId, o.B.orgId))?.status).toBe("pending");
    expect(await delegationStatus(delegationId)).toBe("pending");

    const a = await collaborationsOn("adminA", taskId);
    const pending = (a.body.collaborations as Array<{ delegationId: string; status: string; partnerOrgName: string | null }>).find(
      (d) => d.delegationId === delegationId
    );
    expect(pending?.status).toBe("pending");
    expect(pending?.partnerOrgName).toBeNull(); // hidden until they accept
  });

  it("the invited org sees nothing of the task before it answers", async () => {
    expect((await listOnTask("adminB", subtaskId)).status).toBe(404);
    expect((await listOnTask("adminB", taskId)).status).toBe(404);
  });

  it("one accept approves both the partnership and the collaboration", async () => {
    const res = await answer("adminB", subtaskId, delegationId, "accept");
    expect(res.status).toBe(200);
    expect(await delegationStatus(delegationId)).toBe("active");
    expect((await link(o.A.orgId, o.B.orgId))?.status).toBe("approved");
    expect((await listOnTask("adminB", subtaskId)).status).toBe(200);
    // The original stays A's alone.
    expect((await listOnTask("adminB", taskId)).status).toBe(404);
  });

  it("inviting an existing partner by email still starts a collaboration (no new request)", async () => {
    const t2 = await board.newTask("Existing partner");
    const sent = await inviteFromTask("adminA", o.A.orgId, who.adminB.email, t2);
    expect(sent.link.body.message).toBe(`Invitation sent to ${who.adminB.email}`);
    expect(sent.delegation?.status).toBe(201);
  });
});

describe("inviting someone without an organization", () => {
  const rowsFor = async (email: string) =>
    await db.raw`select id, status, task_id from invitations where org_id = ${o.A.orgId} and email = ${email} order by created_at`;

  it("inviting the same address again for the same task re-sends the open invitation", async () => {
    const email = `nobody-${crypto.randomUUID().slice(0, 8)}@example.test`;
    const taskId = await board.newTask("Invite twice");
    expect((await inviteByEmail("adminA", o.A.orgId, email, taskId)).status).toBe(200);
    expect((await inviteByEmail("adminA", o.A.orgId, email.toUpperCase(), taskId)).status).toBe(200);
    expect((await rowsFor(email)).map((r) => r.task_id)).toEqual([taskId]);

    // A different task needs its own invitation (one task per invitation).
    const other = await board.newTask("Invite twice, other task");
    await inviteByEmail("adminA", o.A.orgId, email, other);
    expect((await rowsFor(email)).map((r) => r.task_id)).toEqual([taskId, other]);

    // Once it has expired, inviting again makes a new one.
    await db.raw`update invitations set expires_at = now() - interval '1 day' where org_id = ${o.A.orgId} and email = ${email}`;
    await inviteByEmail("adminA", o.A.orgId, email, taskId);
    expect((await rowsFor(email)).length).toBe(3);
  });

  it("from settings (no task), inviting the same address twice keeps one invitation", async () => {
    const email = `nobody-${crypto.randomUUID().slice(0, 8)}@example.test`;
    await inviteByEmail("adminA", o.A.orgId, email, undefined as unknown as string);
    await inviteByEmail("adminA", o.A.orgId, email, undefined as unknown as string);
    expect((await rowsFor(email)).map((r) => r.task_id)).toEqual([null]);
  });

  it("an invitation accepted while it is being re-sent is left alone, and a new one is sent", async () => {
    const email = `nobody-${crypto.randomUUID().slice(0, 8)}@example.test`;
    expect((await inviteByEmail("adminA", o.A.orgId, email, undefined as unknown as string)).status).toBe(200);
    const [first] = await db.raw`select id, expires_at from invitations where org_id = ${o.A.orgId} and email = ${email}`;
    h.afterFindOpen = async (found) => {
      if (found) await db.raw`update invitations set status = 'accepted' where id = ${found.id}`;
    };
    try {
      expect((await inviteByEmail("adminA", o.A.orgId, email, undefined as unknown as string)).status).toBe(200);
    } finally {
      h.afterFindOpen = null;
    }
    const rows = await db.raw`select id, status, expires_at from invitations where org_id = ${o.A.orgId} and email = ${email} order by created_at`;
    expect(rows.map((r) => r.status)).toEqual(["accepted", "pending"]);
    expect(rows[0].id).toBe(first.id);
    expect(new Date(rows[0].expires_at).getTime()).toBe(new Date(first.expires_at).getTime());
  });
});

describe("declining or cancelling withdraws the request it came with", () => {
  it("declining the task declines the partnership request too", async () => {
    const t = await board.newTask("Decline");
    const sent = await inviteFromTask("adminA", o.A.orgId, who.adminC.email, t);
    const id = sent.delegation!.body.delegation.id;
    expect((await answer("adminC", sent.delegation!.body.subtaskId, id, "decline")).status).toBe(200);
    expect(await delegationStatus(id)).toBe("declined");
    expect((await link(o.A.orgId, o.C.orgId))?.status).toBe("revoked");
  });

  it("cancelling the invitation from the task withdraws the request", async () => {
    const t = await board.newTask("Cancel");
    const sent = await inviteFromTask("adminA", o.A.orgId, who.adminD.email, t);
    const id = sent.delegation!.body.delegation.id;
    expect((await answer("adminA", sent.delegation!.body.subtaskId, id, "revoke")).status).toBe(200);
    expect(await delegationStatus(id)).toBe("revoked");
    expect((await link(o.A.orgId, o.D.orgId))?.status).toBe("revoked");
    // D can be invited again later.
    const again = await inviteFromTask("adminA", o.A.orgId, who.adminD.email, t);
    expect(again.delegation?.status).toBe(201);
    expect((await link(o.A.orgId, o.D.orgId))?.status).toBe("pending");
  });

  it("with two tasks on one request, declining one keeps the request for the other", async () => {
    const t1 = await board.newTask("Two-1");
    const t2 = await board.newTask("Two-2");
    const s1 = await inviteFromTask("adminA", o.A.orgId, who.adminE.email, t1);
    const s2 = await inviteFromTask("adminA", o.A.orgId, who.adminE.email, t2);
    const id1 = s1.delegation!.body.delegation.id;
    const id2 = s2.delegation!.body.delegation.id;
    expect((await answer("adminE", s1.delegation!.body.subtaskId, id1, "decline")).status).toBe(200);
    expect((await link(o.A.orgId, o.E.orgId))?.status).toBe("pending");
    expect((await answer("adminE", s2.delegation!.body.subtaskId, id2, "accept")).status).toBe(200);
    expect((await link(o.A.orgId, o.E.orgId))?.status).toBe("approved");
    expect(await delegationStatus(id1)).toBe("declined");
  });
});

describe("approving the request in settings", () => {
  it("also accepts the tasks sent with it", async () => {
    const t = await board.newTask("Settings approve");
    const sent = await inviteFromTask("adminA", o.A.orgId, who.adminF.email, t);
    const id = sent.delegation!.body.delegation.id;
    const l = (await link(o.A.orgId, o.F.orgId))!;
    const res = await patchLink("adminF", o.F.orgId, l.id, "approved");
    expect(res.status).toBe(200);
    expect(res.body.acceptedDelegationCount).toBe(1);
    expect(await delegationStatus(id)).toBe("active");
  });

  it("only the invited org can approve", async () => {
    const t = await board.newTask("Wrong approver");
    await inviteFromTask("adminA", o.A.orgId, who.adminG.email, t);
    const l = (await link(o.A.orgId, o.G.orgId))!;
    expect((await patchLink("adminA", o.A.orgId, l.id, "approved")).status).toBe(403);
    expect((await link(o.A.orgId, o.G.orgId))?.status).toBe("pending");
  });
});

describe("races", () => {
  it("accepting the task while the request is revoked never leaves a live edge behind a revoked link", async () => {
    for (let i = 0; i < 5; i++) {
      const [p] = Object.values(await seedOrgs(db.raw, ["P"]));
      who.adminP = { id: p.adminUserId, email: await emailOf(p.adminUserId) };
      const t = await board.newTask(`Race ${i}`);
      const sent = await inviteFromTask("adminA", o.A.orgId, who.adminP.email, t);
      const id = sent.delegation!.body.delegation.id;
      const l = (await link(o.A.orgId, p.orgId))!;
      const { revokePartnerLink } = await import("@/lib/tasks/delegation-service");
      const { acceptCollaboration } = await import("@/lib/tasks/collaboration-service");
      const { db: appDb } = await import("@/data/store");
      await Promise.allSettled([
        acceptCollaboration(appDb as never, { delegationId: id, actorUserId: p.adminUserId }),
        revokePartnerLink(appDb as never, { linkId: l.id, actorUserId: o.A.adminUserId }),
      ]);
      const linkNow = (await link(o.A.orgId, p.orgId))!.status;
      const edgeNow = await delegationStatus(id);
      if (linkNow === "revoked") expect(["revoked", "pending", "declined"]).toContain(edgeNow);
      if (linkNow !== "revoked") expect(linkNow).toBe("approved");
      expect(edgeNow === "active" && linkNow !== "approved").toBe(false);
    }
  });
});

describe("what still needs an approved partnership", () => {
  it("a request the OTHER org sent does not let the task through", async () => {
    await db.raw`insert into org_delegation_links (source_org_id, target_org_id, status) values (${o.R.orgId}, ${o.A.orgId}, 'pending')`;
    const t = await board.newTask("Reverse request");
    const res = await collaborate("adminA", t, o.R.orgId);
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it("a collaborator inviting the next org sends its own request with the task", async () => {
    const [x] = Object.values(await seedOrgs(db.raw, ["X"]));
    const [y] = Object.values(await seedOrgs(db.raw, ["Y"]));
    who.adminX = { id: x.adminUserId, email: await emailOf(x.adminUserId) };
    who.adminY = { id: y.adminUserId, email: await emailOf(y.adminUserId) };
    await approveLink(db.raw, o.A.orgId, x.orgId);
    // X's own collaborations live in X's workspace (every real organization has one).
    await db.raw`insert into workspaces (type, name, org_id) values ('organization', 'X WS', ${x.orgId})`;
    o.X = x;
    o.Y = y;
    const t = await board.newTask("Down the tree");
    const ax = await collaborate("adminA", t, x.orgId);
    expect(ax.status).toBe(201);
    const axId = ax.body.delegation.id;
    const axTask = ax.body.subtaskId as string;
    await answer("adminX", axTask, axId, "accept");

    // X invites Y from the collaboration it works on: a collaboration one level down.
    const sent = await inviteFromTask("adminX", x.orgId, who.adminY.email, axTask);
    expect(sent.delegation?.status).toBe(201);
    const xyId = sent.delegation!.body.delegation.id;
    expect((await link(x.orgId, y.orgId))?.status).toBe("pending");
    // A (owner) never sees X's pending invitation; X does.
    const xList = await collaborationsOn("adminX", axTask);
    expect((xList.body.collaborations as Array<{ delegationId: string }>).some((d) => d.delegationId === xyId)).toBe(true);
    const aList = await collaborationsOn("adminA", axTask);
    expect((aList.body.collaborations as Array<{ delegationId: string }>).some((d) => d.delegationId === xyId)).toBe(false);

    expect((await answer("adminY", sent.delegation!.body.subtaskId, xyId, "accept")).status).toBe(200);
    expect((await link(x.orgId, y.orgId))?.status).toBe("approved");
    expect(await delegationStatus(xyId)).toBe("active");
  });
});

describe("inviting an email with no organization yet", () => {
  it.skipIf(migrated)("before migration 0076: a plain partnership invitation (the task does not travel)", async () => {
    resetTaskInvitationCapability();
    const t = await board.newTask("No org, unmigrated");
    const sent = await inviteByEmail("adminA", o.A.orgId, `new-${crypto.randomUUID().slice(0, 8)}@example.test`, t);
    expect(sent.status).toBe(200);
    expect(sent.body.isEmailInvitation).toBe(true);
    expect(sent.body.taskShared).toBe(false);
    expect((await listOnTask("adminA", t)).body.pendingInvitations).toEqual([]);
  });

  describe.skipIf(!migrated)("after migration 0076", () => {
    async function acceptInvitation(userId: string, email: string, token: string) {
      h.user = { id: userId, email };
      const { POST } = await import("@/app/api/invitations/[token]/accept/route");
      const res = (await POST(req(), { params: Promise.resolve({ token }) })) as Response;
      return { status: res.status, body: await res.json() };
    }
    async function newPerson(email: string) {
      const id = crypto.randomUUID();
      await db.raw`insert into profiles (user_id, email) values (${id}, ${email})`;
      return id;
    }

    it("the task shows the email as invitation pending, only to the inviting org's managers", async () => {
      resetTaskInvitationCapability();
      const t = await board.newTask("No org, pending list");
      const email = `p-${crypto.randomUUID().slice(0, 8)}@example.test`;
      const sent = await inviteByEmail("adminA", o.A.orgId, email, t);
      expect(sent.body.taskShared).toBe(true);
      const list = (await listOnTask("adminA", t)).body.pendingInvitations as Array<{ email: string }>;
      expect(list.map((p) => p.email)).toEqual([email]);
    });

    it("someone with an organization accepts: partnered, and the task is delegated and active", async () => {
      const t = await board.newTask("No org yet, has org at accept");
      const email = `h-${crypto.randomUUID().slice(0, 8)}@example.test`;
      const sent = await inviteByEmail("adminA", o.A.orgId, email, t);
      // They sign up and create an organization before accepting.
      const userId = await newPerson(email);
      const [z] = Object.values(await seedOrgs(db.raw, ["Z"]));
      await db.raw`insert into memberships (org_id, user_id, role, status) values (${z.orgId}, ${userId}, 'owner', 'active')`;
      expect((await acceptInvitation(userId, email, (await invitationFor(email)).token)).status).toBe(200);
      expect((await link(o.A.orgId, z.orgId))?.status).toBe("approved");
      const [d] = await db.raw`select d.status from task_delegations d join tasks s on s.id = d.task_id
        where s.parent_task_id = ${t} and d.delegated_to_org_id = ${z.orgId}`;
      expect(d?.status).toBe("active");
      expect((await listOnTask("adminA", t)).body.pendingInvitations).toEqual([]);
    });

    it("someone without an organization: the task follows once they create one", async () => {
      const t = await board.newTask("No org at accept");
      const email = `n-${crypto.randomUUID().slice(0, 8)}@example.test`;
      const sent = await inviteByEmail("adminA", o.A.orgId, email, t);
      const userId = await newPerson(email);
      expect((await acceptInvitation(userId, email, (await invitationFor(email)).token)).status).toBe(200);

      h.user = { id: userId, email };
      const { POST } = await import("@/app/api/organizations/route");
      const res = (await POST(req({ name: "Newcomer Co", countryCode: "IN" }) as never)) as Response;
      const created = await res.json();
      expect(created.ok, JSON.stringify(created)).toBe(true);
      const newOrgId = created.organization.id as string;
      expect((await link(o.A.orgId, newOrgId))?.status).toBe("approved");
      const [d] = await db.raw`select d.status from task_delegations d join tasks s on s.id = d.task_id
        where s.parent_task_id = ${t} and d.delegated_to_org_id = ${newOrgId}`;
      expect(d?.status).toBe("active");
    });

    it("cancelling the email invitation removes it from the task", async () => {
      const t = await board.newTask("Cancel email invite");
      const email = `c-${crypto.randomUUID().slice(0, 8)}@example.test`;
      const sent = await inviteByEmail("adminA", o.A.orgId, email, t);
      as("adminA");
      const { DELETE } = await import("@/app/api/organizations/[orgId]/invitations/[invitationId]/route");
      const res = (await DELETE(req(), { params: Promise.resolve({ orgId: o.A.orgId, invitationId: (await invitationFor(email)).id }) })) as Response;
      expect(res.status).toBe(200);
      expect((await listOnTask("adminA", t)).body.pendingInvitations).toEqual([]);
    });

    it("a task id the inviter cannot delegate is ignored (plain invitation)", async () => {
      const otherBoard = await seedBoard(db.raw, o.C.orgId);
      const foreign = await otherBoard.newTask("Not A's");
      const sent = await inviteByEmail("adminA", o.A.orgId, `f-${crypto.randomUUID().slice(0, 8)}@example.test`, foreign);
      expect(sent.status).toBe(200);
      expect(sent.body.taskShared).toBe(false);
    });
  });
});

describe("an email never reveals which organization it belongs to", () => {
  const settingsList = async (label: string, orgId: string) => {
    as(label);
    const { GET } = await import("@/app/api/organizations/[orgId]/delegation-links/route");
    const res = (await GET(req(), { params: Promise.resolve({ orgId }) })) as Response;
    return res.json();
  };

  it("the reply is the same for an address with an organization and one without", async () => {
    const [h] = Object.values(await seedOrgs(db.raw, ["Hidden"]));
    const hiddenEmail = await emailOf(h.adminUserId);
    const t = await board.newTask("Uniform reply");
    const withOrg = await inviteByEmail("adminA", o.A.orgId, hiddenEmail, t);
    const without = await inviteByEmail("adminA", o.A.orgId, `nobody-${crypto.randomUUID().slice(0, 8)}@example.test`, t);
    expect(withOrg.status).toBe(200);
    expect(Object.keys(withOrg.body).sort()).toEqual(Object.keys(without.body).sort());
    const text = JSON.stringify(withOrg.body);
    expect(text).not.toContain("Org Hidden");
    expect(text).not.toContain(h.orgId);
  });

  it("until they accept, the inviter sees 'Invited organization' — on the task and in Settings", async () => {
    const [h] = Object.values(await seedOrgs(db.raw, ["Secret"]));
    who.adminSecret = { id: h.adminUserId, email: await emailOf(h.adminUserId) };
    const t = await board.newTask("Masked until accepted");
    const sent = await inviteFromTask("adminA", o.A.orgId, who.adminSecret.email, t);
    expect(sent.link.body.taskShared).toBe(true);

    const onTask = await collaborationsOn("adminA", t);
    const pending = (onTask.body.collaborations as Array<{ status: string; partnerOrgId: string; partnerOrgName: string | null }>).find((d) => d.status === "pending")!;
    expect(pending.partnerOrgName).toBeNull();
    expect(pending.partnerOrgId).toBe("");
    expect(JSON.stringify(onTask.body)).not.toContain(h.orgId);
    expect(JSON.stringify(onTask.body)).not.toContain("Org Secret");
    // Nor on the collaboration task itself.
    const onCollaboration = await listOnTask("adminA", sent.delegation!.body.subtaskId);
    expect(JSON.stringify(onCollaboration.body)).not.toContain(h.orgId);
    expect(JSON.stringify(onCollaboration.body)).not.toContain("Org Secret");

    const settings = await settingsList("adminA", o.A.orgId);
    expect(JSON.stringify(settings)).not.toContain(h.orgId);
    expect(JSON.stringify(settings)).not.toContain("Org Secret");
    expect((settings.links as Array<{ partnerOrg: { name: string } }>).some((l) => l.partnerOrg.name === "Invited organization")).toBe(true);

    // The invited organization itself sees who invited it.
    const theirs = await settingsList("adminSecret", h.orgId);
    expect(JSON.stringify(theirs)).toContain("Org A");

    // Once they accept, the inviter sees them by name.
    expect((await answer("adminSecret", sent.delegation!.body.subtaskId, sent.delegation!.body.delegation.id, "accept")).status).toBe(200);
    const after = await collaborationsOn("adminA", t);
    expect((after.body.collaborations as Array<{ partnerOrgName: string | null }>).some((d) => d.partnerOrgName === "Org Secret")).toBe(true);
    expect(JSON.stringify(await settingsList("adminA", o.A.orgId))).toContain("Org Secret");
  });

  it("inviting by organization id does not echo the organization's details", async () => {
    const [k] = Object.values(await seedOrgs(db.raw, ["Known"]));
    as("adminA");
    _resetRateLimitForTests();
    await db.raw`delete from api_rate_limit_buckets`; // the limits are counted in the database now
    const { POST } = await import("@/app/api/organizations/[orgId]/delegation-links/route");
    const res = (await POST(req({ targetOrgId: k.orgId }), { params: Promise.resolve({ orgId: o.A.orgId }) })) as Response;
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(JSON.stringify(body)).not.toContain("Org Known");
  });

  it("invitations are rate limited", async () => {
    as("adminA");
    _resetRateLimitForTests();
    await db.raw`delete from api_rate_limit_buckets`; // the limits are counted in the database now
    const { POST } = await import("@/app/api/organizations/[orgId]/delegation-links/route");
    let last = 0;
    for (let i = 0; i < 31; i++) {
      const res = (await POST(req({ email: `rl-${i}-${crypto.randomUUID().slice(0, 6)}@example.test` }), { params: Promise.resolve({ orgId: o.A.orgId }) })) as Response;
      last = res.status;
    }
    expect(last).toBe(429);
    _resetRateLimitForTests();
    await db.raw`delete from api_rate_limit_buckets`; // the limits are counted in the database now
  });
});
