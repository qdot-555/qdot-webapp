import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { memberships, profiles, tasks, taskCollaborators, taskAssignees, taskCollaboratorInvitations, invitations, organizations } from "@/db/schema";
import { eq, and, or, inArray } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { canManageCollaborators } from "@/lib/auth/roles";
import { syncCrossOrgTaskDelegation } from "@/lib/tasks/cross-org-delegation";
import { createNotifications } from "@/lib/notifications/create";
import { z } from "zod";

type RouteContext = {
  params: Promise<{ orgId: string; userId: string }>;
};

const UpdateCollaboratorSchema = z.object({
  displayName: z.string().min(1, "Name cannot be empty").max(80).optional(),
  phoneNumber: z.string().max(30).optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
});

/**
 * PATCH /api/organizations/[orgId]/collaborators/[userId]
 * Allows owner/admin/authorized member to update a collaborator's display details.
 * Only editable fields: displayName, phoneNumber.
 */
export async function PATCH(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId, userId } = await context.params;

  // Check caller has permission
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

  if (!callerMembership[0]) {
    return NextResponse.json({ ok: false, error: "Organization not found or access denied" }, { status: 404 });
  }

  if (!canManageCollaborators(callerMembership[0].role)) {
    return NextResponse.json(
      { ok: false, error: "You do not have permission to edit collaborator details" },
      { status: 403 }
    );
  }

  // Verify the target user is a collaborator in this org or invited by the caller
  const targetMembership = await db
    .select({ id: memberships.id })
    .from(memberships)
    .where(
      and(
        or(eq(memberships.orgId, orgId), eq(memberships.invitedByUserId, user.id)),
        eq(memberships.userId, userId),
        eq(memberships.role, "collaborator"),
        eq(memberships.status, "active")
      )
    )
    .limit(1);

  if (!targetMembership[0]) {
    return NextResponse.json({ ok: false, error: "Collaborator not found" }, { status: 404 });
  }

  const body = await req.json();
  const parsed = UpdateCollaboratorSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }

  const { displayName, phoneNumber } = parsed.data;
  const updateFields: Record<string, unknown> = {};
  if (displayName !== undefined) updateFields.displayName = displayName;
  if (phoneNumber !== undefined) updateFields.phoneNumber = phoneNumber ?? null;

  if (Object.keys(updateFields).length === 0) {
    return NextResponse.json({ ok: true, message: "Nothing to update" });
  }

  await db.update(profiles).set(updateFields).where(eq(profiles.userId, userId));

  return NextResponse.json({ ok: true });
}

/**
 * DELETE /api/organizations/[orgId]/collaborators/[userId]
 * Permanently removes a collaborator from the organization:
 * - Unassigns tasks in this org (orgId)
 * - Removes active collaborator membership in this org (orgId)
 * - Does NOT touch memberships or circles in any other organization
 * - Triggers cross-org delegation sync for affected tasks in this org
 */
export async function DELETE(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId, userId } = await context.params;

  try {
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

    if (!callerMembership[0]) {
      return NextResponse.json({ ok: false, error: "Organization not found or access denied" }, { status: 404 });
    }

    // Find the target collaborator membership in this organization (orgId)
    const targetMembershipsInOrg = await db
      .select({ id: memberships.id, invitedByUserId: memberships.invitedByUserId, orgId: memberships.orgId })
      .from(memberships)
      .where(
        and(
          eq(memberships.orgId, orgId),
          eq(memberships.userId, userId),
          eq(memberships.role, "collaborator")
        )
      );

    // Also check if caller invited this user directly
    const callerInvitedMemberships = await db
      .select({ id: memberships.id, invitedByUserId: memberships.invitedByUserId, orgId: memberships.orgId })
      .from(memberships)
      .where(
        and(
          eq(memberships.userId, userId),
          eq(memberships.invitedByUserId, user.id),
          eq(memberships.role, "collaborator")
        )
      );

    const isSelf = userId === user.id;
    const isInviter = callerInvitedMemberships.length > 0;
    const isAdmin = ["owner", "admin"].includes(callerMembership[0].role);

    if (!isSelf && !isInviter && !isAdmin) {
      return NextResponse.json(
        { ok: false, error: "You do not have permission to remove this collaborator" },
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
          eq(memberships.invitedByUserId, userId),
          eq(memberships.role, "collaborator")
        )
      );

    const userIdsToRemoveFromOrg = [userId, ...subCollabsInOrg.map((s) => s.userId)];
    
    // Only delete memberships belonging to THIS orgId, plus caller's invited memberships where caller is the inviter
    const membershipIdsToDelete = new Set<string>();
    for (const m of targetMembershipsInOrg) {
      membershipIdsToDelete.add(m.id);
    }
    for (const m of subCollabsInOrg) {
      membershipIdsToDelete.add(m.id);
    }
    if (isInviter) {
      for (const m of callerInvitedMemberships) {
        membershipIdsToDelete.add(m.id);
      }
    }

    // Find affected tasks strictly within THIS org (orgId)
    const orgTasks = await db
      .select({ taskId: taskCollaborators.taskId, orgId: tasks.orgId })
      .from(taskCollaborators)
      .innerJoin(tasks, eq(tasks.id, taskCollaborators.taskId))
      .where(
        and(
          eq(tasks.orgId, orgId),
          inArray(taskCollaborators.userId, userIdsToRemoveFromOrg)
        )
      );

    const orgTaskIds = Array.from(new Set(orgTasks.map((t) => t.taskId)));

    // Also get affected tasks where target user was task assignee in orgId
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
    for (const t of orgAssigneeTasks) {
      if (!orgTaskIds.includes(t.taskId)) {
        orgTaskIds.push(t.taskId);
      }
    }

    // Get emails of users being removed
    const userProfiles = userIdsToRemoveFromOrg.length > 0
      ? await db
          .select({ email: profiles.email })
          .from(profiles)
          .where(inArray(profiles.userId, userIdsToRemoveFromOrg))
      : [];
    const emailsToRemove = userProfiles.map((p) => p.email.toLowerCase()).filter(Boolean);

    await db.transaction(async (tx) => {
      // 1. Remove from task assignments strictly within this org's tasks
      if (orgTaskIds.length > 0) {
        await tx.delete(taskCollaborators).where(
          and(
            inArray(taskCollaborators.taskId, orgTaskIds),
            inArray(taskCollaborators.userId, userIdsToRemoveFromOrg)
          )
        );
        await tx.delete(taskAssignees).where(
          and(
            inArray(taskAssignees.taskId, orgTaskIds),
            inArray(taskAssignees.userId, userIdsToRemoveFromOrg)
          )
        );
        if (emailsToRemove.length > 0) {
          await tx.delete(taskCollaboratorInvitations).where(
            and(
              inArray(taskCollaboratorInvitations.taskId, orgTaskIds),
              or(
                inArray(taskCollaboratorInvitations.invitedByUserId, userIdsToRemoveFromOrg),
                inArray(taskCollaboratorInvitations.email, emailsToRemove)
              )
            )
          );
        }
      }

      // If inviter is deleting, also clear their invitations for this collaborator
      if (isInviter) {
        const inviteConditions = [eq(invitations.acceptedByUserId, userId)];
        if (emailsToRemove.length > 0) {
          inviteConditions.push(inArray(invitations.email, emailsToRemove));
        }
        await tx.delete(invitations).where(
          and(
            eq(invitations.invitedByUserId, user.id),
            or(...inviteConditions)
          )
        );
      }

      // 2. Remove memberships
      if (membershipIdsToDelete.size > 0) {
        await tx
          .delete(memberships)
          .where(
            inArray(memberships.id, Array.from(membershipIdsToDelete))
          );
      }
    });

    // 3. Sync cross-org delegation for affected tasks in orgId
    for (const taskId of orgTaskIds) {
      const remainingCollabs = await db
        .select({ userId: taskCollaborators.userId })
        .from(taskCollaborators)
        .where(eq(taskCollaborators.taskId, taskId));

      try {
        await syncCrossOrgTaskDelegation(db, {
          sourceTaskId: taskId,
          sourceOrgId: orgId,
          collaboratorUserIds: remainingCollabs.map((c) => c.userId),
          delegatorUserId: user.id,
        });
      } catch (syncErr) {
        console.error("Cross-org delegation sync failed after collaborator deletion:", syncErr);
      }
    }

    // 4. Send notifications to removed collaborators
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
        // Org removal notification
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

        // Task removal notifications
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
      console.warn("Failed to dispatch collaborator removal notifications:", notifErr);
    }

    return NextResponse.json({ ok: true, message: "Collaborator removed from organization" });
  } catch (error) {
    console.error("Error removing collaborator:", error);
    return NextResponse.json({ ok: false, error: "Failed to remove collaborator" }, { status: 500 });
  }
}

