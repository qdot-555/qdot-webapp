import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { memberships, organizations, taskDelegations, tasks } from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";
import { DELEGATION_MANAGER_ROLES } from "@/lib/tasks/delegation-service";

/** What an invited organization may see of a collaboration before it accepts: what the banner shows. */
export type PendingCollaborationInvitation = {
  delegationId: string;
  taskId: string;
  boardId: string;
  taskTitle: string;
  taskPriority: string | null;
  fromOrgName: string;
  waitingNote: string | null;
  /** Owners and admins accept or decline; other members wait for them. */
  canRespond: boolean;
};

/**
 * The pending collaboration invitation behind a task or collaboration-board link, for a member of
 * the invited organization; null otherwise (on hold, accepted, ended, or not theirs). The task
 * itself stays closed until the invitation is accepted: this is only enough to say so.
 */
export async function findPendingCollaborationInvitation(
  db: DbExecutor,
  params: { userId: string; orgId: string | null; taskId?: string | null; boardId?: string | null }
): Promise<PendingCollaborationInvitation | null> {
  if (!params.orgId || (!params.taskId && !params.boardId)) return null;
  const [membership] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.orgId, params.orgId), eq(memberships.userId, params.userId), eq(memberships.status, "active")))
    .limit(1);
  if (!membership) return null;

  const [row] = await db
    .select({
      delegationId: taskDelegations.id,
      taskId: tasks.id,
      boardId: tasks.boardId,
      taskTitle: tasks.title,
      taskPriority: tasks.priority,
      fromOrgName: taskDelegations.fromOrgName,
      fromOrgCurrentName: organizations.name,
      waitingNote: taskDelegations.waitingNote,
    })
    .from(taskDelegations)
    .innerJoin(tasks, eq(tasks.id, taskDelegations.taskId))
    .leftJoin(organizations, eq(organizations.id, taskDelegations.delegatedByOrgId))
    .where(
      and(
        eq(taskDelegations.delegatedToOrgId, params.orgId),
        eq(taskDelegations.status, "pending"),
        isNull(taskDelegations.revokedAt),
        isNotNull(tasks.parentTaskId),
        params.taskId ? eq(tasks.id, params.taskId) : undefined,
        params.boardId ? eq(tasks.boardId, params.boardId) : undefined
      )
    )
    .limit(1);
  if (!row) return null;

  return {
    delegationId: row.delegationId,
    taskId: row.taskId,
    boardId: row.boardId,
    taskTitle: row.taskTitle,
    taskPriority: row.taskPriority,
    fromOrgName: row.fromOrgCurrentName ?? row.fromOrgName ?? "The inviting organization",
    waitingNote: row.waitingNote,
    canRespond: DELEGATION_MANAGER_ROLES.includes(membership.role),
  };
}
