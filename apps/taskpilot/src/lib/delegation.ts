import { db } from "@/data/store";
import { taskDelegationHistory } from "@/db/schema";

export async function recordDelegation(
  taskId: string,
  fromAssigneeUserId: string | null,
  toAssigneeUserId: string | null,
  delegatedByUserId: string
) {
  if (fromAssigneeUserId === toAssigneeUserId) return;

  await db.insert(taskDelegationHistory).values({
    taskId,
    fromAssigneeUserId: fromAssigneeUserId ?? null,
    toAssigneeUserId: toAssigneeUserId ?? null,
    delegatedByUserId,
  });
}
