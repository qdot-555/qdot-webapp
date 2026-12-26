import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";
import { _resetRateLimitForTests } from "@/lib/auth/rate-limit";

// On real PostgreSQL, through the real routes:
// * inviting an organization found by name or code (the collaboration directory), and the
//   privacy switch that keeps an organization out of it;
// * a request sent through a member's email goes to the organization (owners/admins answer) and
//   the member hears the answer;
// * an email used in several organizations is an invitation to the person, who chooses the
//   organization when accepting (one they are only a member of gets it as a request);
// * a partner's members see nothing of the partnership (no partner list, no shared board, no
//   partner company details), only the shared tasks assigned to them.

const h = vi.hoisted(() => ({
  user: null as null | { id: string; email: string },
  orgId: null as null | string,
  role: "admin" as string,
  notices: [] as Array<{ recipientUserId: string; title: string }>,
}));
vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  getServerUser: async () => h.user,
  getUserContext: async () =>
    h.user ? { ...h.user, activeWorkspace: { id: null, type: "organization", name: "WS", slug: null, role: h.role, orgId: h.orgId } } : null,
}));
vi.mock("@/lib/notifications/create", () => ({
  createNotification: async () => {},
  createNotifications: async (rows: Array<{ recipientUserId: string; title: string }>) => {
    h.notices.push(...rows);
  },
}));
vi.mock("@/lib/email", async (orig) => ({ ...(await orig<Record<string, unknown>>()), sendInvitationEmail: async () => ({ success: true }) }));
vi.mock("@/lib/workspace-middleware", async (orig) => ({ ...(await orig<Record<string, unknown>>()), setWorkspaceCookie: async () => {} }));

const db = openTestDb();
// The test database keeps earlier runs' organizations: names are unique to this run.
const RUN = `q${crypto.randomUUID().replace(/-/g, "").slice(0, 7)}`;
const req = (body?: unknown, url = "http://x/api") => ({ json: async () => body, get body() { return body === undefined ? null : new Response(JSON.stringify(body)).body; }, nextUrl: new URL(url), url, headers: new Headers() }) as never;

let o: Awaited<ReturnType<typeof seedOrgs>>;
const who: Record<string, { id: string; email: string; org: string; role: string }> = {};
const as = (label: string) => {
  const p = who[label];
  h.user = { id: p.id, email: p.email };
  h.orgId = o[p.org].orgId;
  h.role = p.role;
};
async function addPerson(label: string, org: string, role: string) {
  const id = crypto.randomUUID();
  const email = `${label.toLowerCase()}-${id.slice(0, 6)}@example.test`;
  await db.raw`insert into profiles (user_id, email, display_name) values (${id}, ${email}, ${label})`;
  await db.raw`insert into memberships (org_id, user_id, role, status) values (${o[org].orgId}, ${id}, ${role}, 'active')`;
  who[label] = { id, email, org, role };
  return id;
}
async function search(label: string, q: string) {
  as(label);
  _resetRateLimitForTests();
  await db.raw`delete from api_rate_limit_buckets`; // the limits are counted in the database now
  const { GET } = await import("@/app/api/organizations/[orgId]/collaboration-directory/route");
  const res = (await GET(req(undefined, `http://x/api?q=${encodeURIComponent(q)}`), { params: Promise.resolve({ orgId: h.orgId! }) })) as Response;
  const body = await res.json();
  return { status: res.status, names: ((body.organizations ?? []) as Array<{ name: string }>).map((x) => x.name), body };
}
async function setDiscoverable(label: string, discoverable: boolean) {
  as(label);
  const { PUT } = await import("@/app/api/organizations/[orgId]/collaboration-visibility/route");
  return ((await PUT(req({ discoverable }), { params: Promise.resolve({ orgId: h.orgId! }) })) as Response).status;
}
async function invite(label: string, body: Record<string, unknown>) {
  as(label);
  _resetRateLimitForTests();
  await db.raw`delete from api_rate_limit_buckets`; // the limits are counted in the database now
  const { POST } = await import("@/app/api/organizations/[orgId]/delegation-links/route");
  const res = (await POST(req(body), { params: Promise.resolve({ orgId: h.orgId! }) })) as Response;
  return { status: res.status, body: await res.json() };
}
async function settingsList(label: string) {
  as(label);
  const { GET } = await import("@/app/api/organizations/[orgId]/delegation-links/route");
  return ((await GET(req(), { params: Promise.resolve({ orgId: h.orgId! }) })) as Response).json();
}
async function answer(label: string, linkId: string, status: "approved" | "revoked") {
  as(label);
  const { PATCH } = await import("@/app/api/organizations/[orgId]/delegation-links/[linkId]/route");
  return ((await PATCH(req({ status }), { params: Promise.resolve({ orgId: h.orgId!, linkId }) })) as Response).status;
}
const link = async (s: string, t: string) =>
  (await db.raw`select id, status, invited_email from org_delegation_links where source_org_id = ${s} and target_org_id = ${t}`)[0] as
    | { id: string; status: string; invited_email: string | null }
    | undefined;

beforeAll(async () => {
  // Distinctive names so the directory search finds exactly these.
  o = await seedOrgs(db.raw, ["Alpha", "Zephyrbuild", "Zephyrstone", "Hidden", "Member"]);
  await db.raw`update organizations set name = ${`Zephyr Build Co ${RUN}`} where id = ${o.Zephyrbuild.orgId}`;
  await db.raw`update organizations set name = ${`Zephyr Stone Ltd ${RUN}`} where id = ${o.Zephyrstone.orgId}`;
  await db.raw`update organizations set name = ${`Zephyr Hidden Works ${RUN}`} where id = ${o.Hidden.orgId}`;
  for (const k of Object.keys(o)) {
    const email = (await db.raw`select email from profiles where user_id = ${o[k].adminUserId}`)[0].email as string;
    who[`admin${k}`] = { id: o[k].adminUserId, email, org: k, role: "admin" };
  }
  await addPerson("memberAlpha", "Alpha", "member");
});
afterAll(() => db.end());

describe("the collaboration directory", () => {
  it("finds organizations by name or full code: name and code only, 3+ characters, never its own", async () => {
    expect((await search("adminAlpha", "q1")).names).toEqual([]);
    const r = await search("adminAlpha", RUN);
    expect(r.status).toBe(200);
    expect(r.names).toEqual([`Zephyr Build Co ${RUN}`, `Zephyr Hidden Works ${RUN}`, `Zephyr Stone Ltd ${RUN}`]);
    expect(Object.keys(r.body.organizations[0]).sort()).toEqual(["id", "name", "organizationCode"]);
    const code = (await db.raw`select organization_code from organizations where id = ${o.Zephyrstone.orgId}`)[0].organization_code as string;
    // The full code finds it — also typed with spaces, hyphens or in lowercase.
    expect((await search("adminAlpha", code)).names).toEqual([`Zephyr Stone Ltd ${RUN}`]);
    const spaced = `${code.slice(0, 2)} ${code.slice(2, 6)}-${code.slice(6, 10)} ${code.slice(10)}`.toLowerCase();
    expect((await search("adminAlpha", spaced)).names).toEqual([`Zephyr Stone Ltd ${RUN}`]);
    // Part of a code, or a code with a wrong check digit, finds nothing (no listing by prefix).
    expect((await search("adminAlpha", code.slice(0, 8))).names).toEqual([]);
    expect((await search("adminAlpha", code.slice(0, 2))).names).toEqual([]);
    const wrong = code.slice(0, 14) + String((Number(code[14]) + 1) % 10);
    expect((await search("adminAlpha", wrong)).names).toEqual([]);
    expect((await search("adminZephyrbuild", RUN)).names).not.toContain(`Zephyr Build Co ${RUN}`);
  });

  it("an organization that turns off being found disappears, and cannot be invited by id", async () => {
    expect(await setDiscoverable("adminHidden", false)).toBe(200);
    expect((await search("adminAlpha", RUN)).names).not.toContain(`Zephyr Hidden Works ${RUN}`);
    expect((await invite("adminAlpha", { targetOrgId: o.Hidden.orgId })).status).toBe(404);
    expect(await link(o.Alpha.orgId, o.Hidden.orgId)).toBeUndefined();
  });

  it("only owners and admins may search or change the setting", async () => {
    expect((await search("memberAlpha", RUN)).status).toBe(403);
    expect(await setDiscoverable("memberAlpha", true)).toBe(403);
  });

  it("inviting by organization: the request goes to its owners and admins, and the sender sees its name", async () => {
    h.notices.length = 0;
    const r = await invite("adminAlpha", { targetOrgId: o.Zephyrbuild.orgId });
    expect(r.status).toBe(200);
    const l = (await link(o.Alpha.orgId, o.Zephyrbuild.orgId))!;
    expect(l.status).toBe("pending");
    expect(l.invited_email).toBeNull();
    expect(h.notices.map((n) => n.recipientUserId)).toEqual([o.Zephyrbuild.adminUserId]);
    const mine = (await settingsList("adminAlpha")).links.find((x: { id: string }) => x.id === l.id);
    expect(mine.partnerOrg.name).toBe(`Zephyr Build Co ${RUN}`); // found by name: not hidden
    // Once requested, it is no longer offered in the search.
    expect((await search("adminAlpha", RUN)).names).not.toContain(`Zephyr Build Co ${RUN}`);
  });

  it("inviting by organization from a task sends the task with the request", async () => {
    const board = await seedBoard(db.raw, o.Alpha.orgId);
    await db.raw`update columns set column_kind = 'backlog' where id = ${board.columnId}`;
    const taskId = await board.newTask("Shared through the directory");
    const r = await invite("adminAlpha", { targetOrgId: o.Zephyrstone.orgId, taskId });
    expect(r.body.taskShared).toBe(true);
    const [d] = await db.raw`select d.status from task_delegations d join tasks s on s.id = d.task_id
      where s.parent_task_id = ${taskId} and d.delegated_to_org_id = ${o.Zephyrstone.orgId}`;
    expect(d.status).toBe("pending");
  });
});

describe("a request sent through a member's email", () => {
  it("goes to the member's organization; its admin answers; the member is told the answer", async () => {
    const memberId = await addPerson("staffMember", "Member", "member");
    h.notices.length = 0;
    expect((await invite("adminAlpha", { email: who.staffMember.email })).status).toBe(200);
    const l = (await link(o.Alpha.orgId, o.Member.orgId))!;
    expect(l.status).toBe("pending");
    // The member is told, and so are the organization's admins.
    expect(new Set(h.notices.map((n) => n.recipientUserId))).toEqual(new Set([memberId, o.Member.adminUserId]));
    // The member cannot answer; an admin can.
    expect(await answer("staffMember", l.id, "approved")).toBe(403);
    h.notices.length = 0;
    expect(await answer("adminMember", l.id, "approved")).toBe(200);
    expect(h.notices.some((n) => n.recipientUserId === memberId && /accepted/.test(n.title))).toBe(true);
  });

  it("a decline is reported to the member too", async () => {
    const [x] = Object.values(await seedOrgs(db.raw, ["Declining"]));
    o.Declining = x;
    who.adminDeclining = { id: x.adminUserId, email: "", org: "Declining", role: "admin" };
    const memberId = await addPerson("declMember", "Declining", "member");
    expect((await invite("adminAlpha", { email: who.declMember.email })).status).toBe(200);
    const l = (await link(o.Alpha.orgId, x.orgId))!;
    h.notices.length = 0;
    expect(await answer("adminDeclining", l.id, "revoked")).toBe(200);
    expect(h.notices.some((n) => n.recipientUserId === memberId && /declined/.test(n.title))).toBe(true);
  });
});

describe("an email used in several organizations", () => {
  it("is an invitation to the person, who chooses the organization when accepting", async () => {
    // Ravi: admin in A, owner in B, only a member in C.
    const orgs = await seedOrgs(db.raw, ["RaviA", "RaviB", "RaviC"]);
    Object.assign(o, orgs);
    const ravi = crypto.randomUUID();
    const email = `ravi-${ravi.slice(0, 6)}@example.test`;
    await db.raw`insert into profiles (user_id, email, display_name) values (${ravi}, ${email}, 'Ravi')`;
    for (const [k, role] of [["RaviA", "admin"], ["RaviB", "owner"], ["RaviC", "member"]] as const) {
      await db.raw`insert into memberships (org_id, user_id, role, status) values (${o[k].orgId}, ${ravi}, ${role}, 'active')`;
    }

    // Sending never picks one of his organizations: no request reaches A, B or C.
    h.notices.length = 0;
    expect((await invite("adminAlpha", { email })).body.isEmailInvitation).toBe(true);
    for (const k of ["RaviA", "RaviB", "RaviC"]) expect(await link(o.Alpha.orgId, o[k].orgId)).toBeUndefined();
    expect(h.notices.map((n) => n.recipientUserId)).toEqual([ravi]); // only Ravi, not the orgs' admins
    const [inv] = await db.raw`select token from invitations where email = ${email}`;

    // The invite page lists his organizations: owned, administered, then member ones.
    h.user = { id: ravi, email };
    const { GET: details } = await import("@/app/api/invitations/[token]/route");
    const d = await ((await details(req(), { params: Promise.resolve({ token: inv.token }) })) as Response).json();
    expect(d.viewer.collaborationOrgs.map((x: { orgId: string; canConnect: boolean }) => [x.orgId, x.canConnect])).toEqual([
      [o.RaviB.orgId, true],
      [o.RaviA.orgId, true],
      [o.RaviC.orgId, false],
    ]);

    const { POST: accept } = await import("@/app/api/invitations/[token]/accept/route");
    const params = () => ({ params: Promise.resolve({ token: inv.token }) });
    expect(((await accept(req(), params())) as Response).status).toBe(409);
    // An organization he does not belong to is refused.
    expect(((await accept(req({ recipientOrgId: o.Zephyrstone.orgId }), params())) as Response).status).toBe(403);
    // Choosing A (admin there) connects A only.
    const r = await ((await accept(req({ recipientOrgId: o.RaviA.orgId }), params())) as Response).json();
    expect(r.recipientOrganization.id).toBe(o.RaviA.orgId);
    expect((await link(o.Alpha.orgId, o.RaviA.orgId))?.status).toBe("approved");
    expect(await link(o.Alpha.orgId, o.RaviB.orgId)).toBeUndefined();
    expect(await link(o.Alpha.orgId, o.RaviC.orgId)).toBeUndefined();
    // Used up: it cannot be accepted again for another organization.
    expect(((await accept(req({ recipientOrgId: o.RaviB.orgId }), params())) as Response).status).toBe(410);
  });
});

describe("email invitations and people who are only members", () => {
  it("are shown to them; accepting asks which organization, and a member's one gets it as a request", async () => {
    const email = `later-${crypto.randomUUID().slice(0, 8)}@example.test`;
    expect((await invite("adminAlpha", { email })).body.isEmailInvitation).toBe(true);
    const [inv] = await db.raw`select id, token from invitations where email = ${email}`;
    // They sign up and join another company as a regular member.
    const id = crypto.randomUUID();
    await db.raw`insert into profiles (user_id, email) values (${id}, ${email})`;
    await db.raw`insert into memberships (org_id, user_id, role, status) values (${o.Zephyrbuild.orgId}, ${id}, 'member', 'active')`;
    h.user = { id, email };
    const { GET: mine } = await import("@/app/api/invitations/route");
    const listed = await ((await mine(req())) as Response).json();
    expect((listed.invitations as Array<{ id: string }>).map((i) => i.id)).toContain(inv.id);

    const { POST: accept } = await import("@/app/api/invitations/[token]/accept/route");
    const params = { params: Promise.resolve({ token: inv.token }) };
    // Without a choice: nothing is sent anywhere automatically.
    const noChoice = (await accept(req(), params)) as Response;
    expect(noChoice.status).toBe(409);
    expect((await noChoice.json()).code).toBe("org_selection_required");
    // Choosing the organization they only work in: a request its owners/admins answer.
    const chose = await ((await accept(req({ recipientOrgId: o.Zephyrbuild.orgId }), { params: Promise.resolve({ token: inv.token }) })) as Response).json();
    expect(chose.requestSent).toBe(true);
    const links = await db.raw`select status from org_delegation_links where source_org_id = ${o.Alpha.orgId} and target_org_id = ${o.Zephyrbuild.orgId}`;
    expect(links.map((l: { status: string }) => l.status)).toEqual(["pending"]);
  });
});

describe("a partner's members see only the shared tasks assigned to them", () => {
  it("no partner list, no owner's shared board, and the sharer's name without its details", async () => {
    // Alpha shares a task with Zephyr Stone (accepted); a Zephyr Stone member is assigned to it.
    await answer("adminZephyrstone", (await link(o.Alpha.orgId, o.Zephyrstone.orgId))!.id, "approved");
    const [{ id: subtaskId }] = await db.raw`select s.id from tasks s join task_delegations d on d.task_id = s.id
      where d.delegated_to_org_id = ${o.Zephyrstone.orgId} and s.title = 'Shared through the directory'`;
    await db.raw`insert into company_profiles (org_id, company_name, company_email, gst_number) values (${o.Alpha.orgId}, 'Alpha Pvt Ltd', 'alpha@corp.test', '29AAAAA0000A1Z5')
      on conflict (org_id) do nothing`;
    const stoneMember = await addPerson("stoneMember", "Zephyrstone", "member");
    await addPerson("stoneOther", "Zephyrstone", "member");
    const [{ id: edgeId }] = await db.raw`select id from task_delegations where task_id = ${subtaskId}`;
    await db.raw`insert into task_assignees (task_id, user_id, delegation_id, source_org_id) values (${subtaskId}, ${stoneMember}, ${edgeId}, ${o.Zephyrstone.orgId})`;

    const { GET: taskGet } = await import("@/app/api/tasks/[taskId]/route");
    const read = async (label: string) => {
      as(label);
      const res = (await taskGet(req(), { params: Promise.resolve({ taskId: subtaskId }) })) as Response;
      return { status: res.status, body: await res.json() };
    };
    // Admin: the sharer's company details.
    const admin = await read("adminZephyrstone");
    expect(admin.status).toBe(200);
    expect(admin.body.task.upstreamCustomer?.email).toBe("alpha@corp.test");
    // Assigned member: the task, and only the sharer's name.
    const member = await read("stoneMember");
    expect(member.status).toBe(200);
    expect(member.body.task.upstreamCustomer?.name).toBe("Org Alpha");
    expect(member.body.task.upstreamCustomer?.email ?? null).toBeNull();
    expect(member.body.task.upstreamCustomer?.gstin ?? null).toBeNull();
    // Unassigned member: nothing.
    expect((await read("stoneOther")).status).toBe(404);

    // No list of collaborators for members.
    as("stoneMember");
    const { GET: partners } = await import("@/app/api/collaborations/route");
    const list = await ((await partners(req(undefined, "http://x/api/collaborations"))) as Response).json();
    expect(list.partners ?? []).toEqual([]);

    // The owner side: Alpha's member cannot open Alpha's shared board for the partner.
    const { loadOwnerPartnershipBoard } = await import("@/lib/tasks/partnership-boards");
    const { db: appDb } = await import("@/data/store");
    const [{ board_id: sharedBoard }] = await db.raw`select board_id from tasks where id = ${subtaskId}`;
    expect(await loadOwnerPartnershipBoard(appDb as never, { userId: who.memberAlpha.id, callerOrgId: o.Alpha.orgId, boardId: sharedBoard })).toBeNull();
    expect(await loadOwnerPartnershipBoard(appDb as never, { userId: o.Alpha.adminUserId, callerOrgId: o.Alpha.orgId, boardId: sharedBoard })).not.toBeNull();
  });
});
