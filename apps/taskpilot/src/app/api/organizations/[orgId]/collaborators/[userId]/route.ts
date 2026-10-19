import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { memberships, profiles, tasks, taskAssignees, invitations, organizations, contractorRoster } from "@/db/schema";
import { eq, and, or, inArray, isNotNull, sql } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { canManageCollaborators } from "@/lib/auth/roles";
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

  // Verify the target user is a collaborator in this org
  const targetMembership = await db
    .select({ id: memberships.id })
    .from(memberships)
    .where(
      and(
        eq(memberships.orgId, orgId),
        eq(memberships.userId, userId),
        eq(memberships.role, "collaborator"),
        eq(memberships.status, "active")
      )
    )
    .limit(1);

  if (!targetMembership[0]) {
    // Check if target is in caller's contractor roster
    const [rosterEntry] = await db
      .select({ id: contractorRoster.id })
      .from(contractorRoster)
      .where(
        and(
          eq(contractorRoster.contractorUserId, user.id),
          or(
            eq(contractorRoster.collaboratorUserId, userId),
            eq(contractorRoster.id, userId),
            eq(contractorRoster.email, userId)
          )
        )
      )
      .limit(1);

    if (!rosterEntry) {
      return NextResponse.json({ ok: false, error: "Collaborator not found" }, { status: 404 });
    }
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

  if (displayName) {
    await db
      .update(contractorRoster)
      .set({ displayName, updatedAt: new Date() })
      .where(
        and(
          eq(contractorRoster.contractorUserId, user.id),
          or(
            eq(contractorRoster.collaboratorUserId, userId),
            eq(contractorRoster.id, userId)
          )
        )
      );
  }

  if (Object.keys(updateFields).length > 0) {
    await db.update(profiles).set(updateFields).where(eq(profiles.userId, userId));
  }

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

    // Find candidate memberships for the target collaborator
    const candidateMemberships = await db
      .select({
        id: memberships.id,
        userId: memberships.userId,
        orgId: memberships.orgId,
        invitedByUserId: memberships.invitedByUserId,
      })
      .from(memberships)
      .where(
        and(
          or(
            eq(memberships.orgId, orgId),
            eq(memberships.invitedByUserId, user.id)
          ),
          eq(memberships.userId, userId),
          eq(memberships.role, "collaborator"),
          eq(memberships.status, "active")
        )
      );

    // Support deleting pending invitation or roster entry if no active membership exists
    let pendingInviteTarget: { id: string; orgId: string; email: string; invitedByUserId: string | null } | null = null;
    let rosterTarget: { id: string; email: string; collaboratorUserId: string | null } | null = null;
    let targetMemberships: typeof candidateMemberships = [];

    if (candidateMemberships.length === 0) {
      const [inv] = await db
        .select({
          id: invitations.id,
          orgId: invitations.orgId,
          email: invitations.email,
          invitedByUserId: invitations.invitedByUserId,
        })
        .from(invitations)
        .where(
          and(
            or(
              eq(invitations.orgId, orgId),
              eq(invitations.invitedByUserId, user.id)
            ),
            or(
              eq(invitations.id, userId),
              eq(invitations.email, userId)
            ),
            eq(invitations.status, "pending")
          )
        )
        .limit(1);

      if (inv) {
        const isInviterPending = inv.invitedByUserId === user.id;
        const isOrgOwnerPending = callerMembership[0].role === "owner";
        const isAdminPending = ["owner", "admin"].includes(callerMembership[0].role);

        if (!isInviterPending && !isAdminPending && !isOrgOwnerPending) {
          return NextResponse.json(
            { ok: false, error: "You do not have permission to remove this collaborator" },
            { status: 403 }
          );
        }
        pendingInviteTarget = inv;
      } else {
        // Also support deleting directly from caller's personal contractor roster
        const [roster] = await db
          .select({
            id: contractorRoster.id,
            email: contractorRoster.email,
            collaboratorUserId: contractorRoster.collaboratorUserId,
          })
          .from(contractorRoster)
          .where(
            and(
              eq(contractorRoster.contractorUserId, user.id),
              or(
                eq(contractorRoster.collaboratorUserId, userId),
                eq(contractorRoster.id, userId),
                eq(contractorRoster.email, userId)
              )
            )
          )
          .limit(1);

        if (!roster) {
          return NextResponse.json({ ok: false, error: "Collaborator not found" }, { status: 404 });
        }
        rosterTarget = roster;
      }
    } else {
      const isSelf = userId === user.id;
      const isInviter = candidateMemberships.some((m) => m.invitedByUserId === user.id);
      const isOrgOwner = callerMembership[0].role === "owner";
      const isAdmin = ["owner", "admin"].includes(callerMembership[0].role);

      if (!isSelf && !isInviter && !isAdmin) {
        return NextResponse.json(
          { ok: false, error: "You do not have permission to remove this collaborator" },
          { status: 403 }
        );
      }

      if (isInviter || isOrgOwner) {
        targetMemberships = candidateMemberships;
      } else {
        targetMemberships = candidateMemberships.filter((m) => m.orgId === orgId);
      }
    }

    const affectedOrgIds = Array.from(
      new Set(
        pendingInviteTarget
          ? [pendingInviteTarget.orgId]
          : rosterTarget
          ? [orgId]
          : targetMemberships.map((m) => m.orgId)
      )
    );

    const userIdsToRemoveSet = new Set<string>(
      pendingInviteTarget
        ? []
        : rosterTarget
        ? (rosterTarget.collaboratorUserId ? [rosterTarget.collaboratorUserId] : [])
        : targetMemberships.map((m) => m.userId)
    );
    const emailsToRemoveSet = new Set<string>(
      pendingInviteTarget
        ? [pendingInviteTarget.email.toLowerCase()]
        : rosterTarget
        ? (rosterTarget.email ? [rosterTarget.email.toLowerCase()] : [])
        : []
    );
    const membershipIdsToDeleteSet = new Set<string>(
      targetMemberships.map((m) => m.id)
    );

    if (userIdsToRemoveSet.size > 0) {
      const targetProfiles = await db
        .select({ email: profiles.email })
        .from(profiles)
        .where(inArray(profiles.userId, Array.from(userIdsToRemoveSet)));
      for (const p of targetProfiles) {
        if (p.email) emailsToRemoveSet.add(p.email.toLowerCase());
      }
    }

    // Recursively discover all downstream sub-collaborators within affectedOrgIds
    let newlyDiscovered = true;
    while (newlyDiscovered) {
      newlyDiscovered = false;
      const currentUids = Array.from(userIdsToRemoveSet);

      if (currentUids.length > 0) {
        // 1. Direct sub-collaborator memberships in affectedOrgIds
        const childMemberships = await db
          .select({
            id: memberships.id,
            userId: memberships.userId,
          })
          .from(memberships)
          .where(
            and(
              inArray(memberships.orgId, affectedOrgIds),
              inArray(memberships.invitedByUserId, currentUids),
              eq(memberships.role, "collaborator")
            )
          );

        for (const cm of childMemberships) {
          if (!userIdsToRemoveSet.has(cm.userId)) {
            userIdsToRemoveSet.add(cm.userId);
            newlyDiscovered = true;
          }
          membershipIdsToDeleteSet.add(cm.id);
        }

        // 2. Contractor roster sub-collaborators of currentUids
        const rosterRows = await db
          .select({
            collaboratorUserId: contractorRoster.collaboratorUserId,
            email: contractorRoster.email,
          })
          .from(contractorRoster)
          .where(inArray(contractorRoster.contractorUserId, currentUids));

        for (const rr of rosterRows) {
          if (rr.email && !emailsToRemoveSet.has(rr.email.toLowerCase())) {
            emailsToRemoveSet.add(rr.email.toLowerCase());
            newlyDiscovered = true;
          }
          if (rr.collaboratorUserId && !userIdsToRemoveSet.has(rr.collaboratorUserId)) {
            const rosterMemberships = await db
              .select({ id: memberships.id })
              .from(memberships)
              .where(
                and(
                  inArray(memberships.orgId, affectedOrgIds),
                  eq(memberships.userId, rr.collaboratorUserId),
                  eq(memberships.role, "collaborator")
                )
              );
            if (rosterMemberships.length > 0) {
              userIdsToRemoveSet.add(rr.collaboratorUserId);
              for (const rm of rosterMemberships) {
                membershipIdsToDeleteSet.add(rm.id);
              }
              newlyDiscovered = true;
            }
          }
        }

        // 3. Pending/accepted invitations in affectedOrgIds invited by currentUids
        const inviteRows = await db
          .select({
            acceptedByUserId: invitations.acceptedByUserId,
            email: invitations.email,
          })
          .from(invitations)
          .where(
            and(
              inArray(invitations.orgId, affectedOrgIds),
              inArray(invitations.invitedByUserId, currentUids)
            )
          );

        for (const ir of inviteRows) {
          if (ir.email && !emailsToRemoveSet.has(ir.email.toLowerCase())) {
            emailsToRemoveSet.add(ir.email.toLowerCase());
            newlyDiscovered = true;
          }
          if (ir.acceptedByUserId && !userIdsToRemoveSet.has(ir.acceptedByUserId)) {
            userIdsToRemoveSet.add(ir.acceptedByUserId);
            const acceptedMemberships = await db
              .select({ id: memberships.id })
              .from(memberships)
              .where(
                and(
                  inArray(memberships.orgId, affectedOrgIds),
                  eq(memberships.userId, ir.acceptedByUserId),
                  eq(memberships.role, "collaborator")
                )
              );
            for (const am of acceptedMemberships) {
              membershipIdsToDeleteSet.add(am.id);
            }
            newlyDiscovered = true;
          }
        }
      }

      // 4. Also check invitations matching any newly discovered emails in affectedOrgIds
      if (emailsToRemoveSet.size > 0) {
        const emailInviteRows = await db
          .select({
            acceptedByUserId: invitations.acceptedByUserId,
          })
          .from(invitations)
          .where(
            and(
              inArray(invitations.orgId, affectedOrgIds),
              inArray(invitations.email, Array.from(emailsToRemoveSet)),
              isNotNull(invitations.acceptedByUserId)
            )
          );

        for (const eir of emailInviteRows) {
          if (eir.acceptedByUserId && !userIdsToRemoveSet.has(eir.acceptedByUserId)) {
            userIdsToRemoveSet.add(eir.acceptedByUserId);
            const acceptedMems = await db
              .select({ id: memberships.id })
              .from(memberships)
              .where(
                and(
                  inArray(memberships.orgId, affectedOrgIds),
                  eq(memberships.userId, eir.acceptedByUserId),
                  eq(memberships.role, "collaborator")
                )
              );
            for (const am of acceptedMems) {
              membershipIdsToDeleteSet.add(am.id);
            }
            newlyDiscovered = true;
          }
        }
      }
    }

    const userIdsToRemoveFromOrg = Array.from(userIdsToRemoveSet);
    const emailsToRemove = Array.from(emailsToRemoveSet);
    const membershipIdsToDelete = Array.from(membershipIdsToDeleteSet);

    // Find affected tasks strictly within affectedOrgIds
    let orgTaskIds: string[] = [];
    if (userIdsToRemoveFromOrg.length > 0) {
      const orgAssigneeTasks = await db
        .select({ taskId: taskAssignees.taskId })
        .from(taskAssignees)
        .innerJoin(tasks, eq(tasks.id, taskAssignees.taskId))
        .where(
          and(
            inArray(tasks.orgId, affectedOrgIds),
            inArray(taskAssignees.userId, userIdsToRemoveFromOrg)
          )
        );

      orgTaskIds = Array.from(new Set(orgAssigneeTasks.map((t) => t.taskId)));
    }

    await db.transaction(async (tx) => {
      // 1. Remove their task assignments made by these orgs: on their own tasks, and the
      //    internal assignments they made on tasks delegated to them.
      if (userIdsToRemoveFromOrg.length > 0) {
        await tx.delete(taskAssignees).where(
          and(
            inArray(taskAssignees.userId, userIdsToRemoveFromOrg),
            orgTaskIds.length > 0
              ? or(inArray(taskAssignees.taskId, orgTaskIds), inArray(taskAssignees.sourceOrgId, affectedOrgIds))
              : inArray(taskAssignees.sourceOrgId, affectedOrgIds)
          )
        );
      }

      // 2. Mark invitations for removed collaborators & their invited downstream sub-collaborators as revoked
      const inviteConditions = [];
      if (userIdsToRemoveFromOrg.length > 0) {
        inviteConditions.push(inArray(invitations.acceptedByUserId, userIdsToRemoveFromOrg));
        inviteConditions.push(inArray(invitations.invitedByUserId, userIdsToRemoveFromOrg));
      }
      if (emailsToRemove.length > 0) {
        inviteConditions.push(inArray(invitations.email, emailsToRemove));
      }
      if (pendingInviteTarget) {
        inviteConditions.push(eq(invitations.id, pendingInviteTarget.id));
      }
      if (inviteConditions.length > 0) {
        await tx
          .update(invitations)
          .set({ status: "revoked" })
          .where(
            and(
              inArray(invitations.orgId, affectedOrgIds),
              or(...inviteConditions)
            )
          );
      }

      // 3. Remove memberships
      if (membershipIdsToDelete.length > 0) {
        await tx
          .delete(memberships)
          .where(
            inArray(memberships.id, membershipIdsToDelete)
          );
      }

      // 4. Remove from caller's contractor roster directory if caller is inviter or org owner or target was in roster
      const isInviterOrOwner =
        Boolean(rosterTarget) ||
        (pendingInviteTarget && pendingInviteTarget.invitedByUserId === user.id) ||
        candidateMemberships.some((m) => m.invitedByUserId === user.id) ||
        callerMembership[0].role === "owner";

      if (isInviterOrOwner) {
        const rosterConditions = [];
        if (userId) rosterConditions.push(eq(contractorRoster.collaboratorUserId, userId));
        if (rosterTarget) {
          rosterConditions.push(eq(contractorRoster.id, rosterTarget.id));
          if (rosterTarget.email) rosterConditions.push(eq(contractorRoster.email, rosterTarget.email));
          if (rosterTarget.collaboratorUserId) {
            rosterConditions.push(eq(contractorRoster.collaboratorUserId, rosterTarget.collaboratorUserId));
          }
        }
        if (emailsToRemove.length > 0) {
          rosterConditions.push(inArray(contractorRoster.email, emailsToRemove));
        }
        if (rosterConditions.length > 0) {
          await tx
            .delete(contractorRoster)
            .where(
              and(
                eq(contractorRoster.contractorUserId, user.id),
                or(...rosterConditions)
              )
            );
        }
      }
    });

    // 3. Send notifications to removed collaborators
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

