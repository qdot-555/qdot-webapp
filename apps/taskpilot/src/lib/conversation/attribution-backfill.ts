/**
 * Classification of legacy conversation messages (no recorded attribution) for a possible
 * backfill of migration 0075. Pure: no I/O, no imports, so the dry-run script can use it as is.
 *
 * Evidence rules — attribute only when exactly one position is supported by strong evidence:
 * 1. Candidate organizations: the task's owner organization, and the recipient organization of
 *    each delegation edge in force when the message was written (created before it; not declined;
 *    not revoked before it).
 * 2. Strong evidence of membership: a membership row (any status) in a candidate organization
 *    created no later than the message. A removal deletes the row and a re-join creates a new,
 *    later one, so such a row means the author belonged without a gap since. Invitations,
 *    assignments, audit entries and current membership created later are NOT evidence.
 * 3. A task customer link (customer row created no later than the message) is evidence of the
 *    customer seat.
 * 4. Exactly one supported position → attributable; none → unattributable; several → ambiguous.
 *    Owner-org positions also need the seat kind (staff vs legacy collaborator), which comes from
 *    the membership role: if that row changed after the message (its role may have), or several
 *    rows disagree, the message is ambiguous. A collaborator organization with more than one
 *    edge in force at that moment is ambiguous.
 * Nothing is guessed: ambiguous and unattributable messages stay legacy (fail closed).
 */

export type BackfillReason =
  | "attributable_owner"
  | "attributable_legacy"
  | "attributable_delegate"
  | "attributable_customer"
  | "ambiguous_multiple_positions"
  | "ambiguous_multiple_edges"
  | "ambiguous_owner_membership_changed_since"
  | "unattributable_membership_after_message"
  | "unattributable_no_evidence"
  | "not_applicable_no_org";

export type BackfillEdge = {
  id: string;
  delegatedToOrgId: string;
  delegatedByOrgId: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  revokedAt: Date | null;
};
export type BackfillMembership = { orgId: string; role: string; createdAt: Date; updatedAt: Date };

export type BackfillInput = {
  createdAt: Date;
  ownerOrgId: string | null;
  edges: BackfillEdge[];
  /** Every membership row of the author, any organization, any status. */
  memberships: BackfillMembership[];
  /** Creation times of the author's customer rows linked to this task. */
  customerLinkCreatedAt: Date[];
};

export type BackfillResult = {
  reason: BackfillReason;
  /** The attribution a backfill would write (only for attributable reasons). */
  attribution?: { authorOrgId: string; authorSeat: "owner" | "legacy" | "delegate" | "customer"; authorDelegationId: string | null };
};

function inForce(edge: BackfillEdge, at: number): boolean {
  if (edge.status === "declined") return false;
  if (edge.createdAt.getTime() > at) return false;
  const until = edge.revokedAt ?? (edge.status === "revoked" ? edge.updatedAt : null);
  return until == null || at <= until.getTime();
}

export function classifyLegacyMessage(input: BackfillInput): BackfillResult {
  if (!input.ownerOrgId) return { reason: "not_applicable_no_org" };
  const at = input.createdAt.getTime();
  const edgesInForce = input.edges.filter((e) => inForce(e, at));
  const candidateOrgs = new Set([input.ownerOrgId, ...edgesInForce.map((e) => e.delegatedToOrgId)]);

  const supportingRows = input.memberships.filter((m) => candidateOrgs.has(m.orgId) && m.createdAt.getTime() <= at);
  const supportedOrgs = [...new Set(supportingRows.map((m) => m.orgId))];
  const customer = input.customerLinkCreatedAt.some((c) => c.getTime() <= at);

  const positions = supportedOrgs.length + (customer ? 1 : 0);
  if (positions === 0) {
    const later = input.memberships.some((m) => candidateOrgs.has(m.orgId));
    return { reason: later ? "unattributable_membership_after_message" : "unattributable_no_evidence" };
  }
  if (positions > 1) return { reason: "ambiguous_multiple_positions" };

  if (customer) {
    return { reason: "attributable_customer", attribution: { authorOrgId: input.ownerOrgId, authorSeat: "customer", authorDelegationId: null } };
  }

  const orgId = supportedOrgs[0];
  if (orgId === input.ownerOrgId) {
    const rows = supportingRows.filter((m) => m.orgId === orgId);
    if (rows.some((m) => m.updatedAt.getTime() > at)) return { reason: "ambiguous_owner_membership_changed_since" };
    const legacy = new Set(rows.map((m) => m.role === "collaborator"));
    if (legacy.size !== 1) return { reason: "ambiguous_owner_membership_changed_since" };
    return legacy.has(true)
      ? { reason: "attributable_legacy", attribution: { authorOrgId: orgId, authorSeat: "legacy", authorDelegationId: null } }
      : { reason: "attributable_owner", attribution: { authorOrgId: orgId, authorSeat: "owner", authorDelegationId: null } };
  }

  const edges = edgesInForce.filter((e) => e.delegatedToOrgId === orgId);
  if (edges.length !== 1) return { reason: "ambiguous_multiple_edges" };
  return { reason: "attributable_delegate", attribution: { authorOrgId: orgId, authorSeat: "delegate", authorDelegationId: edges[0].id } };
}
