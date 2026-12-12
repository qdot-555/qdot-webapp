import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { memberships, organizations, tasks, taskAssignees, profiles } from "@/db/schema";
import { eq, and, inArray, or, asc } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { createNotifications } from "@/lib/notifications/create";
import { canRemoveOrganizationMember } from "@/lib/organization-member-permissions";

type RouteContext = {
  params: Promise<{ orgId: string; memberId: string }>;
};

// Schema for updating member role
const UpdateMemberSchema = z.object({
  role: z.enum(["admin", "member", "viewer"]), // Cannot set to 'owner'
});

/**
 * PATCH /api/organizations/[orgId]/members/[memberId]
 * Update member role (owner/admin only)
 */
export async function PATCH(
  req: NextRequest,
  context: RouteContext
) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId, memberId } = await context.params;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = UpdateMemberSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Invalid role" },
      { status: 400 }
    );
  }

  const { role: newRole } = parse.data;

  try {
    // Verify requester is owner or admin
    const requesterMembership = await db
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

    if (!requesterMembership[0] || !["owner", "admin"].includes(requesterMembership[0].role)) {
      return NextResponse.json(
        { ok: false, error: "Only owners and admins can update member roles" },
        { status: 403 }
      );
    }

    // Get the target member
    const targetMember = await db
      .select({ userId: memberships.userId, role: memberships.role })
      .from(memberships)
      .where(
        and(
          eq(memberships.id, memberId),
          eq(memberships.orgId, orgId)
        )
      )
      .limit(1);

    if (!targetMember[0]) {
      return NextResponse.json(
        { ok: false, error: "Member not found" },
        { status: 404 }
      );
    }

    // Cannot change owner's role
    if (targetMember[0].role === "owner") {
      return NextResponse.json(
        { ok: false, error: "Cannot change the owner's role" },
        { status: 403 }
      );
    }

    // Admins cannot promote to admin (only owner can)
    if (requesterMembership[0].role === "admin" && newRole === "admin") {
      return NextResponse.json(
        { ok: false, error: "Only the organization owner can promote members to admin" },
        { status: 403 }
      );
    }

    // Update the member's role
    const [updated] = await db
      .update(memberships)
      .set({ role: newRole, updatedAt: new Date() })
      .where(eq(memberships.id, memberId))
      .returning();

    return NextResponse.json({
      ok: true,
      member: {
        id: updated.id,
        role: updated.role,
        updatedAt: updated.updatedAt?.toISOString(),
      },
    });
  } catch (error) {
    console.error("Error updating member:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to update member" },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/organizations/[orgId]/members/[memberId]
 * Remove member from organization (owner/admin, or self-removal)
 */
export async function DELETE(
  req: NextRequest,
  context: RouteContext
) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId, memberId } = await context.params;

  try {
    // Get the target member
    const targetMember = await db
      .select({
        userId: memberships.userId,
        role: memberships.role,
        invitedByUserId: memberships.invitedByUserId,
      })
      .from(memberships)
      .where(
        and(
          eq(memberships.id, memberId),
          eq(memberships.orgId, orgId)
        )
      )
      .limit(1);

    if (!targetMember[0]) {
      return NextResponse.json(
        { ok: false, error: "Member not found" },
        { status: 404 }
      );
    }

    // Cannot remove the owner
    if (targetMember[0].role === "owner") {
      return NextResponse.json(
        { ok: false, error: "Cannot remove the organization owner" },
        { status: 403 }
      );
    }

    // Inviter permissions require an active membership in this organization.
    const isSelfRemoval = targetMember[0].userId === user.id;
    const requesterMembership = await db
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

    if (
      !canRemoveOrganizationMember({
        actorUserId: user.id,
        actorRole: requesterMembership[0]?.role ?? null,
        targetUserId: targetMember[0].userId,
        targetRole: targetMember[0].role,
        invitedByUserId: targetMember[0].invitedByUserId,
      })
    ) {
      return NextResponse.json(
        { ok: false, error: "Only active organization members may remove collaborators" },
        { status: 403 }
      );
    }

    // Identify sub-collaborators ONLY WITHIN THIS ORG (orgId)
    const subCollabsInOrg = await db
      .select({ userId: memberships.userId, id: memberships.id })
      .from(memberships)
      .where(
        and(
          eq(memberships.orgId, orgId),
          eq(memberships.invitedByUserId, targetMember[0].userId),
          eq(memberships.role, "collaborator")
        )
      );

    const userIdsToRemoveFromOrg = [targetMember[0].userId, ...subCollabsInOrg.map((s) => s.userId)];
    const membershipIdsToDelete = new Set<string>([
      memberId,
      ...subCollabsInOrg.map((s) => s.id),
    ]);

    // Find tasks affected strictly in orgId
    const orgAssigneeTasks = await db
      .select({ taskId: taskAssignees.taskId })
      .from(taskAssignees)
      .innerJoin(tasks, eq(tasks.id, taskAssignees.taskId))
      .where(
        and(
          eq(tasks.orgId, orgId),
          inArray(taskAssignees.userId, userIdsToRemoveFromOrg)
        )
      );

    const orgTaskIds = Array.from(new Set(orgAssigneeTasks.map((t) => t.taskId)));

    const removalAllowed = await db.transaction(async (tx) => {
      const lockedMembers = await tx
        .select({
          id: memberships.id,
          userId: memberships.userId,
          role: memberships.role,
          status: memberships.status,
          invitedByUserId: memberships.invitedByUserId,
        })
        .from(memberships)
        .where(
          and(
            eq(memberships.orgId, orgId),
            or(
              eq(memberships.id, memberId),
              eq(memberships.userId, user.id)
            )
          )
        )
        .orderBy(asc(memberships.id))
        .for("update");
      const currentMember = lockedMembers.find((member) => member.id === memberId);
      const currentRequester = lockedMembers.find(
        (member) => member.userId === user.id && member.status === "active"
      );
      if (
        !currentMember ||
        currentMember.userId !== targetMember[0].userId ||
        !canRemoveOrganizationMember({
          actorUserId: user.id,
          actorRole: currentRequester?.role ?? null,
          targetUserId: currentMember.userId,
          targetRole: currentMember.role,
          invitedByUserId: currentMember.invitedByUserId,
        })
      ) {
        return false;
      }

      // 1. Remove their task assignments made by this org: on its own tasks, and the internal
      //    assignments it made on tasks delegated to it (otherwise a removed person would stay
      //    listed as this org's assignee on another org's task).
      await tx.delete(taskAssignees).where(
        and(
          inArray(taskAssignees.userId, userIdsToRemoveFromOrg),
          orgTaskIds.length > 0
            ? or(inArray(taskAssignees.taskId, orgTaskIds), eq(taskAssignees.sourceOrgId, orgId))
            : eq(taskAssignees.sourceOrgId, orgId)
        )
      );

      // 2. Remove memberships
      if (membershipIdsToDelete.size > 0) {
        await tx
          .delete(memberships)
          .where(
            inArray(memberships.id, Array.from(membershipIdsToDelete))
          );
      }
      return true;
    });

    if (!removalAllowed) {
      return NextResponse.json(
        { ok: false, error: "Membership or permissions changed; refresh and try again" },
        { status: 403 }
      );
    }

    // 4. Send notifications to removed users
    try {
      const [orgRow] = await db
        .select({ name: organizations.name })
        .from(organizations)
        .where(eq(organizations.id, orgId))
        .limit(1);
      const orgName = orgRow?.name ?? "the organization";

      const affectedTaskRows = orgTaskIds.length > 0
        ? await db
            .select({ id: tasks.id, title: tasks.title })
            .from(tasks)
            .where(inArray(tasks.id, orgTaskIds))
        : [];

      const notifs: Parameters<typeof createNotifications>[0] = [];
      for (const uid of userIdsToRemoveFromOrg) {
        if (uid === user.id) continue;
        notifs.push({
          recipientUserId: uid,
          type: "organization_removed",
          title: "Removed from organization",
          body: `You have been removed from ${orgName}`,
          recipientKind: "member",
          meta: { orgId },
          entityType: "organization",
          entityId: orgId,
        });

        for (const t of affectedTaskRows) {
          notifs.push({
            recipientUserId: uid,
            type: "task_collaborator_removed",
            title: "Removed from task",
            body: `You have been removed from the task "${t.title}" in ${orgName}`,
            recipientKind: "member",
            meta: { taskId: t.id, orgId },
            entityType: "task",
            entityId: t.id,
          });
        }
      }

      if (notifs.length > 0) {
        await createNotifications(notifs);
      }
    } catch (notifErr) {
      console.warn("Failed to dispatch member removal notifications:", notifErr);
    }

    return NextResponse.json({
      ok: true,
      message: isSelfRemoval ? "You have left the organization" : "Member removed successfully",
    });
  } catch (error) {
    console.error("Error removing member:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to remove member" },
      { status: 500 }
    );
  }
}

