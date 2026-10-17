import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { db as defaultDb } from "@/data/store";
import {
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
  getSubtreeDelegationIds,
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
  | "DELEGATION_ALREADY_REVOKED";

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
      return 409;
    case "SELF_DELEGATION":
    case "TARGET_IS_OWNER":
    case "PARENT_NOT_ACTIVE":
    case "CYCLE_DETECTED":
    case "DELEGATION_NOT_PENDING":
    case "DELEGATION_ALREADY_ACTIVE":
    case "DELEGATION_ALREADY_REVOKED":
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

export interface CreateDelegationParams {
  taskId: string;
  actorUserId: string;
  targetOrgId: string;
  parentDelegationId?: string | null;
  notes?: string | null;
  initialStatus?: "pending" | "active";
}

export interface CreateDelegationOptions {
  skipCircleCheck?: boolean;
}

/**
 * Creates a new task delegation edge.
 * Server-side validates task ownership, acting organization, parent relationship,
 * collaborator circle, acyclicity, and active-duplicate constraints.
 */
export async function createTaskDelegation(
  db: DbExecutor,
  params: CreateDelegationParams,
  options: CreateDelegationOptions = {}
): Promise<DelegationServiceResult<TaskDelegationNode>> {
  const { taskId, actorUserId, targetOrgId, parentDelegationId = null, notes = null, initialStatus = "pending" } = params;

  // 1. Verify task exists
  const [task] = await db
    .select({ id: tasks.id, orgId: tasks.orgId, workspaceId: tasks.workspaceId, title: tasks.title, boardId: tasks.boardId })
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1);

  if (!task) {
    return { ok: false, code: "TASK_NOT_FOUND", error: "Task not found" };
  }

  const taskOwnerOrgId = task.orgId;
  if (!taskOwnerOrgId) {
    return { ok: false, code: "TASK_NOT_FOUND", error: "Task has no owning organization" };
  }

  // 2. Verify target organization exists
  const [targetOrg] = await db
    .select({ id: organizations.id, name: organizations.name })
    .from(organizations)
    .where(eq(organizations.id, targetOrgId))
    .limit(1);

  if (!targetOrg) {
    return { ok: false, code: "TARGET_ORGANIZATION_NOT_FOUND", error: "Target organization does not exist" };
  }

  // 3. Determine delegating organization and authorize actor
  let delegatingOrgId: string;

  if (parentDelegationId) {
    // Downstream delegation: parent delegation must exist on this task and be active
    const [parent] = await db
      .select({
        id: taskDelegations.id,
        taskId: taskDelegations.taskId,
        delegatedToOrgId: taskDelegations.delegatedToOrgId,
        status: taskDelegations.status,
      })
      .from(taskDelegations)
      .where(and(eq(taskDelegations.id, parentDelegationId), eq(taskDelegations.taskId, taskId)))
      .limit(1);

    if (!parent) {
      return { ok: false, code: "PARENT_NOT_FOUND", error: "Parent delegation not found on this task" };
    }

    if (parent.status !== "active") {
      return {
        ok: false,
        code: "PARENT_NOT_ACTIVE",
        error: `Parent delegation is ${parent.status}. Only active delegations can be delegated downstream.`,
      };
    }

    delegatingOrgId = parent.delegatedToOrgId;

    // Caller must have authorized membership in the parent's recipient organization
    const isCallerAuthorized = await isUserAuthorizedInOrg(db, actorUserId, delegatingOrgId);
    if (!isCallerAuthorized) {
      return {
        ok: false,
        code: "CALLER_NOT_DELEGATED_TO",
        error: "You are not authorized to delegate on behalf of the recipient organization",
      };
    }
  } else {
    // Root delegation: delegating org is the task owner organization
    delegatingOrgId = taskOwnerOrgId;

    // Caller must have authorized membership in the task owner organization
    const isOwnerAuthorized = await isUserAuthorizedInOrg(db, actorUserId, taskOwnerOrgId);
    if (!isOwnerAuthorized) {
      return {
        ok: false,
        code: "ROOT_DELEGATION_NOT_OWNER",
        error: "Only authorized members of the task owner organization can create root delegations",
      };
    }
  }

  // 4. Validate Collaborator Circle
  if (!options.skipCircleCheck) {
    const inCircle = await isOrgInCollaboratorCircle(db, delegatingOrgId, targetOrgId);
    if (!inCircle) {
      return {
        ok: false,
        code: "TARGET_ORGANIZATION_NOT_ALLOWED",
        error: "Target organization is not in your allowed collaborator circle",
      };
    }
  }

  // 5. Load full tree and validate graph invariants (cycles, duplicates, self-delegation)
  const existingNodes = await loadTaskDelegations(db, taskId);

  const graphValidation = validateDelegationEdgeFromNodes({
    allNodes: existingNodes,
    taskOwnerOrgId,
    parentDelegationId,
    delegatingOrgId,
    targetOrgId,
  });

  if (!graphValidation.valid) {
    return {
      ok: false,
      code: graphValidation.code || "NOT_AUTHORIZED",
      error: graphValidation.error || "Delegation validation failed",
    };
  }

  // 6. Transactional insert with concurrency conflict protection
  try {
    const [created] = await db
      .insert(taskDelegations)
      .values({
        taskId,
        parentDelegationId,
        delegatedByOrgId: delegatingOrgId,
        delegatedToOrgId: targetOrgId,
        delegatedByUserId: actorUserId,
        status: initialStatus,
        notes,
      })
      .returning();

    // 7. Audit log event
    await logAuditEvent({
      orgId: delegatingOrgId,
      workspaceId: task.workspaceId ?? null,
      actorUserId,
      action: "task_delegation.created",
      entityType: "task_delegation",
      entityId: created.id,
      meta: {
        taskId,
        parentDelegationId,
        delegatedByOrgId: delegatingOrgId,
        delegatedToOrgId: targetOrgId,
        status: initialStatus,
      },
    });

    return { ok: true, data: created as TaskDelegationNode };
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
}

/**
 * Accepts a pending delegation.
 * Can only be performed by an authorized user belonging to the recipient organization.
 */
export async function acceptTaskDelegation(
  db: DbExecutor,
  params: {
    taskId: string;
    delegationId: string;
    actorUserId: string;
  }
): Promise<DelegationServiceResult<TaskDelegationNode>> {
  const { taskId, delegationId, actorUserId } = params;

  const [delegation] = await db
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
    return { ok: false, code: "DELEGATION_ALREADY_REVOKED", error: "Cannot accept a revoked delegation" };
  }

  if (delegation.status !== "pending") {
    return { ok: false, code: "DELEGATION_NOT_PENDING", error: `Delegation is ${delegation.status}, not pending` };
  }

  // Only authorized members of the recipient organization (delegatedToOrgId) can accept
  const isAuthorized = await isUserAuthorizedInOrg(db, actorUserId, delegation.delegatedToOrgId);
  if (!isAuthorized) {
    return {
      ok: false,
      code: "NOT_AUTHORIZED",
      error: "You are not authorized to accept delegations on behalf of the recipient organization",
    };
  }

  const [updated] = await db
    .update(taskDelegations)
    .set({
      status: "active",
      updatedAt: new Date(),
    })
    .where(eq(taskDelegations.id, delegationId))
    .returning();

  await logAuditEvent({
    orgId: delegation.delegatedToOrgId,
    actorUserId,
    action: "task_delegation.accepted",
    entityType: "task_delegation",
    entityId: delegationId,
    meta: { taskId, delegatedByOrgId: delegation.delegatedByOrgId, delegatedToOrgId: delegation.delegatedToOrgId },
  });

  return { ok: true, data: updated as TaskDelegationNode };
}

/**
 * Declines a pending delegation.
 * Can only be performed by an authorized user belonging to the recipient organization.
 */
export async function declineTaskDelegation(
  db: DbExecutor,
  params: {
    taskId: string;
    delegationId: string;
    actorUserId: string;
  }
): Promise<DelegationServiceResult<TaskDelegationNode>> {
  const { taskId, delegationId, actorUserId } = params;

  const [delegation] = await db
    .select()
    .from(taskDelegations)
    .where(and(eq(taskDelegations.id, delegationId), eq(taskDelegations.taskId, taskId)))
    .limit(1);

  if (!delegation) {
    return { ok: false, code: "DELEGATION_NOT_FOUND", error: "Delegation not found" };
  }

  if (delegation.status !== "pending") {
    return { ok: false, code: "DELEGATION_NOT_PENDING", error: `Cannot decline a delegation with status '${delegation.status}'` };
  }

  // Only authorized members of the recipient organization (delegatedToOrgId) can decline
  const isAuthorized = await isUserAuthorizedInOrg(db, actorUserId, delegation.delegatedToOrgId);
  if (!isAuthorized) {
    return {
      ok: false,
      code: "NOT_AUTHORIZED",
      error: "You are not authorized to decline delegations on behalf of the recipient organization",
    };
  }

  const [updated] = await db
    .update(taskDelegations)
    .set({
      status: "declined",
      updatedAt: new Date(),
    })
    .where(eq(taskDelegations.id, delegationId))
    .returning();

  await logAuditEvent({
    orgId: delegation.delegatedToOrgId,
    actorUserId,
    action: "task_delegation.declined",
    entityType: "task_delegation",
    entityId: delegationId,
    meta: { taskId, delegatedByOrgId: delegation.delegatedByOrgId, delegatedToOrgId: delegation.delegatedToOrgId },
  });

  return { ok: true, data: updated as TaskDelegationNode };
}

/**
 * Revokes a delegation and its entire descendant subtree.
 * Can be performed by:
 * 1. The organization that created this delegation (delegatedByOrgId)
 * 2. The task owner organization
 * 3. An upstream ancestor organization in the delegation path
 */
export async function revokeTaskDelegation(
  db: DbExecutor,
  params: {
    taskId: string;
    delegationId: string;
    actorUserId: string;
  }
): Promise<DelegationServiceResult<{ revokedDelegationIds: string[]; revokedCount: number }>> {
  const { taskId, delegationId, actorUserId } = params;

  // 1. Load task and delegation
  const [task] = await db
    .select({ id: tasks.id, orgId: tasks.orgId })
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1);

  if (!task || !task.orgId) {
    return { ok: false, code: "TASK_NOT_FOUND", error: "Task not found" };
  }

  const [delegation] = await db
    .select()
    .from(taskDelegations)
    .where(and(eq(taskDelegations.id, delegationId), eq(taskDelegations.taskId, taskId)))
    .limit(1);

  if (!delegation) {
    return { ok: false, code: "DELEGATION_NOT_FOUND", error: "Delegation not found" };
  }

  if (delegation.status === "revoked") {
    return { ok: false, code: "DELEGATION_ALREADY_REVOKED", error: "Delegation is already revoked" };
  }

  // 2. Authorize actor: must belong to delegating org, task owner org, or an upstream ancestor org
  const isOwner = await isUserAuthorizedInOrg(db, actorUserId, task.orgId);
  const isDirectDelegator = await isUserAuthorizedInOrg(db, actorUserId, delegation.delegatedByOrgId);

  let isAuthorized = isOwner || isDirectDelegator;

  if (!isAuthorized && delegation.parentDelegationId) {
    // Check if actor belongs to any upstream ancestor organization
    const allNodes = await loadTaskDelegations(db, taskId);
    const nodeMap = new Map<string, TaskDelegationNode>(allNodes.map((n) => [n.id, n]));
    let curr = nodeMap.get(delegation.parentDelegationId);
    while (curr) {
      if (await isUserAuthorizedInOrg(db, actorUserId, curr.delegatedByOrgId)) {
        isAuthorized = true;
        break;
      }
      curr = curr.parentDelegationId ? nodeMap.get(curr.parentDelegationId) : undefined;
    }
  }

  if (!isAuthorized) {
    return {
      ok: false,
      code: "NOT_AUTHORIZED",
      error: "You are not authorized to revoke this delegation",
    };
  }

  // 3. Subtree Discovery: Target node + all its descendant nodes
  let subtreeIds: string[];
  try {
    subtreeIds = await getSubtreeDelegationIds(db, delegationId);
  } catch {
    const allNodes = await loadTaskDelegations(db, taskId);
    subtreeIds = getSubtreeDelegationIdsFromNodes(allNodes, delegationId);
  }

  // 4. Atomic logical revocation of entire subtree
  const now = new Date();
  await db
    .update(taskDelegations)
    .set({
      status: "revoked",
      revokedAt: now,
      updatedAt: now,
    })
    .where(inArray(taskDelegations.id, subtreeIds));

  // 5. Audit log
  await logAuditEvent({
    orgId: delegation.delegatedByOrgId,
    actorUserId,
    action: "task_delegation.revoked",
    entityType: "task_delegation",
    entityId: delegationId,
    meta: {
      taskId,
      targetDelegationId: delegationId,
      revokedDelegationIds: subtreeIds,
      revokedCount: subtreeIds.length,
    },
  });

  return {
    ok: true,
    data: {
      revokedDelegationIds: subtreeIds,
      revokedCount: subtreeIds.length,
    },
  };
}

/**
 * Original task owner force-terminates the entire delegation chain on a task.
 * Sets all active/pending delegations for the task to revoked.
 */
export async function terminateTaskDelegations(
  db: DbExecutor,
  params: {
    taskId: string;
    actorUserId: string;
  }
): Promise<DelegationServiceResult<{ terminatedCount: number }>> {
  const { taskId, actorUserId } = params;

  const [task] = await db
    .select({ id: tasks.id, orgId: tasks.orgId })
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1);

  if (!task || !task.orgId) {
    return { ok: false, code: "TASK_NOT_FOUND", error: "Task not found" };
  }

  // Only authorized members of the task owner organization can terminate collaboration
  const isOwner = await isUserAuthorizedInOrg(db, actorUserId, task.orgId, ["owner", "admin"]);
  if (!isOwner) {
    return {
      ok: false,
      code: "NOT_AUTHORIZED",
      error: "Only owners or admins of the task owner organization can terminate all delegations",
    };
  }

  const activeNodes = await db
    .select({ id: taskDelegations.id })
    .from(taskDelegations)
    .where(
      and(
        eq(taskDelegations.taskId, taskId),
        inArray(taskDelegations.status, ["pending", "active"])
      )
    );

  if (activeNodes.length === 0) {
    return { ok: true, data: { terminatedCount: 0 } };
  }

  const now = new Date();
  await db
    .update(taskDelegations)
    .set({
      status: "revoked",
      revokedAt: now,
      updatedAt: now,
    })
    .where(
      and(
        eq(taskDelegations.taskId, taskId),
        inArray(taskDelegations.status, ["pending", "active"])
      )
    );

  await logAuditEvent({
    orgId: task.orgId,
    actorUserId,
    action: "task_delegation.terminated",
    entityType: "task_delegation",
    entityId: taskId,
    meta: { taskId, terminatedCount: activeNodes.length },
  });

  return { ok: true, data: { terminatedCount: activeNodes.length } };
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
