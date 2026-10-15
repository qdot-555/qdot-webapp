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
 * Cross-Organization Task Delegation Service.
 * Implements recursive multi-tier subcontracting:
 * Contractor 1 (Owner) -> delegates to Contractor 2 (Owner) -> delegates to Contractor 3 (Owner)...
 *
 * - In Contractor 2's workspace, Contractor 1 appears as the Customer.
 * - In Contractor 1's workspace, Contractor 2 appears as the Collaborator / Assignee.
 * - Upstream assignees placed by Contractor 1 are locked on Contractor 2's task.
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
 * Handles cross-organization task delegation when collaborators are added/updated on a task.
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

  for (const t of mirroredTasksToDelete) {
    const linkedIds = await getAllLinkedTaskIds(executor, t.id);
    const downstreamIds = linkedIds.filter((id) => id !== sourceTaskId);
    if (downstreamIds.length > 0) {
      await executor.delete(tasks).where(inArray(tasks.id, downstreamIds));
    }
  }

  // If no collaborators are assigned, return after cleaning up
  if (collaboratorUserIds.length === 0) {
    return;
  }

  // 2. Find all assignees currently on sourceTaskId
  const sourceAssigneeRows = await executor
    .select({
      userId: taskAssignees.userId,
      isUpstreamLocked: taskAssignees.isUpstreamLocked,
      sourceOrgId: taskAssignees.sourceOrgId,
    })
    .from(taskAssignees)
    .where(eq(taskAssignees.taskId, sourceTaskId));

  // 2. Find which users belong directly to sourceOrgId (active members in sourceOrgId)
  const sourceOrgMembers = await executor
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(
      and(
        eq(memberships.orgId, sourceOrgId),
        eq(memberships.status, "active"),
        inArray(memberships.role, ["owner", "admin", "member"])
      )
    );
  const sourceOrgMemberUserIds = new Set(sourceOrgMembers.map((m) => m.userId));

  // Filter down to assignees who are direct members of sourceOrgId (e.g. Kabhir).
  // This automatically EXCLUDES any upstream assignees that came from higher tiers (e.g. tier 1 when delegating from tier 2 to tier 3).
  const directSourceAssigneeUserIds = sourceAssigneeRows
    .filter((a) => sourceOrgMemberUserIds.has(a.userId))
    .map((a) => a.userId);

  for (const collabUserId of collaboratorUserIds) {
    // 1. Find if this collaborator is an Owner or Admin of their own organization
    const targetMemberships = await executor
      .select({
        orgId: memberships.orgId,
        workspaceId: memberships.workspaceId,
        role: memberships.role,
      })
      .from(memberships)
      .where(
        and(
          eq(memberships.userId, collabUserId),
          eq(memberships.status, "active"),
          inArray(memberships.role, ["owner", "admin"])
        )
      );

    const candidateOrgIds = targetMemberships
      .filter((m) => m.orgId !== sourceOrgId)
      .map((m) => m.orgId);

    if (candidateOrgIds.length === 0) continue;

    const approvedLinks = await executor
      .select({ targetOrgId: orgDelegationLinks.targetOrgId })
      .from(orgDelegationLinks)
      .where(
        and(
          eq(orgDelegationLinks.sourceOrgId, sourceOrgId),
          inArray(orgDelegationLinks.targetOrgId, candidateOrgIds),
          eq(orgDelegationLinks.status, "approved")
        )
      )
      .orderBy(orgDelegationLinks.approvedAt);

    const approvedOrgIds = new Set(approvedLinks.map((l) => l.targetOrgId));
    const targetOrgMembership = targetMemberships.find((m) => approvedOrgIds.has(m.orgId));

    // No approved link: the collaborator just works inside sourceOrg, nothing is created elsewhere.
    if (!targetOrgMembership) continue;

    const targetOrgId = targetOrgMembership.orgId;

    // 2. Find target org's default board and initial active column
    const targetBoards = await executor
      .select({
        id: boards.id,
        workspaceId: boards.workspaceId,
      })
      .from(boards)
      .where(eq(boards.orgId, targetOrgId))
      .limit(1);

    if (!targetBoards[0]) continue;
    const targetBoard = targetBoards[0];

    const targetColumns = await executor
      .select({ id: columns.id })
      .from(columns)
      .where(eq(columns.boardId, targetBoard.id))
      .orderBy(columns.position)
      .limit(1);

    if (!targetColumns[0]) continue;
    const targetColumn = targetColumns[0];

    // 3. Ensure source organization is registered as a Customer in the target organization
    const targetCustomerId = await ensureSourceOrgAsCustomerInTargetOrg(
      executor,
      sourceOrgId,
      targetOrgId,
      targetBoard.workspaceId ?? targetOrgMembership.workspaceId ?? "",
      delegatorUserId
    );

    // 4. Check if mirrored task already exists in target organization
    const existingMirrored = await executor
      .select({ id: tasks.id })
      .from(tasks)
      .where(
        and(
          eq(tasks.delegatedFromTaskId, sourceTaskId),
          eq(tasks.orgId, targetOrgId)
        )
      )
      .limit(1);

    let mirroredTaskId: string;

    if (!existingMirrored[0]) {
      // Create mirrored task inside target contractor's workspace
      try {
        const [newMirrored] = await executor
          .insert(tasks)
          .values({
            title: sourceTask.title,
            description: sourceTask.description,
            priority: sourceTask.priority,
            dueDate: sourceTask.dueDate,
            orgId: targetOrgId,
            workspaceId: targetBoard.workspaceId,
            boardId: targetBoard.id,
            columnId: targetColumn.id,
            delegatedFromTaskId: sourceTaskId,
            delegatedFromOrgId: sourceOrgId,
            delegatedToOrgId: targetOrgId,
            delegatedToUserId: collabUserId,
          })
          .returning({ id: tasks.id });

        mirroredTaskId = newMirrored.id;

        // Tag the Customer (Contractor 1) on the mirrored task
        await executor
          .insert(taskCustomers)
          .values({
            taskId: mirroredTaskId,
            customerId: targetCustomerId,
          })
          .onConflictDoNothing();
      } catch (err: unknown) {
        const isUniqueError =
          (err && typeof err === "object" && "code" in err && err.code === "23505") ||
          (err instanceof Error && err.message.includes("uq_tasks_delegated_from_org"));
        if (isUniqueError) {
          const [found] = await executor
            .select({ id: tasks.id })
            .from(tasks)
            .where(
              and(
                eq(tasks.delegatedFromTaskId, sourceTaskId),
                eq(tasks.orgId, targetOrgId)
              )
            )
            .limit(1);
          if (!found) throw err;
          mirroredTaskId = found.id;
        } else {
          throw err;
        }
      }
    } else {
      mirroredTaskId = existingMirrored[0].id;

      // Update basic fields from upstream if changed
      await executor
        .update(tasks)
        .set({
          title: sourceTask.title,
          description: sourceTask.description,
          priority: sourceTask.priority,
          dueDate: sourceTask.dueDate,
          updatedAt: new Date(),
        })
        .where(eq(tasks.id, mirroredTaskId));
    }

    // Upstream assignees to be locked on the mirrored task:
    // 1. The collaborator himself (e.g. 3rd party)
    // 2. The direct employees assigned by sourceOrgId (e.g. Kabhir)
    const newUpstreamUserIds = [
      ...new Set([
        collabUserId,
        ...directSourceAssigneeUserIds.filter((id) => id !== collabUserId),
      ]),
    ];

    // Read existing assignees on mirrored task
    const existingMirroredAssignees = await executor
      .select({
        userId: taskAssignees.userId,
        isUpstreamLocked: taskAssignees.isUpstreamLocked,
        sourceOrgId: taskAssignees.sourceOrgId,
      })
      .from(taskAssignees)
      .where(eq(taskAssignees.taskId, mirroredTaskId));

    // Retain assignees that were added locally by the target organization
    const localAssignees = existingMirroredAssignees.filter(
      (a) =>
        !a.isUpstreamLocked &&
        a.sourceOrgId !== sourceOrgId &&
        !newUpstreamUserIds.includes(a.userId)
    );

    // Delete existing assignees on mirrored task and re-insert unified list
    await executor.delete(taskAssignees).where(eq(taskAssignees.taskId, mirroredTaskId));

    const finalMirroredAssignees = [
      ...newUpstreamUserIds.map((userId) => ({
        taskId: mirroredTaskId,
        userId,
        isUpstreamLocked: true,
        sourceOrgId: sourceOrgId,
      })),
      ...localAssignees.map((a) => ({
        taskId: mirroredTaskId,
        userId: a.userId,
        isUpstreamLocked: false,
        sourceOrgId: a.sourceOrgId ?? targetOrgId,
      })),
    ];

    if (finalMirroredAssignees.length > 0) {
      await executor
        .insert(taskAssignees)
        .values(finalMirroredAssignees)
        .onConflictDoNothing();
    }
  }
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

/**
 * Propagates field and status changes across the entire delegation chain
 * so that updates made by any collaborator reflect in all organizations.
 */
export async function propagateTaskChangesAcrossLineage(
  executor: DbExecutor,
  params: {
    sourceTaskId: string;
    updateData: {
      title?: string;
      description?: string | null;
      priority?: "low" | "medium" | "high" | "urgent";
      dueDate?: Date | null;
      originalEstimateMinutes?: number | null;
      remainingEstimateMinutes?: number | null;
      completedAt?: Date | null;
    };
    isCompleted?: boolean;
    isUncompleted?: boolean;
  }
): Promise<void> {
  const { sourceTaskId, updateData, isCompleted, isUncompleted } = params;
  const linkedTaskIds = (await getAllLinkedTaskIds(executor, sourceTaskId)).filter(
    (id) => id !== sourceTaskId
  );

  if (linkedTaskIds.length === 0) return;

  for (const targetTaskId of linkedTaskIds) {
    const [targetTask] = await executor
      .select({
        id: tasks.id,
        orgId: tasks.orgId,
        boardId: tasks.boardId,
        columnId: tasks.columnId,
        delegatedFromOrgId: tasks.delegatedFromOrgId,
      })
      .from(tasks)
      .where(eq(tasks.id, targetTaskId))
      .limit(1);

    if (!targetTask) continue;

    if (targetTask.delegatedFromOrgId && targetTask.orgId) {
      const [approvedLink] = await executor
        .select({ id: orgDelegationLinks.id })
        .from(orgDelegationLinks)
        .where(
          and(
            eq(orgDelegationLinks.sourceOrgId, targetTask.delegatedFromOrgId),
            eq(orgDelegationLinks.targetOrgId, targetTask.orgId),
            eq(orgDelegationLinks.status, "approved")
          )
        )
        .limit(1);

      if (!approvedLink) {
        // Link revoked or not approved: skip propagation
        continue;
      }
    }

    const fieldsToSet: Record<string, unknown> = {
      updatedAt: new Date(),
    };

    if (updateData.title !== undefined) fieldsToSet.title = updateData.title;
    if (updateData.description !== undefined) fieldsToSet.description = updateData.description;
    if (updateData.priority !== undefined) fieldsToSet.priority = updateData.priority;
    if (updateData.dueDate !== undefined) fieldsToSet.dueDate = updateData.dueDate;
    if (updateData.originalEstimateMinutes !== undefined) {
      fieldsToSet.originalEstimateMinutes = updateData.originalEstimateMinutes;
    }
    if (updateData.remainingEstimateMinutes !== undefined) {
      fieldsToSet.remainingEstimateMinutes = updateData.remainingEstimateMinutes;
    }

    if (isCompleted) {
      fieldsToSet.completedAt = new Date();
      const [doneCol] = await executor
        .select({ id: columns.id })
        .from(columns)
        .where(and(eq(columns.boardId, targetTask.boardId), eq(columns.columnKind, "done")))
        .limit(1);
      if (doneCol) {
        fieldsToSet.columnId = doneCol.id;
      }
    } else if (isUncompleted) {
      fieldsToSet.completedAt = null;
      const [curCol] = await executor
        .select({ columnKind: columns.columnKind })
        .from(columns)
        .where(eq(columns.id, targetTask.columnId))
        .limit(1);
      if (curCol?.columnKind === "done") {
        const [activeCol] = await executor
          .select({ id: columns.id })
          .from(columns)
          .where(
            and(
              eq(columns.boardId, targetTask.boardId),
              or(eq(columns.columnKind, "in_progress"), eq(columns.columnKind, "todo"))
            )
          )
          .orderBy(columns.position)
          .limit(1);
        if (activeCol) {
          fieldsToSet.columnId = activeCol.id;
        }
      }
    }

    await executor.update(tasks).set(fieldsToSet).where(eq(tasks.id, targetTaskId));
  }
}

/**
 * Propagates completion / status updates from a downstream task back to the upstream task.
 */
export async function propagateTaskStatusUpstream(
  executor: DbExecutor,
  downstreamTaskId: string,
  isCompleted: boolean
): Promise<void> {
  await propagateTaskChangesAcrossLineage(executor, {
    sourceTaskId: downstreamTaskId,
    updateData: {},
    isCompleted,
    isUncompleted: !isCompleted,
  });
}
