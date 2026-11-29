import { describe, expect, it } from "vitest";
import { editableTaskFields, getTaskRelationshipContext } from "@/lib/tasks/task-access";
import type { OrgMembershipRole } from "@/lib/auth/roles";
import { makeFakeDb, type FakeQuery } from "../../helpers/fake-db";

// Field-permission matrix (S4). Which task fields a caller may change, derived on the
// server from the caller's relationship to the task and their role in the org they act for.

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const TASK = "00000000-0000-4000-8000-0000000000f1";
const USER = "00000000-0000-4000-8000-0000000000e1";

const ALL = [
  "assigneeUserIds", "columnId", "customerIds", "delegationAttachments", "delegationReason", "description",
  "descriptionAttachments", "dueDate", "originalEstimateMinutes", "priority", "remainingEstimateMinutes", "title",
];
const DELEGATE = ["assigneeUserIds", "columnId", "delegationAttachments", "delegationReason"];
const LEGACY_COLLABORATOR = ["assigneeUserIds", "columnId", "delegationAttachments", "delegationReason"];

function ctxFor(memberships: Array<{ orgId: string; role: OrgMembershipRole }>, opts: { assigned?: boolean; edge?: string | null } = {}) {
  const { assigned = false, edge = null } = opts;
  const db = makeFakeDb((q: FakeQuery) => {
    if (q.table === "tasks") return [{ id: TASK, orgId: A, workspaceId: "ws-a", boardId: "b" }];
    if (q.table === "memberships") return memberships;
    if (q.table === "task_assignees") return assigned ? [{ userId: USER }] : [];
    if (q.table === "task_delegations")
      return edge
        ? [{ id: "d1", taskId: TASK, parentDelegationId: null, delegatedByOrgId: A, delegatedToOrgId: B, delegatedByUserId: "u",
            status: edge, notes: null, createdAt: new Date(), updatedAt: new Date(), revokedAt: null }]
        : [];
    return [];
  });
  return getTaskRelationshipContext(db, TASK, USER);
}
const fields = async (...a: Parameters<typeof ctxFor>) => [...editableTaskFields(await ctxFor(...a))].sort();

describe("editableTaskFields", () => {
  it("owner-org owner and admin may change every field", async () => {
    expect(await fields([{ orgId: A, role: "owner" }])).toEqual(ALL);
    expect(await fields([{ orgId: A, role: "admin" }])).toEqual(ALL);
  });

  it("an assigned owner-org member may change every field (existing role model)", async () => {
    expect(await fields([{ orgId: A, role: "member" }], { assigned: true })).toEqual(ALL);
  });

  it("an owner-org viewer may change nothing, assigned or not", async () => {
    expect(await fields([{ orgId: A, role: "viewer" }], { assigned: true })).toEqual([]);
    expect(await fields([{ orgId: A, role: "viewer" }])).toEqual([]);
  });

  it("an assigned legacy collaborator keeps its narrow set (status, own-team assignees, delegation note)", async () => {
    expect(await fields([{ orgId: A, role: "collaborator" }], { assigned: true })).toEqual(LEGACY_COLLABORATOR);
  });

  for (const role of ["owner", "admin", "member"] as const) {
    it(`an active delegate (${role}) may change status and own-org assignees (with a handoff note) only`, async () => {
      // Members reach a shared task only when assigned; owners and admins always.
      expect(await fields([{ orgId: B, role }], { edge: "active", assigned: role === "member" })).toEqual(DELEGATE);
    });
  }

  it("an active delegate member or viewer who is not assigned gets nothing", async () => {
    for (const role of ["member", "viewer"] as const) {
      const ctx = await ctxFor([{ orgId: B, role }], { edge: "active" });
      expect(ctx?.canViewTask).toBe(false);
      expect([...editableTaskFields(ctx)]).toEqual([]);
    }
  });

  it("an active delegate-org viewer may change the status only (Decision B)", async () => {
    const ctx = await ctxFor([{ orgId: B, role: "viewer" }], { edge: "active", assigned: true });
    expect(ctx?.canViewTask).toBe(true);
    expect(ctx?.canModifyTask).toBe(false);
    expect([...editableTaskFields(ctx)]).toEqual(["columnId"]);
  });

  for (const edge of ["pending", "declined", "revoked"]) {
    it(`a ${edge} recipient may change nothing`, async () => {
      expect(await fields([{ orgId: B, role: "admin" }], { edge })).toEqual([]);
    });
  }

  it("an unrelated org and an unassigned owner-org member may change nothing", async () => {
    expect(await fields([{ orgId: "00000000-0000-4000-8000-0000000000ee", role: "admin" }])).toEqual([]);
    expect(await fields([{ orgId: A, role: "member" }])).toEqual([]);
  });

  it("delegates never get title, customers, description, priority, dates, estimates or description files", () => {
    for (const f of ["title", "customerIds", "descriptionAttachments", "description", "priority", "dueDate", "originalEstimateMinutes", "remainingEstimateMinutes"]) expect(DELEGATE).not.toContain(f);
  });
});
