import { and, eq, inArray } from "drizzle-orm";
import type { DbExecutor } from "@/lib/clone/db-executor";
import { memberships, organizations, tasks } from "@/db/schema";
import { createNotifications } from "@/lib/notifications/create";
import { DELEGATION_MANAGER_ROLES } from "@/lib/tasks/delegation-service";

/**
 * Tells the other organization of a collaboration that it ended (stopped, withdrawn or
 * declined), with the reason. Notifications stay between the two organizations (design D13):
 * their owners and admins. Never throws: a failed notification must not undo the change.
 */
export async function notifyCollaborationEnded(
  db: DbExecutor,
  args: {
    subtaskId: string;
    delegation: { id: string; delegatedByOrgId: string; delegatedToOrgId: string };
    endedByOrgId: string;
    reason: string;
    kind: "stopped" | "declined";
  }
): Promise<void> {
  const { subtaskId, delegation, endedByOrgId, reason, kind } = args;
  const otherOrgId =
    endedByOrgId === delegation.delegatedByOrgId ? delegation.delegatedToOrgId : delegation.delegatedByOrgId;
  try {
    const recipients = await db
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(
        and(
          eq(memberships.orgId, otherOrgId),
          eq(memberships.status, "active"),
          inArray(memberships.role, DELEGATION_MANAGER_ROLES as ["owner", "admin"])
        )
      );
    if (recipients.length === 0) return;

    const [byOrg] = await db
      .select({ name: organizations.name })
      .from(organizations)
      .where(eq(organizations.id, endedByOrgId))
      .limit(1);
    const [task] = await db
      .select({ title: tasks.title, boardId: tasks.boardId })
      .from(tasks)
      .where(eq(tasks.id, subtaskId))
      .limit(1);
    const byName = byOrg?.name ?? "Your partner";
    const title = task?.title ?? "a task";

    await createNotifications(
      recipients.map((r) => ({
        recipientUserId: r.userId,
        type: kind === "declined" ? "collaboration_declined" : "collaboration_stopped",
        title: kind === "declined" ? `${byName} declined the collaboration` : `${byName} stopped the collaboration`,
        body: `"${title}": ${reason}`,
        entityType: "task",
        entityId: subtaskId,
        recipientKind: "member" as const,
        meta: { taskId: subtaskId, boardId: task?.boardId, delegationId: delegation.id, reason },
      }))
    );
  } catch (err) {
    console.warn("[collaborations] notification warning:", err);
  }
}
