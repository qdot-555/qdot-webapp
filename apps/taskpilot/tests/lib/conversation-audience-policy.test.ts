import { describe, expect, it } from "vitest";
import {
  audienceOptionsForSeat,
  canPostWithAudience,
  isMessageVisibleTo,
  type AuthorSeat,
  type ViewerSeat,
} from "@/lib/conversation/audience-policy";

// Pure audience policy. Tree: A (owner) → B → D, A → C. The customer belongs to A's task.
const owner = (userId: string): ViewerSeat => ({ kind: "owner", userId, orgId: "A" });
const V: Record<string, ViewerSeat> = {
  staffA: owner("staffA"),
  legacyA: { kind: "legacy", userId: "legacyA", orgId: "A" },
  customer: { kind: "customer", userId: "customer", ownerOrgId: "A" },
  adminB: { kind: "delegate", userId: "adminB", orgId: "B", parentOrgId: "A", assignedOrManager: true },
  staffB: { kind: "delegate", userId: "staffB", orgId: "B", parentOrgId: "A", assignedOrManager: false },
  staffD: { kind: "delegate", userId: "staffD", orgId: "D", parentOrgId: "B", assignedOrManager: true },
  adminC: { kind: "delegate", userId: "adminC", orgId: "C", parentOrgId: "A", assignedOrManager: true },
};
const SEAT: Record<string, AuthorSeat> = {
  A: { kind: "owner", orgId: "A" },
  B: { kind: "delegate", orgId: "B", parentOrgId: "A" },
  D: { kind: "delegate", orgId: "D", parentOrgId: "B" },
  customer: { kind: "customer", ownerOrgId: "A" },
};
const readers = (seat: AuthorSeat, audience: string | null) =>
  Object.keys(V).filter((k) => isMessageVisibleTo(V[k], { authorUserId: "author", targetAudience: audience }, [seat]));

describe("the four owner options", () => {
  it("Everyone in Conversation: own team, immediate collaborators, customer", () => {
    expect(readers(SEAT.A, "all")).toEqual(["staffA", "legacyA", "customer", "adminB", "staffB", "adminC"]);
  });
  it("Internal Team & Collaborators: hidden from the customer", () => {
    expect(readers(SEAT.A, "internal")).toEqual(["staffA", "legacyA", "adminB", "staffB", "adminC"]);
  });
  it("Customer Channel: hidden from every collaborator", () => {
    expect(readers(SEAT.A, "customer")).toEqual(["staffA", "customer"]);
  });
  it("To Collaborators: own team and assigned collaborators only", () => {
    expect(readers(SEAT.A, "downstream")).toEqual(["staffA", "legacyA", "adminB", "adminC"]);
  });
});

describe("collaborator options from B", () => {
  it("Everyone: B, its project lead (A staff), its collaborators (D) — never C or the customer", () => {
    expect(readers(SEAT.B, "all")).toEqual(["staffA", "adminB", "staffB", "staffD"]);
  });
  it("To Project Lead: A's staff only", () => {
    expect(readers(SEAT.B, "upstream")).toEqual(["staffA"]);
  });
  it("To Assigned Collaborators: D only (hidden from the project lead)", () => {
    expect(readers(SEAT.B, "downstream")).toEqual(["staffD"]);
  });
  it("from D, the root never reads anything", () => {
    for (const a of ["all", "upstream", "downstream", "internal", "customer"]) {
      expect(readers(SEAT.D, a)).not.toContain("staffA");
      expect(readers(SEAT.D, a)).not.toContain("customer");
      expect(readers(SEAT.D, a)).not.toContain("adminC");
    }
  });
});

describe("customers", () => {
  it("a customer's message reaches the owner's staff and customers only", () => {
    expect(readers(SEAT.customer, "all")).toEqual(["staffA", "customer"]);
    expect(readers(SEAT.customer, "internal")).toEqual(["staffA"]);
  });
  it("customers read no collaborator's message under any audience", () => {
    for (const seat of [SEAT.B, SEAT.D]) {
      for (const a of ["all", "upstream", "downstream", "internal", "customer", null]) expect(readers(seat, a)).not.toContain("customer");
    }
  });
  it("customers get their two options", () => {
    expect(audienceOptionsForSeat(V.customer).map((o) => o.value)).toEqual(["all", "customer"]);
  });
});

describe("compatibility and safety rules", () => {
  it("null and unknown stored values: null is 'all'; unknown stays inside the author's org", () => {
    expect(readers(SEAT.A, null)).toEqual(readers(SEAT.A, "all"));
    expect(readers(SEAT.A, "legacy-unknown")).toEqual(["staffA"]);
    expect(readers(SEAT.B, "internal")).toEqual(["adminB", "staffB"]);
  });
  it("direct messages reach only their target, and only inside the 'all' boundary", () => {
    const msg = (target: string) => ({ authorUserId: "author", targetAudience: "direct", targetUserId: target });
    expect(isMessageVisibleTo(V.staffD, msg("staffD"), [SEAT.B])).toBe(true);
    expect(isMessageVisibleTo(V.staffB, msg("staffD"), [SEAT.B])).toBe(false);
    expect(isMessageVisibleTo(V.adminC, msg("adminC"), [SEAT.B])).toBe(false); // sibling: outside the boundary
  });
  it("an author with two possible seats is shown only where both allow it; no seat: nobody", () => {
    expect(isMessageVisibleTo(V.customer, { authorUserId: "x", targetAudience: "all" }, [SEAT.A, SEAT.B])).toBe(false);
    expect(isMessageVisibleTo(V.staffA, { authorUserId: "x", targetAudience: "all" }, [])).toBe(false);
    expect(isMessageVisibleTo(V.staffA, { authorUserId: "staffA", targetAudience: "customer" }, [])).toBe(true); // own
  });
  it("seats are dated: a message is judged by the seat in force when written", () => {
    const old: AuthorSeat = { kind: "delegate", orgId: "E", parentOrgId: "B", from: new Date(0), until: new Date(1000) };
    const now: AuthorSeat = { kind: "delegate", orgId: "E", parentOrgId: "C", from: new Date(2000) };
    const adminBViewer = V.adminB;
    expect(isMessageVisibleTo(adminBViewer, { authorUserId: "e", targetAudience: "all", createdAt: new Date(500) }, [old, now])).toBe(true);
    expect(isMessageVisibleTo(adminBViewer, { authorUserId: "e", targetAudience: "all", createdAt: new Date(3000) }, [old, now])).toBe(false);
    expect(isMessageVisibleTo(V.adminC, { authorUserId: "e", targetAudience: "all", createdAt: new Date(3000) }, [old, now])).toBe(true);
  });
  it("senders may post only the options they are offered", () => {
    expect(canPostWithAudience(V.staffA, "upstream", false)).toBe(false);
    expect(canPostWithAudience(V.adminB, "customer", false)).toBe(false);
    expect(canPostWithAudience(V.adminB, "internal", false)).toBe(false);
    expect(canPostWithAudience(V.adminB, "upstream", false)).toBe(true);
    expect(canPostWithAudience(V.staffA, "customer", false)).toBe(true);
  });
});

describe("composer options depend on the task", () => {
  const values = (v: ViewerSeat, ctx: { isCollaborationTask: boolean; hasCustomer: boolean; hasCollaborators: boolean }) =>
    audienceOptionsForSeat(v, ctx).map((o) => o.value);
  const task = (over: Partial<{ isCollaborationTask: boolean; hasCustomer: boolean; hasCollaborators: boolean }> = {}) => ({
    isCollaborationTask: false,
    hasCustomer: false,
    hasCollaborators: false,
    ...over,
  });

  it("a collaboration task offers no choice to either organization: every message goes to both", () => {
    expect(values(V.staffA, task({ isCollaborationTask: true }))).toEqual(["all"]);
    expect(values(V.adminB, task({ isCollaborationTask: true }))).toEqual(["all"]);
    // The options that hid messages from the partner are refused.
    expect(canPostWithAudience(V.staffA, "customer", false, task({ isCollaborationTask: true }))).toBe(false);
    expect(canPostWithAudience(V.staffA, "internal", false, task({ isCollaborationTask: true }))).toBe(false);
    expect(canPostWithAudience(V.adminB, "downstream", false, task({ isCollaborationTask: true }))).toBe(false);
    expect(canPostWithAudience(V.adminB, "all", false, task({ isCollaborationTask: true }))).toBe(true);
  });

  it("main task: everyone and internal team when there is a customer; nothing to choose without one", () => {
    const withCustomer = audienceOptionsForSeat(V.staffA, task({ hasCustomer: true }));
    expect(withCustomer.map((o) => o.value)).toEqual(["all", "internal"]);
    expect(withCustomer[1].label).toBe("Internal Team");
    expect(withCustomer[0].description).toBe("Visible to the customer and your team");
    expect(values(V.staffA, task())).toEqual(["all"]);
  });

  it("collaborator options only where there are collaborators (old-style delegations, legacy role)", () => {
    expect(values(V.staffA, task({ hasCustomer: true, hasCollaborators: true }))).toEqual(["all", "internal", "customer", "downstream"]);
    expect(values(V.staffA, task({ hasCollaborators: true }))).toEqual(["all", "downstream"]);
    expect(values(V.adminB, task())).toEqual(["all", "upstream"]);
    expect(values(V.adminB, task({ hasCollaborators: true }))).toEqual(["all", "upstream", "downstream"]);
  });

  it("customers keep their options", () => {
    expect(values(V.customer, task({ hasCustomer: true }))).toEqual(["all", "customer"]);
  });
});
