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
  isLiveDelegationNode,
  type TaskDelegationNode,
  type DelegationStatus,
} from "@/lib/tasks/delegation-tree";
import { getTaskRelationshipContext, type TaskRelationshipContext } from "@/lib/tasks/task-access";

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
 * Whether `viewerOrgId` may see the name of `partnerOrgId` while a request between them is
 * unanswered: partners already, or `viewerOrgId` invited it by name/code (found in the directory,
 * so it already knows who it is). An invitation by email keeps the organization hidden until it
 * accepts — an email never reveals which organization it belongs to.
 */
export async function isPartnerNameKnown(db: DbExecutor, viewerOrgId: string, partnerOrgId: string): Promise<boolean> {
  if (await isOrgInCollaboratorCircle(db, viewerOrgId, partnerOrgId)) return true;
  const [byOrganization] = await db
    .select({ id: orgDelegationLinks.id })
    .from(orgDelegationLinks)
    .where(
      and(
        eq(orgDelegationLinks.sourceOrgId, viewerOrgId),
        eq(orgDelegationLinks.targetOrgId, partnerOrgId),
        eq(orgDelegationLinks.status, "pending"),
        isNull(orgDelegationLinks.invitedEmail)
      )
    )
    .limit(1);
  return Boolean(byOrganization);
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

/** The pending partnership request one organization sent another (null when none). */
export async function pendingLinkRequest(db: DbExecutor, sourceOrgId: string, targetOrgId: string) {
  const [link] = await db
    .select({ id: orgDelegationLinks.id })
    .from(orgDelegationLinks)
    .where(
      and(
        eq(orgDelegationLinks.sourceOrgId, sourceOrgId),
        eq(orgDelegationLinks.targetOrgId, targetOrgId),
        eq(orgDelegationLinks.status, "pending")
      )
    )
    .limit(1);
  return link ?? null;
}

/**
 * Withdraws the pending partnership request an unanswered task invitation came with, once no
 * other task is still waiting on it (declined or cancelled: one invitation, one answer).
 * Caller holds the pair lock.
 */
async function withdrawRequestIfUnused(db: DbExecutor, byOrgId: string, toOrgId: string): Promise<void> {
  const request = await pendingLinkRequest(db, byOrgId, toOrgId);
  if (!request) return;
  const [otherPending] = await db
    .select({ id: taskDelegations.id })
    .from(taskDelegations)
    .where(
      and(
        eq(taskDelegations.delegatedByOrgId, byOrgId),
        eq(taskDelegations.delegatedToOrgId, toOrgId),
        eq(taskDelegations.status, "pending")
      )
    )
    .limit(1);
  if (otherPending) return;
  await db
    .update(orgDelegationLinks)
    .set({ status: "revoked" })
    .where(and(eq(orgDelegationLinks.id, request.id), eq(orgDelegationLinks.status, "pending")));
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

/**
 * Serializes partner-link revocation against delegation creation between one pair of
 * organizations (either direction). Lock order everywhere: org pair, then task delegations.
 */
export async function lockOrgPair(tx: LifecycleDb, orgA: string, orgB: string): Promise<void> {
  const [x, y] = [orgA, orgB].sort();
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`org-pair:${x}:${y}`}::text, 0))`);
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
      // The delegating org comes from immutable fields (the task's org, or the parent edge's
      // recipient), so it can be read before the locks: take the org-pair lock first, then the
      // task lock, and the collaborator-circle check below cannot race a link revocation.
      const [pre] = parentDelegationId
        ? await tx
            .select({ orgId: taskDelegations.delegatedToOrgId })
            .from(taskDelegations)
            .where(and(eq(taskDelegations.id, parentDelegationId), eq(taskDelegations.taskId, taskId)))
            .limit(1)
        : await tx.select({ orgId: tasks.orgId }).from(tasks).where(eq(tasks.id, taskId)).limit(1);
      if (pre?.orgId) await lockOrgPair(tx, pre.orgId, targetOrgId);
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

      // 4. Validate Collaborator Circle. A partnership request the delegating org itself sent and
      //    that is still pending also qualifies: the task travels with it as one invitation, and
      //    the delegation (pending, granting nothing) becomes active when the recipient accepts.
      if (
        !options.skipCircleCheck &&
        !(await isOrgInCollaboratorCircle(tx, delegatingOrgId, targetOrgId)) &&
        !(await pendingLinkRequest(tx, delegatingOrgId, targetOrgId))
      ) {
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

  // The partnership request this answer also answered, if any (its invited member is told).
  let answeredRequest: { id: string; accepted: boolean } | null = null;
  const outcome = await db.transaction(async (tx): Promise<DelegationServiceResult<TaskDelegationNode>> => {
    // The edge's organizations never change: take the pair lock first (order: pair, then task),
    // since answering may also answer the partnership request it came with.
    const [pre] = await tx
      .select({ by: taskDelegations.delegatedByOrgId, to: taskDelegations.delegatedToOrgId })
      .from(taskDelegations)
      .where(and(eq(taskDelegations.id, delegationId), eq(taskDelegations.taskId, taskId)))
      .limit(1);
    if (pre) await lockOrgPair(tx, pre.by, pre.to);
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

    // One invitation, one answer: the partnership request this task came with.
    if (response === "active") {
      const request = await pendingLinkRequest(tx, delegation.delegatedByOrgId, delegation.delegatedToOrgId);
      if (request) {
        await tx
          .update(orgDelegationLinks)
          .set({ status: "approved", approvedByUserId: actorUserId, approvedAt: new Date() })
          .where(and(eq(orgDelegationLinks.id, request.id), eq(orgDelegationLinks.status, "pending")));
        answeredRequest = { id: request.id, accepted: true };
      }
    } else {
      const request = await pendingLinkRequest(tx, delegation.delegatedByOrgId, delegation.delegatedToOrgId);
      await withdrawRequestIfUnused(tx, delegation.delegatedByOrgId, delegation.delegatedToOrgId);
      if (request && !(await pendingLinkRequest(tx, delegation.delegatedByOrgId, delegation.delegatedToOrgId))) {
        answeredRequest = { id: request.id, accepted: false };
      }
    }
    return { ok: true, data: updated as TaskDelegationNode };
  });

  // Assigned inside the transaction callback, which TypeScript does not follow.
  const answered = answeredRequest as { id: string; accepted: boolean } | null;
  if (outcome.ok && answered) {
    const { notifyInvitedMemberOfAnswer } = await import("@/lib/invitations/link-answer-notify");
    await notifyInvitedMemberOfAnswer(db, { linkId: answered.id, accepted: answered.accepted, actorUserId });
  }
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
  },
  /** Collaborations: either side may stop, so the recipient organization is authorized too. */
  options: { allowRecipient?: boolean } = {}
): Promise<DelegationServiceResult<{ revokedDelegationIds: string[]; revokedCount: number }>> {
  const { taskId, delegationId, actorUserId } = params;

  const outcome = await db.transaction(async (tx) => {
    // Pair lock first (order: pair, then task): cancelling an unanswered invitation may also
    // withdraw the partnership request it came with.
    const [pre] = await tx
      .select({ by: taskDelegations.delegatedByOrgId, to: taskDelegations.delegatedToOrgId })
      .from(taskDelegations)
      .where(and(eq(taskDelegations.id, delegationId), eq(taskDelegations.taskId, taskId)))
      .limit(1);
    if (pre) await lockOrgPair(tx, pre.by, pre.to);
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
      ...(options.allowRecipient ? [delegation.delegatedToOrgId] : []),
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
    if (delegation.status === "pending") {
      await withdrawRequestIfUnused(tx, delegation.delegatedByOrgId, delegation.delegatedToOrgId);
    }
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
 * Approves a partnership request (the target organization's owner/admin) and, in the same
 * transaction, accepts the pending task delegations the requesting organization sent with it
 * (one invitation, one acceptance) — each only while every delegation above it is still active.
 * Locks: org pair, then each task's delegation lock in task-id order.
 */
export async function approvePartnerLink(
  db: LifecycleDb,
  params: { linkId: string; actorUserId: string }
): Promise<
  | { ok: true; link: typeof orgDelegationLinks.$inferSelect; acceptedDelegationIds: string[] }
  | { ok: false; code: "LINK_NOT_FOUND" | "NOT_AUTHORIZED" }
> {
  const outcome = await db.transaction(async (tx) => {
    const [link] = await tx.select().from(orgDelegationLinks).where(eq(orgDelegationLinks.id, params.linkId)).limit(1);
    if (!link) return { ok: false as const, code: "LINK_NOT_FOUND" as const };
    await lockOrgPair(tx, link.sourceOrgId, link.targetOrgId);
    if (!(await isUserAuthorizedInOrg(tx, params.actorUserId, link.targetOrgId, DELEGATION_MANAGER_ROLES))) {
      return { ok: false as const, code: "NOT_AUTHORIZED" as const };
    }
    const [updated] = await tx
      .update(orgDelegationLinks)
      .set({ status: "approved", approvedByUserId: params.actorUserId, approvedAt: new Date() })
      .where(eq(orgDelegationLinks.id, params.linkId))
      .returning();

    const pending = await tx
      .select({ id: taskDelegations.id, taskId: taskDelegations.taskId })
      .from(taskDelegations)
      .where(
        and(
          eq(taskDelegations.delegatedByOrgId, link.sourceOrgId),
          eq(taskDelegations.delegatedToOrgId, link.targetOrgId),
          eq(taskDelegations.status, "pending")
        )
      );
    const acceptedDelegationIds: string[] = [];
    for (const taskId of [...new Set(pending.map((p) => p.taskId))].sort()) {
      await lockTaskDelegations(tx, taskId);
      const allNodes = await loadTaskDelegations(tx, taskId);
      for (const node of allNodes) {
        if (node.status !== "pending" || node.revokedAt) continue;
        if (node.delegatedByOrgId !== link.sourceOrgId || node.delegatedToOrgId !== link.targetOrgId) continue;
        if (hasInactiveAncestor(allNodes, node.parentDelegationId)) continue;
        const [accepted] = await tx
          .update(taskDelegations)
          .set({ status: "active", updatedAt: new Date() })
          .where(and(eq(taskDelegations.id, node.id), eq(taskDelegations.status, "pending")))
          .returning({ id: taskDelegations.id });
        if (accepted) acceptedDelegationIds.push(accepted.id);
      }
    }
    return { ok: true as const, link: updated, acceptedDelegationIds };
  });
  if (outcome.ok) {
    for (const id of outcome.acceptedDelegationIds) {
      await logAuditEvent({
        orgId: outcome.link.targetOrgId,
        actorUserId: params.actorUserId,
        action: "task_delegation.accepted",
        entityType: "task_delegation",
        entityId: id,
        meta: { viaPartnershipApproval: params.linkId },
      });
    }
  }
  return outcome;
}

/**
 * Revokes a partner link and, in the same transaction, every pending or active delegation
 * between the two organizations (either direction — a link authorizes both) with the subtrees
 * under them. Unrelated branches and paths that reach either org through a third org are kept.
 * If another approved link still connects the pair, those delegations remain authorized and stay.
 * Task records, delegation rows (now revoked) and history are kept; memberships are untouched.
 * Locks: org pair, then each task's delegation lock in task-id order.
 */
export async function revokePartnerLink(
  db: LifecycleDb,
  params: { linkId: string; actorUserId: string }
): Promise<
  | { ok: true; link: typeof orgDelegationLinks.$inferSelect; revokedDelegationIds: string[]; taskIds: string[] }
  | { ok: false; code: "LINK_NOT_FOUND" }
> {
  const outcome = await db.transaction(async (tx) => {
    const [link] = await tx.select().from(orgDelegationLinks).where(eq(orgDelegationLinks.id, params.linkId)).limit(1);
    if (!link) return { ok: false as const, code: "LINK_NOT_FOUND" as const };
    const [a, b] = [link.sourceOrgId, link.targetOrgId];
    await lockOrgPair(tx, a, b);

    const [updated] = await tx
      .update(orgDelegationLinks)
      .set({ status: "revoked" })
      .where(eq(orgDelegationLinks.id, params.linkId))
      .returning();

    const [stillLinked] = await tx
      .select({ id: orgDelegationLinks.id })
      .from(orgDelegationLinks)
      .where(
        and(
          or(
            and(eq(orgDelegationLinks.sourceOrgId, a), eq(orgDelegationLinks.targetOrgId, b)),
            and(eq(orgDelegationLinks.sourceOrgId, b), eq(orgDelegationLinks.targetOrgId, a))
          ),
          eq(orgDelegationLinks.status, "approved")
        )
      )
      .limit(1);
    if (stillLinked) return { ok: true as const, link: updated, revokedDelegationIds: [], taskIds: [] };

    // No new edge between the pair can appear now (creation takes the pair lock first).
    const pairEdge = or(
      and(eq(taskDelegations.delegatedByOrgId, a), eq(taskDelegations.delegatedToOrgId, b)),
      and(eq(taskDelegations.delegatedByOrgId, b), eq(taskDelegations.delegatedToOrgId, a))
    );
    const taskRows = await tx
      .select({ taskId: taskDelegations.taskId })
      .from(taskDelegations)
      .where(and(pairEdge, inArray(taskDelegations.status, ["pending", "active"])))
      .groupBy(taskDelegations.taskId);
    const taskIds = taskRows.map((r) => r.taskId).sort();

    const revokedDelegationIds: string[] = [];
    for (const taskId of taskIds) {
      await lockTaskDelegations(tx, taskId);
      const [task] = await tx.select({ orgId: tasks.orgId }).from(tasks).where(eq(tasks.id, taskId)).limit(1);
      const allNodes = await loadTaskDelegations(tx, taskId);
      const roots = allNodes.filter(
        (n) =>
          (n.status === "pending" || n.status === "active") &&
          ((n.delegatedByOrgId === a && n.delegatedToOrgId === b) || (n.delegatedByOrgId === b && n.delegatedToOrgId === a))
      );
      const subtree = [...new Set(roots.flatMap((r) => getSubtreeDelegationIdsFromNodes(allNodes, r.id)))];
      if (subtree.length === 0) continue;
      const now = new Date();
      const revoked = await tx
        .update(taskDelegations)
        .set({ status: "revoked", revokedAt: now, updatedAt: now })
        .where(and(inArray(taskDelegations.id, subtree), inArray(taskDelegations.status, ["pending", "active"])))
        .returning({ id: taskDelegations.id });
      revokedDelegationIds.push(...revoked.map((r) => r.id));
      if (task?.orgId) {
        await endAssignmentsUnderRevokedEdges(tx, {
          taskId,
          taskOwnerOrgId: task.orgId,
          revokedIds: revoked.length > 0 ? subtree : [],
          allNodes,
          actorUserId: params.actorUserId,
        });
      }
    }
    return { ok: true as const, link: updated, revokedDelegationIds, taskIds };
  });
  return outcome;
}

/**
 * The task's collaboration neighbours from the caller's own position in the delegation tree
 * (immediate neighbours only — Decision C):
 * - the owner org sees its root edges;
 * - a delegate sees its own incoming edge and that edge's direct children.
 * Only live active edges and pending children are relationships; revoked, declined and stale
 * edges (an "active" edge under a revoked ancestor) are not listed. Other branches and deeper
 * hops are never included. A legacy collaborator membership in the owner org gets no list.
 */
export async function listPrivacyScopedDelegations(
  db: DbExecutor,
  params: {
    taskId: string;
    actorUserId: string;
    /** The caller's relationship to the task, as the route resolved it (active org). */
    context?: TaskRelationshipContext | null;
  }
): Promise<DelegationServiceResult<TaskDelegationNode[]>> {
  const { taskId, actorUserId } = params;
  const context = params.context ?? (await getTaskRelationshipContext(db, taskId, actorUserId));

  if (!context?.canViewTask) {
    return { ok: false, code: "NOT_AUTHORIZED", error: "You do not have access to delegations on this task" };
  }

  const allNodes = await loadTaskDelegations(db, taskId);
  const isRelationship = (n: TaskDelegationNode) =>
    (n.status === "active" && isLiveDelegationNode(allNodes, n)) ||
    (n.status === "pending" && !hasInactiveAncestor(allNodes, n.parentDelegationId) && !n.revokedAt);

  let visible: TaskDelegationNode[] = [];
  if (context.relationship === "OWNER") {
    visible = context.callerOrgRole === "collaborator" ? [] : allNodes.filter((n) => n.parentDelegationId === null && isRelationship(n));
  } else if (context.relationship === "DIRECT_DELEGATE" || context.relationship === "DOWNSTREAM_DELEGATE") {
    const incoming = allNodes.find((n) => n.id === context.delegationId);
    // A stopped collaboration kept as the caller's record still shows who shared it.
    const keptAsRecord = Boolean(context.endedCollaborationRecord && incoming);
    visible = [
      ...(incoming && (isRelationship(incoming) || keptAsRecord) ? [incoming] : []),
      ...allNodes.filter((n) => n.parentDelegationId === context.delegationId && isRelationship(n)),
    ];
  }

  if (visible.length > 0) {
    try {
      const orgIds = [...new Set(visible.flatMap((n) => [n.delegatedByOrgId, n.delegatedToOrgId]))];
      const orgRows = await db
        .select({ id: organizations.id, name: organizations.name })
        .from(organizations)
        .where(inArray(organizations.id, orgIds));
      const orgNameMap = new Map(orgRows.map((r) => [r.id, r.name]));
      for (const n of visible) {
        n.delegatedByOrgName = orgNameMap.get(n.delegatedByOrgId) || null;
        n.delegatedToOrgName = orgNameMap.get(n.delegatedToOrgId) || null;
      }
    } catch {
      // Graceful fallback if org name query fails
    }

    // An invitation not yet accepted, to an organization that is not a partner yet (invited by
    // email): who that organization is stays hidden from everyone but itself until it accepts.
    for (const n of visible) {
      if (n.status !== "pending" || n.delegatedToOrgId === context.callerOrgId) continue;
      if (await isPartnerNameKnown(db, n.delegatedByOrgId, n.delegatedToOrgId)) continue;
      n.delegatedToOrgId = "";
      n.delegatedToOrgName = null;
    }
  }

  return { ok: true, data: visible };
}
