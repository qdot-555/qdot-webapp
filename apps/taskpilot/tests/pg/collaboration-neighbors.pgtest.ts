import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";

// Collaboration Stage 2 — the task's collaboration neighbours (GET /api/tasks/:id/delegations),
// on real PostgreSQL. Each organization sees only its immediate neighbours on live edges, scoped
// to its own position in the tree: the owner its root edges, a delegate its incoming edge and
// that edge's direct children. Pending children are listed as pending; revoked, declined and
// stale (live child under a revoked parent) edges are not relationships. Other branches, deeper
// hops and unrelated orgs never appear. Partner candidates are only for people who may delegate.
//
// Tree:  A→B→C→D,  B→E,  A→X,  A→P (pending),  A→Q (declined),  A→R (revoked),  B→F (revoked),
//        A→S (revoked) → S→T (still "active": stale).

const h = vi.hoisted(() => ({
  user: null as null | { id: string; email: string },
}));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<Record<string, unknown>>()), getServerUser: async () => h.user }));

const db = openTestDb();
let orgs: Awaited<ReturnType<typeof seedOrgs>>;
let board: Awaited<ReturnType<typeof seedBoard>>;
const U: Record<string, string> = {};
const ORG_KEYS = ["A", "B", "C", "D", "E", "X", "P", "Q", "R", "F", "S", "T", "Y", "Z"];
const E: Record<string, string> = {};
let taskId = "";

const as = (label: string) => { h.user = { id: U[label], email: `${label}@example.test` }; };
const req = () => ({ json: async () => ({}), nextUrl: new URL("http://x/d"), url: "http://x/d", headers: new Headers() }) as never;

async function neighbours(label: string) {
  as(label);
  const { GET } = await import("@/app/api/tasks/[taskId]/delegations/route");
  const res = (await GET(req(), { params: Promise.resolve({ taskId }) })) as Response;
  const text = await res.text();
  const body = res.status === 200 ? JSON.parse(text) : null;
  const edges = (body?.delegations ?? []) as Array<{ id: string; status: string; delegatedByOrgId: string; delegatedToOrgId: string }>;
  const name = (orgId: string) => ORG_KEYS.find((k) => orgs[k].orgId === orgId) ?? "?";
  return {
    status: res.status,
    text,
    body,
    edges: edges.map((e) => `${name(e.delegatedByOrgId)}→${name(e.delegatedToOrgId)}:${e.status}`).sort(),
  };
}
const mentions = (text: string, key: string) => text.includes(orgs[key].orgId) || text.includes(`Org ${key}"`);

beforeAll(async () => {
  orgs = await seedOrgs(db.raw, ORG_KEYS);
  for (const [s, t] of [["A", "B"], ["B", "C"], ["C", "D"], ["B", "E"], ["A", "X"], ["A", "P"], ["A", "Q"], ["A", "R"], ["B", "F"], ["A", "S"], ["S", "T"], ["B", "Z"], ["A", "Z"]]) {
    await approveLink(db.raw, orgs[s].orgId, orgs[t].orgId);
  }
  board = await seedBoard(db.raw, orgs.A.orgId);
  for (const k of ORG_KEYS) U[`admin${k}`] = orgs[k].adminUserId;
  const member = async (label: string, org: string, role: string) => {
    const id = crypto.randomUUID();
    await db.raw`insert into profiles (user_id, email) values (${id}, ${`${label}-${id.slice(0, 6)}@example.test`})`;
    await db.raw`insert into memberships (org_id, user_id, role, status) values (${orgs[org].orgId}, ${id}, ${role}, 'active')`;
    U[label] = id;
  };
  await member("memberB", "B", "member");
  await member("viewerC", "C", "viewer");
  await member("legacyA", "A", "collaborator");
  await member("aUnassigned", "A", "member");

  taskId = await board.newTask("Neighbour task");
  await db.raw`insert into task_assignees (task_id, user_id, source_org_id) values (${taskId}, ${U.legacyA}, ${orgs.A.orgId})`;
  const ins = async (key: string, by: string, to: string, parent: string | null, status = "active", revoked = false) => {
    E[key] = (await db.raw`insert into task_delegations (task_id, parent_delegation_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status, revoked_at)
      values (${taskId}, ${parent}, ${orgs[by].orgId}, ${orgs[to].orgId}, ${U.adminA}, ${status}, ${revoked ? new Date() : null}) returning id`)[0].id;
  };
  await ins("AB", "A", "B", null);
  await ins("BC", "B", "C", E.AB);
  await ins("CD", "C", "D", E.BC);
  await ins("BE", "B", "E", E.AB);
  await ins("AX", "A", "X", null);
  await ins("AP", "A", "P", null, "pending");
  await ins("AQ", "A", "Q", null, "declined");
  await ins("AR", "A", "R", null, "revoked", true);
  await ins("BF", "B", "F", E.AB, "revoked", true);
  await ins("AS", "A", "S", null, "revoked", true);
  await ins("ST", "S", "T", E.AS); // stale: active under a revoked parent
  // A partner's members and viewers reach a shared task only when assigned to it.
  await db.raw`insert into task_assignees (task_id, user_id, delegation_id, source_org_id) values (${taskId}, ${U.memberB}, ${E.AB}, ${orgs.B.orgId})`;
  await db.raw`insert into task_assignees (task_id, user_id, delegation_id, source_org_id) values (${taskId}, ${U.viewerC}, ${E.BC}, ${orgs.C.orgId})`;
});
afterAll(() => db.end());

describe("immediate neighbours only, from each org's own position", () => {
  const CASES: Array<[string, string[], string[]]> = [
    ["adminA", ["A→B:active", "A→P:pending", "A→X:active"], ["C", "D", "E", "F", "T"]], // Q, R, S are A's own partners (candidates)
    ["adminB", ["A→B:active", "B→C:active", "B→E:active"], ["D", "X", "P", "Q", "R", "S", "T"]], // F is B's own partner (candidate)
    ["memberB", ["A→B:active", "B→C:active", "B→E:active"], ["D", "X", "P", "F"]],
    ["adminC", ["B→C:active", "C→D:active"], ["A", "E", "X", "P", "F"]],
    ["viewerC", ["B→C:active", "C→D:active"], ["A", "E", "X"]],
    ["adminD", ["C→D:active"], ["A", "B", "E", "X"]],
    ["adminE", ["B→E:active"], ["A", "C", "D", "X"]],
    ["adminX", ["A→X:active"], ["B", "C", "D", "E", "P"]],
  ];
  for (const [label, expected, hidden] of CASES) {
    it(`${label} sees ${expected.join(", ")}`, async () => {
      const r = await neighbours(label);
      expect(r.status).toBe(200);
      expect(r.edges).toEqual(expected.sort());
      for (const k of hidden) expect(mentions(r.text, k), `${label} must not learn about org ${k}`).toBe(false);
    });
  }
});

describe("no relationship, no list", () => {
  for (const label of ["adminP", "adminQ", "adminR", "adminF", "adminS", "adminT", "adminY", "aUnassigned"]) {
    it(`${label}: not found`, async () => {
      const r = await neighbours(label);
      expect(r.status).toBe(404);
      for (const k of ["B", "C", "X"]) expect(mentions(r.text, k)).toBe(false);
    });
  }

  it("a legacy collaborator membership in the owner org gets no neighbours and no partner list", async () => {
    const r = await neighbours("legacyA");
    expect(r.status).toBe(200);
    expect(r.edges).toEqual([]);
    expect(r.body.candidateOrgs).toEqual([]);
    for (const k of ["B", "X", "P", "Z"]) expect(mentions(r.text, k)).toBe(false);
  });
});

describe("partner candidates are only for people who may delegate", () => {
  it("B's admin sees B's own approved partners not already active or pending on the task", async () => {
    const r = await neighbours("adminB");
    expect(r.body.canDelegate).toBe(true);
    expect((r.body.candidateOrgs as Array<{ id: string }>).map((o) => o.id).sort()).toEqual([orgs.F.orgId, orgs.Z.orgId].sort());
  });
  it("a B member (cannot delegate) gets no partner list", async () => {
    const r = await neighbours("memberB");
    expect(r.body.canDelegate).toBe(false);
    expect(r.body.candidateOrgs).toEqual([]);
    expect(mentions(r.text, "Z")).toBe(false);
  });
});
