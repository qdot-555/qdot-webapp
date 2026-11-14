import { and, eq } from "drizzle-orm";
import { taskDelegationEvents, tasks } from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";

/**
 * Whether a root edge is a collaboration (its task is a collaboration subtask) that its partner
 * once accepted: the history records every status change, so an accepted one has gone active.
 */
export async function wasAcceptedCollaboration(db: DbExecutor, delegationId: string, taskId: string): Promise<boolean> {
  const [task] = await db.select({ parentTaskId: tasks.parentTaskId }).from(tasks).where(eq(tasks.id, taskId)).limit(1);
  if (!task?.parentTaskId) return false;
  const [accepted] = await db
    .select({ id: taskDelegationEvents.id })
    .from(taskDelegationEvents)
    .where(
      and(
        eq(taskDelegationEvents.delegationId, delegationId),
        eq(taskDelegationEvents.event, "status_changed"),
        eq(taskDelegationEvents.toStatus, "active")
      )
    )
    .limit(1);
  return Boolean(accepted);
}
