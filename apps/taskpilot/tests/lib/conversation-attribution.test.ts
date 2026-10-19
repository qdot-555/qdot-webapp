import { describe, expect, it, vi } from "vitest";

vi.mock("@/data/store", () => ({ db: {} }));

import {
  attributionForSeat,
  isMessageVisibleTo,
  seatFromAttribution,
  type AuthorSeat,
  type StoredAttribution,
  type ViewerSeat,
} from "@/lib/conversation/audience-policy";
import { seatsForMessage, type SeatBook } from "@/lib/conversation/audience";

// Recorded authorship (migration 0073). Tree on task T: A (owner) → B (edge AB) → D (edge BD),
// A → C (edge AC). Later: AB revoked and B re-delegated by C (edge CB2).
const V: Record<string, ViewerSeat> = {
  staffA: { kind: "owner", userId: "staffA", orgId: "A" },
  legacyA: { kind: "legacy", userId: "legacyA", orgId: "A" },
  customer: { kind: "customer", userId: "customer", ownerOrgId: "A" },
  staffB: { kind: "delegate", userId: "staffB", orgId: "B", parentOrgId: "A", assignedOrManager: true, delegationId: "AB" },
  staffD: { kind: "delegate", userId: "staffD", orgId: "D", parentOrgId: "B", assignedOrManager: true, delegationId: "BD" },
  adminC: { kind: "delegate", userId: "adminC", orgId: "C", parentOrgId: "A", assignedOrManager: true, delegationId: "AC" },
};
const edges = {
  AB: { id: "AB", taskId: "T", delegatedToOrgId: "B", delegatedByOrgId: "A" },
  BD: { id: "BD", taskId: "T", delegatedToOrgId: "D", delegatedByOrgId: "B" },
  AC: { id: "AC", taskId: "T", delegatedToOrgId: "C", delegatedByOrgId: "A" },
  CB2: { id: "CB2", taskId: "T", delegatedToOrgId: "B", delegatedByOrgId: "C" },
  OTHER: { id: "OTHER", taskId: "T2", delegatedToOrgId: "B", delegatedByOrgId: "A" },
};
function book(attributions: Record<string, StoredAttribution>, inferred: Record<string, AuthorSeat[]> = {}): SeatBook {
  return {
    ownerOrgByTask: new Map([["T", "A"]]),
    edgesById: new Map(Object.entries(edges)),
    inferred: new Map([["T", new Map(Object.entries(inferred))]]),
    attributions: new Map(Object.entries(attributions)),
  };
}
const delegateB: StoredAttribution = { authorOrgId: "B", authorSeat: "delegate", authorDelegationId: "AB" };
const readers = (b: SeatBook, id: string, audience: string, viewers = V) =>
  Object.keys(viewers).filter((k) =>
    isMessageVisibleTo(viewers[k], { id, authorUserId: "author", targetAudience: audience }, seatsForMessage(b, "T", { id, authorUserId: "author" }))
  );

describe("what a new message records", () => {
  it("the server-resolved seat, one per kind", () => {
    expect(attributionForSeat(V.staffA)).toEqual({ authorOrgId: "A", authorSeat: "owner", authorDelegationId: null });
    expect(attributionForSeat(V.legacyA)).toEqual({ authorOrgId: "A", authorSeat: "legacy", authorDelegationId: null });
    expect(attributionForSeat(V.customer)).toEqual({ authorOrgId: "A", authorSeat: "customer", authorDelegationId: null });
    expect(attributionForSeat(V.staffB)).toEqual(delegateB);
  });
  it("a collaborator seat without its edge records nothing (stays legacy, fails closed)", () => {
    const { delegationId: _omit, ...noEdge } = V.staffB as Extract<ViewerSeat, { kind: "delegate" }>;
    expect(attributionForSeat(noEdge)).toBeNull();
  });
});

describe("reading a recorded seat", () => {
  it("valid records give exactly that seat; records that do not fit the task fail closed", () => {
    const task = { ownerOrgId: "A", authorUserId: "u" };
    expect(seatFromAttribution({ authorOrgId: null, authorSeat: null, authorDelegationId: null }, task)).toBeUndefined();
    expect(seatFromAttribution({ authorOrgId: "A", authorSeat: "owner", authorDelegationId: null }, task)).toEqual({ kind: "owner", orgId: "A" });
    expect(seatFromAttribution({ authorOrgId: "Z", authorSeat: "owner", authorDelegationId: null }, task)).toBeNull();
    expect(seatFromAttribution(delegateB, { ...task, edge: edges.AB })).toEqual({ kind: "delegate", orgId: "B", parentOrgId: "A" });
    expect(seatFromAttribution(delegateB, { ...task, edge: null })).toBeNull();
    expect(seatFromAttribution({ ...delegateB, authorOrgId: "C" }, { ...task, edge: edges.AB })).toBeNull();
    expect(seatFromAttribution({ authorOrgId: "A", authorSeat: "admin", authorDelegationId: null }, task)).toBeNull();
  });
  it("an edge of another task is never used", () => {
    const b = book({ m: { authorOrgId: "B", authorSeat: "delegate", authorDelegationId: "OTHER" } });
    expect(seatsForMessage(b, "T", { id: "m", authorUserId: "author" })).toEqual([]);
  });
});

describe("removed members keep their history (recorded seat, no membership needed)", () => {
  const b = book({ m: delegateB }); // no inferred seats at all: the author has left B
  it("audiences from B as before: all / upstream / downstream", () => {
    expect(readers(b, "m", "all")).toEqual(["staffA", "staffB", "staffD"]);
    expect(readers(b, "m", "upstream")).toEqual(["staffA"]);
    expect(readers(b, "m", "downstream")).toEqual(["staffD"]);
  });
  it("never the sibling branch or the customer, under any audience", () => {
    for (const a of ["all", "upstream", "downstream", "internal", "customer"]) {
      expect(readers(b, "m", a)).not.toContain("adminC");
      expect(readers(b, "m", a)).not.toContain("customer");
    }
  });
  it("an owner staff message keeps the four owner audiences", () => {
    const o = book({ m: { authorOrgId: "A", authorSeat: "owner", authorDelegationId: null } });
    expect(readers(o, "m", "all")).toEqual(["staffA", "legacyA", "customer", "staffB", "adminC"]);
    expect(readers(o, "m", "internal")).toEqual(["staffA", "legacyA", "staffB", "adminC"]);
    expect(readers(o, "m", "customer")).toEqual(["staffA", "customer"]);
    expect(readers(o, "m", "downstream")).toEqual(["staffA", "legacyA", "staffB", "adminC"]);
  });
});

describe("later changes do not rewrite authorship", () => {
  it("a role change: recorded as legacy collaborator, still judged so after promotion to member", () => {
    const b = book({ m: { authorOrgId: "A", authorSeat: "legacy", authorDelegationId: null } }, { author: [{ kind: "owner", orgId: "A" }] });
    expect(readers(b, "m", "all")).toEqual(["staffA"]); // the customer never saw it, and still does not
  });
  it("multiple memberships: the recorded org decides, not the intersection", () => {
    const inferred = { author: [{ kind: "owner", orgId: "A" } as AuthorSeat, { kind: "delegate", orgId: "B", parentOrgId: "A" } as AuthorSeat] };
    const recorded = book({ m: { authorOrgId: "A", authorSeat: "owner", authorDelegationId: null } }, inferred);
    const legacy = book({}, inferred);
    expect(readers(recorded, "m", "customer")).toContain("customer");
    expect(readers(legacy, "m", "customer")).not.toContain("customer"); // unattributed: still the safe minimum
  });
  it("revoked and re-created edge: the old message stays with the parent it was sent to", () => {
    // AB revoked, B re-delegated by C (CB2). Viewers now: A staff, C, and B under C.
    const now: Record<string, ViewerSeat> = {
      staffA: V.staffA,
      adminC: V.adminC,
      staffB: { kind: "delegate", userId: "staffB", orgId: "B", parentOrgId: "C", assignedOrManager: true, delegationId: "CB2" },
    };
    const b = book({ old: delegateB, fresh: { authorOrgId: "B", authorSeat: "delegate", authorDelegationId: "CB2" } });
    expect(readers(b, "old", "upstream", now)).toEqual(["staffA"]);
    expect(readers(b, "fresh", "upstream", now)).toEqual(["adminC"]);
    expect(readers(b, "old", "all", now)).toEqual(["staffA", "staffB"]);
  });
  it("a recorded seat grants nothing to a viewer without one: viewer seats come only from the live tree", () => {
    // A revoked collaborator has no viewer seat (resolveViewerSeat returns null), so the routes
    // answer 404 before any message is evaluated. An unrelated org's seat reads nothing.
    const outsider: ViewerSeat = { kind: "delegate", userId: "x", orgId: "X", parentOrgId: "Q", assignedOrManager: true };
    const b = book({ m: delegateB });
    for (const a of ["all", "upstream", "downstream"]) {
      expect(isMessageVisibleTo(outsider, { id: "m", authorUserId: "author", targetAudience: a }, seatsForMessage(b, "T", { id: "m", authorUserId: "author" }))).toBe(false);
    }
  });
});

describe("legacy messages are unchanged", () => {
  it("no record: the inferred seats apply; none inferred: author only", () => {
    const b = book({}, { known: [{ kind: "delegate", orgId: "B", parentOrgId: "A" }] });
    expect(seatsForMessage(b, "T", { id: "x", authorUserId: "known" })).toEqual([{ kind: "delegate", orgId: "B", parentOrgId: "A" }]);
    expect(seatsForMessage(b, "T", { id: "y", authorUserId: "removed" })).toEqual([]);
    expect(isMessageVisibleTo(V.staffB, { authorUserId: "removed", targetAudience: "all" }, [])).toBe(false);
  });
});
