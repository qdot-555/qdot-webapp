import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/data/store";
import { memberships, organizations, orgDelegationLinks, profiles, taskDelegations } from "@/db/schema";
import { getServerUser } from "@/lib/auth";
import { canManageOrgCollaborators, type OrgMembershipRole } from "@/lib/auth/roles";
import { createNotifications } from "@/lib/notifications/create";
import { getSubtreeDelegationIdsFromNodes } from "@/lib/tasks/delegation-tree";
import { logAuditEvent } from "@/lib/audit/log";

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

    const [updated] = await db
      .update(orgDelegationLinks)
      .set({
        status: "approved",
        approvedByUserId: user.id,
        approvedAt: new Date(),
      })
      .where(eq(orgDelegationLinks.id, linkId))
      .returning();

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

    return NextResponse.json({ ok: true, link: updated });
  } else {
    // Revocation: allowed by owner/admin in either source or target organization (orgId)
    // Atomically cascade revocation to directional task delegations and their downstream subtrees
    const updated = await db.transaction(async (tx) => {
      const [updatedLink] = await tx
        .update(orgDelegationLinks)
        .set({
          status: "revoked",
        })
        .where(eq(orgDelegationLinks.id, linkId))
        .returning();

      // Find direct delegations on this specific edge (sourceOrgId -> targetOrgId)
      const directDelegations = await tx
        .select({
          id: taskDelegations.id,
          taskId: taskDelegations.taskId,
        })
        .from(taskDelegations)
        .where(
          and(
            eq(taskDelegations.delegatedByOrgId, link.sourceOrgId),
            eq(taskDelegations.delegatedToOrgId, link.targetOrgId),
            inArray(taskDelegations.status, ["active", "pending"])
          )
        );

      const allRevokeIds = new Set<string>();

      for (const d of directDelegations) {
        const allTaskNodes = await tx
          .select()
          .from(taskDelegations)
          .where(eq(taskDelegations.taskId, d.taskId));

        const subtreeIds = getSubtreeDelegationIdsFromNodes(
          allTaskNodes as any,
          d.id,
          ["active", "pending"]
        );
        for (const sId of subtreeIds) {
          allRevokeIds.add(sId);
        }
      }

      if (allRevokeIds.size > 0) {
        const now = new Date();
        await tx
          .update(taskDelegations)
          .set({
            status: "revoked",
            revokedAt: now,
            updatedAt: now,
          })
          .where(inArray(taskDelegations.id, Array.from(allRevokeIds)));
      }

      return updatedLink;
    });

    await logAuditEvent({
      orgId,
      actorUserId: user.id,
      action: "org_delegation_link.revoked",
      entityType: "org_delegation_link",
      entityId: linkId,
      meta: {
        sourceOrgId: link.sourceOrgId,
        targetOrgId: link.targetOrgId,
      },
    });

    return NextResponse.json({ ok: true, link: updated });
  }
}
