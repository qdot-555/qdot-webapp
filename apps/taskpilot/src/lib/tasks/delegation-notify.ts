import { and, eq, inArray } from "drizzle-orm";
import type { DbExecutor } from "@/lib/clone/db-executor";
import { memberships, organizations, tasks } from "@/db/schema";
import { createNotifications } from "@/lib/notifications/create";
import { DELEGATION_MANAGER_ROLES } from "@/lib/tasks/delegation-service";

/**
 * Tells the recipient organization's owners/admins that a task was delegated to them (they
 * answer from the dashboard; the task opens once accepted). Never throws: a failed
 * notification must not undo the delegation.
 */
export async function notifyIncomingDelegation(
  db: DbExecutor,
  args: { taskId: string; delegation: { id: string; delegatedByOrgId: string; delegatedToOrgId: string } }
): Promise<void> {
  const { taskId, delegation } = args;
  try {
    const targetMembers = await db
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(
        and(
          eq(memberships.orgId, delegation.delegatedToOrgId),
          eq(memberships.status, "active"),
          inArray(memberships.role, DELEGATION_MANAGER_ROLES as ["owner", "admin"])
        )
      );
    if (targetMembers.length === 0) return;

    const [delegatingOrg] = await db
      .select({ name: organizations.name })
      .from(organizations)
      .where(eq(organizations.id, delegation.delegatedByOrgId))
      .limit(1);
    const [task] = await db
      .select({ title: tasks.title, boardId: tasks.boardId, parentTaskId: tasks.parentTaskId })
      .from(tasks)
      .where(eq(tasks.id, taskId))
      .limit(1);

    const delegatingOrgName = delegatingOrg?.name ?? "A partner organization";
    const taskTitle = task?.title ?? "A task";

    await createNotifications(
      targetMembers.map((m) => ({
        recipientUserId: m.userId,
        type: "task_delegation",
        // A collaboration (migration 0077) is an invitation to work on the task together.
        title: task?.parentTaskId ? `${delegatingOrgName} invited you to collaborate` : `Incoming Task Delegation from ${delegatingOrgName}`,
        body: task?.parentTaskId
          ? `"${taskTitle}": accept the invitation to open it.`
          : `"${taskTitle}" has been delegated to your organization.`,
        entityType: "task",
        entityId: taskId,
        recipientKind: "member" as const,
        meta: {
          taskId,
          boardId: task?.boardId,
          delegationId: delegation.id,
          delegatedByOrgId: delegation.delegatedByOrgId,
          delegatedToOrgId: delegation.delegatedToOrgId,
          // A pending request is answered from the dashboard; the task opens once accepted.
          href: "/dashboard",
        },
      }))
    );
  } catch (notifErr) {
    console.warn("[delegations] notification warning:", notifErr);
  }
}
