import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/data/store";
import { memberships, taskDelegations, tasks } from "@/db/schema";
import { getTaskRelationshipContext } from "@/lib/tasks/task-access";
import { assertCanWrite, type TaskAccessContext } from "@/lib/worklog/server";

/**
 * Time on a collaboration task (migration 0077) belongs to the organization whose person logged
 * it: each of the two organizations logs its own hours there and sees only its own. The other
 * side's hours are never shown, summed or counted in its reports.
 *
 * - `{ kind: "ordinary" }`: not a collaboration task; the usual rules apply.
 * - `{ kind: "collaboration", orgId, canWrite }`: the caller's side of it.
 * - `null`: a collaboration task the caller has no side of (no time at all).
 */
export type TimeScope = { kind: "ordinary" } | { kind: "collaboration"; orgId: string; canWrite: boolean } | null;

export async function resolveTimeScope(taskId: string, userId: string, access: TaskAccessContext): Promise<TimeScope> {
  const [task] = await db.select({ parentTaskId: tasks.parentTaskId }).from(tasks).where(eq(tasks.id, taskId)).limit(1);
  if (!task?.parentTaskId) return { kind: "ordinary" };

  // The collaboration's edge, whatever its status: a stopped one is still both sides' record.
  const [edge] = await db
    .select({ delegatedByOrgId: taskDelegations.delegatedByOrgId, delegatedToOrgId: taskDelegations.delegatedToOrgId, status: taskDelegations.status })
    .from(taskDelegations)
    .where(and(eq(taskDelegations.taskId, taskId), isNull(taskDelegations.parentDelegationId)))
    .orderBy(desc(taskDelegations.createdAt))
    .limit(1);
  const pairOrgIds = edge ? [edge.delegatedByOrgId, edge.delegatedToOrgId] : access.task.orgId ? [access.task.orgId] : [];
  if (pairOrgIds.length === 0) return null;
  const rows = await db
    .select({ orgId: memberships.orgId })
    .from(memberships)
    .where(and(eq(memberships.userId, userId), eq(memberships.status, "active"), inArray(memberships.orgId, pairOrgIds)));
  const mine = new Set(rows.map((r) => r.orgId));

  // The organization that started it: its own workspace rules, as on any of its tasks.
  if (edge && mine.has(edge.delegatedByOrgId)) {
    return { kind: "collaboration", orgId: edge.delegatedByOrgId, canWrite: assertCanWrite(access.workspace) };
  }
  if (!edge && access.task.orgId && mine.has(access.task.orgId)) {
    return { kind: "collaboration", orgId: access.task.orgId, canWrite: false };
  }
  // The partner: while the collaboration is active, and with the right to work on the task.
  if (edge && mine.has(edge.delegatedToOrgId)) {
    const rel = await getTaskRelationshipContext(db, taskId, userId);
    return {
      kind: "collaboration",
      orgId: edge.delegatedToOrgId,
      canWrite: edge.status === "active" && Boolean(rel?.canModifyTask),
    };
  }
  return null;
}
