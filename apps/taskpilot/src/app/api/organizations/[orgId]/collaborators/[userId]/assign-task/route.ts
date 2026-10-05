import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { tasks, taskCollaborators, taskAssignees, memberships, invitations, taskCollaboratorInvitations } from "@/db/schema";
import { eq, and, or, inArray, sql } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { canManageCollaborators } from "@/lib/auth/roles";
import { syncCrossOrgTaskDelegation } from "@/lib/tasks/cross-org-delegation";
import { createNotification } from "@/lib/notifications/create";
import { z } from "zod";

type RouteContext = {
  params: Promise<{ orgId: string; userId: string }>;
};

const AssignTaskSchema = z.object({
  taskIds: z.array(z.string().uuid()).optional(),
  taskId: z.string().uuid().nullable().optional(),
});

/**
 * POST /api/organizations/[orgId]/collaborators/[userId]/assign-task
 * Assigns or reassigns a collaborator to one or multiple tasks, or unassigns them.
 * A collaborator can be assigned to multiple tasks.
 * A task can have at most 1 collaborator (replaces if previously occupied).
 */
export async function POST(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId, userId } = await context.params;

  try {
    // Check caller permission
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

    if (!callerMembership[0] || !canManageCollaborators(callerMembership[0].role)) {
      return NextResponse.json(
        { ok: false, error: "You do not have permission to assign tasks to collaborators" },
        { status: 403 }
      );
    }

    const orgIdsToSearch = [orgId];
    const ownOrgMemberships = await db
      .select({ orgId: memberships.orgId })
      .from(memberships)
      .where(
        and(
          eq(memberships.userId, user.id),
          eq(memberships.status, "active")
        )
      );
    for (const m of ownOrgMemberships) {
      if (m.orgId && !orgIdsToSearch.includes(m.orgId)) {
        orgIdsToSearch.push(m.orgId);
      }
    }

    // Verify target is a collaborator in this org or invited by the caller
    const targetCollab = await db
      .select({ id: memberships.id })
      .from(memberships)
      .where(
        and(
          or(
            inArray(memberships.orgId, orgIdsToSearch),
            eq(memberships.invitedByUserId, user.id)
          ),
          eq(memberships.userId, userId),
          eq(memberships.role, "collaborator"),
          eq(memberships.status, "active")
        )
      )
      .limit(1);

    let pendingTargetEmail: string | null = null;

    if (!targetCollab[0]) {
      const targetHasTasks = await db
        .select({ taskId: taskCollaborators.taskId })
        .from(taskCollaborators)
        .where(eq(taskCollaborators.userId, userId))
        .limit(1);

      if (!targetHasTasks[0]) {
        const pendingInv = await db
          .select({ id: invitations.id, email: invitations.email })
          .from(invitations)
          .where(
            and(
              or(
                inArray(invitations.orgId, orgIdsToSearch),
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

        if (pendingInv[0]) {
          pendingTargetEmail = pendingInv[0].email;
        } else {
          const pendingTaskInv = await db
            .select({ id: taskCollaboratorInvitations.id, email: taskCollaboratorInvitations.email })
            .from(taskCollaboratorInvitations)
            .where(
              or(
                eq(taskCollaboratorInvitations.id, userId),
                eq(taskCollaboratorInvitations.email, userId)
              )
            )
            .limit(1);

          if (pendingTaskInv[0]) {
            pendingTargetEmail = pendingTaskInv[0].email;
          } else {
            return NextResponse.json({ ok: false, error: "Collaborator not found" }, { status: 404 });
          }
        }
      }
    }

    const body = await req.json().catch(() => ({}));
    const parsed = AssignTaskSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || "Invalid input" },
        { status: 400 }
      );
    }

    // Resolve target task IDs list
    let targetTaskIds: string[] = [];
    if (parsed.data.taskIds !== undefined) {
      targetTaskIds = [...new Set(parsed.data.taskIds)];
    } else if (parsed.data.taskId !== undefined) {
      targetTaskIds = parsed.data.taskId ? [parsed.data.taskId] : [];
    }

    // If caller is a collaborator, verify they are assigned to all target tasks
    if (callerMembership[0].role === "collaborator" && targetTaskIds.length > 0) {
      const callerAssigned = await db
        .select({ taskId: taskCollaborators.taskId })
        .from(taskCollaborators)
        .where(
          and(
            inArray(taskCollaborators.taskId, targetTaskIds),
            eq(taskCollaborators.userId, user.id)
          )
        );
      const callerAssignedSet = new Set(callerAssigned.map((a) => a.taskId));
      for (const tid of targetTaskIds) {
        if (!callerAssignedSet.has(tid)) {
          return NextResponse.json(
            { ok: false, error: "You can only assign tasks that are assigned to you" },
            { status: 403 }
          );
        }
      }
    }

    // 1. Find all tasks in this organization where this collaborator is currently assigned
    const existingAssignments = await db
      .select({ taskId: taskCollaborators.taskId })
      .from(taskCollaborators)
      .innerJoin(tasks, eq(tasks.id, taskCollaborators.taskId))
      .where(
        and(
          eq(tasks.orgId, orgId),
          eq(taskCollaborators.userId, userId)
        )
      );

    const existingTaskIds = new Set(existingAssignments.map((a) => a.taskId));
    const targetTaskIdSet = new Set(targetTaskIds);

    // 2. Remove collaborator (and their sub-collaborators) from tasks that are no longer assigned
    if (existingTaskIds.size > 0) {
      const allMemberships = await db
        .select({ userId: memberships.userId, invitedByUserId: memberships.invitedByUserId })
        .from(memberships)
        .where(eq(memberships.orgId, orgId));

      const inviterMap = new Map<string, string>();
      for (const m of allMemberships) {
        if (m.invitedByUserId) inviterMap.set(m.userId, m.invitedByUserId);
      }

      for (const oldTaskId of existingTaskIds) {
        if (!targetTaskIdSet.has(oldTaskId)) {
          const currentTaskCollabs = await db
            .select({ userId: taskCollaborators.userId })
            .from(taskCollaborators)
            .where(eq(taskCollaborators.taskId, oldTaskId));

          const uidsToRemove = new Set<string>([userId]);
          for (const c of currentTaskCollabs) {
            if (inviterMap.get(c.userId) === userId) {
              uidsToRemove.add(c.userId);
            }
          }

          await db
            .delete(taskCollaborators)
            .where(
              and(
                eq(taskCollaborators.taskId, oldTaskId),
                inArray(taskCollaborators.userId, Array.from(uidsToRemove))
              )
            );

          const remainingTaskCollabs = await db
            .select({ userId: taskCollaborators.userId })
            .from(taskCollaborators)
            .where(eq(taskCollaborators.taskId, oldTaskId));

          await syncCrossOrgTaskDelegation(db, {
            sourceTaskId: oldTaskId,
            sourceOrgId: orgId,
            collaboratorUserIds: remainingTaskCollabs.map((c) => c.userId),
            delegatorUserId: user.id,
          });

          // Send task removal notification
          try {
            const [oldTask] = await db.select({ title: tasks.title, orgId: tasks.orgId }).from(tasks).where(eq(tasks.id, oldTaskId)).limit(1);
            if (oldTask) {
              await createNotification({
                recipientUserId: userId,
                type: "task_collaborator_removed",
                title: "Removed from task",
                body: `You have been removed from the task "${oldTask.title}"`,
                recipientKind: "member",
                meta: { taskId: oldTaskId, orgId: oldTask.orgId ?? orgId },
                entityType: "task",
                entityId: oldTaskId,
              });
            }
          } catch (notifErr) {
            console.warn("Failed to dispatch unassign notification:", notifErr);
          }
        }
      }
    }

    // 3. Assign collaborator to target tasks
    for (const newTaskId of targetTaskIds) {
      // Verify task belongs to this organization or is assigned to caller
      const assignedToCallerTasks = await db
        .select({ taskId: taskCollaborators.taskId })
        .from(taskCollaborators)
        .where(
          and(
            eq(taskCollaborators.taskId, newTaskId),
            eq(taskCollaborators.userId, user.id)
          )
        );
      const isAssignedToCaller = assignedToCallerTasks.length > 0;

      const taskCheck = await db
        .select({ id: tasks.id, title: tasks.title, orgId: tasks.orgId })
        .from(tasks)
        .where(
          and(
            eq(tasks.id, newTaskId),
            or(
              eq(tasks.orgId, orgId),
              inArray(tasks.orgId, orgIdsToSearch),
              isAssignedToCaller ? sql`1=1` : sql`1=0`
            )
          )
        )
        .limit(1);

      if (!taskCheck[0]) continue;

      // Remove any other sub-collaborator from this task (each tier can have 1 collaborator, preserve caller/upstream)
      const prevCollabsOnTask = await db
        .select({ userId: taskCollaborators.userId })
        .from(taskCollaborators)
        .where(eq(taskCollaborators.taskId, newTaskId));

      for (const prev of prevCollabsOnTask) {
        if (prev.userId !== userId && prev.userId !== user.id) {
          await db
            .delete(taskCollaborators)
            .where(
              and(
                eq(taskCollaborators.taskId, newTaskId),
                eq(taskCollaborators.userId, prev.userId)
              )
            );
        }
      }

      // Add collaborator to task
      if (pendingTargetEmail) {
        await db
          .insert(taskCollaboratorInvitations)
          .values({
            taskId: newTaskId,
            email: pendingTargetEmail,
            invitedByUserId: user.id,
          })
          .onConflictDoNothing();
      } else {
        await db
          .insert(taskCollaborators)
          .values({
            taskId: newTaskId,
            userId,
          })
          .onConflictDoNothing();
      }

      const allUpdatedCollabs = await db
        .select({ userId: taskCollaborators.userId })
        .from(taskCollaborators)
        .where(eq(taskCollaborators.taskId, newTaskId));

      // Trigger cross-org delegation for sub-contractor
      await syncCrossOrgTaskDelegation(db, {
        sourceTaskId: newTaskId,
        sourceOrgId: taskCheck[0].orgId ?? orgId,
        collaboratorUserIds: allUpdatedCollabs.map((c) => c.userId),
        delegatorUserId: user.id,
      });

      // Send assignment notification if newly assigned to this task
      if (!existingTaskIds.has(newTaskId) && userId) {
        try {
          await createNotification({
            recipientUserId: userId,
            type: "task_assigned",
            title: "Assigned to task",
            body: `You have been assigned to collaborate on "${taskCheck[0].title}"`,
            recipientKind: "member",
            meta: { taskId: newTaskId, orgId: taskCheck[0].orgId ?? orgId },
            entityType: "task",
            entityId: newTaskId,
          });
        } catch (notifErr) {
          console.warn("Failed to dispatch task assignment notification:", notifErr);
        }
      }
    }

    return NextResponse.json({ ok: true, assignedCount: targetTaskIds.length });
  } catch (error) {
    console.error("Error updating collaborator task assignment:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to update task assignment" },
      { status: 500 }
    );
  }
}
