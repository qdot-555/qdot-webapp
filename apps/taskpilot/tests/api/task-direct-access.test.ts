import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { OrgMembershipRole } from "@/lib/auth/roles";
import { makeFakeDb, type FakeDb, type FakeQuery } from "../helpers/fake-db";

// Direct URL / API access inside the task's own organization must follow the
// same policy as the board: owners and admins see every task, members and
// viewers only the tasks they are assigned to.

const h = vi.hoisted(() => ({
  db: null as FakeDb | null,
  user: { id: "caller", email: "caller@example.test" },
  workspaceRole: "member" as string,
  ctx: null as unknown,
}));

vi.mock("@/data/store", () => ({
  db: new Proxy({}, { get: (_t, k) => (h.db as unknown as Record<string, unknown>)[k as string] }),
}));
vi.mock("@/lib/auth", () => ({
  getServerUser: async () => h.user,
  getUserContext: async () => h.ctx,
  validateWorkspaceAccess: async (_u: string, workspaceId: string) => ({
    workspaceId, workspaceName: "WS A", workspaceType: "organization", orgId: ORG_A, role: h.workspaceRole,
  }),
  canWriteInWorkspace: (r: string) => ["owner", "admin", "member"].includes(r),
}));
vi.mock("@/lib/audit/log", () => ({ logAuditEvent: async () => {} }));
vi.mock("@/lib/notifications/create", () => ({ createNotification: async () => {}, createNotifications: async () => {} }));
vi.mock("@/lib/files/index-writer", () => ({
  deleteExplorerEntriesForTask: async () => {},
  indexAttachmentsAfterCommit: async () => {},
  syncExplorerForTaskCustomers: async () => {},
}));
vi.mock("@/lib/tasks/customers", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  loadTaskCustomersByTaskIds: async (_db: unknown, ids: string[]) =>
    new Map(ids.map((id) => [id, [{ id: "cust-1", customerName: "Confidential Customer" }]])),
}));
vi.mock("@/lib/tasks/assignees", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  loadTaskAssigneesByTaskIds: async () => new Map(),
}));
vi.mock("@/app/tasks/[taskId]/TaskDetailClient", () => ({ TaskDetailClient: (p: unknown) => ({ rendered: p }) }));
vi.mock("@/components/access/BoardAccessDenied", () => ({ default: (p: unknown) => ({ denied: p }) }));

const ORG_A = "00000000-0000-4000-8000-00000000000a";
const TASK = "00000000-0000-4000-8000-0000000000f1";
const COL = "00000000-0000-4000-8000-0000000000c1";

function setCaller(role: OrgMembershipRole, assigned: boolean) {
  h.workspaceRole = role;
  h.ctx = { id: h.user.id, activeWorkspace: { id: "ws-a", orgId: ORG_A, role, name: "WS A" } };
  h.db = makeFakeDb((q: FakeQuery) => {
    if (q.table === "tasks")
      return [{ id: TASK, orgId: ORG_A, workspaceId: "ws-a", boardId: "board-a", columnId: COL, title: "t", description: null, completedAt: null }];
    if (q.table === "memberships") return [{ orgId: ORG_A, role, userId: h.user.id, displayName: "Caller", avatarUrl: null }];
    if (q.table === "task_assignees") return assigned ? [{ userId: h.user.id }] : [];
    if (q.table === "columns") return [{ columnKind: "active", boardId: "board-a" }];
    return [];
  });
}

const req = (body?: unknown, url = `http://x/api/tasks/${TASK}`) =>
  new NextRequest(
    url,
    body !== undefined
      ? {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }
      : undefined
  );
const params = { params: Promise.resolve({ taskId: TASK }) };

beforeEach(() => { h.db = null; });

describe("GET /api/tasks/:id", () => {
  for (const role of ["member", "viewer"] as const) {
    it(`unassigned ${role} gets 404 and no task or customer data`, async () => {
      setCaller(role, false);
      const { GET } = await import("@/app/api/tasks/[taskId]/route");
      const res = (await GET(req(), params)) as unknown as { status: number; json(): Promise<Record<string, unknown>> };
      const body = await res.json();
      expect(res.status).toBe(404);
      expect(body.task).toBeUndefined();
    });
  }

  it("assigned member gets 200 with customers", async () => {
    setCaller("member", true);
    const { GET } = await import("@/app/api/tasks/[taskId]/route");
    const res = (await GET(req(), params)) as unknown as { status: number; json(): Promise<any> };
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.relationship).toBe("OWNER");
    expect(body.task.customers).toHaveLength(1);
  });

  it("assigned viewer gets 200 but canModifyTask=false", async () => {
    setCaller("viewer", true);
    const { GET } = await import("@/app/api/tasks/[taskId]/route");
    const body = await ((await GET(req(), params)) as unknown as { json(): Promise<any> }).json();
    expect(body.ok).toBe(true);
    expect(body.canModifyTask).toBe(false);
  });

  it("unassigned admin still gets 200", async () => {
    setCaller("admin", false);
    const { GET } = await import("@/app/api/tasks/[taskId]/route");
    expect(((await GET(req(), params)) as unknown as { status: number }).status).toBe(200);
  });
});

describe("PATCH /api/tasks/:id", () => {
  it("unassigned member gets 404 and nothing is written", async () => {
    setCaller("member", false);
    const { PATCH } = await import("@/app/api/tasks/[taskId]/route");
    const res = (await PATCH(req({ title: "hijacked", customerIds: [] }), params)) as unknown as { status: number };
    expect(res.status).toBe(404);
    expect(h.db!.log.some((q) => q.op !== "select")).toBe(false);
  });

  it("assigned member can update", async () => {
    setCaller("member", true);
    const { PATCH } = await import("@/app/api/tasks/[taskId]/route");
    const res = (await PATCH(req({ priority: "high" }), params)) as unknown as { status: number };
    expect(res.status).toBe(200);
    expect(h.db!.log.some((q) => q.op === "update" && q.table === "tasks")).toBe(true);
  });

  it("unassigned admin can update", async () => {
    setCaller("admin", false);
    const { PATCH } = await import("@/app/api/tasks/[taskId]/route");
    expect(((await PATCH(req({ priority: "high" }), params)) as unknown as { status: number }).status).toBe(200);
  });
});

describe("DELETE /api/tasks/:id", () => {
  it("unassigned member gets 404 and nothing is deleted", async () => {
    setCaller("member", false);
    const { DELETE } = await import("@/app/api/tasks/[taskId]/route");
    const res = (await DELETE(req(), params)) as unknown as { status: number };
    expect(res.status).toBe(404);
    expect(h.db!.log.some((q) => q.op === "delete")).toBe(false);
  });
});

describe("/tasks/:id page", () => {
  it("unassigned member is shown access denied", async () => {
    setCaller("member", false);
    const { default: Page } = await import("@/app/tasks/[taskId]/page");
    const el = (await Page({ params: Promise.resolve({ taskId: TASK }) })) as unknown as { props: Record<string, unknown> };
    expect(el.props).toMatchObject({ reason: "no_access", resource: "task" });
  });

  it("assigned member gets the task", async () => {
    setCaller("member", true);
    const { default: Page } = await import("@/app/tasks/[taskId]/page");
    const el = (await Page({ params: Promise.resolve({ taskId: TASK }) })) as unknown as { props: { task?: { id: string } } };
    expect(el.props.task?.id).toBe(TASK);
  });
});

describe("GET /api/tasks/:id/delegations", () => {
  it("unassigned member cannot list the task's delegations", async () => {
    setCaller("member", false);
    const { GET } = await import("@/app/api/tasks/[taskId]/delegations/route");
    const res = (await GET(req(), params)) as unknown as { status: number; json(): Promise<Record<string, unknown>> };
    expect(res.status).toBe(404);
    expect((await res.json()).delegations).toBeUndefined();
  });

  it("unassigned admin can", async () => {
    setCaller("admin", false);
    const { GET } = await import("@/app/api/tasks/[taskId]/delegations/route");
    expect(((await GET(req(), params)) as unknown as { status: number }).status).toBe(200);
  });
});
