import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeFakeDb, type FakeDb, type FakeQuery } from "../helpers/fake-db";

// Delegation routes: creation needs an owner/admin and always yields a pending
// delegation; listing a task's delegations needs access to the task; the
// incoming queue is for the owners/admins who can accept or decline.

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const X = "00000000-0000-4000-8000-0000000000ee";
const TASK = "00000000-0000-4000-8000-0000000000f1";
const D_AB = "00000000-0000-4000-8000-0000000000d1";

const h = vi.hoisted(() => ({ db: null as unknown, user: "caller" }));
vi.mock("@/data/store", () => ({ db: new Proxy({}, { get: (_t, k) => (h.db as Record<string, unknown>)[k as string] }) }));
vi.mock("@/lib/auth", () => ({ getServerUser: async () => ({ id: h.user, email: "c@example.test" }) }));
vi.mock("@/lib/audit/log", () => ({ logAuditEvent: async () => {} }));
vi.mock("@/lib/notifications/create", () => ({ createNotification: async () => {}, createNotifications: async () => {} }));

function setup(memberships: Array<{ orgId: string; role: string }>, edgeStatus: string | null, assigned = false) {
  const nodes = edgeStatus
    ? [{ id: D_AB, taskId: TASK, parentDelegationId: null, delegatedByOrgId: A, delegatedToOrgId: B, delegatedByUserId: "u",
        status: edgeStatus, notes: null, createdAt: new Date(), updatedAt: new Date(), revokedAt: null }]
    : [];
  const db = makeFakeDb((q: FakeQuery) => {
    if (q.op === "execute") return [];
    if (q.op === "insert" && q.table === "task_delegations") return [{ ...(q.values as object), id: "new-delegation" }];
    if (q.table === "tasks") return [{ id: TASK, orgId: A, workspaceId: "ws-a", title: "Secret task", priority: "high", boardId: "b" }];
    if (q.table === "organizations") return [{ id: q.params[0], name: "Org" }];
    if (q.table === "org_delegation_links") return [{ id: "link", sourceOrgId: A, targetOrgId: B }];
    if (q.table === "task_assignees") return assigned ? [{ userId: h.user }] : [];
    if (q.table === "memberships") {
      const named = memberships.filter((m) => q.params.includes(m.orgId));
      return (named.length || q.params.some((p) => [A, B, X].includes(p as string)) ? named : memberships)
        .map((m) => ({ ...m, userId: h.user }));
    }
    if (q.table === "task_delegations")
      return q.sql.includes('"task_delegations"."id" =') ? nodes.filter((n) => q.params.includes(n.id)) : nodes;
    return [];
  });
  h.db = db;
  return db as FakeDb;
}

const req = (body?: unknown) => ({ json: async () => body, nextUrl: new URL(`http://x/api/tasks/${TASK}/delegations`) }) as never;
const taskParams = { params: Promise.resolve({ taskId: TASK }) };
const status = (r: unknown) => (r as { status: number }).status;
const body = (r: unknown) => (r as { json(): Promise<Record<string, unknown>> }).json();

beforeEach(() => { h.db = null; });

describe("POST /api/tasks/:id/delegations", () => {
  it("rejects an unassigned owner-org member and writes nothing", async () => {
    const db = setup([{ orgId: A, role: "member" }], null);
    const { POST } = await import("@/app/api/tasks/[taskId]/delegations/route");
    const res = await POST(req({ targetOrgId: B }), taskParams);
    expect(status(res)).toBe(403);
    expect(db.log.some((q) => q.op === "insert")).toBe(false);
  });

  it("rejects an assigned owner-org member", async () => {
    setup([{ orgId: A, role: "member" }], null, true);
    const { POST } = await import("@/app/api/tasks/[taskId]/delegations/route");
    expect(status(await POST(req({ targetOrgId: B }), taskParams))).toBe(403);
  });

  it("an owner-org admin gets a pending delegation even when asking for active", async () => {
    const db = setup([{ orgId: A, role: "admin" }], null);
    const { POST } = await import("@/app/api/tasks/[taskId]/delegations/route");
    const res = await POST(req({ targetOrgId: B, initialStatus: "active" }), taskParams);
    expect(status(res)).toBe(201);
    expect((db.log.find((q) => q.op === "insert")!.values as { status: string }).status).toBe("pending");
  });
});

describe("GET /api/tasks/:id/delegations", () => {
  const cases: Array<[string, Array<{ orgId: string; role: string }>, string | null, number]> = [
    ["owner-org admin", [{ orgId: A, role: "admin" }], "active", 200],
    ["active delegate admin", [{ orgId: B, role: "admin" }], "active", 200],
    // A partner's members and viewers reach a shared task only when assigned to it.
    ["active delegate member, not assigned", [{ orgId: B, role: "member" }], "active", 404],
    ["pending recipient", [{ orgId: B, role: "admin" }], "pending", 404],
    ["revoked recipient", [{ orgId: B, role: "admin" }], "revoked", 404],
    ["declined recipient", [{ orgId: B, role: "admin" }], "declined", 404],
    ["unrelated org", [{ orgId: X, role: "admin" }], "active", 404],
  ];
  for (const [who, memberships, edge, expected] of cases) {
    it(`${who} → ${expected}`, async () => {
      setup(memberships, edge);
      const { GET } = await import("@/app/api/tasks/[taskId]/delegations/route");
      const res = await GET(req(), taskParams);
      expect(status(res)).toBe(expected);
      if (expected !== 200) expect((await body(res)).delegations).toBeUndefined();
    });
  }

  it("active delegate member assigned to the task → 200", async () => {
    setup([{ orgId: B, role: "member" }], "active", true);
    const { GET } = await import("@/app/api/tasks/[taskId]/delegations/route");
    expect(status(await GET(req(), taskParams))).toBe(200);
  });

  it("canDelegate is false for an assigned owner-org member", async () => {
    setup([{ orgId: A, role: "member" }], null, true);
    const { GET } = await import("@/app/api/tasks/[taskId]/delegations/route");
    const b = await body(await GET(req(), taskParams));
    expect(b.ok).toBe(true);
    expect(b.canDelegate).toBe(false);
    expect(b.canTerminate).toBe(false);
  });
});

describe("GET /api/organizations/:orgId/delegations/incoming", () => {
  const params = { params: Promise.resolve({ orgId: B }) };
  it("a plain member of the recipient org cannot read the queue", async () => {
    setup([{ orgId: B, role: "member" }], "pending");
    const { GET } = await import("@/app/api/organizations/[orgId]/delegations/incoming/route");
    const res = await GET(req(), params);
    expect(status(res)).toBe(403);
    expect((await body(res)).delegations).toBeUndefined();
  });

  it("a recipient-org admin can", async () => {
    setup([{ orgId: B, role: "admin" }], "pending");
    const { GET } = await import("@/app/api/organizations/[orgId]/delegations/incoming/route");
    expect(status(await GET(req(), params))).toBe(200);
  });
});
