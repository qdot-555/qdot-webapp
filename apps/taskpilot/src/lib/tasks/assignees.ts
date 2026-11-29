import { and, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { TASK_ASSIGNEES } from "@/config/task-assignees";
import { memberships, profiles, taskAssignees, workspaces } from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";

export type TaskAssigneeLite = {
  userId: string;
  displayName: string | null;
  avatarUrl: string | null;
  isUpstreamLocked?: boolean;
  delegationId?: string | null;
  sourceOrgId?: string | null;
};

export type AssigneeDiff = {
  added: string[];
  removed: string[];
};

/** Pure set-diff of previous vs next assignee user ids (order-independent). */
export function diffAssignees(previous: string[], next: string[]): AssigneeDiff {
  const prev = new Set(previous);
  const nxt = new Set(next);
  const added: string[] = [];
  const removed: string[] = [];
  for (const id of nxt) {
    if (!prev.has(id)) added.push(id);
  }
  for (const id of prev) {
    if (!nxt.has(id)) removed.push(id);
  }
  return { added, removed };
}

/** True when both id lists represent the same set. */
export function assigneeSetsEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  for (const id of b) {
    if (!setA.has(id)) return false;
  }
  return true;
}

/**
 * Validate assignees: max cap, dedupe, and each id must be an active org member
 * or the personal-workspace owner. Returns an error message, or null when valid.
 */
export async function validateTaskAssigneeIds(
  db: DbExecutor,
  userIds: string[],
  context: { orgId: string | null; workspaceId: string | null }
): Promise<string | null> {
  if (userIds.length === 0) return null;

  const uniqueIds = [...new Set(userIds)];
  if (uniqueIds.length > TASK_ASSIGNEES.maxPerTask) {
    return `A task can have at most ${TASK_ASSIGNEES.maxPerTask} assignees`;
  }

  const { orgId, workspaceId } = context;

  if (orgId) {
    const rows = await db
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(
        and(
          eq(memberships.orgId, orgId),
          eq(memberships.status, "active"),
          inArray(memberships.userId, uniqueIds)
        )
      );
    if (rows.length !== uniqueIds.length) {
      return "One or more assignees are not active members of this organization";
    }
    return null;
  }

  if (workspaceId) {
    const [ws] = await db
      .select({ ownerUserId: workspaces.ownerUserId, type: workspaces.type })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);
    if (!ws) {
      return "Workspace not found";
    }
    if (ws.type === "personal") {
      if (!ws.ownerUserId || uniqueIds.some((id) => id !== ws.ownerUserId)) {
        return "One or more assignees are not members of this workspace";
      }
      return null;
    }
    // Org workspace without orgId on the task — fall through to soft accept of profile existence
  }

  const profilesFound = await db
    .select({ userId: profiles.userId })
    .from(profiles)
    .where(inArray(profiles.userId, uniqueIds));
  if (profilesFound.length !== uniqueIds.length) {
    return "One or more assignees were not found";
  }
  return null;
}

/** Replace all assignee links for a task (delete missing + insert new, preserving upstream locked assignees). */
export async function syncTaskAssignees(
  db: DbExecutor,
  taskId: string,
  userIds: string[]
): Promise<void> {
  const uniqueIds = [...new Set(userIds)];

  // Fetch any assignees on this task that are locked by upstream contractor
  const lockedAssignees = await db
    .select({
      userId: taskAssignees.userId,
      isUpstreamLocked: taskAssignees.isUpstreamLocked,
      sourceOrgId: taskAssignees.sourceOrgId,
    })
    .from(taskAssignees)
    .where(and(eq(taskAssignees.taskId, taskId), eq(taskAssignees.isUpstreamLocked, true)));

  const lockedUserIds = lockedAssignees.map((l) => l.userId);
  const finalUserIds = [...new Set([...uniqueIds, ...lockedUserIds])];

  await db.delete(taskAssignees).where(eq(taskAssignees.taskId, taskId));

  if (finalUserIds.length === 0) return;

  const lockedMap = new Map(lockedAssignees.map((l) => [l.userId, l.sourceOrgId]));

  await db.insert(taskAssignees).values(
    finalUserIds.map((userId) => ({
      taskId,
      userId,
      isUpstreamLocked: lockedMap.has(userId),
      sourceOrgId: lockedMap.get(userId) ?? null,
    }))
  );
}

/** Load assignee links for many tasks, grouped by task id (sorted by display name). */
export async function loadTaskAssigneesByTaskIds(
  db: DbExecutor,
  taskIds: string[]
): Promise<Map<string, TaskAssigneeLite[]>> {
  const map = new Map<string, TaskAssigneeLite[]>();
  if (taskIds.length === 0) return map;

  const rows = await db
    .select({
      taskId: taskAssignees.taskId,
      userId: taskAssignees.userId,
      displayName: profiles.displayName,
      avatarUrl: profiles.avatarUrl,
      isUpstreamLocked: taskAssignees.isUpstreamLocked,
      delegationId: taskAssignees.delegationId,
      sourceOrgId: taskAssignees.sourceOrgId,
    })
    .from(taskAssignees)
    .leftJoin(profiles, eq(profiles.userId, taskAssignees.userId))
    .where(inArray(taskAssignees.taskId, taskIds));

  for (const row of rows) {
    const list = map.get(row.taskId) ?? [];
    list.push({
      userId: row.userId,
      displayName: row.displayName,
      avatarUrl: row.avatarUrl,
      isUpstreamLocked: row.isUpstreamLocked,
      delegationId: row.delegationId,
      sourceOrgId: row.sourceOrgId,
    });
    map.set(row.taskId, list);
  }

  for (const [, list] of map) {
    list.sort((a, b) =>
      (a.displayName ?? a.userId).localeCompare(b.displayName ?? b.userId)
    );
  }

  return map;
}

/** Copy assignee rows when cloning tasks (taskMap: oldTaskId → newTaskId). */
export async function copyTaskAssignees(
  tx: DbExecutor,
  args: {
    taskMap: Map<string, string>;
    links: { taskId: string; userId: string }[];
  }
): Promise<void> {
  const { taskMap, links } = args;
  const rows: Array<{ taskId: string; userId: string }> = [];
  for (const link of links) {
    const newTaskId = taskMap.get(link.taskId);
    if (!newTaskId) continue;
    rows.push({
      taskId: newTaskId,
      userId: link.userId,
    });
  }
  if (rows.length > 0) {
    await tx.insert(taskAssignees).values(rows);
  }
}

/** Load raw assignee user ids for a single task (no profile join). */
/**
 * SQL form of the owner scope below, for queries over many tasks: rows with no delegation
 * edge, made by the task's own organization (or untagged). Delegate orgs' rows never match.
 */
export function ownerScopedAssigneeCondition(): SQL {
  return sql`(${taskAssignees.delegationId} is null and (${taskAssignees.sourceOrgId} is null
    or ${taskAssignees.sourceOrgId} = (select owner_t.org_id from tasks owner_t where owner_t.id = ${taskAssignees.taskId})))`;
}

/**
 * Assignees the task's own organization made (rows without a delegation edge, from the
 * owner org or untagged). Use this when copying assignees to a new task: a delegate's
 * team belongs to that delegation, not to the task.
 */
export async function loadOwnerScopedAssigneeUserIds(
  db: DbExecutor,
  taskId: string,
  ownerOrgId: string | null
): Promise<string[]> {
  const rows = await db
    .select({ userId: taskAssignees.userId })
    .from(taskAssignees)
    .where(
      and(
        eq(taskAssignees.taskId, taskId),
        isNull(taskAssignees.delegationId),
        ownerOrgId
          ? or(isNull(taskAssignees.sourceOrgId), eq(taskAssignees.sourceOrgId, ownerOrgId))
          : isNull(taskAssignees.sourceOrgId)
      )
    );
  return rows.map((r) => r.userId);
}

export async function loadAssigneeUserIdsForTask(
  db: DbExecutor,
  taskId: string
): Promise<string[]> {
  const rows = await db
    .select({ userId: taskAssignees.userId })
    .from(taskAssignees)
    .where(eq(taskAssignees.taskId, taskId));
  return rows.map((r) => r.userId);
}
