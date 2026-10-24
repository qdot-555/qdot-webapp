import { describe, expect, it } from "vitest";
import { classifyLegacyMessage, type BackfillEdge, type BackfillInput } from "@/lib/conversation/attribution-backfill";

const d = (minutes: number) => new Date(Date.UTC(2026, 0, 1) + minutes * 60_000);
const edge = (id: string, by: string, to: string, from: number, until: number | null = null, status = until ? "revoked" : "active"): BackfillEdge => ({
  id, delegatedByOrgId: by, delegatedToOrgId: to, status, createdAt: d(from), updatedAt: d(until ?? from), revokedAt: until == null ? null : d(until),
});
const member = (orgId: string, created: number, role = "member", updated = created) => ({ orgId, role, createdAt: d(created), updatedAt: d(updated) });
const base: BackfillInput = { createdAt: d(100), ownerOrgId: "A", edges: [edge("AB", "A", "B", 10)], memberships: [], customerLinkCreatedAt: [] };
const classify = (patch: Partial<BackfillInput>) => classifyLegacyMessage({ ...base, ...patch });

describe("confidently attributable", () => {
  it("owner staff and legacy collaborator, from an unchanged row older than the message", () => {
    expect(classify({ memberships: [member("A", 0)] })).toEqual({
      reason: "attributable_owner",
      attribution: { authorOrgId: "A", authorSeat: "owner", authorDelegationId: null },
    });
    expect(classify({ memberships: [member("A", 0, "collaborator")] }).reason).toBe("attributable_legacy");
  });
  it("a collaborator org member, with the one edge in force then", () => {
    expect(classify({ memberships: [member("B", 0)] })).toEqual({
      reason: "attributable_delegate",
      attribution: { authorOrgId: "B", authorSeat: "delegate", authorDelegationId: "AB" },
    });
  });
  it("the edge in force at the time, not today's", () => {
    const edges = [edge("AB", "A", "B", 10, 150), edge("CB", "C", "B", 160)];
    expect(classify({ edges, memberships: [member("B", 0)] }).attribution?.authorDelegationId).toBe("AB");
    expect(classify({ edges, createdAt: d(200), memberships: [member("B", 0)] }).attribution?.authorDelegationId).toBe("CB");
  });
  it("a task customer", () => {
    expect(classify({ customerLinkCreatedAt: [d(5)] }).reason).toBe("attributable_customer");
  });
});

describe("ambiguous — left unattributed", () => {
  it("member of two candidate orgs, or staff and customer", () => {
    expect(classify({ memberships: [member("A", 0), member("B", 0)] }).reason).toBe("ambiguous_multiple_positions");
    expect(classify({ memberships: [member("A", 0)], customerLinkCreatedAt: [d(0)] }).reason).toBe("ambiguous_multiple_positions");
  });
  it("owner membership changed after the message (the role may have)", () => {
    expect(classify({ memberships: [member("A", 0, "member", 150)] }).reason).toBe("ambiguous_owner_membership_changed_since");
    expect(classify({ memberships: [member("A", 0, "member"), member("A", 1, "collaborator")] }).reason).toBe("ambiguous_owner_membership_changed_since");
  });
  it("two edges into the same org in force at once", () => {
    const edges = [edge("AB", "A", "B", 10), edge("CB", "C", "B", 20)];
    expect(classify({ edges, memberships: [member("B", 0)] }).reason).toBe("ambiguous_multiple_edges");
  });
});

describe("unattributable — weak or no evidence is never used", () => {
  it("removed member (row deleted) or no relation at all", () => {
    expect(classify({ memberships: [] }).reason).toBe("unattributable_no_evidence");
    expect(classify({ memberships: [member("Z", 0)] }).reason).toBe("unattributable_no_evidence");
  });
  it("a membership created after the message (re-joined) is not proof", () => {
    expect(classify({ memberships: [member("B", 150)] }).reason).toBe("unattributable_membership_after_message");
  });
  it("an org whose edge was declined, not yet created, or already revoked does not count", () => {
    expect(classify({ edges: [edge("AB", "A", "B", 10, null, "declined")], memberships: [member("B", 0)] }).reason).toBe("unattributable_no_evidence");
    expect(classify({ edges: [edge("AB", "A", "B", 120)], memberships: [member("B", 0)] }).reason).toBe("unattributable_no_evidence");
    expect(classify({ edges: [edge("AB", "A", "B", 10, 50)], memberships: [member("B", 0)] }).reason).toBe("unattributable_no_evidence");
  });
  it("a customer link created after the message is not proof", () => {
    expect(classify({ customerLinkCreatedAt: [d(150)] }).reason).toBe("unattributable_no_evidence");
  });
  it("a task without an organization is out of scope", () => {
    expect(classify({ ownerOrgId: null }).reason).toBe("not_applicable_no_org");
  });
});
