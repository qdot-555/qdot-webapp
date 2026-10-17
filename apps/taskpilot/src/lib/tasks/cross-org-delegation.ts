import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { db } from "@/data/store";
import {
  tasks,
  boards,
  columns,
  customers,
  taskCustomers,
  taskAssignees,
  taskCollaborators,
  organizations,
  memberships,
  profiles,
  orgDelegationLinks,
} from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";

/**
 * @deprecated (Phase 5 Legacy Migration)
 * Cross-Organization Task Delegation Service.
 * SUPERSEDED by canonical `task_delegations` architecture (ONE original task, org-to-org delegation tree).
 * Retained for backward-compatibility with historical records only.
 * DO NOT use for new delegations.
 */

export interface SyncDelegationParams {
  sourceTaskId: string;
  sourceOrgId: string;
  collaboratorUserIds: string[];
  delegatorUserId: string;
}

/**
 * Ensures a delegating organization (Contractor N) is registered as a Customer
 * inside the sub-contractor's organization (Contractor N+1).
 */
async function ensureSourceOrgAsCustomerInTargetOrg(
  executor: DbExecutor,
  sourceOrgId: string,
  targetOrgId: string,
  targetWorkspaceId: string,
  delegatorUserId: string
): Promise<string> {
  // Fetch delegating organization information
  const [sourceOrg] = await executor
    .select({
      id: organizations.id,
      name: organizations.name,
      slug: organizations.slug,
    })
    .from(organizations)
    .where(eq(organizations.id, sourceOrgId))
    .limit(1);

  const [delegatorProfile] = await executor
    .select({
      displayName: profiles.displayName,
      email: profiles.email,
      phoneNumber: profiles.phoneNumber,
    })
    .from(profiles)
    .where(eq(profiles.userId, delegatorUserId))
    .limit(1);

  const customerName = sourceOrg?.name || delegatorProfile?.displayName || "Upstream Contractor";
  const email = delegatorProfile?.email || `org-${sourceOrgId}@taskpilot.internal`;
  const phoneNumber = delegatorProfile?.phoneNumber || "";

  // Check if this source organization already exists as a customer in targetOrg
  const existingCustomers = await executor
    .select({ id: customers.id })
    .from(customers)
    .where(
      and(
        eq(customers.orgId, targetOrgId),
        eq(customers.email, email),
        isNull(customers.removedAt)
      )
    )
    .limit(1);

  if (existingCustomers[0]) {
    return existingCustomers[0].id;
  }

  // Create customer record in target org
  const [newCustomer] = await executor
    .insert(customers)
    .values({
      orgId: targetOrgId,
      workspaceId: targetWorkspaceId,
      customerName,
      companyName: sourceOrg?.name ?? customerName,
      email,
      phoneNumber,
      isActive: true,
      createdByUserId: delegatorUserId,
    })
    .returning({ id: customers.id });

  return newCustomer.id;
}

/**
 * @deprecated (Phase 5 Legacy Migration)
 * Handles cross-organization task delegation when collaborators are added/updated on a task.
 * SUPERSEDED by canonical `task_delegations` architecture. DO NOT use for new workflows.
 */
export async function syncCrossOrgTaskDelegation(
  executor: DbExecutor,
  params: SyncDelegationParams
): Promise<void> {
  const { sourceTaskId, sourceOrgId, collaboratorUserIds, delegatorUserId } = params;

  // Load source task details
  const [sourceTask] = await executor
    .select({
      id: tasks.id,
      title: tasks.title,
      description: tasks.description,
      priority: tasks.priority,
      dueDate: tasks.dueDate,
      completedAt: tasks.completedAt,
    })
    .from(tasks)
    .where(eq(tasks.id, sourceTaskId))
    .limit(1);

  if (!sourceTask) return;

  // 1. Find existing mirrored tasks delegated from sourceTaskId
  const existingMirroredTasks = await executor
    .select({
      id: tasks.id,
      delegatedToUserId: tasks.delegatedToUserId,
    })
    .from(tasks)
    .where(eq(tasks.delegatedFromTaskId, sourceTaskId));

  const allowedCollabSet = new Set(collaboratorUserIds);
  const mirroredTasksToDelete = existingMirroredTasks.filter(
    (m) => !m.delegatedToUserId || !allowedCollabSet.has(m.delegatedToUserId)
  );

  // Clean up any historical mirrored tasks that are no longer allowed
  for (const t of mirroredTasksToDelete) {
    const downstreamIds = await getDownstreamTaskSubtreeIds(executor, t.id);
    if (downstreamIds.length > 0) {
      await executor.delete(taskCustomers).where(inArray(taskCustomers.taskId, downstreamIds));
      await executor.delete(taskCollaborators).where(inArray(taskCollaborators.taskId, downstreamIds));
      await executor.delete(taskAssignees).where(inArray(taskAssignees.taskId, downstreamIds));
      await executor.delete(tasks).where(inArray(tasks.id, downstreamIds));
    }
  }

  // OPTION A (No Task Duplication):
  // Collaborators participate directly on the host task under restricted collaborator permissions.
  // We do NOT create mirrored clone tasks in their personal/org workspaces.
  return;
}

/**
 * Discovers downstream mirrored tasks belonging only to this mirror's subtree (excluding sibling mirrors and upstream ancestors).
 */
export async function getDownstreamTaskSubtreeIds(
  executor: DbExecutor,
  rootTaskId: string
): Promise<string[]> {
  const downstream = new Set<string>([rootTaskId]);
  let queue = [rootTaskId];
  while (queue.length > 0) {
    const children = await executor
      .select({ id: tasks.id })
      .from(tasks)
      .where(inArray(tasks.delegatedFromTaskId, queue));
    const nextQueue: string[] = [];
    for (const child of children) {
      if (!downstream.has(child.id)) {
        downstream.add(child.id);
        nextQueue.push(child.id);
      }
    }
    queue = nextQueue;
  }
  return Array.from(downstream);
}

/**
 * Recursively discovers all task IDs linked through cross-organization delegation
 * (both upstream ancestors and downstream mirrored tasks).
 */
export async function getAllLinkedTaskIds(
  executor: DbExecutor,
  taskId: string
): Promise<string[]> {
  const linked = new Set<string>([taskId]);

  // 1. Traverse upstream to root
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

  // 2. Traverse downstream in batch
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
