import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { openTestDb, seedBoard, seedOrgs } from "./race-db";
import { _resetRateLimitForTests } from "@/lib/auth/rate-limit";

// Collaborators screen on real PostgreSQL, through the real routes:
// * the email a partnership request was sent to is remembered (migration 0084) and shown only to
//   the organization that sent it; the other organization stays unnamed until it accepts;
// * someone with no organization who accepts a plain (not from a task) collaborator invitation is
//   connected once they create one, and the inviter sees it as accepted meanwhile;
// * the collaborator details screen: contacts, company details and tasks each way, for owners
//   and admins of the two organizations only.

const h = vi.hoisted(() => ({ user: null as null | { id: string; email: string }, orgId: null as null | string }));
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
const req = (body?: unknown, url = "http://x/api") =>
  ({ json: async () => body, get body() { return body === undefined ? null : new Response(JSON.stringify(body)).body; }, nextUrl: new URL(url), url, headers: new Headers() }) as never;

let o: Awaited<ReturnType<typeof seedOrgs>>;
const who: Record<string, { id: string; email: string }> = {};
// "adminX" / "memberX" act in org X.
const as = (label: string) => {
  h.user = who[label];
  h.orgId = o[label.replace(/^(admin|member)/, "")]?.orgId ?? null;
};
const emailOf = async (userId: string) => (await db.raw`select email from profiles where user_id = ${userId}`)[0].email as string;

async function inviteByEmail(label: string, orgId: string, email: string) {
  as(label);
  _resetRateLimitForTests();
  await db.raw`delete from api_rate_limit_buckets`; // the limits are counted in the database now
  const { POST } = await import("@/app/api/organizations/[orgId]/delegation-links/route");
  const res = (await POST(req({ email }), { params: Promise.resolve({ orgId }) })) as Response;
  return { status: res.status, body: await res.json() };
}
async function settingsList(label: string, orgId: string) {
  as(label);
  const { GET } = await import("@/app/api/organizations/[orgId]/delegation-links/route");
  const res = (await GET(req(), { params: Promise.resolve({ orgId }) })) as Response;
  return res.json();
}
async function details(label: string, orgId: string, linkId: string) {
  as(label);
  const { GET } = await import("@/app/api/organizations/[orgId]/delegation-links/[linkId]/route");
  const res = (await GET(req(undefined, "http://x/api?back=/settings/team/collaborators/x"), {
    params: Promise.resolve({ orgId, linkId }),
  })) as Response;
  return { status: res.status, body: await res.json() };
}
async function patchLink(label: string, orgId: string, linkId: string, status: "approved" | "revoked") {
  as(label);
  const { PATCH } = await import("@/app/api/organizations/[orgId]/delegation-links/[linkId]/route");
  const res = (await PATCH(req({ status }), { params: Promise.resolve({ orgId, linkId }) })) as Response;
  return { status: res.status, body: await res.json() };
}
async function collaborate(label: string, taskId: string, targetOrgId: string) {
  as(label);
  const { POST } = await import("@/app/api/tasks/[taskId]/collaborations/route");
  const res = (await POST(req({ targetOrgId }), { params: Promise.resolve({ taskId }) })) as Response;
  return { status: res.status, body: await res.json() };
}
const link = async (s: string, t: string) =>
  (await db.raw`select id, status, invited_email from org_delegation_links where source_org_id = ${s} and target_org_id = ${t}`)[0] as
    | { id: string; status: string; invited_email: string | null }
    | undefined;

beforeAll(async () => {
  o = await seedOrgs(db.raw, ["A", "B", "C"]);
  for (const k of Object.keys(o)) who[`admin${k}`] = { id: o[k].adminUserId, email: await emailOf(o[k].adminUserId) };
});
afterAll(() => db.end());

describe("the email a request was sent to", () => {
  let linkId = "";

  it("is remembered and shown to the sender only, with the other organization still unnamed", async () => {
    const sent = await inviteByEmail("adminA", o.A.orgId, who.adminB.email.toUpperCase());
    expect(sent.status).toBe(200);
    const l = (await link(o.A.orgId, o.B.orgId))!;
    expect(l.status).toBe("pending");
    expect(l.invited_email).toBe(who.adminB.email);
    linkId = l.id;

    const mine = (await settingsList("adminA", o.A.orgId)).links.find((x: { id: string }) => x.id === linkId);
    expect(mine.invitedEmail).toBe(who.adminB.email);
    expect(mine.partnerOrg.name).toBe("Invited organization");

    const theirs = (await settingsList("adminB", o.B.orgId)).links.find((x: { id: string }) => x.id === linkId);
    expect(theirs.invitedEmail).toBeNull();
  });

  it("the details screen of an unanswered request shows the email and nothing about the organization", async () => {
    const res = await details("adminA", o.A.orgId, linkId);
    expect(res.status).toBe(200);
    expect(res.body.details.partner).toBeNull();
    expect(res.body.details.link.invitedEmail).toBe(who.adminB.email);
    expect(res.body.details.company).toBeNull();
    expect(res.body.details.partnerAdmins).toEqual([]);
  });

  it("the receiving side sees who asked, not its company details or tasks", async () => {
    const res = await details("adminB", o.B.orgId, linkId);
    expect(res.status).toBe(200);
    expect(res.body.details.partner.name).toBe("Org A");
    expect(res.body.details.requestedBy.side).toBe("partner");
    expect(res.body.details.company).toBeNull();
    expect(res.body.details.link.invitedEmail).toBeNull();
  });
});

describe("collaborator details once connected", () => {
  let linkId = "";
  let sharedTask = "";
  let board: Awaited<ReturnType<typeof seedBoard>>;

  beforeAll(async () => {
    linkId = (await link(o.A.orgId, o.B.orgId))!.id;
    expect((await patchLink("adminB", o.B.orgId, linkId, "approved")).status).toBe(200);
    await db.raw`insert into company_profiles (org_id, company_name, company_email, company_phone, website, gst_number)
      values (${o.B.orgId}, 'B Pvt Ltd', 'hello@b.test', '+91 90000 00000', 'b.test', '29ABCDE1234F1Z5')`;
    board = await seedBoard(db.raw, o.A.orgId);
    // A collaboration starts in To Do.
    await db.raw`update columns set column_kind = 'backlog' where id = ${board.columnId}`;
    sharedTask = await board.newTask("Shared with B");
    const started = await collaborate("adminA", sharedTask, o.B.orgId);
    expect(started.status, JSON.stringify(started.body)).toBe(201);
  });

  it("shows both contacts with their side, the partner's company details and admins", async () => {
    const res = await details("adminA", o.A.orgId, linkId);
    expect(res.status).toBe(200);
    const d = res.body.details;
    expect(d.partner.name).toBe("Org B");
    expect(d.requestedBy).toMatchObject({ email: who.adminA.email, side: "us" });
    expect(d.approvedBy).toMatchObject({ email: who.adminB.email, side: "partner" });
    expect(d.company).toMatchObject({ companyName: "B Pvt Ltd", email: "hello@b.test", gstNumber: "29ABCDE1234F1Z5" });
    expect(d.partnerAdmins.map((p: { email: string }) => p.email)).toEqual([who.adminB.email]);
    // Never the tax / identity verification internals.
    expect(Object.keys(d.company).filter((k) => /^pan|identity|verified/i.test(k))).toEqual([]);
  });

  it("lists the task shared each way: invited for the sender, waiting for the receiver", async () => {
    const a = (await details("adminA", o.A.orgId, linkId)).body.details;
    expect(a.sharedWithPartner).toHaveLength(1);
    expect(a.sharedWithPartner[0]).toMatchObject({ title: "Shared with B", state: "invited" });
    expect(a.sharedWithPartner[0].href).toContain(`/tasks/${sharedTask}/split?with=`);
    expect(a.sharedWithPartner[0].href).toContain("&back=");
    expect(a.sharedWithUs).toEqual([]);

    const b = (await details("adminB", o.B.orgId, linkId)).body.details;
    expect(b.sharedWithUs).toHaveLength(1);
    expect(b.sharedWithUs[0]).toMatchObject({ state: "invited", href: null });
    expect(b.sharedWithPartner).toEqual([]);
  });

  it("a declined task disappears for the receiver and stays on the sender's list", async () => {
    const t = await board.newTask("Declined by B");
    const started = await collaborate("adminA", t, o.B.orgId);
    const delegationId = started.body.delegation.id as string;
    as("adminB");
    const { POST } = await import("@/app/api/tasks/[taskId]/delegations/[delegationId]/decline/route");
    const res = (await POST(req({ reason: "Not now" }), {
      params: Promise.resolve({ taskId: started.body.subtaskId, delegationId }),
    })) as Response;
    expect(res.status).toBe(200);

    const a = (await details("adminA", o.A.orgId, linkId)).body.details;
    expect(a.sharedWithPartner.find((x: { title: string }) => x.title === "Declined by B")).toMatchObject({
      state: "declined",
      endedReason: "Not now",
    });
    const b = (await details("adminB", o.B.orgId, linkId)).body.details;
    expect(b.sharedWithUs.find((x: { title: string }) => x.title === "Declined by B")).toBeUndefined();
  });

  it("only owners and admins of the two organizations may look", async () => {
    const memberId = crypto.randomUUID();
    await db.raw`insert into profiles (user_id, email) values (${memberId}, ${`m-${memberId.slice(0, 8)}@example.test`})`;
    await db.raw`insert into memberships (org_id, user_id, role, status) values (${o.A.orgId}, ${memberId}, 'member', 'active')`;
    who.memberA = { id: memberId, email: `m-${memberId.slice(0, 8)}@example.test` };
    expect((await details("memberA", o.A.orgId, linkId)).status).toBe(403);
    // C is not part of this partnership.
    expect((await details("adminC", o.C.orgId, linkId)).status).toBe(404);
  });
});

describe("accepting a plain collaborator invitation before having an organization", () => {
  it("stays waiting, and connects (remembering the email) once they create their organization", async () => {
    const email = `solo-${crypto.randomUUID().slice(0, 8)}@example.test`;
    const sent = await inviteByEmail("adminC", o.C.orgId, email);
    expect(sent.body.isEmailInvitation).toBe(true);
    const [inv] = await db.raw`select id, token from invitations where email = ${email}`;

    const userId = crypto.randomUUID();
    await db.raw`insert into profiles (user_id, email) values (${userId}, ${email})`;
    h.user = { id: userId, email };
    const { POST: accept } = await import("@/app/api/invitations/[token]/accept/route");
    const accepted = await ((await accept(req(), { params: Promise.resolve({ token: inv.token }) })) as Response).json();
    expect(accepted).toMatchObject({ ok: true, awaitingOrganization: true });
    const [row] = await db.raw`select status, archived_at from invitations where id = ${inv.id}`;
    expect(row.status).toBe("accepted");
    expect(row.archived_at).toBeNull();

    // The inviter sees it as accepted and waiting; the invitee is told what is left to do.
    const pending = (await settingsList("adminC", o.C.orgId)).pendingEmailInvitations.find((x: { id: string }) => x.id === inv.id);
    expect(pending).toMatchObject({ email, awaitingOrganization: true });
    h.user = { id: userId, email };
    const { GET: mine } = await import("@/app/api/invitations/route");
    const own = await ((await mine(req())) as Response).json();
    expect(own.awaitingOrganization).toEqual([{ id: inv.id, organizationName: "Org C" }]);

    // Creating the organization connects it.
    const { POST: createOrg } = await import("@/app/api/organizations/route");
    const created = await ((await createOrg(req({ name: "Solo Co", countryCode: "IN" }) as never)) as Response).json();
    expect(created.ok, JSON.stringify(created)).toBe(true);
    const l = (await link(o.C.orgId, created.organization.id))!;
    expect(l.status).toBe("approved");
    expect(l.invited_email).toBe(email);
    const [after] = await db.raw`select archived_at from invitations where id = ${inv.id}`;
    expect(after.archived_at).not.toBeNull();
    expect(
      (await settingsList("adminC", o.C.orgId)).pendingEmailInvitations.find((x: { id: string }) => x.id === inv.id)
    ).toBeUndefined();
  });
});
