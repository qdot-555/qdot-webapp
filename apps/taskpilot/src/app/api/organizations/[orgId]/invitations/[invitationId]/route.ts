import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { memberships, invitations, organizations, profiles, taskCollaboratorInvitations } from "@/db/schema";
import { eq, and, or, sql, inArray } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import {
  canRevokeInvitation,
  canExtendInvitation,
  canResendInvitation,
  canArchiveInvitation,
  canUnarchiveInvitation,
  calculateExpirationDate,
  generateInvitationToken,
  generateInvitationUrl,
  INVITATION_EXPIRY_DAYS,
  MIN_INVITATION_EXPIRY_DAYS,
  MAX_INVITATION_EXPIRY_DAYS,
  MAX_INVITATIONS_PER_ORG_PER_HOUR,
  type InvitationStatus,
} from "@/lib/invitation-tokens";
import { sendInvitationEmail } from "@/lib/email";

type RouteContext = {
  params: Promise<{ orgId: string; invitationId: string }>;
};

const UpdateInvitationSchema = z.object({
  action: z.enum(["extend", "resend", "archive", "unarchive"]),
  expirationDays: z
    .number()
    .int()
    .min(MIN_INVITATION_EXPIRY_DAYS)
    .max(MAX_INVITATION_EXPIRY_DAYS)
    .optional(),
});

async function requireOrgAdmin(orgId: string, userId: string, forbiddenMessage: string) {
  const membership = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(
      and(
        eq(memberships.orgId, orgId),
        eq(memberships.userId, userId),
        eq(memberships.status, "active")
      )
    )
    .limit(1);

  if (!membership[0]) {
    return {
      error: NextResponse.json(
        { ok: false, error: "Organization not found or access denied" },
        { status: 404 }
      ),
    };
  }

  const userRole = membership[0].role;
  if (userRole !== "owner" && userRole !== "admin") {
    return {
      error: NextResponse.json({ ok: false, error: forbiddenMessage }, { status: 403 }),
    };
  }

  return { userRole };
}

function serializeInvitation(invitation: typeof invitations.$inferSelect, token?: string) {
  return {
    id: invitation.id,
    email: invitation.email,
    role: invitation.role,
    status: invitation.status,
    expiresAt: invitation.expiresAt?.toISOString(),
    createdAt: invitation.createdAt?.toISOString(),
    acceptedAt: invitation.acceptedAt?.toISOString(),
    archivedAt: invitation.archivedAt?.toISOString() ?? null,
    token: token ?? invitation.token,
    invitationUrl: generateInvitationUrl(token ?? invitation.token),
  };
}

/**
 * GET /api/organizations/[orgId]/invitations/[invitationId]
 * Get a specific invitation details (admin/owner only)
 */
export async function GET(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId, invitationId } = await context.params;

  try {
    const access = await requireOrgAdmin(orgId, user.id, "Only admins can view invitation details");
    if (access.error) return access.error;

    const invitation = await db
      .select()
      .from(invitations)
      .where(and(eq(invitations.id, invitationId), eq(invitations.orgId, orgId)))
      .limit(1);

    if (!invitation[0]) {
      return NextResponse.json({ ok: false, error: "Invitation not found" }, { status: 404 });
    }

    return NextResponse.json({
      ok: true,
      invitation: serializeInvitation(invitation[0]),
    });
  } catch (error) {
    console.error("Error fetching invitation:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to fetch invitation" },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/organizations/[orgId]/invitations/[invitationId]
 * Extend expiry (no email) or resend an expired invitation (new token + email).
 */
export async function PATCH(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId, invitationId } = await context.params;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = UpdateInvitationSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Validation failed" },
      { status: 400 }
    );
  }

  const { action, expirationDays = INVITATION_EXPIRY_DAYS } = parse.data;

  try {
    const access = await requireOrgAdmin(orgId, user.id, "Only admins can update invitations");
    if (access.error) return access.error;

    const invitation = await db
      .select()
      .from(invitations)
      .where(and(eq(invitations.id, invitationId), eq(invitations.orgId, orgId)))
      .limit(1);

    if (!invitation[0]) {
      return NextResponse.json({ ok: false, error: "Invitation not found" }, { status: 404 });
    }

    const current = invitation[0];
    const status = current.status as InvitationStatus;
    const expiresAt = current.expiresAt instanceof Date ? current.expiresAt : new Date(current.expiresAt);
    const archivedAt =
      current.archivedAt instanceof Date
        ? current.archivedAt
        : current.archivedAt
          ? new Date(current.archivedAt)
          : null;

    if (action === "archive") {
      if (!canArchiveInvitation(status, archivedAt)) {
        return NextResponse.json(
          {
            ok: false,
            error: "Only pending invitations can be archived",
            code: "INVITATION_CANNOT_ARCHIVE",
          },
          { status: 400 }
        );
      }
      const [updated] = await db
        .update(invitations)
        .set({ archivedAt: new Date() })
        .where(eq(invitations.id, invitationId))
        .returning();
      return NextResponse.json({
        ok: true,
        message: "Invitation archived",
        invitation: serializeInvitation(updated),
      });
    }

    if (action === "unarchive") {
      if (!canUnarchiveInvitation(archivedAt)) {
        return NextResponse.json(
          {
            ok: false,
            error: "Invitation is not archived",
            code: "INVITATION_NOT_ARCHIVED",
          },
          { status: 400 }
        );
      }
      const [updated] = await db
        .update(invitations)
        .set({ archivedAt: null })
        .where(eq(invitations.id, invitationId))
        .returning();
      return NextResponse.json({
        ok: true,
        message: "Invitation restored",
        invitation: serializeInvitation(updated),
      });
    }

    if (action === "extend") {
      if (!canExtendInvitation(status)) {
        return NextResponse.json(
          {
            ok: false,
            error: `Cannot extend invitation with status: ${status}`,
            code: "INVITATION_NOT_PENDING",
          },
          { status: 400 }
        );
      }

      const nextExpiresAt = calculateExpirationDate(expirationDays);
      const [updated] = await db
        .update(invitations)
        .set({ expiresAt: nextExpiresAt, status: "pending", archivedAt: null })
        .where(eq(invitations.id, invitationId))
        .returning();

      return NextResponse.json({
        ok: true,
        message: "Invitation expiry updated",
        invitation: serializeInvitation(updated),
      });
    }

    if (!canResendInvitation(status, expiresAt)) {
      return NextResponse.json(
        {
          ok: false,
          error: "Only expired invitations can be resent",
          code: "INVITATION_NOT_EXPIRED",
        },
        { status: 400 }
      );
    }

    const existingMember = await db
      .select({ id: profiles.userId })
      .from(profiles)
      .innerJoin(memberships, eq(memberships.userId, profiles.userId))
      .where(
        and(
          eq(profiles.email, current.email),
          eq(memberships.orgId, orgId),
          eq(memberships.status, "active")
        )
      )
      .limit(1);

    if (existingMember[0]) {
      return NextResponse.json(
        { ok: false, error: "User is already a member of this organization", code: "ALREADY_MEMBER" },
        { status: 409 }
      );
    }

    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const recentInvites = await db
      .select({ count: sql<number>`count(*)` })
      .from(invitations)
      .where(
        and(
          eq(invitations.orgId, orgId),
          sql`${invitations.createdAt} > ${oneHourAgo.toISOString()}::timestamptz`
        )
      );

    if ((recentInvites[0]?.count || 0) >= MAX_INVITATIONS_PER_ORG_PER_HOUR) {
      return NextResponse.json(
        { ok: false, error: "Rate limit exceeded. Please try again later.", code: "RATE_LIMITED" },
        { status: 429 }
      );
    }

    const token = generateInvitationToken();
    const nextExpiresAt = calculateExpirationDate(expirationDays);

    const [updated] = await db
      .update(invitations)
      .set({
        token,
        expiresAt: nextExpiresAt,
        status: "pending",
        archivedAt: null,
      })
      .where(eq(invitations.id, invitationId))
      .returning();

    const org = await db
      .select({ name: organizations.name })
      .from(organizations)
      .where(eq(organizations.id, orgId))
      .limit(1);

    const inviterProfile = await db
      .select({ displayName: profiles.displayName, email: profiles.email })
      .from(profiles)
      .where(eq(profiles.userId, user.id))
      .limit(1);

    const inviterName = inviterProfile[0]?.displayName || inviterProfile[0]?.email || "A team member";
    const organizationName = org[0]?.name || "Organization";

    sendInvitationEmail({
      recipientEmail: current.email,
      inviterName,
      organizationName,
      role: current.role,
      token,
      expiresAt: nextExpiresAt,
    }).catch((err) => {
      console.error("Failed to send invitation email:", err);
    });

    return NextResponse.json({
      ok: true,
      message: "Invitation resent",
      invitation: serializeInvitation(updated, token),
    });
  } catch (error) {
    console.error("Error updating invitation:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to update invitation" },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/organizations/[orgId]/invitations/[invitationId]
 * Revoke/cancel an invitation (admin/owner or inviter)
 */
export async function DELETE(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId, invitationId } = await context.params;

  try {
    // 1. Look up invitation by ID or by email
    const [invitation] = await db
      .select({
        id: invitations.id,
        orgId: invitations.orgId,
        email: invitations.email,
        status: invitations.status,
        invitedByUserId: invitations.invitedByUserId,
      })
      .from(invitations)
      .where(or(eq(invitations.id, invitationId), eq(invitations.email, invitationId)))
      .limit(1);

    if (invitation) {
      // Permission check: inviter or admin/owner of either org
      if (invitation.invitedByUserId !== user.id) {
        const callerAdminMemberships = await db
          .select({ role: memberships.role })
          .from(memberships)
          .where(
            and(
              inArray(memberships.orgId, [orgId, invitation.orgId]),
              eq(memberships.userId, user.id),
              eq(memberships.status, "active"),
              inArray(memberships.role, ["owner", "admin"])
            )
          )
          .limit(1);

        if (!callerAdminMemberships[0]) {
          return NextResponse.json(
            { ok: false, error: "Only admins or the inviter can revoke invitations" },
            { status: 403 }
          );
        }
      }

      if (!canRevokeInvitation(invitation.status)) {
        return NextResponse.json(
          { ok: false, error: `Cannot revoke invitation with status: ${invitation.status}` },
          { status: 400 }
        );
      }

      await db
        .update(invitations)
        .set({ status: "revoked" })
        .where(eq(invitations.id, invitation.id));

      if (invitation.email) {
        await db
          .delete(taskCollaboratorInvitations)
          .where(eq(taskCollaboratorInvitations.email, invitation.email.toLowerCase()));
      }

      return NextResponse.json({
        ok: true,
        message: "Invitation revoked successfully",
      });
    }

    // Fallback: If not found in invitations table, check if caller is admin in current org and remove any taskCollaboratorInvitations
    const callerAdminMemberships = await db
      .select({ role: memberships.role })
      .from(memberships)
      .where(
        and(
          eq(memberships.orgId, orgId),
          eq(memberships.userId, user.id),
          eq(memberships.status, "active"),
          inArray(memberships.role, ["owner", "admin"])
        )
      )
      .limit(1);

    if (callerAdminMemberships[0]) {
      const deleted = await db
        .delete(taskCollaboratorInvitations)
        .where(
          or(
            eq(taskCollaboratorInvitations.email, invitationId.toLowerCase()),
            eq(taskCollaboratorInvitations.taskId, invitationId)
          )
        )
        .returning();

      if (deleted.length > 0) {
        return NextResponse.json({
          ok: true,
          message: "Pending collaborator assignment removed",
        });
      }
    }

    return NextResponse.json({ ok: false, error: "Invitation not found" }, { status: 404 });
  } catch (error) {
    console.error("Error revoking invitation:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to revoke invitation" },
      { status: 500 }
    );
  }
}
