import { describe, expect, it } from "vitest";
import {
  type TaskDelegationNode,
  getAncestorDelegationsFromNodes,
  getAncestorOrgIdsFromNodes,
  getDirectChildrenFromNodes,
  getDescendantDelegationIdsFromNodes,
  getSubtreeDelegationIdsFromNodes,
  validateDelegationEdgeFromNodes,
} from "@/lib/tasks/delegation-tree";

describe("Phase 1: Task Delegation Tree Engine & Invariants", () => {
  const TASK_ID = "00000000-0000-4000-8000-000000000001";
  const USER_ACTOR_ID = "00000000-0000-4000-8000-000000000099";

  const ORG_A = "11111111-1111-4111-8111-111111111111"; // Root Task Owner
  const ORG_B = "22222222-2222-4222-8222-222222222222"; // Tier 2 Contractor
  const ORG_C = "33333333-3333-4333-8333-333333333333"; // Tier 3 Subcontractor
  const ORG_D = "44444444-4444-4444-8444-444444444444"; // Tier 4 Agency
  const ORG_E = "55555555-5555-4555-8555-555555555555"; // Tier 5 Specialist
  const ORG_F = "66666666-6666-4666-8666-666666666666"; // Sibling branch

  const makeNode = (
    id: string,
    delegatedByOrgId: string,
    delegatedToOrgId: string,
    parentDelegationId: string | null = null,
    status: TaskDelegationNode["status"] = "active"
  ): TaskDelegationNode => ({
    id,
    taskId: TASK_ID,
    parentDelegationId,
    delegatedByOrgId,
    delegatedToOrgId,
    delegatedByUserId: USER_ACTOR_ID,
    status,
    notes: null,
    createdAt: new Date("2026-10-01T10:00:00Z"),
    updatedAt: new Date("2026-10-01T10:00:00Z"),
    revokedAt: status === "revoked" ? new Date("2026-10-02T10:00:00Z") : null,
  });

  // --------------------------------------------------------------------------
  // TEST 1: A -> B is valid
  // --------------------------------------------------------------------------
  it("TEST 1: permits root delegation from task owner A to organization B", () => {
    const allNodes: TaskDelegationNode[] = [];
    const res = validateDelegationEdgeFromNodes({
      allNodes,
      taskOwnerOrgId: ORG_A,
      parentDelegationId: null,
      delegatingOrgId: ORG_A,
      targetOrgId: ORG_B,
    });

    expect(res.valid).toBe(true);
    expect(res.code).toBeUndefined();
  });

  // --------------------------------------------------------------------------
  // TEST 2: A -> B, then B -> C is valid
  // --------------------------------------------------------------------------
  it("TEST 2: permits downstream delegation from contractor B to subcontractor C", () => {
    const nodeAB = makeNode("del-ab", ORG_A, ORG_B, null, "active");
    const allNodes = [nodeAB];

    const res = validateDelegationEdgeFromNodes({
      allNodes,
      taskOwnerOrgId: ORG_A,
      parentDelegationId: "del-ab",
      delegatingOrgId: ORG_B,
      targetOrgId: ORG_C,
    });

    expect(res.valid).toBe(true);
  });

  // --------------------------------------------------------------------------
  // TEST 3: A -> B -> C -> D -> E (Arbitrary depth) is valid
  // --------------------------------------------------------------------------
  it("TEST 3: supports arbitrary depth without hardcoded limits (5 levels: A -> B -> C -> D -> E)", () => {
    const nodeAB = makeNode("del-ab", ORG_A, ORG_B, null, "active");
    const nodeBC = makeNode("del-bc", ORG_B, ORG_C, "del-ab", "active");
    const nodeCD = makeNode("del-cd", ORG_C, ORG_D, "del-bc", "active");
    const allNodes = [nodeAB, nodeBC, nodeCD];

    const res = validateDelegationEdgeFromNodes({
      allNodes,
      taskOwnerOrgId: ORG_A,
      parentDelegationId: "del-cd",
      delegatingOrgId: ORG_D,
      targetOrgId: ORG_E,
    });

    expect(res.valid).toBe(true);
  });

  // --------------------------------------------------------------------------
  // TEST 4: A -> B and A -> C (Multiple downstream branches from root)
  // --------------------------------------------------------------------------
  it("TEST 4: permits multiple downstream branches from owner (A -> B and A -> C)", () => {
    const nodeAB = makeNode("del-ab", ORG_A, ORG_B, null, "active");
    const allNodes = [nodeAB];

    const res = validateDelegationEdgeFromNodes({
      allNodes,
      taskOwnerOrgId: ORG_A,
      parentDelegationId: null,
      delegatingOrgId: ORG_A,
      targetOrgId: ORG_C,
    });

    expect(res.valid).toBe(true);
  });

  // --------------------------------------------------------------------------
  // TEST 5: A -> B, B -> C, C -> D is valid
  // --------------------------------------------------------------------------
  it("TEST 5: permits 3-tier linear chain (A -> B -> C -> D)", () => {
    const nodeAB = makeNode("del-ab", ORG_A, ORG_B, null, "active");
    const nodeBC = makeNode("del-bc", ORG_B, ORG_C, "del-ab", "active");
    const allNodes = [nodeAB, nodeBC];

    const res = validateDelegationEdgeFromNodes({
      allNodes,
      taskOwnerOrgId: ORG_A,
      parentDelegationId: "del-bc",
      delegatingOrgId: ORG_C,
      targetOrgId: ORG_D,
    });

    expect(res.valid).toBe(true);
  });

  // --------------------------------------------------------------------------
  // TEST 6: A -> B, then B -> A is rejected
  // --------------------------------------------------------------------------
  it("TEST 6: rejects cycle back to immediate parent / task owner (A -> B -> A)", () => {
    const nodeAB = makeNode("del-ab", ORG_A, ORG_B, null, "active");
    const allNodes = [nodeAB];

    const res = validateDelegationEdgeFromNodes({
      allNodes,
      taskOwnerOrgId: ORG_A,
      parentDelegationId: "del-ab",
      delegatingOrgId: ORG_B,
      targetOrgId: ORG_A,
    });

    expect(res.valid).toBe(false);
    expect(res.code).toBe("TARGET_IS_OWNER");
  });

  // --------------------------------------------------------------------------
  // TEST 7: A -> B -> C, then C -> A is rejected
  // --------------------------------------------------------------------------
  it("TEST 7: rejects cycle back to root task owner (A -> B -> C -> A)", () => {
    const nodeAB = makeNode("del-ab", ORG_A, ORG_B, null, "active");
    const nodeBC = makeNode("del-bc", ORG_B, ORG_C, "del-ab", "active");
    const allNodes = [nodeAB, nodeBC];

    const res = validateDelegationEdgeFromNodes({
      allNodes,
      taskOwnerOrgId: ORG_A,
      parentDelegationId: "del-bc",
      delegatingOrgId: ORG_C,
      targetOrgId: ORG_A,
    });

    expect(res.valid).toBe(false);
    expect(res.code).toBe("TARGET_IS_OWNER");
  });

  // --------------------------------------------------------------------------
  // TEST 8: A -> B -> C -> D, then D -> B is rejected
  // --------------------------------------------------------------------------
  it("TEST 8: rejects cycle back to an intermediate ancestor (A -> B -> C -> D -> B)", () => {
    const nodeAB = makeNode("del-ab", ORG_A, ORG_B, null, "active");
    const nodeBC = makeNode("del-bc", ORG_B, ORG_C, "del-ab", "active");
    const nodeCD = makeNode("del-cd", ORG_C, ORG_D, "del-bc", "active");
    const allNodes = [nodeAB, nodeBC, nodeCD];

    const res = validateDelegationEdgeFromNodes({
      allNodes,
      taskOwnerOrgId: ORG_A,
      parentDelegationId: "del-cd",
      delegatingOrgId: ORG_D,
      targetOrgId: ORG_B,
    });

    expect(res.valid).toBe(false);
    expect(res.code).toBe("CYCLE_DETECTED");
  });

  // --------------------------------------------------------------------------
  // TEST 9: A -> B, second active A -> B is rejected
  // --------------------------------------------------------------------------
  it("TEST 9: rejects second active/pending relationship to the same organization (A -> B twice)", () => {
    const nodeAB = makeNode("del-ab", ORG_A, ORG_B, null, "active");
    const allNodes = [nodeAB];

    const res = validateDelegationEdgeFromNodes({
      allNodes,
      taskOwnerOrgId: ORG_A,
      parentDelegationId: null,
      delegatingOrgId: ORG_A,
      targetOrgId: ORG_B,
    });

    expect(res.valid).toBe(false);
    expect(res.code).toBe("DUPLICATE_ACTIVE_ORGANIZATION");
  });

  // --------------------------------------------------------------------------
  // TEST 10: A -> B, A -> C, then C -> B is rejected
  // --------------------------------------------------------------------------
  it("TEST 10: rejects delegating to an organization already active in a sibling branch (A -> B, A -> C, C -> B)", () => {
    const nodeAB = makeNode("del-ab", ORG_A, ORG_B, null, "active");
    const nodeAC = makeNode("del-ac", ORG_A, ORG_C, null, "active");
    const allNodes = [nodeAB, nodeAC];

    const res = validateDelegationEdgeFromNodes({
      allNodes,
      taskOwnerOrgId: ORG_A,
      parentDelegationId: "del-ac",
      delegatingOrgId: ORG_C,
      targetOrgId: ORG_B,
    });

    expect(res.valid).toBe(false);
    expect(res.code).toBe("DUPLICATE_ACTIVE_ORGANIZATION");
  });

  // --------------------------------------------------------------------------
  // TEST 11: A -> B -> C -> D, subtree(D) = [D]
  // --------------------------------------------------------------------------
  it("TEST 11: computes leaf subtree correctly (subtree(D) = [D])", () => {
    const nodeAB = makeNode("del-ab", ORG_A, ORG_B, null, "active");
    const nodeBC = makeNode("del-bc", ORG_B, ORG_C, "del-ab", "active");
    const nodeCD = makeNode("del-cd", ORG_C, ORG_D, "del-bc", "active");
    const allNodes = [nodeAB, nodeBC, nodeCD];

    const subtree = getSubtreeDelegationIdsFromNodes(allNodes, "del-cd");
    expect(subtree).toEqual(["del-cd"]);
  });

  // --------------------------------------------------------------------------
  // TEST 12: A -> B, B -> C, B -> D, subtree(B) = [B, C, D]
  // --------------------------------------------------------------------------
  it("TEST 12: computes branching subtree correctly (subtree(B) = [B, C, D])", () => {
    const nodeAB = makeNode("del-ab", ORG_A, ORG_B, null, "active");
    const nodeBC = makeNode("del-bc", ORG_B, ORG_C, "del-ab", "active");
    const nodeBD = makeNode("del-bd", ORG_B, ORG_D, "del-ab", "active");
    const allNodes = [nodeAB, nodeBC, nodeBD];

    const subtree = getSubtreeDelegationIdsFromNodes(allNodes, "del-ab");
    expect(subtree).toHaveLength(3);
    expect(subtree).toContain("del-ab");
    expect(subtree).toContain("del-bc");
    expect(subtree).toContain("del-bd");
  });

  // --------------------------------------------------------------------------
  // TEST 13: A -> B -> C -> D, subtree(B) = [B, C, D]
  // --------------------------------------------------------------------------
  it("TEST 13: computes linear subtree correctly (subtree(B) = [B, C, D])", () => {
    const nodeAB = makeNode("del-ab", ORG_A, ORG_B, null, "active");
    const nodeBC = makeNode("del-bc", ORG_B, ORG_C, "del-ab", "active");
    const nodeCD = makeNode("del-cd", ORG_C, ORG_D, "del-bc", "active");
    const allNodes = [nodeAB, nodeBC, nodeCD];

    const subtree = getSubtreeDelegationIdsFromNodes(allNodes, "del-ab");
    expect(subtree).toEqual(["del-ab", "del-bc", "del-cd"]);
  });

  // --------------------------------------------------------------------------
  // TEST 14: After B is marked revoked, B cannot be a parent for new delegation
  // --------------------------------------------------------------------------
  it("TEST 14: rejects using a revoked delegation as parent for new delegation", () => {
    const nodeAB = makeNode("del-ab", ORG_A, ORG_B, null, "revoked");
    const allNodes = [nodeAB];

    const res = validateDelegationEdgeFromNodes({
      allNodes,
      taskOwnerOrgId: ORG_A,
      parentDelegationId: "del-ab",
      delegatingOrgId: ORG_B,
      targetOrgId: ORG_C,
    });

    expect(res.valid).toBe(false);
    expect(res.code).toBe("PARENT_NOT_ACTIVE");
  });

  // --------------------------------------------------------------------------
  // TEST 15: Revoked historical relationship to B allows future valid re-delegation
  // --------------------------------------------------------------------------
  it("TEST 15: permits re-delegation to organization B after previous relationship is revoked", () => {
    // Historical delegation to B was revoked
    const nodeABOld = makeNode("del-ab-old", ORG_A, ORG_B, null, "revoked");
    const allNodes = [nodeABOld];

    const res = validateDelegationEdgeFromNodes({
      allNodes,
      taskOwnerOrgId: ORG_A,
      parentDelegationId: null,
      delegatingOrgId: ORG_A,
      targetOrgId: ORG_B,
    });

    expect(res.valid).toBe(true);
  });

  // --------------------------------------------------------------------------
  // ADDITIONAL SAFETY INVARIANTS
  // --------------------------------------------------------------------------
  it("rejects direct self-delegation (A -> A)", () => {
    const allNodes: TaskDelegationNode[] = [];
    const res = validateDelegationEdgeFromNodes({
      allNodes,
      taskOwnerOrgId: ORG_A,
      parentDelegationId: null,
      delegatingOrgId: ORG_A,
      targetOrgId: ORG_A,
    });

    expect(res.valid).toBe(false);
    expect(res.code).toBe("SELF_DELEGATION");
  });

  it("rejects root delegation if caller is not the task owner organization", () => {
    const allNodes: TaskDelegationNode[] = [];
    const res = validateDelegationEdgeFromNodes({
      allNodes,
      taskOwnerOrgId: ORG_A,
      parentDelegationId: null,
      delegatingOrgId: ORG_B, // B is trying to create root delegation without parent
      targetOrgId: ORG_C,
    });

    expect(res.valid).toBe(false);
    expect(res.code).toBe("ROOT_DELEGATION_NOT_OWNER");
  });

  it("rejects delegation if delegatingOrgId does not match the parent's recipient", () => {
    const nodeAB = makeNode("del-ab", ORG_A, ORG_B, null, "active");
    const allNodes = [nodeAB];

    const res = validateDelegationEdgeFromNodes({
      allNodes,
      taskOwnerOrgId: ORG_A,
      parentDelegationId: "del-ab",
      delegatingOrgId: ORG_F, // F was not the recipient of del-ab
      targetOrgId: ORG_C,
    });

    expect(res.valid).toBe(false);
    expect(res.code).toBe("CALLER_NOT_DELEGATED_TO");
  });

  it("correctly identifies all ancestor organizations in deep chain", () => {
    const nodeAB = makeNode("del-ab", ORG_A, ORG_B, null, "active");
    const nodeBC = makeNode("del-bc", ORG_B, ORG_C, "del-ab", "active");
    const nodeCD = makeNode("del-cd", ORG_C, ORG_D, "del-bc", "active");
    const allNodes = [nodeAB, nodeBC, nodeCD];

    const ancestors = getAncestorOrgIdsFromNodes(allNodes, "del-cd", ORG_A);
    expect(ancestors).toEqual([ORG_A, ORG_B, ORG_C, ORG_D]);
  });

  it("correctly retrieves direct children only", () => {
    const nodeAB = makeNode("del-ab", ORG_A, ORG_B, null, "active");
    const nodeBC = makeNode("del-bc", ORG_B, ORG_C, "del-ab", "active");
    const nodeBD = makeNode("del-bd", ORG_B, ORG_D, "del-ab", "active");
    const nodeCE = makeNode("del-ce", ORG_C, ORG_E, "del-bc", "active");
    const allNodes = [nodeAB, nodeBC, nodeBD, nodeCE];

    const directChildrenOfB = getDirectChildrenFromNodes(allNodes, "del-ab");
    expect(directChildrenOfB.map((c) => c.id)).toEqual(["del-bc", "del-bd"]);
  });
});
