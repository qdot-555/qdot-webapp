import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, or } from "drizzle-orm";
import { db } from "@/data/store";
import { memberships, organizations, orgDelegationLinks } from "@/db/schema";
import { getServerUser } from "@/lib/auth";
import { canManageOrgCollaborators, type OrgMembershipRole } from "@/lib/auth/roles";

type RouteContext = {
  params: Promise<{ orgId: string }>;
};

const CreateLinkSchema = z.object({
  targetOrgId: z.string().uuid(),
});

/**
 * GET /api/organizations/[orgId]/delegation-links
 * Lists all incoming and outgoing delegation links for an organization.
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

  const links = await db
    .select({
      id: orgDelegationLinks.id,
      sourceOrgId: orgDelegationLinks.sourceOrgId,
      targetOrgId: orgDelegationLinks.targetOrgId,
      status: orgDelegationLinks.status,
      requestedByUserId: orgDelegationLinks.requestedByUserId,
      approvedByUserId: orgDelegationLinks.approvedByUserId,
      approvedAt: orgDelegationLinks.approvedAt,
      createdAt: orgDelegationLinks.createdAt,
    })
    .from(orgDelegationLinks)
    .where(
      or(
        eq(orgDelegationLinks.sourceOrgId, orgId),
        eq(orgDelegationLinks.targetOrgId, orgId)
      )
    );

  return NextResponse.json({ ok: true, links });
}

/**
 * POST /api/organizations/[orgId]/delegation-links
 * Requests a delegation link to a target organization.
 */
export async function POST(req: NextRequest, context: RouteContext) {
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

  const body = await req.json();
  const parsed = CreateLinkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  if (parsed.data.targetOrgId === orgId) {
    return NextResponse.json({ ok: false, error: "Cannot link organization to itself" }, { status: 400 });
  }

  const [existing] = await db
    .select({ id: orgDelegationLinks.id, status: orgDelegationLinks.status })
    .from(orgDelegationLinks)
    .where(
      and(
        eq(orgDelegationLinks.sourceOrgId, orgId),
        eq(orgDelegationLinks.targetOrgId, parsed.data.targetOrgId)
      )
    )
    .limit(1);

  if (existing) {
    if (existing.status === "revoked") {
      const [reopened] = await db
        .update(orgDelegationLinks)
        .set({
          status: "pending",
          requestedByUserId: user.id,
          approvedByUserId: null,
          approvedAt: null,
        })
        .where(eq(orgDelegationLinks.id, existing.id))
        .returning();
      return NextResponse.json({ ok: true, link: reopened });
    }
    return NextResponse.json({ ok: true, link: existing });
  }

  const [link] = await db
    .insert(orgDelegationLinks)
    .values({
      sourceOrgId: orgId,
      targetOrgId: parsed.data.targetOrgId,
      status: "pending",
      requestedByUserId: user.id,
    })
    .returning();

  return NextResponse.json({ ok: true, link });
}
