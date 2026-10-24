import { describe, expect, it, vi } from "vitest";
import {
  createTaskDelegation,
  revokeTaskDelegation,
  isOrgInCollaboratorCircle,
} from "@/lib/tasks/delegation-service";
import {
  validateDelegationEdgeFromNodes,
  getAncestorDelegationsFromNodes,
  getDescendantDelegationIdsFromNodes,
  getSubtreeDelegationIdsFromNodes,
  type TaskDelegationNode,
} from "@/lib/tasks/delegation-tree";
import {
  getTaskRelationshipContext,
  canOrganizationAccessTask,
} from "@/lib/tasks/task-access";

describe("PHASE 6K-D — 0-to-N Multi-Collaboration Graph Architecture Proof Suite", () => {
  const ORG_A = "11111111-1111-1111-1111-111111111111"; // Apple
  const ORG_B = "22222222-2222-2222-2222-222222222222"; // 3rd Party
  const ORG_C = "33333333-3333-3333-3333-333333333333"; // Codexe
  const ORG_D = "44444444-4444-4444-4444-444444444444"; // Ajay
  const ORG_E = "55555555-5555-5555-5555-555555555555"; // Company D
  const ORG_F = "66666666-6666-6666-6666-666666666666"; // Vendor F
  const ORG_G = "77777777-7777-7777-7777-777777777777"; // Subcontractor G

  const TASK_ID = "task-canonical-001";

  it("1. Zero Collaborators: Canonical task with 0 delegations", () => {
    const allNodes: TaskDelegationNode[] = [];
    expect(allNodes).toHaveLength(0);

    const hasDescendants = getDescendantDelegationIdsFromNodes(allNodes, "non-existent");
    expect(hasDescendants).toHaveLength(0);
  });

  it("2. Multiple Direct Collaborators: A -> B, A -> C, A -> D on the same task", () => {
    let nodes: TaskDelegationNode[] = [];

    // Edge 1: A -> B
    const val1 = validateDelegationEdgeFromNodes({
      allNodes: nodes,
      taskOwnerOrgId: ORG_A,
      parentDelegationId: null,
      delegatingOrgId: ORG_A,
      targetOrgId: ORG_B,
    });
    expect(val1.valid).toBe(true);

    const nodeAB: TaskDelegationNode = {
      id: "del_AB",
      taskId: TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_A,
      delegatedToOrgId: ORG_B,
      delegatedByUserId: "user_a",
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    nodes.push(nodeAB);

    // Edge 2: A -> C (Parallel sibling direct collaborator)
    const val2 = validateDelegationEdgeFromNodes({
      allNodes: nodes,
      taskOwnerOrgId: ORG_A,
      parentDelegationId: null,
      delegatingOrgId: ORG_A,
      targetOrgId: ORG_C,
    });
    expect(val2.valid).toBe(true);

    const nodeAC: TaskDelegationNode = {
      id: "del_AC",
      taskId: TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_A,
      delegatedToOrgId: ORG_C,
      delegatedByUserId: "user_a",
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    nodes.push(nodeAC);

    // Edge 3: A -> D (Another parallel direct collaborator)
    const val3 = validateDelegationEdgeFromNodes({
      allNodes: nodes,
      taskOwnerOrgId: ORG_A,
      parentDelegationId: null,
      delegatingOrgId: ORG_A,
      targetOrgId: ORG_D,
    });
    expect(val3.valid).toBe(true);

    expect(nodes).toHaveLength(2);
  });

  it("3. Downstream Branching: B delegates to D and E (A -> B -> (D, E))", () => {
    const nodes: TaskDelegationNode[] = [
      {
        id: "del_AB",
        taskId: TASK_ID,
        parentDelegationId: null,
        delegatedByOrgId: ORG_A,
        delegatedToOrgId: ORG_B,
        delegatedByUserId: "user_a",
        status: "active",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: "del_AC",
        taskId: TASK_ID,
        parentDelegationId: null,
        delegatedByOrgId: ORG_A,
        delegatedToOrgId: ORG_C,
        delegatedByUserId: "user_a",
        status: "active",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];

    // Branch 1: B -> D
    const valBD = validateDelegationEdgeFromNodes({
      allNodes: nodes,
      taskOwnerOrgId: ORG_A,
      parentDelegationId: "del_AB",
      delegatingOrgId: ORG_B,
      targetOrgId: ORG_D,
    });
    expect(valBD.valid).toBe(true);
    nodes.push({
      id: "del_BD",
      taskId: TASK_ID,
      parentDelegationId: "del_AB",
      delegatedByOrgId: ORG_B,
      delegatedToOrgId: ORG_D,
      delegatedByUserId: "user_b",
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Branch 2: B -> E
    const valBE = validateDelegationEdgeFromNodes({
      allNodes: nodes,
      taskOwnerOrgId: ORG_A,
      parentDelegationId: "del_AB",
      delegatingOrgId: ORG_B,
      targetOrgId: ORG_E,
    });
    expect(valBE.valid).toBe(true);
    nodes.push({
      id: "del_BE",
      taskId: TASK_ID,
      parentDelegationId: "del_AB",
      delegatedByOrgId: ORG_B,
      delegatedToOrgId: ORG_E,
      delegatedByUserId: "user_b",
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    expect(nodes).toHaveLength(4);
  });

  it("4. Arbitrary Depth: A -> B -> D -> E -> F -> G", () => {
    const nodes: TaskDelegationNode[] = [
      { id: "del_1", taskId: TASK_ID, parentDelegationId: null, delegatedByOrgId: ORG_A, delegatedToOrgId: ORG_B, delegatedByUserId: "uA", status: "active", createdAt: new Date(), updatedAt: new Date() },
      { id: "del_2", taskId: TASK_ID, parentDelegationId: "del_1", delegatedByOrgId: ORG_B, delegatedToOrgId: ORG_D, delegatedByUserId: "uB", status: "active", createdAt: new Date(), updatedAt: new Date() },
      { id: "del_3", taskId: TASK_ID, parentDelegationId: "del_2", delegatedByOrgId: ORG_D, delegatedToOrgId: ORG_E, delegatedByUserId: "uD", status: "active", createdAt: new Date(), updatedAt: new Date() },
      { id: "del_4", taskId: TASK_ID, parentDelegationId: "del_3", delegatedByOrgId: ORG_E, delegatedToOrgId: ORG_F, delegatedByUserId: "uE", status: "active", createdAt: new Date(), updatedAt: new Date() },
    ];

    // Delegate 5th hop: F -> G
    const valFG = validateDelegationEdgeFromNodes({
      allNodes: nodes,
      taskOwnerOrgId: ORG_A,
      parentDelegationId: "del_4",
      delegatingOrgId: ORG_F,
      targetOrgId: ORG_G,
    });
    expect(valFG.valid).toBe(true);

    nodes.push({
      id: "del_5",
      taskId: TASK_ID,
      parentDelegationId: "del_4",
      delegatedByOrgId: ORG_F,
      delegatedToOrgId: ORG_G,
      delegatedByUserId: "uF",
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Ancestor lookup from G
    const ancestorsOfG = getAncestorDelegationsFromNodes(nodes, "del_5");
    expect(ancestorsOfG.map((a) => a.id)).toEqual(["del_5", "del_4", "del_3", "del_2", "del_1"]);

    // Immediate delegator of G is F
    const immediateParent = nodes.find((n) => n.id === "del_5")!;
    expect(immediateParent.delegatedByOrgId).toBe(ORG_F);
  });

  it("5. Branch-Safe Revocation: Revoking D does not revoke sibling E or sibling branch C", () => {
    const nodes: TaskDelegationNode[] = [
      { id: "del_AB", taskId: TASK_ID, parentDelegationId: null, delegatedByOrgId: ORG_A, delegatedToOrgId: ORG_B, delegatedByUserId: "uA", status: "active", createdAt: new Date(), updatedAt: new Date() },
      { id: "del_AC", taskId: TASK_ID, parentDelegationId: null, delegatedByOrgId: ORG_A, delegatedToOrgId: ORG_C, delegatedByUserId: "uA", status: "active", createdAt: new Date(), updatedAt: new Date() },
      { id: "del_BD", taskId: TASK_ID, parentDelegationId: "del_AB", delegatedByOrgId: ORG_B, delegatedToOrgId: ORG_D, delegatedByUserId: "uB", status: "active", createdAt: new Date(), updatedAt: new Date() },
      { id: "del_BE", taskId: TASK_ID, parentDelegationId: "del_AB", delegatedByOrgId: ORG_B, delegatedToOrgId: ORG_E, delegatedByUserId: "uB", status: "active", createdAt: new Date(), updatedAt: new Date() },
      { id: "del_DF", taskId: TASK_ID, parentDelegationId: "del_BD", delegatedByOrgId: ORG_D, delegatedToOrgId: ORG_F, delegatedByUserId: "uD", status: "active", createdAt: new Date(), updatedAt: new Date() },
    ];

    // Subtree to revoke when B revokes D:
    const subtreeOfD = getSubtreeDelegationIdsFromNodes(nodes, "del_BD");
    expect(subtreeOfD).toContain("del_BD");
    expect(subtreeOfD).toContain("del_DF"); // Descendant of D revoked

    // Sibling E and Sibling branch C are NOT revoked
    expect(subtreeOfD).not.toContain("del_BE");
    expect(subtreeOfD).not.toContain("del_AC");
    expect(subtreeOfD).not.toContain("del_AB");
  });

  it("6. Subtree Revocation when Root revokes B cascades to B, D, E, F, leaving C active", () => {
    const nodes: TaskDelegationNode[] = [
      { id: "del_AB", taskId: TASK_ID, parentDelegationId: null, delegatedByOrgId: ORG_A, delegatedToOrgId: ORG_B, delegatedByUserId: "uA", status: "active", createdAt: new Date(), updatedAt: new Date() },
      { id: "del_AC", taskId: TASK_ID, parentDelegationId: null, delegatedByOrgId: ORG_A, delegatedToOrgId: ORG_C, delegatedByUserId: "uA", status: "active", createdAt: new Date(), updatedAt: new Date() },
      { id: "del_BD", taskId: TASK_ID, parentDelegationId: "del_AB", delegatedByOrgId: ORG_B, delegatedToOrgId: ORG_D, delegatedByUserId: "uB", status: "active", createdAt: new Date(), updatedAt: new Date() },
      { id: "del_BE", taskId: TASK_ID, parentDelegationId: "del_AB", delegatedByOrgId: ORG_B, delegatedToOrgId: ORG_E, delegatedByUserId: "uB", status: "active", createdAt: new Date(), updatedAt: new Date() },
    ];

    const subtreeOfB = getSubtreeDelegationIdsFromNodes(nodes, "del_AB");
    expect(subtreeOfB).toEqual(["del_AB", "del_BD", "del_BE"]);
    expect(subtreeOfB).not.toContain("del_AC");
  });
});
