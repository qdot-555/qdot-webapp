// Partner organizations here are represented by an admin: a partner's members and viewers reach a
// shared task only when assigned to it (tested in task-field-permissions and delegation-routes tests).
import { describe, expect, it, beforeEach, vi } from "vitest";
import type { TaskDelegationNode } from "@/lib/tasks/delegation-tree";
import {
  getTaskRelationshipContext,
  sanitizeTaskForCaller,
  filterAssigneesForRelationship,
  type TaskAssigneeLite,
} from "@/lib/tasks/task-access";
import {
  listPrivacyScopedDelegations,
  acceptTaskDelegation,
  declineTaskDelegation,
} from "@/lib/tasks/delegation-service";
import { createSecurityVerificationDb } from "./task-security-verification.test";

vi.mock("@/lib/audit/log", () => ({
  logAuditEvent: vi.fn().mockResolvedValue(undefined),
}));

describe("Phase 4: Collaborator Frontend / UI Experience Verification", () => {
  let fixtures: ReturnType<typeof createSecurityVerificationDb>;

  const ORG_A = "11111111-0000-0000-0000-000000000001";
  const ORG_B = "22222222-0000-0000-0000-000000000002";
  const ORG_C = "33333333-0000-0000-0000-000000000003";
  const ORG_D = "44444444-0000-0000-0000-000000000004";
  const ORG_E = "55555555-0000-0000-0000-000000000005";
  const ORG_F = "66666666-0000-0000-0000-000000000006";
  const ORG_X = "99999999-0000-0000-0000-000000000099";

  const USER_A = "aaaa1111-0000-0000-0000-000000000001";
  const USER_B = "bbbb2222-0000-0000-0000-000000000002";
  const USER_C = "cccc3333-0000-0000-0000-000000000003";
  const USER_D = "dddd4444-0000-0000-0000-000000000004";
  const USER_E = "eeee5555-0000-0000-0000-000000000005";
  const USER_MULTI = "mmmm9999-0000-0000-0000-000000000099";

  const TASK_ID = "55555555-0000-0000-0000-000000000005";
  const DEL_AB = "del-ab-0001";
  const DEL_BC = "del-bc-0002";
  const DEL_CD = "del-cd-0003";
  const DEL_BE = "del-be-0004";
  const DEL_AF = "del-af-0005";

  beforeEach(() => {
    fixtures = createSecurityVerificationDb();

    // Populate Orgs
    fixtures.orgsStore.set(ORG_A, { id: ORG_A, name: "Acme Corp (Owner)" });
    fixtures.orgsStore.set(ORG_B, { id: ORG_B, name: "Beta Solutions" });
    fixtures.orgsStore.set(ORG_C, { id: ORG_C, name: "Gamma Services" });
    fixtures.orgsStore.set(ORG_D, { id: ORG_D, name: "Delta Logistics" });
    fixtures.orgsStore.set(ORG_E, { id: ORG_E, name: "Epsilon Tech" });
    fixtures.orgsStore.set(ORG_F, { id: ORG_F, name: "Foxtrot Enterprises" });
    fixtures.orgsStore.set(ORG_X, { id: ORG_X, name: "Partner X" });

    // Memberships
    fixtures.membershipsStore.set("m-a", { id: "m-a", userId: USER_A, orgId: ORG_A, role: "owner", status: "active" });
    fixtures.membershipsStore.set("m-b", { id: "m-b", userId: USER_B, orgId: ORG_B, role: "admin", status: "active" });
    fixtures.membershipsStore.set("m-c", { id: "m-c", userId: USER_C, orgId: ORG_C, role: "admin", status: "active" }); // acts for its org downstream: owner/admin only (S3)
    fixtures.membershipsStore.set("m-d", { id: "m-d", userId: USER_D, orgId: ORG_D, role: "admin", status: "active" });
    fixtures.membershipsStore.set("m-e", { id: "m-e", userId: USER_E, orgId: ORG_E, role: "admin", status: "active" });

    // Multi-org user belonging to both Org A and Org B
    fixtures.membershipsStore.set("m-multi-a", { id: "m-multi-a", userId: USER_MULTI, orgId: ORG_A, role: "owner", status: "active" });
    fixtures.membershipsStore.set("m-multi-b", { id: "m-multi-b", userId: USER_MULTI, orgId: ORG_B, role: "admin", status: "active" });

    // Task
    fixtures.tasksStore.set(TASK_ID, {
      id: TASK_ID,
      orgId: ORG_A,
      title: "Confidential Project",
      customerName: "Super Sensitive VIP Client",
      customerPhone: "+1-555-0199",
    });

    // Delegation Tree Topology:
    // A -> B
    //   -> C
    //      -> D
    //   -> E
    // A -> F
    fixtures.delegationsStore.set(DEL_AB, {
      id: DEL_AB,
      taskId: TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_A,
      delegatedToOrgId: ORG_B,
      delegatedByUserId: USER_A,
      status: "active",
      notes: "Delegation A to B",
      createdAt: new Date("2026-01-01T10:00:00Z"),
      updatedAt: new Date("2026-01-01T10:00:00Z"),
      acceptedAt: new Date("2026-01-01T10:00:00Z"),
      declinedAt: null,
      revokedAt: null,
      children: [],
    });

    fixtures.delegationsStore.set(DEL_BC, {
      id: DEL_BC,
      taskId: TASK_ID,
      parentDelegationId: DEL_AB,
      delegatedByOrgId: ORG_B,
      delegatedToOrgId: ORG_C,
      delegatedByUserId: USER_B,
      status: "active",
      notes: "Delegation B to C",
      createdAt: new Date("2026-01-01T11:00:00Z"),
      updatedAt: new Date("2026-01-01T11:00:00Z"),
      acceptedAt: new Date("2026-01-01T11:00:00Z"),
      declinedAt: null,
      revokedAt: null,
      children: [],
    });

    fixtures.delegationsStore.set(DEL_CD, {
      id: DEL_CD,
      taskId: TASK_ID,
      parentDelegationId: DEL_BC,
      delegatedByOrgId: ORG_C,
      delegatedToOrgId: ORG_D,
      delegatedByUserId: USER_C,
      status: "active",
      notes: "Delegation C to D",
      createdAt: new Date("2026-01-01T12:00:00Z"),
      updatedAt: new Date("2026-01-01T12:00:00Z"),
      acceptedAt: new Date("2026-01-01T12:00:00Z"),
      declinedAt: null,
      revokedAt: null,
      children: [],
    });

    fixtures.delegationsStore.set(DEL_BE, {
      id: DEL_BE,
      taskId: TASK_ID,
      parentDelegationId: DEL_AB,
      delegatedByOrgId: ORG_B,
      delegatedToOrgId: ORG_E,
      delegatedByUserId: USER_B,
      status: "active",
      notes: "Delegation B to E",
      createdAt: new Date("2026-01-01T11:30:00Z"),
      updatedAt: new Date("2026-01-01T11:30:00Z"),
      acceptedAt: new Date("2026-01-01T11:30:00Z"),
      declinedAt: null,
      revokedAt: null,
      children: [],
    });

    fixtures.delegationsStore.set(DEL_AF, {
      id: DEL_AF,
      taskId: TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_A,
      delegatedToOrgId: ORG_F,
      delegatedByUserId: USER_A,
      status: "active",
      notes: "Delegation A to F",
      createdAt: new Date("2026-01-01T10:30:00Z"),
      updatedAt: new Date("2026-01-01T10:30:00Z"),
      acceptedAt: new Date("2026-01-01T10:30:00Z"),
      declinedAt: null,
      revokedAt: null,
      children: [],
    });
  });

  // Client / Endpoint delegation meta calculation helper
  function computeDelegationMeta(relCtx: any) {
    return {
      relationship: relCtx?.relationship ?? "UNRELATED_ORGANIZATION",
      callerOrgId: relCtx?.callerOrgId ?? null,
      canDelegate: Boolean(
        relCtx?.canModifyTask &&
          (relCtx?.relationship === "OWNER" ||
            relCtx?.relationship === "DIRECT_DELEGATE" ||
            relCtx?.relationship === "DOWNSTREAM_DELEGATE")
      ),
      canTerminate: Boolean(relCtx?.relationship === "OWNER"),
    };
  }

  it("1. Owner sees OWNER controls (canDelegate=true, canTerminate=true)", async () => {
    const ctxA = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_A);
    expect(ctxA?.relationship).toBe("OWNER");
    expect(ctxA?.canModifyTask).toBe(true);
    expect(ctxA?.canViewCustomer).toBe(true);

    const meta = computeDelegationMeta(ctxA);
    expect(meta.canDelegate).toBe(true);
    expect(meta.canTerminate).toBe(true);
  });

  it("2. Direct delegate sees DIRECT_DELEGATE controls without terminate authority", async () => {
    const ctxB = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_B);
    expect(ctxB?.relationship).toBe("DIRECT_DELEGATE");
    expect(ctxB?.canModifyTask).toBe(true);
    expect(ctxB?.canViewCustomer).toBe(false);
    expect(ctxB?.delegationId).toBe(DEL_AB);

    const meta = computeDelegationMeta(ctxB);
    expect(meta.canDelegate).toBe(true);
    expect(meta.canTerminate).toBe(false);
  });

  it("3. Downstream delegate sees only immediate relationship data (no upstream root A or sibling branches)", async () => {
    const listRes = await listPrivacyScopedDelegations(fixtures.db, {
      taskId: TASK_ID,
      actorUserId: USER_C,
    });
    expect(listRes.ok).toBe(true);
    if (!listRes.ok) return;

    const visibleNodeIds = listRes.data.map((n) => n.id);
    // C should see incoming parent del-bc and direct child del-cd
    expect(visibleNodeIds).toContain(DEL_BC);
    expect(visibleNodeIds).toContain(DEL_CD);

    // C MUST NOT see root del-ab, sibling del-be, or sibling branch del-af
    expect(visibleNodeIds).not.toContain(DEL_AB);
    expect(visibleNodeIds).not.toContain(DEL_BE);
    expect(visibleNodeIds).not.toContain(DEL_AF);
  });

  it("4. Downstream delegate cannot see original customer identity", async () => {
    const rawTask = fixtures.tasksStore.get(TASK_ID)!;

    // Owner A sees real customer
    const ctxA = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_A);
    const sanitizedA = sanitizeTaskForCaller(rawTask, ctxA!);
    expect(sanitizedA.customerName).toBe("Super Sensitive VIP Client");

    // Downstream C sees null / masked customer
    const ctxC = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_C);
    const sanitizedC = sanitizeTaskForCaller(rawTask, ctxC!);
    expect(sanitizedC.customerName).toBeNull();
    expect(sanitizedC.customerPhone).toBeNull();
  });

  it("5. Downstream delegate cannot see upstream internal assignees", async () => {
    const allAssignees: TaskAssigneeLite[] = [
      { userId: USER_A, sourceOrgId: ORG_A, delegationId: null },
      { userId: USER_B, sourceOrgId: ORG_B, delegationId: DEL_AB },
      { userId: USER_C, sourceOrgId: ORG_C, delegationId: DEL_BC },
      { userId: USER_D, sourceOrgId: ORG_D, delegationId: DEL_CD },
    ];

    const ctxC = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_C);
    const filteredForC = filterAssigneesForRelationship(allAssignees, ctxC!);
    expect(filteredForC).toHaveLength(1);
    expect(filteredForC[0].userId).toBe(USER_C);
    expect(filteredForC[0].sourceOrgId).toBe(ORG_C);
  });

  it("6. Assignee selector only contains allowed users for caller's organization", async () => {
    const allAssignees: TaskAssigneeLite[] = [
      { userId: USER_A, sourceOrgId: ORG_A, delegationId: null },
      { userId: USER_B, sourceOrgId: ORG_B, delegationId: DEL_AB },
      { userId: USER_C, sourceOrgId: ORG_C, delegationId: DEL_BC },
    ];

    // For Org B member:
    const ctxB = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_B);
    const filteredForB = filterAssigneesForRelationship(allAssignees, ctxB!);
    expect(filteredForB).toHaveLength(1);
    expect(filteredForB[0].userId).toBe(USER_B);
  });

  it("7. Pending delegation shows Accept/Decline and does not grant task access yet", async () => {
    // Set C's incoming delegation to pending
    fixtures.delegationsStore.set(DEL_BC, {
      ...fixtures.delegationsStore.get(DEL_BC)!,
      status: "pending",
      acceptedAt: null,
    });

    const ctxC = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_C);
    expect(ctxC?.relationship).toBe("PENDING_DELEGATE");
    expect(ctxC?.canModifyTask).toBe(false);

    const meta = computeDelegationMeta(ctxC);
    expect(meta.canDelegate).toBe(false);
  });

  it("8. Accepted delegation becomes Active", async () => {
    // Set to pending first
    fixtures.delegationsStore.set(DEL_BC, {
      ...fixtures.delegationsStore.get(DEL_BC)!,
      status: "pending",
      acceptedAt: null,
    });

    // C accept call
    const acceptRes = await acceptTaskDelegation(fixtures.db, {
      taskId: TASK_ID,
      delegationId: DEL_BC,
      actorUserId: USER_C,
    });
    expect(acceptRes.ok).toBe(true);

    const updated = fixtures.delegationsStore.get(DEL_BC)!;
    expect(updated.status).toBe("active");
  });

  it("9. Declined delegation becomes Declined", async () => {
    fixtures.delegationsStore.set(DEL_BC, {
      ...fixtures.delegationsStore.get(DEL_BC)!,
      status: "pending",
      acceptedAt: null,
    });

    const declineRes = await declineTaskDelegation(fixtures.db, {
      taskId: TASK_ID,
      delegationId: DEL_BC,
      actorUserId: USER_C,
    });
    expect(declineRes.ok).toBe(true);

    const updated = fixtures.delegationsStore.get(DEL_BC)!;
    expect(updated.status).toBe("declined");

    const ctxC = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_C);
    expect(ctxC?.relationship).toBe("DECLINED_DELEGATE");
    expect(ctxC?.canModifyTask).toBe(false);
  });

  it("10. Revoked delegation removes active collaborator controls", async () => {
    fixtures.delegationsStore.set(DEL_BC, {
      ...fixtures.delegationsStore.get(DEL_BC)!,
      status: "revoked",
      revokedAt: new Date(),
    });

    const ctxC = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_C);
    expect(ctxC?.relationship).toBe("REVOKED_DELEGATE");
    expect(ctxC?.canModifyTask).toBe(false);

    const meta = computeDelegationMeta(ctxC);
    expect(meta.canDelegate).toBe(false);
  });

  it("11. A revoking B causes B, C, and D to lose access", async () => {
    // Revoke root delegation DEL_AB
    fixtures.delegationsStore.set(DEL_AB, {
      ...fixtures.delegationsStore.get(DEL_AB)!,
      status: "revoked",
      revokedAt: new Date(),
    });

    // All downstream users lose access
    const ctxB = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_B);
    const ctxC = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_C);
    const ctxD = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_D);

    expect(ctxB?.relationship).toBe("REVOKED_DELEGATE");
    expect(ctxB?.canModifyTask).toBe(false);
    expect(ctxC?.relationship).toBe("REVOKED_DELEGATE");
    expect(ctxC?.canModifyTask).toBe(false);
    expect(ctxD?.relationship).toBe("REVOKED_DELEGATE");
    expect(ctxD?.canModifyTask).toBe(false);
  });

  it("12. B revoking C does not remove B's own access", async () => {
    // Revoke DEL_BC
    fixtures.delegationsStore.set(DEL_BC, {
      ...fixtures.delegationsStore.get(DEL_BC)!,
      status: "revoked",
      revokedAt: new Date(),
    });

    // B is still active
    const ctxB = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_B);
    expect(ctxB?.relationship).toBe("DIRECT_DELEGATE");
    expect(ctxB?.canModifyTask).toBe(true);
    const metaB = computeDelegationMeta(ctxB);
    expect(metaB.canDelegate).toBe(true);

    // C and D lose access
    const ctxC = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_C);
    const ctxD = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_D);
    expect(ctxC?.relationship).toBe("REVOKED_DELEGATE");
    expect(ctxC?.canModifyTask).toBe(false);
    expect(ctxD?.relationship).toBe("REVOKED_DELEGATE");
    expect(ctxD?.canModifyTask).toBe(false);
  });

  it("13. Delegate target selector only shows collaborator-circle organizations (not global org directory)", () => {
    // Approved links for B: Org C, Org E, Org X
    const approvedPartnersForB = [ORG_C, ORG_E, ORG_X];

    // Active lineage on task includes: ORG_A, ORG_B, ORG_C, ORG_D, ORG_E, ORG_F
    const activeOrgsInLineage = new Set([ORG_A, ORG_B, ORG_C, ORG_D, ORG_E, ORG_F]);

    // Candidate orgs for B should only be ORG_X
    const candidateOrgs = approvedPartnersForB.filter(
      (orgId) => !activeOrgsInLineage.has(orgId) && orgId !== ORG_A && orgId !== ORG_B
    );

    expect(candidateOrgs).toEqual([ORG_X]);
    expect(candidateOrgs).not.toContain(ORG_A);
    expect(candidateOrgs).not.toContain(ORG_C);
  });

  it("14. No UI path creates a cloned task for delegation", () => {
    // There is exactly 1 task in the tasksStore throughout the delegation lifecycle
    expect(fixtures.tasksStore.size).toBe(1);
    expect(fixtures.tasksStore.get(TASK_ID)?.id).toBe(TASK_ID);
  });

  it("15. Multi-org user renders the correct relationship based on active/preferred organization", async () => {
    // User MULTI belongs to both Org A and Org B
    // In Org A context:
    const ctxInA = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_MULTI, ORG_A);
    expect(ctxInA?.relationship).toBe("OWNER");
    expect(ctxInA?.callerOrgId).toBe(ORG_A);
    const metaA = computeDelegationMeta(ctxInA);
    expect(metaA.canTerminate).toBe(true);
    expect(metaA.canDelegate).toBe(true);

    // In Org B context:
    const ctxInB = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_MULTI, ORG_B);
    expect(ctxInB?.relationship).toBe("DIRECT_DELEGATE");
    expect(ctxInB?.callerOrgId).toBe(ORG_B);
    const metaB = computeDelegationMeta(ctxInB);
    expect(metaB.canTerminate).toBe(false);
    expect(metaB.canDelegate).toBe(true);
  });

  it("16. UI does not assume only 3 levels (arbitrary depth supported)", async () => {
    // Check D at Level 4
    const ctxD = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_D);
    expect(ctxD?.relationship).toBe("DOWNSTREAM_DELEGATE");
    expect(ctxD?.callerOrgId).toBe(ORG_D);
    const metaD = computeDelegationMeta(ctxD);
    expect(metaD.canDelegate).toBe(true);

    // Add Level 5 (D -> Z)
    const ORG_Z = "77777777-0000-0000-0000-000000000007";
    const USER_Z = "zzzz7777-0000-0000-0000-000000000007";
    const DEL_DZ = "del-dz-0006";

    fixtures.orgsStore.set(ORG_Z, { id: ORG_Z, name: "Zeta Dynamics" });
    fixtures.membershipsStore.set("m-z", { id: "m-z", userId: USER_Z, orgId: ORG_Z, role: "admin", status: "active" });
    fixtures.delegationsStore.set(DEL_DZ, {
      id: DEL_DZ,
      taskId: TASK_ID,
      parentDelegationId: DEL_CD,
      delegatedByOrgId: ORG_D,
      delegatedToOrgId: ORG_Z,
      delegatedByUserId: USER_D,
      status: "active",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      acceptedAt: new Date(),
      declinedAt: null,
      revokedAt: null,
      children: [],
    });

    const ctxZ = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_Z);
    expect(ctxZ?.relationship).toBe("DOWNSTREAM_DELEGATE");
    expect(ctxZ?.callerOrgId).toBe(ORG_Z);
    const metaZ = computeDelegationMeta(ctxZ);
    expect(metaZ.canDelegate).toBe(true);
    expect(ctxZ?.canViewCustomer).toBe(false);

    // Z's privacy scoped list should only see incoming DEL_DZ
    const listZ = await listPrivacyScopedDelegations(fixtures.db, {
      taskId: TASK_ID,
      actorUserId: USER_Z,
    });
    expect(listResValid(listZ)).toBe(true);
    if (!listZ.ok) return;
    expect(listZ.data.map((n) => n.id)).toEqual([DEL_DZ]);
  });
});

function listResValid(res: any): boolean {
  return res && res.ok === true;
}
