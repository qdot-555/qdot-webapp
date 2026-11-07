import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { tasks, boards, columns, taskAssignees, profiles, memberships, taskDelegations } from "@/db/schema";
import { eq, and, desc, inArray, isNull, sql } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { canManageCollaborators } from "@/lib/auth/roles";
import { excludeArchivedClonesCondition } from "@/lib/tasks/clone-exclusion";
import { liveDelegationEdgeCondition, taskDelegatedToOrgCondition } from "@/lib/tasks/visibility";
import { DELEGATED_BOARD_LABEL } from "@/lib/tasks/collaboration-display";

type RouteContext = {
  params: Promise<{ orgId: string }>;
};

/**
 * GET /api/organizations/[orgId]/tasks
 * Returns tasks in the organization with their board/column info and current collaborator.
 */
export async function GET(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await context.params;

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
      return NextResponse.json(
        { ok: false, error: "Organization not found or access denied" },
        { status: 404 }
      );
    }

    if (!canManageCollaborators(callerMembership[0].role) && callerMembership[0].role !== "collaborator") {
      return NextResponse.json(
        { ok: false, error: "You do not have permission to view tasks" },
        { status: 403 }
      );
    }

    // 1. Fetch native tasks for this organization
    const orgTaskRows = await db
      .select({
        id: tasks.id,
        title: tasks.title,
        priority: tasks.priority,
        completedAt: tasks.completedAt,
        boardId: tasks.boardId,
        boardName: boards.name,
        taskOrgId: tasks.orgId,
        columnId: tasks.columnId,
        columnName: columns.name,
      })
      .from(tasks)
      .innerJoin(boards, eq(boards.id, tasks.boardId))
      .innerJoin(columns, eq(columns.id, tasks.columnId))
      // Its own tasks; a collaboration task (0077) is reached through its original.
      .where(and(eq(tasks.orgId, orgId), isNull(tasks.parentTaskId), excludeArchivedClonesCondition()))
      .orderBy(desc(tasks.createdAt))
      .limit(300);

    // 2. Fetch active delegated tasks to this organization
    const delegatedTaskRows = await db
      .select({
        id: tasks.id,
        title: tasks.title,
        priority: tasks.priority,
        completedAt: tasks.completedAt,
        boardId: tasks.boardId,
        boardName: boards.name,
        taskOrgId: tasks.orgId,
        columnId: tasks.columnId,
        columnName: columns.name,
      })
      .from(tasks)
      .innerJoin(boards, eq(boards.id, tasks.boardId))
      .innerJoin(columns, eq(columns.id, tasks.columnId))
      .innerJoin(taskDelegations, eq(taskDelegations.taskId, tasks.id))
      .where(
        and(
          eq(taskDelegations.delegatedToOrgId, orgId),
          eq(taskDelegations.status, "active"),
          isNull(taskDelegations.revokedAt),
          liveDelegationEdgeCondition(taskDelegations.id),
          excludeArchivedClonesCondition()
        )
      )
      .orderBy(desc(tasks.createdAt))
      .limit(300);

    // 3. Also fetch any upstream delegated tasks assigned directly to the caller
    const assignedUpstreamRows = await db
      .select({
        id: tasks.id,
        title: tasks.title,
        priority: tasks.priority,
        completedAt: tasks.completedAt,
        boardId: tasks.boardId,
        boardName: boards.name,
        taskOrgId: tasks.orgId,
        columnId: tasks.columnId,
        columnName: columns.name,
      })
      .from(tasks)
      .innerJoin(boards, eq(boards.id, tasks.boardId))
      .innerJoin(columns, eq(columns.id, tasks.columnId))
      .innerJoin(taskAssignees, eq(taskAssignees.taskId, tasks.id))
      .where(
        and(
          eq(taskAssignees.userId, user.id),
          tasks.orgId ? sql`${tasks.orgId} != ${orgId}` : sql`1=1`,
          // An assignment row alone grants nothing: it must be current (made by the owner or
          // under a live delegation) and the caller must still reach the task through an org.
          sql`(${taskAssignees.delegationId} is null or ${liveDelegationEdgeCondition(taskAssignees.delegationId)})`,
          sql`exists (
            select 1 from memberships reach_m
            where reach_m.user_id = ${user.id}
              and reach_m.status = 'active'
              and reach_m.role <> 'collaborator'
              and (reach_m.org_id = ${tasks.orgId} or ${taskDelegatedToOrgCondition(sql`reach_m.org_id`)})
          )`,
          excludeArchivedClonesCondition()
        )
      )
      .orderBy(desc(tasks.createdAt))
      .limit(300);

    const dedupedTaskMap = new Map<string, typeof orgTaskRows[0]>();
    for (const t of [...orgTaskRows, ...delegatedTaskRows, ...assignedUpstreamRows]) {
      if (!dedupedTaskMap.has(t.id)) {
        dedupedTaskMap.set(t.id, t);
      }
    }
    const taskRows = Array.from(dedupedTaskMap.values());
    const allTaskIds = taskRows.map((t) => t.id);

    // This organization's own assignees on these tasks — never another org's people. Own rows:
    // made by this org without a delegation edge (untagged rows count for the task's owner), or
    // made under a live delegation to this org.
    const collabRows = allTaskIds.length > 0
      ? await db
          .select({
            taskId: taskAssignees.taskId,
            userId: taskAssignees.userId,
            displayName: profiles.displayName,
          })
          .from(taskAssignees)
          .innerJoin(tasks, eq(tasks.id, taskAssignees.taskId))
          .innerJoin(profiles, eq(profiles.userId, taskAssignees.userId))
          .where(
            and(
              inArray(taskAssignees.taskId, allTaskIds),
              sql`${taskAssignees.userId} != ${user.id}`,
              sql`(
                (${taskAssignees.delegationId} is null and (
                  ${taskAssignees.sourceOrgId} = ${orgId}::uuid
                  or (${taskAssignees.sourceOrgId} is null and ${tasks.orgId} = ${orgId}::uuid)))
                or (${taskAssignees.delegationId} is not null
                  and ${taskAssignees.sourceOrgId} = ${orgId}::uuid
                  and ${liveDelegationEdgeCondition(taskAssignees.delegationId)})
              )`
            )
          )
      : [];

    const collaboratorMap = new Map<string, { userId: string; displayName: string }>();
    for (const row of collabRows) {
      collaboratorMap.set(row.taskId, {
        userId: row.userId,
        displayName: row.displayName || "Team member",
      });
    }

    return NextResponse.json({
      ok: true,
      tasks: taskRows.map((t) => ({
        id: t.id,
        title: t.title,
        priority: t.priority,
        completedAt: t.completedAt ? t.completedAt.toISOString() : null,
        // Another org's board name stays private: delegated tasks carry a neutral label.
        boardName: t.taskOrgId === orgId ? t.boardName : DELEGATED_BOARD_LABEL,
        columnName: t.columnName,
        currentCollaborator: collaboratorMap.get(t.id) ?? null,
      })),
    });
  } catch (error) {
    console.error("Error fetching org tasks:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to fetch tasks" },
      { status: 500 }
    );
  }
}
