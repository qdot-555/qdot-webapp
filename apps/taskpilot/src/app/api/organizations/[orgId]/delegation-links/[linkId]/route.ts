import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/data/store";
import { memberships, organizations, orgDelegationLinks, profiles } from "@/db/schema";
import { getServerUser } from "@/lib/auth";
import { canManageOrgCollaborators, type OrgMembershipRole } from "@/lib/auth/roles";
import { createNotifications } from "@/lib/notifications/create";
import { approvePartnerLink, revokePartnerLink } from "@/lib/tasks/delegation-service";
import { logAuditEvent } from "@/lib/audit/log";
import { loadCollaboratorDetails } from "@/lib/collaborators/partner-details";
import { notifyInvitedMemberOfAnswer } from "@/lib/invitations/link-answer-notify";

type RouteContext = {
  params: Promise<{ orgId: string; linkId: string }>;
};

const UpdateLinkSchema = z.object({
  status: z.enum(["approved", "revoked"]),
});

/**
 * GET /api/organizations/[orgId]/delegation-links/[linkId]
 * One collaborator organization in detail: who connected the two, the partner's company details
 * and admins, and every task shared each way (owners/admins of [orgId] only).
 * `?back=` is where task links return to (a path in this app).
 */
export async function GET(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const { orgId, linkId } = await context.params;
  if (!UUID_RE.test(orgId) || !UUID_RE.test(linkId)) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }
  const back = req.nextUrl.searchParams.get("back");
  const result = await loadCollaboratorDetails(db, {
    orgId,
    linkId,
    userId: user.id,
    backHref: back && back.startsWith("/") && !back.startsWith("//") ? back : null,
  });
  if (!result.ok) {
    return result.code === "FORBIDDEN"
      ? NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 })
      : NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true, details: result.data });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

  if (orgId !== link.sourceOrgId && orgId !== link.targetOrgId) {
    return NextResponse.json({ ok: false, error: "Link not found in this organization" }, { status: 404 });
  }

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
    return NextResponse.json(
      { ok: false, error: "Only an owner or admin can update delegation links" },
      { status: 403 }
    );
  }

  const body = await req.json();
  const parsed = UpdateLinkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Invalid status" }, { status: 400 });
  }

  const { status } = parsed.data;

  const [callerProfile] = await db
    .select({ displayName: profiles.displayName, email: profiles.email })
    .from(profiles)
    .where(eq(profiles.userId, user.id))
    .limit(1);

  const [sourceOrg] = await db
    .select({ id: organizations.id, name: organizations.name })
    .from(organizations)
    .where(eq(organizations.id, link.sourceOrgId))
    .limit(1);

  const [targetOrg] = await db
    .select({ id: organizations.id, name: organizations.name })
    .from(organizations)
    .where(eq(organizations.id, link.targetOrgId))
    .limit(1);

  if (status === "approved") {
    // Only the TARGET organization can approve a delegation link (consent)
    if (orgId !== link.targetOrgId) {
      return NextResponse.json(
        { ok: false, error: "Only an owner or admin of the target organization can approve delegation links" },
        { status: 403 }
      );
    }

    // Approving also accepts the task delegations sent together with this request.
    const approval = await approvePartnerLink(db, { linkId, actorUserId: user.id });
    if (!approval.ok) {
      return NextResponse.json(
        { ok: false, error: approval.code === "NOT_AUTHORIZED" ? "Not authorized" : "Link not found" },
        { status: approval.code === "NOT_AUTHORIZED" ? 403 : 404 }
      );
    }
    const updated = approval.link;

    // Notify requester in source organization
    const sourceAdmins = await db
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(
        and(
          eq(memberships.orgId, link.sourceOrgId),
          inArray(memberships.role, ["owner", "admin"]),
          eq(memberships.status, "active")
        )
      );

    const recipients = new Set<string>();
    if (link.requestedByUserId) {
      recipients.add(link.requestedByUserId);
    }
    for (const adm of sourceAdmins) {
      recipients.add(adm.userId);
    }

    const targetOrgName = targetOrg?.name || "Partner organization";
    const approverName = callerProfile?.displayName || callerProfile?.email || "An administrator";

    const notifications = Array.from(recipients).map((recipientUserId) => ({
      recipientUserId,
      type: "delegation_link",
      title: `${targetOrgName} accepted your collaboration invitation`,
      body: `${approverName} from ${targetOrgName} accepted the organization collaborator connection.`,
      entityType: "delegation_link",
      entityId: linkId,
      recipientKind: "member" as const,
      meta: {
        linkId,
        sourceOrgId: link.sourceOrgId,
        targetOrgId: link.targetOrgId,
        href: "/settings/team?tab=collaborators",
      },
    }));

    try {
      await createNotifications(notifications);
    } catch (notifErr) {
      console.warn("Could not create approval notification:", notifErr);
    }
    // The member whose email the request was sent to hears the answer too.
    await notifyInvitedMemberOfAnswer(db, { linkId, accepted: true, actorUserId: user.id });

    return NextResponse.json({ ok: true, link: updated, acceptedDelegationCount: approval.acceptedDelegationIds.length });
  } else {
    // Revocation (or rejecting a pending request): owner/admin of either organization.
    // Atomically revokes the delegations between the two organizations and their subtrees.
    const result = await revokePartnerLink(db, { linkId, actorUserId: user.id });
    if (!result.ok) {
      return NextResponse.json({ ok: false, error: "Link not found" }, { status: 404 });
    }
    // Declining a request sent through one of our members: they hear the answer too.
    if (link.status === "pending" && orgId === link.targetOrgId) {
      await notifyInvitedMemberOfAnswer(db, { linkId, accepted: false, actorUserId: user.id });
    }
    const updated = result.link;

    await logAuditEvent({
      orgId,
      actorUserId: user.id,
      action: "org_delegation_link.revoked",
      entityType: "org_delegation_link",
      entityId: linkId,
      meta: {
        sourceOrgId: link.sourceOrgId,
        targetOrgId: link.targetOrgId,
        revokedDelegationIds: result.revokedDelegationIds,
        taskIds: result.taskIds,
      },
    });

    return NextResponse.json({ ok: true, link: updated, revokedDelegationCount: result.revokedDelegationIds.length });
  }
}
