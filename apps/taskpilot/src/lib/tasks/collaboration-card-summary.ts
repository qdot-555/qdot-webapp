import { and, eq, inArray, isNull } from "drizzle-orm";
import { columns, taskDelegations, tasks } from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";
import { summarizeCollaborations, type CollaborationCardSummary, type CollaborationRow } from "@/lib/tasks/collaboration-card-label";

/** The summaries of `taskIds` for the collaborations `viewerOrgId` started from them. */
export async function loadCollaborationCardSummaries(
  db: DbExecutor,
  params: { taskIds: string[]; viewerOrgId: string | null }
): Promise<Map<string, CollaborationCardSummary>> {
  const out = new Map<string, CollaborationCardSummary>();
  if (!params.viewerOrgId || params.taskIds.length === 0) return out;
  const rows = await db
    .select({
      parentTaskId: tasks.parentTaskId,
      status: taskDelegations.status,
      waitingNote: taskDelegations.waitingNote,
      columnKind: columns.columnKind,
    })
    .from(taskDelegations)
    .innerJoin(tasks, eq(tasks.id, taskDelegations.taskId))
    .leftJoin(columns, eq(columns.id, tasks.columnId))
    .where(
      and(
        inArray(tasks.parentTaskId, params.taskIds),
        isNull(taskDelegations.parentDelegationId),
        eq(taskDelegations.delegatedByOrgId, params.viewerOrgId)
      )
    );
  const byTask = new Map<string, CollaborationRow[]>();
  for (const r of rows) {
    if (!r.parentTaskId) continue;
    byTask.set(r.parentTaskId, [...(byTask.get(r.parentTaskId) ?? []), r]);
  }
  for (const [taskId, list] of byTask) {
    const summary = summarizeCollaborations(list);
    if (summary) out.set(taskId, summary);
  }
  return out;
}
