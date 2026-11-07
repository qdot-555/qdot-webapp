import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { columns, orgDelegationLinks, organizations, taskDelegations, tasks } from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";
import {
  DELEGATION_MANAGER_ROLES,
  isOrgInCollaboratorCircle,
  isUserAuthorizedInOrg,
} from "@/lib/tasks/delegation-service";
import type { TaskDelegationNode } from "@/lib/tasks/delegation-tree";
import { OPEN_STATUSES, loadOpenEdge, orgsOnPath } from "@/lib/tasks/collaboration-service";
import { wasAcceptedCollaboration } from "@/lib/tasks/collaboration-record";

// Read side of collaboration subtasks (see collaboration-service.ts): who collaborates from a
// task, with whom it can, and the chips of the collaborations it started.

/**
 * The organization a user collaborates as from `taskId`, or null when they may not: the task's
 * owner on an ordinary task, or the partner on a collaboration subtask; owner or admin only.
 */
export async function resolveCollaboratingOrg(
  db: DbExecutor,
  params: { taskId: string; userId: string; activeOrgId: string | null }
): Promise<string | null> {
  const [task] = await db
    .select({ id: tasks.id, orgId: tasks.orgId, parentTaskId: tasks.parentTaskId })
    .from(tasks)
    .where(eq(tasks.id, params.taskId))
    .limit(1);
  if (!task) return null;
  const candidates =
    task.parentTaskId === null
      ? [task.orgId]
      : [(await loadOpenEdge(db, task.id))].filter((e) => e?.status === "active").map((e) => e!.delegatedToOrgId);
  for (const orgId of candidates) {
    if (!orgId || (params.activeOrgId && orgId !== params.activeOrgId)) continue;
    if (await isUserAuthorizedInOrg(db, params.userId, orgId, DELEGATION_MANAGER_ROLES)) return orgId;
  }
  return null;
}

/**
 * What a user may do with the collaborations started from `taskId`: the organization it acts
 * for, and whether it may start new ones. As `resolveCollaboratingOrg` while the task is live.
 * On a stopped collaboration task its partner had accepted, that partner still manages the
 * collaborations it started from it (stop them, or keep them going: its decision), but starts
 * no new ones from a stopped task. Null otherwise.
 */
export async function resolveCollaborationRole(
  db: DbExecutor,
  params: { taskId: string; userId: string; activeOrgId: string | null }
): Promise<{ orgId: string; canStartNew: boolean } | null> {
  const live = await resolveCollaboratingOrg(db, params);
  if (live) return { orgId: live, canStartNew: true };
  const [task] = await db.select({ parentTaskId: tasks.parentTaskId }).from(tasks).where(eq(tasks.id, params.taskId)).limit(1);
  if (!task?.parentTaskId) return null;
  const [edge] = await db
    .select({ id: taskDelegations.id, status: taskDelegations.status, delegatedToOrgId: taskDelegations.delegatedToOrgId })
    .from(taskDelegations)
    .where(and(eq(taskDelegations.taskId, params.taskId), sql`${taskDelegations.parentDelegationId} is null`))
    .orderBy(sql`${taskDelegations.createdAt} desc`)
    .limit(1);
  if (edge?.status !== "revoked" || (params.activeOrgId && edge.delegatedToOrgId !== params.activeOrgId)) return null;
  if (!(await wasAcceptedCollaboration(db, edge.id, params.taskId))) return null;
  if (!(await isUserAuthorizedInOrg(db, params.userId, edge.delegatedToOrgId, DELEGATION_MANAGER_ROLES))) return null;
  return { orgId: edge.delegatedToOrgId, canStartNew: false };
}

/**
 * Partners an organization can start a collaboration with from `taskId`: its approved circle,
 * minus organizations already on the task's chain and those it already collaborates with here.
 */
export async function listCollaborationCandidates(
  db: DbExecutor,
  params: { taskId: string; actingOrgId: string }
): Promise<Array<{ id: string; name: string }>> {
  const { taskId, actingOrgId } = params;
  const links = await db
    .select({ source: orgDelegationLinks.sourceOrgId, target: orgDelegationLinks.targetOrgId })
    .from(orgDelegationLinks)
    .where(
      and(
        or(eq(orgDelegationLinks.sourceOrgId, actingOrgId), eq(orgDelegationLinks.targetOrgId, actingOrgId)),
        eq(orgDelegationLinks.status, "approved")
      )
    );
  const excluded = await orgsOnPath(db, taskId);
  excluded.add(actingOrgId);
  const open = await db
    .select({ to: taskDelegations.delegatedToOrgId })
    .from(taskDelegations)
    .innerJoin(tasks, eq(tasks.id, taskDelegations.taskId))
    .where(
      and(
        eq(tasks.parentTaskId, taskId),
        eq(taskDelegations.delegatedByOrgId, actingOrgId),
        inArray(taskDelegations.status, [...OPEN_STATUSES])
      )
    );
  for (const o of open) excluded.add(o.to);
  const ids = [...new Set(links.map((l) => (l.source === actingOrgId ? l.target : l.source)))].filter(
    (id) => !excluded.has(id)
  );
  if (ids.length === 0) return [];
  return db
    .select({ id: organizations.id, name: organizations.name })
    .from(organizations)
    .where(inArray(organizations.id, ids))
    .orderBy(asc(organizations.name));
}

export interface CollaborationSummary {
  delegationId: string;
  subtaskId: string;
  boardId: string;
  status: TaskDelegationNode["status"];
  partnerOrgId: string;
  partnerOrgName: string | null;
  waitingNote: string | null;
  endedReason: string | null;
  endedAt: Date | null;
  continuesFromId: string | null;
  createdAt: Date;
  /** The collaboration's current column: where the partner is. */
  columnId: string;
  columnName: string | null;
  columnKind: string | null;
}

/**
 * The collaborations a viewer's organization started from `taskId`, newest first: the chips on
 * the task and the columns of the two-column view. Only the delegating organization's own
 * collaborations: one pair never sees another pair's.
 */
export async function listCollaborations(
  db: DbExecutor,
  params: { taskId: string; viewerOrgId: string }
): Promise<CollaborationSummary[]> {
  const rows = await db
    .select({
      delegationId: taskDelegations.id,
      subtaskId: tasks.id,
      boardId: tasks.boardId,
      status: taskDelegations.status,
      partnerOrgId: taskDelegations.delegatedToOrgId,
      currentName: organizations.name,
      snapshotName: taskDelegations.toOrgName,
      waitingNote: taskDelegations.waitingNote,
      endedReason: taskDelegations.endedReason,
      endedAt: taskDelegations.endedAt,
      continuesFromId: taskDelegations.continuesFromId,
      createdAt: taskDelegations.createdAt,
      columnId: tasks.columnId,
      columnName: columns.name,
      columnKind: columns.columnKind,
    })
    .from(taskDelegations)
    .innerJoin(tasks, eq(tasks.id, taskDelegations.taskId))
    .leftJoin(columns, eq(columns.id, tasks.columnId))
    .leftJoin(organizations, eq(organizations.id, taskDelegations.delegatedToOrgId))
    .where(
      and(
        eq(tasks.parentTaskId, params.taskId),
        sql`${taskDelegations.parentDelegationId} is null`,
        eq(taskDelegations.delegatedByOrgId, params.viewerOrgId)
      )
    )
    .orderBy(sql`${taskDelegations.createdAt} desc`);
  // An invitation by email to an organization that is not a partner yet: who that organization is
  // stays hidden until it accepts (an email never reveals its organization).
  const out: CollaborationSummary[] = [];
  for (const { currentName, snapshotName, ...r } of rows) {
    const masked =
      (r.status === "pending" || r.status === "on_hold") &&
      !(await isOrgInCollaboratorCircle(db, params.viewerOrgId, r.partnerOrgId));
    out.push({
      ...r,
      status: r.status as TaskDelegationNode["status"],
      partnerOrgId: masked ? "" : r.partnerOrgId,
      partnerOrgName: masked ? null : currentName ?? snapshotName,
    });
  }
  return out;
}

/**
 * "Move to Done?" for the original: offered (never applied) when it is not done yet and every
 * collaboration still running has reached a done column. Ended collaborations do not count;
 * at least one must be active and done.
 */
export function suggestOriginalDone(
  collaborations: Pick<CollaborationSummary, "status" | "columnKind">[],
  original: { columnKind: string | null; doneColumn: { id: string; name: string } | null }
): { columnId: string; columnName: string } | null {
  if (!original.doneColumn || original.columnKind === "done") return null;
  const running = collaborations.filter((c) => c.status === "on_hold" || c.status === "pending" || c.status === "active");
  if (running.length === 0 || running.some((c) => c.status !== "active" || c.columnKind !== "done")) return null;
  return { columnId: original.doneColumn.id, columnName: original.doneColumn.name };
}
