import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";

// Collaboration Stage 3 — upstream organization as the collaborator's customer (display only),
// on real PostgreSQL. Tree: A→B→C→D and A→X.
// - B and X see A as their customer, C sees B, D sees C; the owner A sees none (it has its own).
// - No customer record is created for this; delegates never receive the owner's customers.
// - Delegates never receive the owner's private board name (task API, task page, org task list,
//   search, dashboard). Downstream delegates (C, D) never learn A's name or ids.

const h = vi.hoisted(() => ({
  user: null as null | { id: string; email: string },
  ctx: null as null | Record<string, unknown>,
}));
vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  getServerUser: async () => h.user,
  getUserContext: async () => h.ctx,
}));
vi.mock("@/app/tasks/[taskId]/TaskDetailClient", () => ({ TaskDetailClient: (p: unknown) => p }));

const BOARD_NAME = "Acme Private Pipeline Board";
const db = openTestDb();
let orgs: Awaited<ReturnType<typeof seedOrgs>>;
let board: Awaited<ReturnType<typeof seedBoard>>;
const U: Record<string, string> = {};
const W: Record<string, string> = {};
const ROLE: Record<string, [string, string]> = {};
let taskId = "";
let customerId = "";

function as(label: string) {
  const [orgKey, role] = ROLE[label];
  h.user = { id: U[label], email: `${label}@example.test` };
  h.ctx = {
    id: U[label], email: `${label}@example.test`, profile: { displayName: label },
    activeWorkspace: { id: W[orgKey], type: "organization", name: `Org ${orgKey}`, slug: null, role, orgId: orgs[orgKey].orgId },
  };
}
const req = (url = "http://x/api") => ({ json: async () => ({}), nextUrl: new URL(url), url, headers: new Headers() }) as never;
async function taskGet(label: string) {
  as(label);
  const { GET } = await import("@/app/api/tasks/[taskId]/route");
  const res = (await GET(req(), { params: Promise.resolve({ taskId }) })) as Response;
  const text = await res.text();
  return { status: res.status, text, body: JSON.parse(text) };
}

beforeAll(async () => {
  orgs = await seedOrgs(db.raw, ["A", "B", "C", "D", "X"]);
  for (const [s, t] of [["A", "B"], ["B", "C"], ["C", "D"], ["A", "X"]]) await approveLink(db.raw, orgs[s].orgId, orgs[t].orgId);
  board = await seedBoard(db.raw, orgs.A.orgId);
  W.A = board.workspaceId;
  await db.raw`update boards set name = ${BOARD_NAME} where id = ${board.boardId}`;
  for (const k of ["B", "C", "D", "X"]) W[k] = (await db.raw`insert into workspaces (type, name, org_id) values ('organization', ${`Org ${k} Workspace`}, ${orgs[k].orgId}) returning id`)[0].id;
  for (const k of ["A", "B", "C", "D", "X"]) {
    U[`admin${k}`] = orgs[k].adminUserId;
    ROLE[`admin${k}`] = [k, "admin"];
    await db.raw`update memberships set workspace_id = ${W[k]} where org_id = ${orgs[k].orgId}`;
  }
  taskId = await board.newTask("Upstream customer task");
  const ins = async (by: string, to: string, parent: string | null) =>
    (await db.raw`insert into task_delegations (task_id, parent_delegation_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
      values (${taskId}, ${parent}, ${orgs[by].orgId}, ${orgs[to].orgId}, ${U.adminA}, 'active') returning id`)[0].id as string;
  const AB = await ins("A", "B", null);
  const BC = await ins("B", "C", AB);
  await ins("C", "D", BC);
  await ins("A", "X", null);
  customerId = (await db.raw`insert into customers (org_id, workspace_id, customer_name, phone_number, email, created_by_user_id)
    values (${orgs.A.orgId}, ${W.A}, 'Secret Customer Ltd', '+10000000000', 'buyer@secret-customer.test', ${U.adminA}) returning id`)[0].id;
  await db.raw`insert into task_customers (task_id, customer_id) values (${taskId}, ${customerId})`;
});
afterAll(() => db.end());

const UPSTREAM: Record<string, string | null> = { adminA: null, adminB: "Org A", adminC: "Org B", adminD: "Org C", adminX: "Org A" };
const DELEGATES = ["adminB", "adminC", "adminD", "adminX"];

describe("the immediate upstream organization is the collaborator's customer", () => {
  for (const [label, upstream] of Object.entries(UPSTREAM)) {
    it(`${label}: ${upstream ?? "no upstream customer (owner keeps its own customers)"}`, async () => {
      const r = await taskGet(label);
      expect(r.status).toBe(200);
      // Only the immediate parent; these orgs have no company profile, so the card has the name only.
      expect(r.body.task.upstreamCustomer ?? null).toEqual(upstream ? { name: upstream, companyName: null, email: null, phoneNumber: null, gstin: null } : null);
      if (upstream) {
        expect(r.body.task.customers).toEqual([]);
        expect(r.text).not.toContain("Secret Customer");
        expect(r.text).not.toContain(customerId);
      } else {
        expect(r.body.task.customers.map((c: { id: string }) => c.id)).toEqual([customerId]);
      }
    });
  }

  it("no customer record is created or linked for the relationship", async () => {
    for (const label of DELEGATES) await taskGet(label);
    expect((await db.raw`select count(*)::int n from task_customers where task_id = ${taskId}`)[0].n).toBe(1);
    for (const k of ["B", "C", "D", "X"]) {
      expect((await db.raw`select count(*)::int n from customers where org_id = ${orgs[k].orgId}`)[0].n).toBe(0);
    }
  });

  it("the task page gives each delegate its upstream customer and no owner customer", async () => {
    const { default: Page } = await import("@/app/tasks/[taskId]/page");
    for (const label of DELEGATES) {
      as(label);
      const el = (await Page({ params: Promise.resolve({ taskId }) })) as { props: Record<string, any> };
      expect(el.props.upstreamCustomer).toEqual({ name: UPSTREAM[label], companyName: null, email: null, phoneNumber: null, gstin: null });
      expect(el.props.task.customers).toEqual([]);
    }
  });
});

describe("delegates never receive the owner's private board name", () => {
  for (const label of DELEGATES) {
    it(`${label}: task API, task page, org task list and search`, async () => {
      const api = await taskGet(label);
      expect(api.text).not.toContain(BOARD_NAME);

      const { default: Page } = await import("@/app/tasks/[taskId]/page");
      as(label);
      const el = (await Page({ params: Promise.resolve({ taskId }) })) as { props: Record<string, unknown> };
      expect(JSON.stringify(el.props)).not.toContain(BOARD_NAME);

      const org = ROLE[label][0];
      const { GET: orgTasks } = await import("@/app/api/organizations/[orgId]/tasks/route");
      as(label);
      const list = await ((await orgTasks(req(), { params: Promise.resolve({ orgId: orgs[org].orgId }) })) as Response).text();
      expect(list).toContain(taskId);
      expect(list).not.toContain(BOARD_NAME);

      const { taskSearchProvider } = await import("@/lib/search/server/providers/tasks");
      const results = await taskSearchProvider.search(
        { workspaceId: W[org], workspaceType: "organization", orgId: orgs[org].orgId, userId: U[label], role: "admin" },
        "Upstream customer",
        10
      );
      expect(results.map((r) => r.id)).toContain(taskId);
      expect(JSON.stringify(results)).not.toContain(BOARD_NAME);
      // Opens over the collaborator's projection of the owner's board (stage 5).
      expect(results.find((r) => r.id === taskId)!.href).toBe(`/collaborations/board/${board.boardId}?task=${taskId}`);
    });
  }

  it("the owner still sees its own board name (control)", async () => {
    const api = await taskGet("adminA");
    expect(api.text).toContain(BOARD_NAME);
  });

  it("the dashboard's Delegated to Us list shows no owner board name", async () => {
    const { default: Dashboard } = await import("@/app/dashboard/page");
    as("adminB");
    const el = await Dashboard();
    // React element trees carry back-references (_owner); serialize props only, once each.
    const seen = new WeakSet<object>();
    const text = JSON.stringify(el, (key, v) => {
      if (key === "_owner" || key === "_store" || typeof v === "function") return undefined;
      if (v && typeof v === "object") { if (seen.has(v)) return undefined; seen.add(v); }
      return v;
    });
    expect(text).toContain("Upstream customer task");
    expect(text).not.toContain(BOARD_NAME);
  });
});

describe("downstream delegates never learn the owner's identity", () => {
  for (const label of ["adminC", "adminD"]) {
    it(`${label}: no owner org name or ids in the task API or task page`, async () => {
      const api = await taskGet(label);
      expect(api.text).not.toContain(orgs.A.orgId);
      expect(api.text).not.toContain(W.A);
      expect(api.text).not.toContain('"Org A"');
      const { default: Page } = await import("@/app/tasks/[taskId]/page");
      as(label);
      const el = (await Page({ params: Promise.resolve({ taskId }) })) as { props: Record<string, unknown> };
      const props = JSON.stringify(el.props);
      expect(props).not.toContain(orgs.A.orgId);
      expect(props).not.toContain('"Org A"');
    });
  }
});
