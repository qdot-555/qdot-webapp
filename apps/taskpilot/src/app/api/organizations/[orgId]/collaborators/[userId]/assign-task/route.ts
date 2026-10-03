import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { tasks, taskCollaborators, taskAssignees, memberships } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { canManageCollaborators } from "@/lib/auth/roles";
import { syncCrossOrgTaskDelegation } from "@/lib/tasks/cross-org-delegation";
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

    // Verify target is a collaborator in this org
    const targetCollab = await db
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

    if (!targetCollab[0]) {
      return NextResponse.json({ ok: false, error: "Collaborator not found" }, { status: 404 });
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

    // 1. Find all tasks in this org where this collaborator is currently assigned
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

    // 2. Remove collaborator from tasks that are no longer assigned
    for (const oldTaskId of existingTaskIds) {
      if (!targetTaskIdSet.has(oldTaskId)) {
        await db
          .delete(taskCollaborators)
          .where(
            and(
              eq(taskCollaborators.taskId, oldTaskId),
              eq(taskCollaborators.userId, userId)
            )
          );
      }
    }

    // 3. Assign collaborator to target tasks
    for (const newTaskId of targetTaskIds) {
      // Verify task belongs to this org
      const taskCheck = await db
        .select({ id: tasks.id, title: tasks.title })
        .from(tasks)
        .where(and(eq(tasks.id, newTaskId), eq(tasks.orgId, orgId)))
        .limit(1);

      if (!taskCheck[0]) continue;

      // Remove any other collaborator from this task (each task has max 1 collaborator)
      const prevCollabsOnTask = await db
        .select({ userId: taskCollaborators.userId })
        .from(taskCollaborators)
        .where(eq(taskCollaborators.taskId, newTaskId));

      for (const prev of prevCollabsOnTask) {
        if (prev.userId !== userId) {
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
      await db
        .insert(taskCollaborators)
        .values({
          taskId: newTaskId,
          userId,
        })
        .onConflictDoNothing();

      // Trigger cross-org delegation for sub-contractor
      await syncCrossOrgTaskDelegation(db, {
        sourceTaskId: newTaskId,
        sourceOrgId: orgId,
        collaboratorUserIds: [userId],
        delegatorUserId: user.id,
      });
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
