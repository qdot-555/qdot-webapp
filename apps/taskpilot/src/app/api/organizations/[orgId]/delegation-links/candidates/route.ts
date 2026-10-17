import { NextRequest, NextResponse } from "next/server";
import { and, eq, ilike, inArray, or } from "drizzle-orm";
import { db } from "@/data/store";
import { memberships, organizations, orgDelegationLinks, profiles } from "@/db/schema";
import { getServerUser } from "@/lib/auth";
import { canManageOrgCollaborators, type OrgMembershipRole } from "@/lib/auth/roles";

type RouteContext = {
  params: Promise<{ orgId: string }>;
};

/**
 * GET /api/organizations/[orgId]/delegation-links/candidates
 * PRIVACY PROTECTED: Returns ONLY approved collaborator partner organizations for this organization.
 * Arbitrary global organization enumeration/discovery is strictly disallowed.
 */
export async function GET(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await context.params;

  const callerMembership = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(
      and(
        eq(memberships.orgId, orgId),
        eq(memberships.userId, user.id),
        eq(memberships.status, "active")
      )
    )
    .limit(1);

  if (!callerMembership[0] || !canManageOrgCollaborators(callerMembership[0].role as OrgMembershipRole)) {
    return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }

  const q = req.nextUrl.searchParams.get("q")?.trim().toLowerCase() || "";

  // 1. Fetch only approved delegation links connecting with this organization
  const approvedLinks = await db
    .select({
      id: orgDelegationLinks.id,
      sourceOrgId: orgDelegationLinks.sourceOrgId,
      targetOrgId: orgDelegationLinks.targetOrgId,
      status: orgDelegationLinks.status,
    })
    .from(orgDelegationLinks)
    .where(
      and(
        or(
          eq(orgDelegationLinks.sourceOrgId, orgId),
          eq(orgDelegationLinks.targetOrgId, orgId)
        ),
        eq(orgDelegationLinks.status, "approved")
      )
    );

  if (approvedLinks.length === 0) {
    return NextResponse.json({ ok: true, candidates: [] });
  }

  const partnerOrgIds = approvedLinks.map((l) =>
    l.sourceOrgId === orgId ? l.targetOrgId : l.sourceOrgId
  );

  // 2. Fetch only the approved partner organizations
  const matchedOrgs = await db
    .select({
      id: organizations.id,
      name: organizations.name,
      organizationCode: organizations.organizationCode,
      orgIdentifier: organizations.orgIdentifier,
      logoUrl: organizations.logoUrl,
    })
    .from(organizations)
    .where(inArray(organizations.id, partnerOrgIds));

  // 3. Filter by search query if provided, restricted to connected partners
  const filteredOrgs = q
    ? matchedOrgs.filter(
        (o) =>
          o.name.toLowerCase().includes(q) ||
          (o.organizationCode && o.organizationCode.toLowerCase().includes(q)) ||
          (o.orgIdentifier && o.orgIdentifier.toLowerCase().includes(q))
      )
    : matchedOrgs;

  const candidates = filteredOrgs.map((org) => {
    const link = approvedLinks.find(
      (l) => l.sourceOrgId === org.id || l.targetOrgId === org.id
    );
    return {
      id: org.id,
      name: org.name,
      organizationCode: org.organizationCode,
      orgIdentifier: org.orgIdentifier,
      logoUrl: org.logoUrl,
      relationshipStatus: "approved" as const,
      linkId: link?.id ?? null,
      isOutgoing: link ? link.sourceOrgId === orgId : false,
      contacts: [],
    };
  });

  return NextResponse.json({ ok: true, candidates });
}
