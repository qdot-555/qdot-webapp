import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db } from "@/data/store";
import { memberships, orgDelegationLinks } from "@/db/schema";
import { getServerUser } from "@/lib/auth";
import { canManageOrgCollaborators, type OrgMembershipRole } from "@/lib/auth/roles";

type RouteContext = {
  params: Promise<{ orgId: string; linkId: string }>;
};

const UpdateLinkSchema = z.object({
  status: z.enum(["approved", "revoked"]),
});

/**
 * PATCH /api/organizations/[orgId]/delegation-links/[linkId]
 * Approves or revokes a delegation link.
 * Approving requires owner/admin in the TARGET organization (consent).
 * Revoking is allowed by owner/admin in either target or source organization.
 */
export async function PATCH(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId, linkId } = await context.params;

  const [link] = await db
    .select()
    .from(orgDelegationLinks)
    .where(eq(orgDelegationLinks.id, linkId))
    .limit(1);

  if (!link) {
    return NextResponse.json({ ok: false, error: "Link not found" }, { status: 404 });
  }

  const body = await req.json();
  const parsed = UpdateLinkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Invalid status" }, { status: 400 });
  }

  const { status } = parsed.data;

  if (status === "approved") {
    // Must be owner or admin of the TARGET organization
    const targetMembership = await db
      .select({ role: memberships.role })
      .from(memberships)
      .where(
        and(
          eq(memberships.orgId, link.targetOrgId),
          eq(memberships.userId, user.id),
          eq(memberships.status, "active")
        )
      )
      .limit(1);

    if (!targetMembership[0] || !canManageOrgCollaborators(targetMembership[0].role as OrgMembershipRole)) {
      return NextResponse.json(
        { ok: false, error: "Only an owner or admin of the target organization can approve delegation links" },
        { status: 403 }
      );
    }

    const [updated] = await db
      .update(orgDelegationLinks)
      .set({
        status: "approved",
        approvedByUserId: user.id,
        approvedAt: new Date(),
      })
      .where(eq(orgDelegationLinks.id, linkId))
      .returning();

    return NextResponse.json({ ok: true, link: updated });
  } else {
    // Revocation: allowed by owner/admin in either source or target organization
    const callerMemberships = await db
      .select({ orgId: memberships.orgId, role: memberships.role })
      .from(memberships)
      .where(
        and(
          eq(memberships.userId, user.id),
          eq(memberships.status, "active")
        )
      );

    const canRevoke = callerMemberships.some(
      (m) =>
        (m.orgId === link.sourceOrgId || m.orgId === link.targetOrgId) &&
        canManageOrgCollaborators(m.role as OrgMembershipRole)
    );

    if (!canRevoke) {
      return NextResponse.json(
        { ok: false, error: "You do not have permission to revoke this delegation link" },
        { status: 403 }
      );
    }

    const [updated] = await db
      .update(orgDelegationLinks)
      .set({
        status: "revoked",
      })
      .where(eq(orgDelegationLinks.id, linkId))
      .returning();

    return NextResponse.json({ ok: true, link: updated });
  }
}
