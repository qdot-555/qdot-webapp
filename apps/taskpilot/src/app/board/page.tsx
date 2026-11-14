import { redirect } from "next/navigation";
import { getUserContext } from "@/lib/auth";
import { db } from "@/data/store";
import { boards, tasks, taskAssignees, taskDelegations, memberships } from "@/db/schema";
import { asc, eq, and, or, inArray, isNotNull, sql } from "drizzle-orm";
import { liveDelegationEdgeCondition, taskAssigneeVisibilityCondition, taskCollaboratorVisibilityCondition } from "@/lib/tasks/visibility";
import BoardEmptyState from "./BoardEmptyState";
import { standardBoardCondition } from "@/lib/boards/board-kind";

/**
 * Board index page - redirects to the first available board in the workspace.
 * Shows a "Create Board" empty state when no boards exist.
 */
export default async function BoardIndexPage() {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login");

  if (!ctx.activeWorkspace) {
    redirect("/dashboard");
  }

  const isCollaborator = ctx.activeWorkspace.role === "collaborator";
  let targetBoard: { id: string } | undefined;

  if (isCollaborator) {
    // For collaborators, prioritize a board where they have active delegated tasks
    const userOrgs = await db
      .select({ orgId: memberships.orgId })
      .from(memberships)
      .where(and(eq(memberships.userId, ctx.id), eq(memberships.status, "active")));
    const userOrgIds = userOrgs.map((o) => o.orgId);

    targetBoard = await db
      .select({ id: boards.id })
      .from(boards)
      .innerJoin(tasks, eq(tasks.boardId, boards.id))
      .leftJoin(
        taskDelegations,
        and(
          eq(taskDelegations.taskId, tasks.id),
          eq(taskDelegations.status, "active"),
          liveDelegationEdgeCondition(taskDelegations.id),
          userOrgIds.length > 0 ? inArray(taskDelegations.delegatedToOrgId, userOrgIds) : sql`false`
        )
      )
      .where(
        and(
          ctx.activeWorkspace.orgId
            ? eq(taskDelegations.delegatedByOrgId, ctx.activeWorkspace.orgId)
            : eq(boards.workspaceId, ctx.activeWorkspace.id),
          or(
            taskAssigneeVisibilityCondition(ctx.id),
            isNotNull(taskDelegations.id)
          )
        )
      )
      .orderBy(asc(boards.createdAt))
      .limit(1)
      .then((rows) => rows[0]);

    if (targetBoard) {
      redirect(`/board/${targetBoard.id}`);
    }

    // Fallback: Check if any boards exist in this workspace
    const firstWsBoard = await db
      .select({ id: boards.id })
      .from(boards)
      .where(and(eq(boards.workspaceId, ctx.activeWorkspace.id), standardBoardCondition()))
      .orderBy(asc(boards.createdAt))
      .limit(1)
      .then((rows) => rows[0]);

    if (firstWsBoard) {
      redirect(`/board/${firstWsBoard.id}`);
    }

    redirect("/dashboard");
  }

  const firstBoard = await db
    .select({ id: boards.id })
    .from(boards)
    .where(and(eq(boards.workspaceId, ctx.activeWorkspace.id), standardBoardCondition()))
    .orderBy(asc(boards.createdAt))
    .limit(1)
    .then((rows) => rows[0]);

  if (firstBoard) {
    redirect(`/board/${firstBoard.id}`);
  }

  return <BoardEmptyState />;
}
