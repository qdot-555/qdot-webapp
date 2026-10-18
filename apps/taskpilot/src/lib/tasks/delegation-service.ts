import { and, desc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { db as defaultDb } from "@/data/store";
import {
  taskAssignees,
  taskDelegationHistory,
  taskDelegations,
  tasks,
  organizations,
  memberships,
  orgDelegationLinks,
  profiles,
} from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";
import { logAuditEvent } from "@/lib/audit/log";
import {
  loadTaskDelegations,
  validateDelegationEdgeFromNodes,
  getAncestorDelegationsFromNodes,
  getSubtreeDelegationIdsFromNodes,
  type TaskDelegationNode,
  type DelegationStatus,
} from "@/lib/tasks/delegation-tree";

export type DelegationServiceErrorCode =
  | "TASK_NOT_FOUND"
  | "NOT_AUTHORIZED"
  | "ROOT_DELEGATION_NOT_OWNER"
  | "CALLER_NOT_DELEGATED_TO"
  | "TARGET_ORGANIZATION_NOT_FOUND"
  | "TARGET_ORGANIZATION_NOT_ALLOWED"
  | "SELF_DELEGATION"
  | "TARGET_IS_OWNER"
  | "PARENT_NOT_FOUND"
  | "PARENT_NOT_ACTIVE"
  | "CYCLE_DETECTED"
  | "DUPLICATE_ACTIVE_ORGANIZATION"
  | "DELEGATION_NOT_FOUND"
  | "DELEGATION_NOT_PENDING"
  | "DELEGATION_ALREADY_ACTIVE"
  | "DELEGATION_ALREADY_REVOKED"
  | "DELEGATION_NOT_REVOCABLE"
  | "ANCESTOR_NOT_ACTIVE"
  | "DELEGATION_STATE_CHANGED";

export interface DelegationServiceError {
  ok: false;
  code: DelegationServiceErrorCode;
  error: string;
}

export interface DelegationServiceSuccess<T> {
  ok: true;
  data: T;
}

export type DelegationServiceResult<T> = DelegationServiceSuccess<T> | DelegationServiceError;

export function mapErrorCodeToStatus(code: DelegationServiceErrorCode): number {
  switch (code) {
    case "TASK_NOT_FOUND":
    case "TARGET_ORGANIZATION_NOT_FOUND":
    case "DELEGATION_NOT_FOUND":
    case "PARENT_NOT_FOUND":
      return 404;
    case "NOT_AUTHORIZED":
    case "ROOT_DELEGATION_NOT_OWNER":
    case "CALLER_NOT_DELEGATED_TO":
    case "TARGET_ORGANIZATION_NOT_ALLOWED":
      return 403;
    case "DUPLICATE_ACTIVE_ORGANIZATION":
    case "DELEGATION_STATE_CHANGED":
      return 409;
    case "SELF_DELEGATION":
    case "TARGET_IS_OWNER":
    case "PARENT_NOT_ACTIVE":
    case "CYCLE_DETECTED":
    case "DELEGATION_NOT_PENDING":
    case "DELEGATION_ALREADY_ACTIVE":
    case "DELEGATION_ALREADY_REVOKED":
    case "DELEGATION_NOT_REVOCABLE":
    case "ANCESTOR_NOT_ACTIVE":
    default:
      return 400;
  }
}

// ============================================================================
// AUTHORIZATION & CIRCLE HELPERS
// ============================================================================

/**
 * Checks if a user has an active membership with one of the allowed roles in an organization.
 */
export async function isUserAuthorizedInOrg(
  db: DbExecutor,
  userId: string,
  orgId: string,
  allowedRoles: string[] = ["owner", "admin", "member"]
): Promise<boolean> {
  const [mem] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(
      and(
        eq(memberships.userId, userId),
        eq(memberships.orgId, orgId),
        eq(memberships.status, "active")
      )
    )
    .limit(1);

  if (!mem) return false;
  return allowedRoles.includes(mem.role);
}

/**
 * Checks if targetOrgId is in delegatingOrgId's approved B2B collaborator circle.
 * Verifies an approved link exists in org_delegation_links.
 */
export async function isOrgInCollaboratorCircle(
  db: DbExecutor,
  delegatingOrgId: string,
  targetOrgId: string
): Promise<boolean> {
  const [approvedLink] = await db
    .select({ id: orgDelegationLinks.id })
    .from(orgDelegationLinks)
    .where(
      and(
        or(
          and(
            eq(orgDelegationLinks.sourceOrgId, delegatingOrgId),
            eq(orgDelegationLinks.targetOrgId, targetOrgId)
          ),
          and(
            eq(orgDelegationLinks.sourceOrgId, targetOrgId),
            eq(orgDelegationLinks.targetOrgId, delegatingOrgId)
          )
        ),
        eq(orgDelegationLinks.status, "approved")
      )
    )
    .limit(1);

  return Boolean(approvedLink);
}

// ============================================================================
// CORE DELEGATION SERVICE OPERATIONS
// ============================================================================

/** Roles that may create, accept, decline or revoke delegations on behalf of their organization. */
export const DELEGATION_MANAGER_ROLES = ["owner", "admin"];

/**
 * Executor for lifecycle transitions: every transition runs in one transaction
 * and takes the task's delegation lock first.
 */
export type LifecycleDb = DbExecutor & {
  execute(query: SQL): Promise<unknown>;
  transaction<T>(fn: (tx: LifecycleDb) => Promise<T>): Promise<T>;
};

/**
 * Serializes every delegation transition on one task (create, accept, decline,
 * revoke, terminate) for the rest of the transaction. State is read only after
 * the lock is held, so a revoke cannot miss a child created at the same moment
 * and an accept cannot resurrect a delegation revoked at the same moment.
 */
export async function lockTaskDelegations(tx: LifecycleDb, taskId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${taskId}::text, 0))`);
}

function hasInactiveAncestor(allNodes: TaskDelegationNode[], parentDelegationId: string | null): boolean {
  return getAncestorDelegationsFromNodes(allNodes, parentDelegationId).some((a) => a.status !== "active");
}

export interface CreateDelegationParams {
  taskId: string;
  actorUserId: string;
  targetOrgId: string;
  parentDelegationId?: string | null;
  notes?: string | null;
}

export interface CreateDelegationOptions {
  skipCircleCheck?: boolean;
}

/**
 * Creates a new task delegation edge. It always starts pending: the recipient
 * organization must accept it (consent).
 * Server-side validates task ownership, acting organization (owner/admin only),
 * parent relationship, collaborator circle, acyclicity, and active-duplicate constraints.
 */
export async function createTaskDelegation(
  db: LifecycleDb,
  params: CreateDelegationParams,
  options: CreateDelegationOptions = {}
): Promise<DelegationServiceResult<TaskDelegationNode>> {
  const { taskId, actorUserId, targetOrgId, parentDelegationId = null, notes = null } = params;

  let outcome: DelegationServiceResult<TaskDelegationNode> & { workspaceId?: string | null };
  try {
    outcome = await db.transaction(async (tx) => {
      await lockTaskDelegations(tx, taskId);

      // 1. Verify task exists
      const [task] = await tx
        .select({ id: tasks.id, orgId: tasks.orgId, workspaceId: tasks.workspaceId, title: tasks.title, boardId: tasks.boardId })
        .from(tasks)
        .where(eq(tasks.id, taskId))
        .limit(1);

      if (!task) {
        return { ok: false as const, code: "TASK_NOT_FOUND" as const, error: "Task not found" };
      }

      const taskOwnerOrgId = task.orgId;
      if (!taskOwnerOrgId) {
        return { ok: false as const, code: "TASK_NOT_FOUND" as const, error: "Task has no owning organization" };
      }

      // 2. Verify target organization exists
      const [targetOrg] = await tx
        .select({ id: organizations.id, name: organizations.name })
        .from(organizations)
        .where(eq(organizations.id, targetOrgId))
        .limit(1);

      if (!targetOrg) {
        return { ok: false as const, code: "TARGET_ORGANIZATION_NOT_FOUND" as const, error: "Target organization does not exist" };
      }

      const existingNodes = await loadTaskDelegations(tx, taskId);

      // 3. Determine delegating organization and authorize actor
      let delegatingOrgId: string;

      if (parentDelegationId) {
        // Downstream delegation: parent delegation must exist on this task and be active, as must its ancestors
        const parent = existingNodes.find((n) => n.id === parentDelegationId);

        if (!parent) {
          return { ok: false as const, code: "PARENT_NOT_FOUND" as const, error: "Parent delegation not found on this task" };
        }

        if (parent.status !== "active" || hasInactiveAncestor(existingNodes, parent.parentDelegationId)) {
          return {
            ok: false as const,
            code: "PARENT_NOT_ACTIVE" as const,
            error: `Parent delegation is ${parent.status === "active" ? "under an inactive delegation" : parent.status}. Only active delegations can be delegated downstream.`,
          };
        }

        delegatingOrgId = parent.delegatedToOrgId;

        // Caller must be an owner/admin of the parent's recipient organization
        if (!(await isUserAuthorizedInOrg(tx, actorUserId, delegatingOrgId, DELEGATION_MANAGER_ROLES))) {
          return {
            ok: false as const,
            code: "CALLER_NOT_DELEGATED_TO" as const,
            error: "Only an owner or admin of the recipient organization can delegate it further",
          };
        }
      } else {
        // Root delegation: delegating org is the task owner organization
        delegatingOrgId = taskOwnerOrgId;

        if (!(await isUserAuthorizedInOrg(tx, actorUserId, taskOwnerOrgId, DELEGATION_MANAGER_ROLES))) {
          return {
            ok: false as const,
            code: "ROOT_DELEGATION_NOT_OWNER" as const,
            error: "Only an owner or admin of the task owner organization can create root delegations",
          };
        }
      }

      // 4. Validate Collaborator Circle
      if (!options.skipCircleCheck && !(await isOrgInCollaboratorCircle(tx, delegatingOrgId, targetOrgId))) {
        return {
          ok: false as const,
          code: "TARGET_ORGANIZATION_NOT_ALLOWED" as const,
          error: "Target organization is not in your allowed collaborator circle",
        };
      }

      // 5. Validate graph invariants (cycles, duplicates, self-delegation)
      const graphValidation = validateDelegationEdgeFromNodes({
        allNodes: existingNodes,
        taskOwnerOrgId,
        parentDelegationId,
        delegatingOrgId,
        targetOrgId,
      });

      if (!graphValidation.valid) {
        return {
          ok: false as const,
          code: (graphValidation.code || "NOT_AUTHORIZED") as DelegationServiceErrorCode,
          error: graphValidation.error || "Delegation validation failed",
        };
      }

      // 6. Insert, always pending until the recipient accepts
      const [created] = await tx
        .insert(taskDelegations)
        .values({
          taskId,
          parentDelegationId,
          delegatedByOrgId: delegatingOrgId,
          delegatedToOrgId: targetOrgId,
          delegatedByUserId: actorUserId,
          status: "pending",
          notes,
        })
        .returning();

      return { ok: true as const, data: created as TaskDelegationNode, workspaceId: task.workspaceId ?? null };
    });
  } catch (err: unknown) {
    // Handle database unique constraint conflict (uq_active_task_delegation_org)
    const dbErr = err as { code?: string; message?: string };
    if (dbErr.code === "23505" || dbErr.message?.includes("uq_active_task_delegation_org")) {
      return {
        ok: false,
        code: "DUPLICATE_ACTIVE_ORGANIZATION",
        error: "Target organization is already an active or pending participant on this task.",
      };
    }
    throw err;
  }

  if (!outcome.ok) return outcome;

  await logAuditEvent({
    orgId: outcome.data.delegatedByOrgId,
    workspaceId: outcome.workspaceId ?? null,
    actorUserId,
    action: "task_delegation.created",
    entityType: "task_delegation",
    entityId: outcome.data.id,
    meta: {
      taskId,
      parentDelegationId,
      delegatedByOrgId: outcome.data.delegatedByOrgId,
      delegatedToOrgId: targetOrgId,
      status: "pending",
    },
  });

  return { ok: true, data: outcome.data };
}

/**
 * Moves one pending delegation to accepted (active) or declined. Only owners/admins
 * of the recipient organization may do it, and only while the row is still pending.
 */
async function respondToTaskDelegation(
  db: LifecycleDb,
  params: { taskId: string; delegationId: string; actorUserId: string },
  response: "active" | "declined"
): Promise<DelegationServiceResult<TaskDelegationNode>> {
  const { taskId, delegationId, actorUserId } = params;
  const verb = response === "active" ? "accept" : "decline";

  const outcome = await db.transaction(async (tx): Promise<DelegationServiceResult<TaskDelegationNode>> => {
    await lockTaskDelegations(tx, taskId);

    const [delegation] = await tx
      .select()
      .from(taskDelegations)
      .where(and(eq(taskDelegations.id, delegationId), eq(taskDelegations.taskId, taskId)))
      .limit(1);

    if (!delegation) {
      return { ok: false, code: "DELEGATION_NOT_FOUND", error: "Delegation not found" };
    }
    if (delegation.status === "active") {
      return { ok: false, code: "DELEGATION_ALREADY_ACTIVE", error: "Delegation is already active" };
    }
    if (delegation.status === "revoked") {
      return { ok: false, code: "DELEGATION_ALREADY_REVOKED", error: `Cannot ${verb} a revoked delegation` };
    }
    if (delegation.status !== "pending") {
      return { ok: false, code: "DELEGATION_NOT_PENDING", error: `Delegation is ${delegation.status}, not pending` };
    }

    if (!(await isUserAuthorizedInOrg(tx, actorUserId, delegation.delegatedToOrgId, DELEGATION_MANAGER_ROLES))) {
      return {
        ok: false,
        code: "NOT_AUTHORIZED",
        error: `Only an owner or admin of the recipient organization can ${verb} this delegation`,
      };
    }

    if (response === "active") {
      const allNodes = await loadTaskDelegations(tx, taskId);
      if (hasInactiveAncestor(allNodes, delegation.parentDelegationId)) {
        return {
          ok: false,
          code: "ANCESTOR_NOT_ACTIVE",
          error: "The delegation this one depends on is no longer active",
        };
      }
    }

    const [updated] = await tx
      .update(taskDelegations)
      .set({ status: response, updatedAt: new Date() })
      .where(and(eq(taskDelegations.id, delegationId), eq(taskDelegations.status, "pending")))
      .returning();

    if (!updated) {
      return { ok: false, code: "DELEGATION_STATE_CHANGED", error: "The delegation changed while you were responding" };
    }
    return { ok: true, data: updated as TaskDelegationNode };
  });

  if (outcome.ok) {
    await logAuditEvent({
      orgId: outcome.data.delegatedToOrgId,
      actorUserId,
      action: response === "active" ? "task_delegation.accepted" : "task_delegation.declined",
      entityType: "task_delegation",
      entityId: delegationId,
      meta: { taskId, delegatedByOrgId: outcome.data.delegatedByOrgId, delegatedToOrgId: outcome.data.delegatedToOrgId },
    });
  }
  return outcome;
}

/**
 * Accepts a pending delegation.
 * Can only be performed by an owner/admin of the recipient organization, and only
 * while every delegation above it is still active.
 */
export async function acceptTaskDelegation(
  db: LifecycleDb,
  params: {
    taskId: string;
    delegationId: string;
    actorUserId: string;
  }
): Promise<DelegationServiceResult<TaskDelegationNode>> {
  return respondToTaskDelegation(db, params, "active");
}

/**
 * Declines a pending delegation.
 * Can only be performed by an owner/admin of the recipient organization.
 */
export async function declineTaskDelegation(
  db: LifecycleDb,
  params: {
    taskId: string;
    delegationId: string;
    actorUserId: string;
  }
): Promise<DelegationServiceResult<TaskDelegationNode>> {
  return respondToTaskDelegation(db, params, "declined");
}

/**
 * Ends the current assignments made under revoked delegation edges (rows tagged with the
 * edge, and untagged rows a revoked recipient org added) and records that in the task's
 * assignment history. Historical entries are kept. Runs inside the revoking transaction,
 * under the task lock, so a concurrent assignment cannot slip in a row afterwards.
 */
async function endAssignmentsUnderRevokedEdges(
  tx: LifecycleDb,
  params: { taskId: string; taskOwnerOrgId: string; revokedIds: string[]; allNodes: TaskDelegationNode[]; actorUserId: string }
): Promise<string[]> {
  const { taskId, taskOwnerOrgId, revokedIds, allNodes, actorUserId } = params;
  if (revokedIds.length === 0) return [];
  // Untagged (legacy) rows are attributed by org: only for orgs left with no other active edge.
  const stillActiveOrgIds = new Set(
    allNodes.filter((n) => !revokedIds.includes(n.id) && n.status === "active").map((n) => n.delegatedToOrgId)
  );
  const revokedOrgIds = [
    ...new Set(allNodes.filter((n) => revokedIds.includes(n.id)).map((n) => n.delegatedToOrgId)),
  ].filter((orgId) => orgId !== taskOwnerOrgId && !stillActiveOrgIds.has(orgId));

  const removed = await tx
    .delete(taskAssignees)
    .where(
      and(
        eq(taskAssignees.taskId, taskId),
        or(
          inArray(taskAssignees.delegationId, revokedIds),
          revokedOrgIds.length > 0
            ? and(isNull(taskAssignees.delegationId), inArray(taskAssignees.sourceOrgId, revokedOrgIds))
            : sql`false`
        )
      )
    )
    .returning({ userId: taskAssignees.userId });

  const removedUserIds = [...new Set(removed.map((r) => r.userId))];
  if (removedUserIds.length > 0) {
    await tx.insert(taskDelegationHistory).values({
      taskId,
      fromAssigneeUserIds: removedUserIds,
      toAssigneeUserIds: [],
      delegatedByUserId: actorUserId,
      reason: "Delegation revoked: assignments made under it ended",
    });
  }
  return removedUserIds;
}

/**
 * Revokes a pending or active delegation and the pending/active part of its subtree.
 * Declined and already-revoked rows keep their status and timestamps.
 * Can be performed by an owner/admin of:
 * 1. The organization that created this delegation (delegatedByOrgId)
 * 2. The task owner organization
 * 3. An upstream ancestor organization in the delegation path
 */
export async function revokeTaskDelegation(
  db: LifecycleDb,
  params: {
    taskId: string;
    delegationId: string;
    actorUserId: string;
  }
): Promise<DelegationServiceResult<{ revokedDelegationIds: string[]; revokedCount: number }>> {
  const { taskId, delegationId, actorUserId } = params;

  const outcome = await db.transaction(async (tx) => {
    await lockTaskDelegations(tx, taskId);

    // 1. Load task and delegation
    const [task] = await tx
      .select({ id: tasks.id, orgId: tasks.orgId })
      .from(tasks)
      .where(eq(tasks.id, taskId))
      .limit(1);

    if (!task || !task.orgId) {
      return { ok: false as const, code: "TASK_NOT_FOUND" as const, error: "Task not found" };
    }

    const allNodes = await loadTaskDelegations(tx, taskId);
    const delegation = allNodes.find((n) => n.id === delegationId);

    if (!delegation) {
      return { ok: false as const, code: "DELEGATION_NOT_FOUND" as const, error: "Delegation not found" };
    }
    if (delegation.status === "revoked") {
      return { ok: false as const, code: "DELEGATION_ALREADY_REVOKED" as const, error: "Delegation is already revoked" };
    }
    if (delegation.status !== "pending" && delegation.status !== "active") {
      return {
        ok: false as const,
        code: "DELEGATION_NOT_REVOCABLE" as const,
        error: `A ${delegation.status} delegation cannot be revoked`,
      };
    }

    // 2. Authorize actor: owner/admin of the task owner org, the delegating org, or an upstream ancestor org
    const authorizingOrgIds = [
      task.orgId,
      delegation.delegatedByOrgId,
      ...getAncestorDelegationsFromNodes(allNodes, delegation.parentDelegationId).map((a) => a.delegatedByOrgId),
    ];
    let isAuthorized = false;
    for (const orgId of new Set(authorizingOrgIds)) {
      if (await isUserAuthorizedInOrg(tx, actorUserId, orgId, DELEGATION_MANAGER_ROLES)) {
        isAuthorized = true;
        break;
      }
    }

    if (!isAuthorized) {
      return { ok: false as const, code: "NOT_AUTHORIZED" as const, error: "You are not authorized to revoke this delegation" };
    }

    // 3. Subtree under the lock: target node + all its descendants, as they are now
    const subtreeIds = getSubtreeDelegationIdsFromNodes(allNodes, delegationId);

    // 4. Revoke only rows that are still pending or active
    const now = new Date();
    const revoked = await tx
      .update(taskDelegations)
      .set({ status: "revoked", revokedAt: now, updatedAt: now })
      .where(and(inArray(taskDelegations.id, subtreeIds), inArray(taskDelegations.status, ["pending", "active"])))
      .returning({ id: taskDelegations.id });

    const revokedDelegationIds = revoked.map((r) => r.id);
    await endAssignmentsUnderRevokedEdges(tx, {
      taskId,
      taskOwnerOrgId: task.orgId,
      // The whole subtree: also clears rows left behind under edges revoked before this cleanup existed.
      revokedIds: revokedDelegationIds.length > 0 ? subtreeIds : [],
      allNodes,
      actorUserId,
    });
    return {
      ok: true as const,
      data: { revokedDelegationIds, revokedCount: revokedDelegationIds.length },
      delegatedByOrgId: delegation.delegatedByOrgId,
    };
  });

  if (!outcome.ok) return outcome;

  // 5. Audit log
  await logAuditEvent({
    orgId: outcome.delegatedByOrgId,
    actorUserId,
    action: "task_delegation.revoked",
    entityType: "task_delegation",
    entityId: delegationId,
    meta: {
      taskId,
      targetDelegationId: delegationId,
      revokedDelegationIds: outcome.data.revokedDelegationIds,
      revokedCount: outcome.data.revokedCount,
    },
  });

  return { ok: true, data: outcome.data };
}

/**
 * Original task owner force-terminates the entire delegation chain on a task.
 * Sets all active/pending delegations for the task to revoked.
 */
export async function terminateTaskDelegations(
  db: LifecycleDb,
  params: {
    taskId: string;
    actorUserId: string;
  }
): Promise<DelegationServiceResult<{ terminatedCount: number }>> {
  const { taskId, actorUserId } = params;

  const outcome = await db.transaction(async (tx) => {
    await lockTaskDelegations(tx, taskId);

    const [task] = await tx
      .select({ id: tasks.id, orgId: tasks.orgId })
      .from(tasks)
      .where(eq(tasks.id, taskId))
      .limit(1);

    if (!task || !task.orgId) {
      return { ok: false as const, code: "TASK_NOT_FOUND" as const, error: "Task not found" };
    }

    // Only authorized members of the task owner organization can terminate collaboration
    if (!(await isUserAuthorizedInOrg(tx, actorUserId, task.orgId, DELEGATION_MANAGER_ROLES))) {
      return {
        ok: false as const,
        code: "NOT_AUTHORIZED" as const,
        error: "Only owners or admins of the task owner organization can terminate all delegations",
      };
    }

    const now = new Date();
    const terminated = await tx
      .update(taskDelegations)
      .set({ status: "revoked", revokedAt: now, updatedAt: now })
      .where(and(eq(taskDelegations.taskId, taskId), inArray(taskDelegations.status, ["pending", "active"])))
      .returning({ id: taskDelegations.id });

    // Every edge on the task is now inactive: no delegate assignment remains current.
    const nodesAfter = await loadTaskDelegations(tx, taskId);
    await endAssignmentsUnderRevokedEdges(tx, {
      taskId,
      taskOwnerOrgId: task.orgId,
      revokedIds: terminated.length > 0 ? nodesAfter.map((n) => n.id) : [],
      allNodes: nodesAfter,
      actorUserId,
    });

    return { ok: true as const, data: { terminatedCount: terminated.length }, orgId: task.orgId };
  });

  if (!outcome.ok) return outcome;

  if (outcome.data.terminatedCount > 0) {
    await logAuditEvent({
      orgId: outcome.orgId,
      actorUserId,
      action: "task_delegation.terminated",
      entityType: "task_delegation",
      entityId: taskId,
      meta: { taskId, terminatedCount: outcome.data.terminatedCount },
    });
  }

  return { ok: true, data: outcome.data };
}

/**
 * Returns privacy-scoped delegations for the caller's organization context.
 * Enforces Contract Section 16:
 * - Owner org sees its direct children.
 * - Downstream org sees its incoming parent edge and its direct outgoing children.
 * - Sibling branches, deep ancestors, and deep descendants are omitted.
 */
export async function listPrivacyScopedDelegations(
  db: DbExecutor,
  params: {
    taskId: string;
    actorUserId: string;
  }
): Promise<DelegationServiceResult<TaskDelegationNode[]>> {
  const { taskId, actorUserId } = params;

  const [task] = await db
    .select({ id: tasks.id, orgId: tasks.orgId })
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1);

  if (!task || !task.orgId) {
    return { ok: false, code: "TASK_NOT_FOUND", error: "Task not found" };
  }

  const allNodes = await loadTaskDelegations(db, taskId);

  // Discover all active organizations the actor belongs to
  const userMemberships = await db
    .select({ orgId: memberships.orgId, role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.userId, actorUserId), eq(memberships.status, "active")));

  const userOrgIds = new Set(userMemberships.map((m) => m.orgId));

  // 1. If actor belongs to task owner organization, return root delegations
  const isOwnerOrg = userOrgIds.has(task.orgId);

  const visibleNodes = new Set<TaskDelegationNode>();

  if (isOwnerOrg) {
    for (const node of allNodes) {
      if (node.delegatedByOrgId === task.orgId) {
        visibleNodes.add(node);
      }
    }
  }

  // 2. For each participating downstream org the user belongs to:
  for (const orgId of userOrgIds) {
    for (const node of allNodes) {
      // Incoming parent delegation to this org
      if (node.delegatedToOrgId === orgId) {
        visibleNodes.add(node);
      }
      // Outgoing child delegation from this org
      if (node.delegatedByOrgId === orgId) {
        visibleNodes.add(node);
      }
    }
  }

  if (visibleNodes.size === 0 && !isOwnerOrg) {
    return { ok: false, code: "NOT_AUTHORIZED", error: "You do not have access to delegations on this task" };
  }

  const nodesList = Array.from(visibleNodes);
  if (nodesList.length > 0) {
    try {
      const orgIdSet = new Set<string>();
      for (const n of nodesList) {
        if (n.delegatedByOrgId) orgIdSet.add(n.delegatedByOrgId);
        if (n.delegatedToOrgId) orgIdSet.add(n.delegatedToOrgId);
      }
      const orgIds = Array.from(orgIdSet);
      if (orgIds.length > 0) {
        const orgRows = await db
          .select({ id: organizations.id, name: organizations.name })
          .from(organizations)
          .where(inArray(organizations.id, orgIds));
        const orgNameMap = new Map(orgRows.map((r) => [r.id, r.name]));
        for (const n of nodesList) {
          n.delegatedByOrgName = orgNameMap.get(n.delegatedByOrgId) || null;
          n.delegatedToOrgName = orgNameMap.get(n.delegatedToOrgId) || null;
        }
      }
    } catch {
      // Graceful fallback if org name query fails
    }
  }

  return { ok: true, data: nodesList };
}
