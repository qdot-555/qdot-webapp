import { describe, expect, it } from "vitest";
import { getTaskRelationshipContext } from "@/lib/tasks/task-access";
import { canUserViewTask } from "@/lib/tasks/visibility";
import { canViewAllTasks, type OrgMembershipRole } from "@/lib/auth/roles";
import { makeFakeDb, type FakeQuery } from "../../helpers/fake-db";

// One policy for single-task access inside the task's own organization, the
// same one the board list applies (restrictTasksWhere): owners and admins see
// every task; members, viewers and collaborators only tasks they are assigned
// to (collaborators also tasks delegated to an organization they belong to).

const ORG_A = "00000000-0000-4000-8000-00000000000a";
const ORG_B = "00000000-0000-4000-8000-00000000000b";
const TASK = "00000000-0000-4000-8000-0000000000f1";
const USER = "00000000-0000-4000-8000-0000000000e1";

type Setup = {
  memberships: Array<{ orgId: string; role: OrgMembershipRole }>;
  assigned?: boolean;
  delegations?: Array<{ id: string; to: string; status: string }>;
};

function dbFor({ memberships, assigned = false, delegations = [] }: Setup) {
  return makeFakeDb((q: FakeQuery) => {
    if (q.table === "tasks") return [{ id: TASK, orgId: ORG_A, workspaceId: "ws-a", boardId: "board-a" }];
    if (q.table === "memberships") return memberships;
    if (q.table === "task_assignees") return assigned ? [{ userId: USER }] : [];
    if (q.table === "task_delegations")
      return delegations.map((d) => ({
        id: d.id, taskId: TASK, parentDelegationId: null, delegatedByOrgId: ORG_A, delegatedToOrgId: d.to,
        delegatedByUserId: "u", status: d.status, notes: null, createdAt: new Date(), updatedAt: new Date(), revokedAt: null,
      }));
    return [];
  });
}

describe("owner-organization roles: single-task access follows the board-list policy", () => {
  const roles: OrgMembershipRole[] = ["owner", "admin", "member", "viewer", "collaborator"];

  for (const role of roles) {
    for (const assigned of [false, true]) {
      const expected = canViewAllTasks(role) || assigned;
      it(`${role}, ${assigned ? "assigned" : "unassigned"} → ${expected ? "can" : "cannot"} view`, async () => {
        const db = dbFor({ memberships: [{ orgId: ORG_A, role }], assigned });
        const ctx = await getTaskRelationshipContext(db, TASK, USER);
        expect(ctx?.canViewTask).toBe(expected);
        expect(await canUserViewTask(db, { taskId: TASK, userId: USER, role })).toBe(expected);
      });
    }
  }

  it("owner and admin keep full rights on unassigned tasks", async () => {
    for (const role of ["owner", "admin"] as const) {
      const ctx = await getTaskRelationshipContext(dbFor({ memberships: [{ orgId: ORG_A, role }] }), TASK, USER);
      expect(ctx).toMatchObject({ relationship: "OWNER", canViewTask: true, canModifyTask: true, canViewCustomer: true });
    }
  });

  it("an unassigned member gets no rights at all (not OWNER, no customers)", async () => {
    const ctx = await getTaskRelationshipContext(dbFor({ memberships: [{ orgId: ORG_A, role: "member" }] }), TASK, USER);
    expect(ctx?.relationship).not.toBe("OWNER");
    expect(ctx).toMatchObject({
      canViewTask: false, canModifyTask: false, canViewCustomer: false, canViewInternalAssignees: false,
      canComment: false, canAccessAttachments: false,
    });
  });

  it("an assigned member is OWNER with modify rights", async () => {
    const ctx = await getTaskRelationshipContext(dbFor({ memberships: [{ orgId: ORG_A, role: "member" }], assigned: true }), TASK, USER);
    expect(ctx).toMatchObject({ relationship: "OWNER", canViewTask: true, canModifyTask: true, canViewCustomer: true });
  });

  it("an assigned viewer can view but not modify", async () => {
    const ctx = await getTaskRelationshipContext(dbFor({ memberships: [{ orgId: ORG_A, role: "viewer" }], assigned: true }), TASK, USER);
    expect(ctx).toMatchObject({ relationship: "OWNER", canViewTask: true, canModifyTask: false });
  });

  it("an assigned collaborator-role member can view but not see customers (board shows them none)", async () => {
    const ctx = await getTaskRelationshipContext(dbFor({ memberships: [{ orgId: ORG_A, role: "collaborator" }], assigned: true }), TASK, USER);
    expect(ctx).toMatchObject({ canViewTask: true, canViewCustomer: false });
  });

  it("asking for the owner org explicitly does not bypass the assignment rule", async () => {
    const ctx = await getTaskRelationshipContext(dbFor({ memberships: [{ orgId: ORG_A, role: "member" }] }), TASK, USER, ORG_A);
    expect(ctx?.canViewTask).toBe(false);
  });

  it("an unassigned owner-org member who also belongs to an active delegate org resolves as that delegate", async () => {
    const db = dbFor({
      memberships: [{ orgId: ORG_A, role: "member" }, { orgId: ORG_B, role: "admin" }],
      delegations: [{ id: "d1", to: ORG_B, status: "active" }],
    });
    const ctx = await getTaskRelationshipContext(db, TASK, USER);
    expect(ctx).toMatchObject({ relationship: "DIRECT_DELEGATE", callerOrgId: ORG_B, canViewTask: true, canViewCustomer: false });
  });

  it("an unassigned member acting in another org's context is unrelated to the task there", async () => {
    const db = dbFor({ memberships: [{ orgId: ORG_A, role: "member" }, { orgId: ORG_B, role: "admin" }] });
    const ctx = await getTaskRelationshipContext(db, TASK, USER, ORG_B);
    expect(ctx).toMatchObject({ relationship: "UNRELATED_ORGANIZATION", callerOrgId: ORG_B, canViewTask: false });
  });

  it("the workspace role passed to canUserViewTask cannot widen access past the relationship check", async () => {
    // A member whose workspace role is reported as admin elsewhere must still be bound by the org membership.
    const db = dbFor({ memberships: [{ orgId: ORG_A, role: "member" }] });
    expect(await canUserViewTask(db, { taskId: TASK, userId: USER, role: "admin" })).toBe(false);
  });
});
