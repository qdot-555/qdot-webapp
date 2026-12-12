import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { makeFakeDb, type FakeDb, type FakeQuery } from "../helpers/fake-db";

// Field permissions at every mutation path (S4). Requests go straight to the route
// handlers, as a client bypassing the UI would. A rejected request writes nothing,
// including any allowed fields it carried.

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const X = "00000000-0000-4000-8000-0000000000ee";
const TASK = "00000000-0000-4000-8000-0000000000f1";
const COL = "00000000-0000-4000-8000-0000000000c1";
const BOARD = "00000000-0000-4000-8000-0000000000b1";
const OTHER_BOARD = "00000000-0000-4000-8000-0000000000b2";
const B_TEAMMATE = "00000000-0000-4000-8000-0000000000e2";
const A_STAFF = "00000000-0000-4000-8000-0000000000e3";

type Persona = { memberships: Array<{ orgId: string; role: string }>; assigned?: boolean; edge?: string | null };
const PERSONA: Record<string, Persona> = {
  ownerAdmin: { memberships: [{ orgId: A, role: "admin" }] },
  memberAssigned: { memberships: [{ orgId: A, role: "member" }], assigned: true },
  viewerAssigned: { memberships: [{ orgId: A, role: "viewer" }], assigned: true },
  legacyCollaborator: { memberships: [{ orgId: A, role: "collaborator" }], assigned: true },
  delegateAdmin: { memberships: [{ orgId: B, role: "admin" }], edge: "active" },
  // A partner's members and viewers reach a shared task only when assigned to it.
  delegateMember: { memberships: [{ orgId: B, role: "member" }], edge: "active", assigned: true },
  delegateViewer: { memberships: [{ orgId: B, role: "viewer" }], edge: "active", assigned: true },
  pending: { memberships: [{ orgId: B, role: "admin" }], edge: "pending" },
  declined: { memberships: [{ orgId: B, role: "admin" }], edge: "declined" },
  revoked: { memberships: [{ orgId: B, role: "admin" }], edge: "revoked" },
  unrelated: { memberships: [{ orgId: X, role: "admin" }] },
};

const h = vi.hoisted(() => ({ db: null as unknown, persona: null as unknown as Persona, userId: "caller" }));
vi.mock("@/data/store", () => ({ db: new Proxy({}, { get: (_t, k) => (h.db as Record<string, unknown>)[k as string] }) }));
vi.mock("@/lib/auth", () => ({
  getServerUser: async () => ({ id: h.userId, email: "caller@example.test" }),
  validateWorkspaceAccess: async (_u: string, workspaceId: string) => {
    const m = h.persona.memberships.find((x) => x.orgId === A);
    return workspaceId === "ws-a" && m ? { workspaceId, workspaceName: "A", workspaceType: "organization", orgId: A, role: m.role } : null;
  },
  canWriteInWorkspace: (r: string) => ["owner", "admin", "member"].includes(r),
}));
vi.mock("@/lib/audit/log", () => ({ logAuditEvent: async () => {} }));
vi.mock("@/lib/notifications/create", () => ({ createNotification: async () => {}, createNotifications: async () => {} }));
vi.mock("@/lib/files/index-writer", () => ({ deleteExplorerEntriesForTask: async () => {}, indexAttachmentsAfterCommit: async () => {}, syncExplorerForTaskCustomers: async () => {} }));
vi.mock("@/lib/workflow", () => ({ isTransitionAllowed: async () => true }));
vi.mock("@/lib/tasks/move", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  moveTaskToColumn: async () => { (h.db as FakeDb).log.push({ op: "update", table: "tasks", sql: "(move)", params: [] }); },
  reindexAfterColumnChange: async () => {},
}));
vi.mock("@/lib/tasks/customers", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  loadTaskCustomersByTaskIds: async (_d: unknown, ids: string[]) => new Map(ids.map((i) => [i, [{ id: "cust-1", customerName: "Secret Customer" }]])),
  validateTaskCustomerIds: async () => null,
  syncTaskCustomers: async () => {},
}));
vi.mock("@/lib/tasks/assignees", async (orig) => ({ ...(await orig<Record<string, unknown>>()), loadTaskAssigneesByTaskIds: async () => new Map(), loadAssigneeUserIdsForTask: async () => [] }));
vi.mock("@/lib/delegation-related-changes", () => ({ getTaskSnapshotForDelegation: async () => null, buildDelegationRelatedChanges: async () => null }));
vi.mock("@/lib/delegation", () => ({ insertDelegationHistoryWithAttachments: async () => ({ attachmentIds: [] }) }));

function as(name: keyof typeof PERSONA) {
  const p = PERSONA[name];
  h.persona = p;
  h.db = makeFakeDb((q: FakeQuery) => {
    if (q.op !== "select") return q.table === "task_worklogs" ? [] : [{ id: TASK }];
    switch (q.table) {
      case "tasks":
        return [{ id: TASK, orgId: A, workspaceId: "ws-a", boardId: BOARD, columnId: COL, title: "T", description: null,
          completedAt: null, priority: "medium", position: 0, boardName: "Board", columnName: "Todo",
          originalEstimateMinutes: null, remainingEstimateMinutes: null }];
      case "memberships": {
        // own memberships for the caller; for assignee validation, the queried orgs' members
        if (q.params.includes(B_TEAMMATE)) return q.params.includes(B) ? [{ userId: B_TEAMMATE }] : [];
        if (q.params.includes(A_STAFF)) return q.params.includes(A) ? [{ userId: A_STAFF }] : [];
        const named = p.memberships.filter((m) => q.params.includes(m.orgId));
        return (named.length || q.params.some((x) => [A, B, X].includes(x as string)) ? named : p.memberships).map((m) => ({ ...m, userId: h.userId }));
      }
      case "task_assignees": return p.assigned && q.params.includes(h.userId) ? [{ userId: h.userId }] : [];
      case "task_delegations":
        return p.edge
          ? [{ id: "d1", taskId: TASK, parentDelegationId: null, delegatedByOrgId: A, delegatedToOrgId: B, delegatedByUserId: "u",
              status: p.edge, notes: null, createdAt: new Date(), updatedAt: new Date(), revokedAt: null }]
          : [];
      case "columns": return [{ id: COL, columnKind: "active", boardId: BOARD, name: "Todo", position: 0 }];
      case "boards": return [{ id: OTHER_BOARD, workspaceId: "ws-a", orgId: A }];
      default: return [];
    }
  });
  return h.db as FakeDb;
}

const req = (body?: unknown) =>
  new NextRequest(
    `http://x/api/tasks/${TASK}`,
    body !== undefined
      ? {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }
      : undefined
  );
const params = { params: Promise.resolve({ taskId: TASK }) };
const wrote = (db: FakeDb) => db.log.some((q) => q.op === "insert" || q.op === "update" || q.op === "delete");
async function patch(name: keyof typeof PERSONA, body: Record<string, unknown>) {
  const db = as(name);
  const { PATCH } = await import("@/app/api/tasks/[taskId]/route");
  const res = (await PATCH(req(body), params)) as unknown as { status: number; json(): Promise<Record<string, unknown>> };
  return { status: res.status, body: await res.json(), wrote: wrote(db) };
}

beforeEach(() => { h.db = null; });

describe("PATCH /api/tasks/:id — active delegate (owner/admin and member)", () => {
  // Decision A: collaborators change the status and their own org's assignees only.
  for (const who of ["delegateAdmin", "delegateMember"] as const) {
    it(`${who} may update columnId`, async () => {
      const r = await patch(who, { columnId: COL });
      expect(r.status).toBe(200);
      expect(r.wrote).toBe(true);
    });
  }

  const readOnly: Array<[string, unknown]> = [
    ["title", "Renamed"], ["customerIds", []], ["description", "<p>updated by delegate</p>"], ["priority", "high"],
    ["dueDate", "2026-12-01"], ["originalEstimateMinutes", 120], ["remainingEstimateMinutes", 60],
  ];
  for (const [field, value] of readOnly) {
    it(`delegateAdmin cannot update ${field}, and nothing is written`, async () => {
      const r = await patch("delegateAdmin", { [field]: value });
      expect(r.status).toBe(403);
      expect(r.wrote).toBe(false);
    });
  }

  it("delegateAdmin cannot attach description files", async () => {
    const r = await patch("delegateAdmin", { descriptionAttachments: [{ storagePath: "x/y", fileName: "f.pdf", sizeBytes: 10 }] });
    expect(r.status).toBe(403);
    expect(r.wrote).toBe(false);
  });

  it("a mixed request (allowed status + forbidden priority) is rejected whole — the status is not applied", async () => {
    const r = await patch("delegateAdmin", { columnId: COL, priority: "urgent" });
    expect(r.status).toBe(403);
    expect(String(r.body.error)).toMatch(/priority/);
    expect(r.wrote).toBe(false);
  });

  it("boardId is refused for everyone (relocation has its own route)", async () => {
    expect((await patch("delegateAdmin", { boardId: OTHER_BOARD })).status).toBe(400);
  });

  it("may assign a member of its own org", async () => {
    expect((await patch("delegateAdmin", { assigneeUserIds: [B_TEAMMATE] })).status).toBe(200);
  });

  it("may not assign a member of the owner org", async () => {
    const r = await patch("delegateAdmin", { assigneeUserIds: [A_STAFF] });
    expect(r.status).toBe(400);
    expect(r.wrote).toBe(false);
  });
});

describe("PATCH /api/tasks/:id — callers who may not edit", () => {
  for (const [who, expected] of [["pending", 404], ["declined", 404], ["revoked", 404], ["unrelated", 404]] as const) {
    it(`${who}: status change refused (${expected}) and nothing written`, async () => {
      const r = await patch(who, { columnId: COL });
      expect(r.status).toBe(expected);
      expect(r.wrote).toBe(false);
    });
  }
  it("delegate-org viewer: may change the status only (Decision B)", async () => {
    expect((await patch("delegateViewer", { columnId: COL })).status).toBe(200);
    const r = await patch("delegateViewer", { priority: "high" });
    expect(r.status).toBe(403);
    expect(r.wrote).toBe(false);
  });
  it("owner-org viewer: refused, nothing written", async () => {
    const r = await patch("viewerAssigned", { priority: "high" });
    expect(r.status).toBe(403);
    expect(r.wrote).toBe(false);
  });
});

describe("PATCH /api/tasks/:id — owner-org roles keep their rights", () => {
  for (const who of ["ownerAdmin", "memberAssigned"] as const) {
    it(`${who} may rename the task and change customers`, async () => {
      expect((await patch(who, { title: "Renamed", customerIds: [] })).status).toBe(200);
    });
  }
  it("legacy collaborator may change status but not priority (unchanged)", async () => {
    expect((await patch("legacyCollaborator", { columnId: COL })).status).toBe(200);
    const r = await patch("legacyCollaborator", { priority: "high" });
    expect(r.status).toBe(403);
    expect(r.wrote).toBe(false);
  });
});

describe("status through the move route", () => {
  const move = async (who: keyof typeof PERSONA) => {
    const db = as(who);
    const { POST } = await import("@/app/api/tasks/move/route");
    const res = (await POST(req({ boardId: BOARD, taskId: TASK, toColumnId: COL, newIndex: 0 }))) as unknown as { status: number };
    return { status: res.status, wrote: wrote(db) };
  };
  it("an active delegate member moves the shared status", async () => {
    expect((await move("delegateMember")).status).toBe(200);
  });
  it("an active delegate-org viewer moves it too (Decision B)", async () => {
    expect((await move("delegateViewer")).status).toBe(200);
  });
});

describe("alternate mutation paths stay closed to delegates", () => {
  it("DELETE", async () => {
    const db = as("delegateAdmin");
    const { DELETE } = await import("@/app/api/tasks/[taskId]/route");
    expect(((await DELETE(req(), params)) as unknown as { status: number }).status).toBe(403);
    expect(wrote(db)).toBe(false);
  });
  it("relocate to another board", async () => {
    const db = as("delegateAdmin");
    const { POST } = await import("@/app/api/tasks/[taskId]/relocate/route");
    expect(((await POST(req({ targetBoardId: OTHER_BOARD }), params)) as unknown as { status: number }).status).toBe(403);
    expect(wrote(db)).toBe(false);
  });
  it("clone", async () => {
    const db = as("delegateAdmin");
    const { POST } = await import("@/app/api/tasks/[taskId]/clone/route");
    expect(((await POST(req({}), params)) as unknown as { status: number }).status).toBe(403);
    expect(wrote(db)).toBe(false);
  });
  it("log time (which also rewrites the remaining estimate)", async () => {
    const db = as("delegateAdmin");
    const { POST } = await import("@/app/api/tasks/[taskId]/worklogs/route");
    const res = (await POST(req({ startedAt: "2026-10-17T10:00:00Z", minutesSpent: 30 }), params)) as unknown as { status: number };
    expect(res.status).toBe(403);
    expect(wrote(db)).toBe(false);
  });
});

describe("GET /api/tasks/:id reports the caller's editable fields and hides customers from delegates", () => {
  const get = async (who: keyof typeof PERSONA) => {
    as(who);
    const { GET } = await import("@/app/api/tasks/[taskId]/route");
    return ((await GET(req(), params)) as unknown as { json(): Promise<Record<string, any>> }).json();
  };
  it("active delegate admin", async () => {
    const b = await get("delegateAdmin");
    expect([...b.editableFields].sort()).toEqual(["assigneeUserIds", "columnId", "delegationAttachments", "delegationReason"]);
    expect(b.task.customers).toEqual([]);
  });
  it("active delegate-org viewer", async () => {
    const b = await get("delegateViewer");
    expect(b.editableFields).toEqual(["columnId"]);
    expect(b.canModifyTask).toBe(false); // only the status, not general edits
  });
  it("owner-org admin", async () => {
    const b = await get("ownerAdmin");
    expect(b.editableFields).toContain("title");
    expect(b.task.customers).toHaveLength(1);
  });
});
