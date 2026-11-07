import type { DbExecutor } from "@/lib/clone/db-executor";
import { getTaskRelationshipContext } from "@/lib/tasks/task-access";

/** The caller's side of a stopped collaboration it accepted: readable, and nothing may change. */
export async function isReadOnlyCollaborationRecord(db: DbExecutor, taskId: string, userId: string): Promise<boolean> {
  const ctx = await getTaskRelationshipContext(db, taskId, userId);
  return Boolean(ctx?.endedCollaborationRecord);
}
