import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";

// Collaboration Stage 4 — the organization-specific collaboration view
// (GET /api/collaborations/:orgId and /collaborations/:orgId), on real PostgreSQL.
// From the caller's active organization, a partner view exists only for an immediate neighbour
// on a live edge, and lists only tasks shared over a live edge between the two organizations
// that the caller may open. Everything else is not found: non-neighbours, pending, declined,
// revoked or stale relationships, unrelated orgs, the caller's own org, made-up ids.
//
// task1: A→B→C→D, B→E, A→X, A→P (pending), B→F (revoked)
// task2: A→X only            task3: A→B only (no A assignee)
// task4: A→S (revoked) → S→T ("active" but stale)

const h = vi.hoisted(() => ({
  user: null as null | { id: string; email: string },
  ctx: null as null | Record<string, unknown>,
}));
vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  getServerUser: async () => h.user,
  getUserContext: async () => h.ctx,
}));

const BOARD_NAME = "Acme Private Pipeline Board";
const ORG_KEYS = ["A", "B", "C", "D", "E", "X", "P", "F", "S", "T", "Y"];
const db = openTestDb();
let orgs: Awaited<ReturnType<typeof seedOrgs>>;
let board: Awaited<ReturnType<typeof seedBoard>>;
const U: Record<string, string> = {};
const W: Record<string, string> = {};
const ROLE: Record<string, [string, string]> = {};
const T: Record<string, string> = {};

function as(label: string) {
  const [orgKey, role] = ROLE[label];
  h.user = { id: U[label], email: `${label}@example.test` };
  h.ctx = { id: U[label], email: `${label}@example.test`, activeWorkspace: { id: W[orgKey], type: "organization", name: `Org ${orgKey}`, slug: null, role, orgId: orgs[orgKey].orgId } };
}
const req = (url = "http://x/api") => ({ json: async () => ({}), nextUrl: new URL(url), url, headers: new Headers() }) as never;

async function view(label: string, partner: string) {
  as(label);
  const { GET } = await import("@/app/api/collaborations/[orgId]/route");
  const orgId = orgs[partner]?.orgId ?? partner;
  const res = (await GET(req(`http://x/api/collaborations/${orgId}`), { params: Promise.resolve({ orgId }) })) as Response;
  const text = await res.text();
  const body = JSON.parse(text);
  const name = (id: string) => Object.keys(T).find((k) => T[k] === id) ?? id;
  return { status: res.status, text, body, tasks: ((body.tasks ?? []) as Array<{ id: string }>).map((t) => name(t.id)).sort() };
}
const mentions = (text: string, key: string) => text.includes(orgs[key].orgId) || text.includes(`"Org ${key}"`);

beforeAll(async () => {
  orgs = await seedOrgs(db.raw, ORG_KEYS);
  for (const [s, t] of [["A", "B"], ["B", "C"], ["C", "D"], ["B", "E"], ["A", "X"], ["A", "P"], ["B", "F"], ["A", "S"], ["S", "T"]]) {
    await approveLink(db.raw, orgs[s].orgId, orgs[t].orgId);
  }
  board = await seedBoard(db.raw, orgs.A.orgId);
  W.A = board.workspaceId;
  await db.raw`update boards set name = ${BOARD_NAME} where id = ${board.boardId}`;
  for (const k of ORG_KEYS.filter((k) => k !== "A")) W[k] = (await db.raw`insert into workspaces (type, name, org_id) values ('organization', ${`Org ${k} WS`}, ${orgs[k].orgId}) returning id`)[0].id;
  for (const k of ORG_KEYS) {
    U[`admin${k}`] = orgs[k].adminUserId;
    ROLE[`admin${k}`] = [k, "admin"];
    await db.raw`update memberships set workspace_id = ${W[k]} where org_id = ${orgs[k].orgId}`;
  }
  const member = async (label: string, org: string, role: string) => {
    const id = crypto.randomUUID();
    await db.raw`insert into profiles (user_id, email) values (${id}, ${`${label}-${id.slice(0, 6)}@example.test`})`;
    await db.raw`insert into memberships (org_id, user_id, role, status, workspace_id) values (${orgs[org].orgId}, ${id}, ${role}, 'active', ${W[org]})`;
    U[label] = id;
    ROLE[label] = [org, role];
  };
  await member("staffA", "A", "member"); // assigned to task1 only
  await member("viewerB", "B", "viewer");
  await member("legacyA", "A", "collaborator");

  const ins = async (task: string, by: string, to: string, parent: string | null, status = "active", revoked = false) =>
    (await db.raw`insert into task_delegations (task_id, parent_delegation_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status, revoked_at)
      values (${T[task]}, ${parent}, ${orgs[by].orgId}, ${orgs[to].orgId}, ${U.adminA}, ${status}, ${revoked ? new Date() : null}) returning id`)[0].id as string;
  for (const k of ["task1", "task2", "task3", "task4"]) T[k] = await board.newTask(`Partner view ${k}`);
  await db.raw`insert into task_assignees (task_id, user_id, source_org_id) values (${T.task1}, ${U.staffA}, ${orgs.A.orgId})`;
  await db.raw`insert into task_assignees (task_id, user_id, source_org_id) values (${T.task1}, ${U.legacyA}, ${orgs.A.orgId})`;
  const AB = await ins("task1", "A", "B", null);
  const BC = await ins("task1", "B", "C", AB);
  await ins("task1", "C", "D", BC);
  await ins("task1", "B", "E", AB);
  await ins("task1", "A", "X", null);
  await ins("task1", "A", "P", null, "pending");
  await ins("task1", "B", "F", AB, "revoked", true);
  await ins("task2", "A", "X", null);
  await ins("task3", "A", "B", null);
  const AS = await ins("task4", "A", "S", null, "revoked", true);
  await ins("task4", "S", "T", AS);
});
afterAll(() => db.end());

describe("immediate live neighbours, and only the tasks shared over that relationship", () => {
  const CASES: Array<[string, string, string[]]> = [
    ["adminA", "B", ["task1", "task3"]],
    ["adminA", "X", ["task1", "task2"]],
    ["staffA", "B", ["task1"]], // an owner-org member reaches only tasks assigned to them
    ["adminB", "A", ["task1", "task3"]],
    ["adminB", "C", ["task1"]],
    ["adminB", "E", ["task1"]],
    ["adminC", "B", ["task1"]],
    ["adminC", "D", ["task1"]],
    ["adminD", "C", ["task1"]],
    ["adminE", "B", ["task1"]],
    ["adminX", "A", ["task1", "task2"]],
  ];
  for (const [label, partner, tasks] of CASES) {
    it(`${label} → ${partner}: ${tasks.join(", ")}`, async () => {
      const r = await view(label, partner);
      expect(r.status).toBe(200);
      expect(r.body.partner).toEqual({ id: orgs[partner].orgId, name: `Org ${partner}` });
      expect(r.tasks).toEqual(tasks);
      // No other organization of the tree is mentioned.
      for (const k of ORG_KEYS.filter((k) => k !== partner && k !== ROLE[label][0])) {
        expect(mentions(r.text, k), `${label}→${partner} must not mention ${k}`).toBe(false);
      }
    });
  }

  it("a delegate sees the owner's tasks under a neutral board label, never the owner's board name", async () => {
    for (const [label, partner] of [["adminB", "A"], ["adminC", "B"], ["adminD", "C"]] as const) {
      const r = await view(label, partner);
      expect(r.text).not.toContain(BOARD_NAME);
    }
    expect((await view("adminA", "B")).text).toContain(BOARD_NAME); // the owner's own board (control)
  });

  it("status in the view is the canonical task status", async () => {
    const [col] = await db.raw`insert into columns (board_id, name, position, column_kind) values (${board.boardId}, 'In Progress', 1, 'active') returning id`;
    await db.raw`update tasks set column_id = ${col.id} where id = ${T.task1}`;
    for (const [label, partner] of [["adminA", "B"], ["adminB", "C"], ["adminD", "C"]] as const) {
      const t = (await view(label, partner)).body.tasks.find((x: { id: string }) => x.id === T.task1);
      expect(t.status).toBe("In Progress");
    }
    await db.raw`update tasks set column_id = ${board.columnId} where id = ${T.task1}`;
  });
});

describe("everything else is not found", () => {
  const NOT_FOUND: Array<[string, string, string]> = [
    ["adminA", "C", "not a neighbour (two hops)"],
    ["adminA", "D", "not a neighbour (three hops)"],
    ["adminB", "D", "the neighbour's neighbour"],
    ["adminB", "X", "a sibling branch"],
    ["adminA", "P", "pending relationship"],
    ["adminB", "F", "revoked relationship"],
    ["adminC", "A", "the owner, seen from downstream"],
    ["adminC", "E", "another branch"],
    ["adminT", "S", "stale edge under a revoked parent"],
    ["adminS", "T", "stale edge, from the other side"],
    ["adminY", "A", "unrelated organization"],
    ["adminA", "Y", "unrelated organization, from the owner"],
    ["adminB", "B", "the caller's own organization"],
    ["adminP", "A", "pending recipient"],
    ["legacyA", "B", "legacy collaborator membership"],
  ];
  for (const [label, partner, why] of NOT_FOUND) {
    it(`${label} → ${partner}: ${why}`, async () => {
      const r = await view(label, partner);
      expect(r.status).toBe(404);
      expect(mentions(r.text, partner)).toBe(false);
      expect(r.text).not.toContain("Partner view");
    });
  }

  it("a partner's viewer who is not assigned to any shared task sees nothing", async () => {
    expect((await view("viewerB", orgs.A.orgId)).status).toBe(404);
  });

  it("a made-up or malformed organization id", async () => {
    expect((await view("adminA", crypto.randomUUID())).status).toBe(404);
    expect((await view("adminA", "not-a-uuid")).status).toBe(404);
  });
});

describe("the page", () => {
  /** Where the page sends the caller (redirect() throws), or null when it renders. */
  async function destination(orgId: string): Promise<{ to: string | null; props: Record<string, any> | null }> {
    const { default: Page } = await import("@/app/collaborations/[orgId]/page");
    try {
      const out = (await Page({ params: Promise.resolve({ orgId }) })) as { props: Record<string, any> };
      return { to: null, props: out.props };
    } catch (err) {
      const digest = String((err as { digest?: string }).digest ?? "");
      if (!digest.startsWith("NEXT_REDIRECT")) throw err;
      return { to: digest.split(";")[2] ?? "", props: null };
    }
  }

  it("has no list of its own: a neighbour leads to its board or, for an admin, its details; otherwise not found", async () => {
    as("adminB");
    // B and C are partners with no shared board here (tasks shared the old way): B's admin is
    // sent to the collaborator's details.
    const ok = await destination(orgs.C.orgId);
    expect(ok.to).toMatch(/^\/settings\/team\/collaborators\/[0-9a-f-]{36}$/);
    const missing = await destination(orgs.D.orgId);
    expect(missing.to).toBeNull();
    expect(missing.props?.reason).toBe("not_found");
    expect(JSON.stringify(missing.props)).not.toContain(orgs.D.orgId);
  });
});

describe("follow-up: the Collaboration landing (GET /api/collaborations and /collaborations)", () => {
  async function partners(label: string) {
    as(label);
    const { GET } = await import("@/app/api/collaborations/route");
    const res = (await GET(req("http://x/api/collaborations"))) as Response;
    const text = await res.text();
    const body = JSON.parse(text);
    const key = (id: string) => ORG_KEYS.find((k) => orgs[k].orgId === id) ?? id;
    return {
      status: res.status, text, body,
      names: ((body.partners ?? []) as Array<{ id: string; relation: string }>).map((p) => `${key(p.id)}:${p.relation}`).sort(),
    };
  }
  const CASES: Array<[string, string[]]> = [
    ["adminA", ["B:downstream", "X:downstream"]],         // P is pending: not a collaborator
    // Members and viewers get no list of collaborators: they reach assigned shared tasks from
    // their dashboard and notifications.
    ["staffA", []],
    ["adminB", ["A:upstream", "C:downstream", "E:downstream"]], // F revoked: not listed
    ["viewerB", []],
    ["adminC", ["B:upstream", "D:downstream"]],
    ["adminD", ["C:upstream"]],
    ["adminX", ["A:upstream"]],
    ["adminT", []],                                         // stale edge under a revoked parent
    ["adminY", []],
    ["adminP", []],                                         // pending recipient
  ];
  for (const [label, expected] of CASES) {
    it(`${label}: ${expected.join(", ") || "none"}`, async () => {
      const r = await partners(label);
      expect(r.status).toBe(200);
      expect(r.names).toEqual(expected.sort());
      const listed = expected.map((e) => e.split(":")[0]);
      for (const k of ORG_KEYS.filter((k) => !listed.includes(k) && k !== ROLE[label][0])) {
        expect(mentions(r.text, k), `${label} must not learn about ${k}`).toBe(false);
      }
      expect(r.text).not.toContain("Partner view task"); // no task titles or staff in the list
      expect(r.text).not.toContain("@example.test");
    });
  }

  it("a legacy collaborator membership gets no collaboration list", async () => {
    const r = await partners("legacyA");
    expect([403, 404]).toContain(r.status);
    expect(mentions(r.text, "B")).toBe(false);
  });

  it("there is no landing page: /collaborations redirects to the dashboard (partners open from the dropdown)", async () => {
    const { default: Page } = await import("@/app/collaborations/page");
    for (const label of ["adminB", "adminY", "viewerB"]) {
      as(label);
      let digest = "";
      try {
        Page();
      } catch (e) {
        digest = String((e as { digest?: string }).digest ?? e);
      }
      expect(digest, label).toContain("NEXT_REDIRECT");
      expect(digest, label).toContain("/dashboard");
    }
  });
});
