import { and, eq, inArray, or } from "drizzle-orm";
import { tasks, memberships, contractorRoster, taskCollaborators, taskAssignees } from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";
import { getDownstreamTaskSubtreeIds } from "./cross-org-delegation";

/**
 * @deprecated (Phase 5 Legacy Migration)
 * Builds an inviter map scoped only to the relevant organization(s) and users.
 * Replaces global table scans of `contractor_roster`.
 * SUPERSEDED by canonical `task_delegations` architecture.
 */
export async function buildScopedInviterMap(
  db: DbExecutor,
  orgIds: string[],
  userIds?: string[]
): Promise<Map<string, string>> {
  const inviterMap = new Map<string, string>();
  if (orgIds.length === 0 && (!userIds || userIds.length === 0)) return inviterMap;

  // 1. Memberships
  let membershipQuery = db
    .select({ userId: memberships.userId, invitedByUserId: memberships.invitedByUserId })
    .from(memberships);
  
  if (orgIds.length > 0) {
    membershipQuery = membershipQuery.where(inArray(memberships.orgId, orgIds)) as any;
  }
  
  const membershipRows = await membershipQuery;
  for (const m of membershipRows) {
    if (m.invitedByUserId) inviterMap.set(m.userId, m.invitedByUserId);
  }

  // 2. Contractor Roster (scoped to specific inviters if possible, or we fetch all relevant to these orgs)
  let rosterQuery = db
    .select({
      contractorUserId: contractorRoster.contractorUserId,
      collaboratorUserId: contractorRoster.collaboratorUserId,
    })
    .from(contractorRoster);

  if (userIds && userIds.length > 0) {
    rosterQuery = rosterQuery.where(
      or(
        inArray(contractorRoster.contractorUserId, userIds),
        inArray(contractorRoster.collaboratorUserId, userIds)
      )
    ) as any;
  } else if (orgIds.length > 0) {
      // If we only have orgIds, we need to find members of those orgs first
      const orgMembers = await db.select({ userId: memberships.userId }).from(memberships).where(inArray(memberships.orgId, orgIds));
      const memberIds = orgMembers.map(m => m.userId);
      if (memberIds.length > 0) {
          rosterQuery = rosterQuery.where(
              or(
                  inArray(contractorRoster.contractorUserId, memberIds),
                  inArray(contractorRoster.collaboratorUserId, memberIds)
              )
          ) as any;
      }
  }

  const rosterRows = await rosterQuery;
  for (const r of rosterRows) {
    if (r.collaboratorUserId && !inviterMap.has(r.collaboratorUserId)) {
      inviterMap.set(r.collaboratorUserId, r.contractorUserId);
    }
  }

  return inviterMap;
}

/**
 * @deprecated (Phase 5 Legacy Migration)
 * Resolves the "home" task for a user in a given delegation chain.
 * The home task is the one located in the workspace of the organization that invited them.
 * If the inviter has no organization, falls back to the nearest upstream task.
 * SUPERSEDED by canonical `task_delegations` architecture where the original task is the single home.
 */
export async function resolveHomeTaskForUser(
  db: DbExecutor,
  targetUserId: string,
  anyTaskIdInChain: string
): Promise<{ taskId: string; boardId: string; workspaceId: string | null; orgId: string | null } | null> {
  
  // First, find all tasks in the chain
  const linkedTaskIds = await getAllLinkedTaskIds(db, anyTaskIdInChain);
  if (linkedTaskIds.length === 0) return null;

  // Find all tasks where this user is a collaborator
  const collabTasks = await db
    .select({
      taskId: tasks.id,
      boardId: tasks.boardId,
      workspaceId: tasks.workspaceId,
      orgId: tasks.orgId,
    })
    .from(taskCollaborators)
    .innerJoin(tasks, eq(tasks.id, taskCollaborators.taskId))
    .where(
      and(
        inArray(taskCollaborators.taskId, linkedTaskIds),
        eq(taskCollaborators.userId, targetUserId)
      )
    );

  if (collabTasks.length > 0) {
    if (collabTasks.length === 1) return collabTasks[0];
    
    // Multiple tasks found: prefer the most downstream task in the chain
    // A task is more downstream if no other task in the collabTasks array has it as delegatedFromTaskId.
    const allTaskIds = new Set(collabTasks.map(t => t.taskId));
    
    // We need to fetch the delegatedFromTaskId for these tasks to build the hierarchy
    const taskHierarchy = await db
      .select({ id: tasks.id, delegatedFromTaskId: tasks.delegatedFromTaskId })
      .from(tasks)
      .where(inArray(tasks.id, Array.from(allTaskIds)));
      
    const delegatedFromIds = new Set(taskHierarchy.map(t => t.delegatedFromTaskId).filter(Boolean));
    
    // Find a task that is NOT the parent of any other task in our set
    const mostDownstreamTask = collabTasks.find(t => !delegatedFromIds.has(t.taskId));
    
    if (mostDownstreamTask) return mostDownstreamTask;
    
    // Fallback to the latest task by ID if there's a cycle (shouldn't happen)
    return collabTasks[collabTasks.length - 1];
  }

  // Fallback: maybe they are an assignee
  const assigneeTasks = await db
    .select({
      taskId: tasks.id,
      boardId: tasks.boardId,
      workspaceId: tasks.workspaceId,
      orgId: tasks.orgId,
    })
    .from(taskAssignees)
    .innerJoin(tasks, eq(tasks.id, taskAssignees.taskId))
    .where(
      and(
        inArray(taskAssignees.taskId, linkedTaskIds),
        eq(taskAssignees.userId, targetUserId)
      )
    );

  if (assigneeTasks.length > 0) {
      return assigneeTasks[assigneeTasks.length - 1];
  }
  
  return null;
}

/**
 * @deprecated (Phase 5 Legacy Migration)
 * Removes a collaborator and everyone they invited (their subtree) from the legacy task chain.
 * SUPERSEDED by canonical subtree revocation in `revokeTaskDelegation`.
 */
export async function removeCollaboratorWithSubtree(
  db: DbExecutor,
  homeTaskId: string,
  collaboratorUserId: string
): Promise<void> {
  // Remove from home task
  await db.delete(taskCollaborators)
    .where(and(
        eq(taskCollaborators.taskId, homeTaskId),
        eq(taskCollaborators.userId, collaboratorUserId)
    ));
    
  await db.delete(taskAssignees)
    .where(and(
        eq(taskAssignees.taskId, homeTaskId),
        eq(taskAssignees.userId, collaboratorUserId)
    ));
}

/**
 * @deprecated (Phase 5 Legacy Migration)
 * Adds a collaborator to their designated home task.
 * SUPERSEDED by canonical `task_delegations` architecture.
 */
export async function addCollaboratorToHomeTask(
  db: DbExecutor,
  homeTaskId: string,
  collaboratorUserId: string,
  notes?: string | null
): Promise<void> {
  await db.insert(taskCollaborators).values({
      taskId: homeTaskId,
      userId: collaboratorUserId,
      notes: notes ?? null,
  }).onConflictDoNothing();
}

async function getAllLinkedTaskIds(
  executor: DbExecutor,
  taskId: string
): Promise<string[]> {
  const linked = new Set<string>([taskId]);
  let currentId: string | null = taskId;
  while (currentId) {
    const [t] = await executor
      .select({ delegatedFromTaskId: tasks.delegatedFromTaskId })
      .from(tasks)
      .where(eq(tasks.id, currentId))
      .limit(1);
    if (t?.delegatedFromTaskId && !linked.has(t.delegatedFromTaskId)) {
      linked.add(t.delegatedFromTaskId);
      currentId = t.delegatedFromTaskId;
    } else {
      currentId = null;
    }
  }

  let queue = Array.from(linked);
  while (queue.length > 0) {
    const children = await executor
      .select({ id: tasks.id })
      .from(tasks)
      .where(inArray(tasks.delegatedFromTaskId, queue));
    const nextQueue: string[] = [];
    for (const child of children) {
      if (!linked.has(child.id)) {
        linked.add(child.id);
        nextQueue.push(child.id);
      }
    }
    queue = nextQueue;
  }
  return Array.from(linked);
}
