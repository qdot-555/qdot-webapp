import { and, eq, inArray, sql } from "drizzle-orm";
import { taskDelegations, tasks } from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";

/** "on_hold": prepared by the delegating org, not shown to the partner yet (collaborations). */
export type DelegationStatus = "on_hold" | "pending" | "active" | "declined" | "revoked";

export interface TaskDelegationNode {
  id: string;
  taskId: string;
  parentDelegationId: string | null;
  delegatedByOrgId: string;
  delegatedToOrgId: string;
  delegatedByUserId: string;
  status: DelegationStatus;
  notes?: string | null;
  createdAt: Date;
  updatedAt: Date;
  revokedAt?: Date | null;
  delegatedByOrgName?: string | null;
  delegatedToOrgName?: string | null;
  /** Collaborations (migration 0077); present when the full row was read. */
  waitingNote?: string | null;
  endedReason?: string | null;
  endedByOrgId?: string | null;
  endedAt?: Date | null;
  continuesFromId?: string | null;
}

export type DelegationValidationCode =
  | "SELF_DELEGATION"
  | "TARGET_IS_OWNER"
  | "PARENT_NOT_FOUND"
  | "PARENT_NOT_ACTIVE"
  | "CALLER_NOT_DELEGATED_TO"
  | "ROOT_DELEGATION_NOT_OWNER"
  | "CYCLE_DETECTED"
  | "DUPLICATE_ACTIVE_ORGANIZATION";

export interface DelegationValidationResult {
  valid: boolean;
  code?: DelegationValidationCode;
  error?: string;
}

// ============================================================================
// PURE IN-MEMORY GRAPH HELPERS (Composable, Zero-I/O, Arbitrary Depth)
// ============================================================================

/**
 * The one rule for whether a delegation edge currently grants its recipient access:
 * the edge is active with no revoked_at, and every ancestor exists on the same task,
 * is active with no revoked_at, and the chain ends at a root edge (no cycle).
 * `allNodes` must be the task's own delegations. SQL twin: liveDelegationEdgeCondition.
 */
export function isLiveDelegationNode(allNodes: TaskDelegationNode[], node: TaskDelegationNode): boolean {
  const isLive = (n: TaskDelegationNode) => n.status === "active" && !n.revokedAt;
  if (!isLive(node)) return false;

  const byId = new Map(allNodes.map((n) => [n.id, n]));
  const seen = new Set<string>([node.id]);
  let current = node;
  while (current.parentDelegationId) {
    const parent = byId.get(current.parentDelegationId);
    if (!parent || parent.taskId !== node.taskId || seen.has(parent.id) || !isLive(parent)) return false;
    seen.add(parent.id);
    current = parent;
  }
  return true;
}

/**
 * Returns ancestor delegations starting from the immediate parent up to the root delegation.
 */
export function getAncestorDelegationsFromNodes(
  allNodes: TaskDelegationNode[],
  parentDelegationId: string | null
): TaskDelegationNode[] {
  if (!parentDelegationId) return [];

  const nodeMap = new Map<string, TaskDelegationNode>();
  for (const node of allNodes) {
    nodeMap.set(node.id, node);
  }

  const ancestors: TaskDelegationNode[] = [];
  const visited = new Set<string>();
  let currentId: string | null = parentDelegationId;

  while (currentId) {
    if (visited.has(currentId)) {
      // Loop protection in corrupted in-memory graph
      break;
    }
    visited.add(currentId);

    const parent = nodeMap.get(currentId);
    if (!parent) break;

    ancestors.push(parent);
    currentId = parent.parentDelegationId;
  }

  return ancestors;
}

/**
 * Returns all upstream organization IDs (including root task owner org).
 */
export function getAncestorOrgIdsFromNodes(
  allNodes: TaskDelegationNode[],
  parentDelegationId: string | null,
  taskOwnerOrgId: string
): string[] {
  const ancestors = getAncestorDelegationsFromNodes(allNodes, parentDelegationId);
  const orgIds: string[] = [taskOwnerOrgId];

  // Upstream chain from root to parent
  for (let i = ancestors.length - 1; i >= 0; i--) {
    const node = ancestors[i];
    if (!orgIds.includes(node.delegatedByOrgId)) {
      orgIds.push(node.delegatedByOrgId);
    }
    if (!orgIds.includes(node.delegatedToOrgId)) {
      orgIds.push(node.delegatedToOrgId);
    }
  }

  return orgIds;
}

/**
 * Returns direct children of a delegation node.
 */
export function getDirectChildrenFromNodes(
  allNodes: TaskDelegationNode[],
  delegationId: string,
  filterStatus?: DelegationStatus[]
): TaskDelegationNode[] {
  return allNodes.filter((node) => {
    if (node.parentDelegationId !== delegationId) return false;
    if (filterStatus && filterStatus.length > 0) {
      return filterStatus.includes(node.status);
    }
    return true;
  });
}

/**
 * Discovers all descendant delegation IDs in an arbitrary-depth subtree (excluding root).
 */
export function getDescendantDelegationIdsFromNodes(
  allNodes: TaskDelegationNode[],
  rootDelegationId: string,
  filterStatus?: DelegationStatus[]
): string[] {
  const childrenMap = new Map<string, TaskDelegationNode[]>();
  for (const node of allNodes) {
    if (node.parentDelegationId) {
      const list = childrenMap.get(node.parentDelegationId) ?? [];
      list.push(node);
      childrenMap.set(node.parentDelegationId, list);
    }
  }

  const descendants: string[] = [];
  const queue: string[] = [rootDelegationId];
  const visited = new Set<string>([rootDelegationId]);

  while (queue.length > 0) {
    const currentId = queue.shift()!;
    const children = childrenMap.get(currentId) ?? [];
    for (const child of children) {
      if (!visited.has(child.id)) {
        visited.add(child.id);
        if (!filterStatus || filterStatus.includes(child.status)) {
          descendants.push(child.id);
        }
        queue.push(child.id);
      }
    }
  }

  return descendants;
}

/**
 * Discovers the target delegation ID and all its descendant delegation IDs in an arbitrary-depth subtree.
 */
export function getSubtreeDelegationIdsFromNodes(
  allNodes: TaskDelegationNode[],
  rootDelegationId: string,
  filterStatus?: DelegationStatus[]
): string[] {
  const descendants = getDescendantDelegationIdsFromNodes(allNodes, rootDelegationId, filterStatus);
  return [rootDelegationId, ...descendants];
}

/**
 * Pure validation for adding a delegation edge against an in-memory set of delegations.
 */
export function validateDelegationEdgeFromNodes(params: {
  allNodes: TaskDelegationNode[];
  taskOwnerOrgId: string;
  parentDelegationId: string | null;
  delegatingOrgId: string;
  targetOrgId: string;
}): DelegationValidationResult {
  const { allNodes, taskOwnerOrgId, parentDelegationId, delegatingOrgId, targetOrgId } = params;

  // 1. Self-delegation check
  if (delegatingOrgId === targetOrgId) {
    return {
      valid: false,
      code: "SELF_DELEGATION",
      error: "An organization cannot delegate a task to itself.",
    };
  }

  // 2. Target cannot be original task owner organization
  if (targetOrgId === taskOwnerOrgId) {
    return {
      valid: false,
      code: "TARGET_IS_OWNER",
      error: "Cannot delegate a task back to the original task owner organization.",
    };
  }

  // 3. Parent delegation validation
  if (parentDelegationId) {
    const parentNode = allNodes.find((n) => n.id === parentDelegationId);
    if (!parentNode) {
      return {
        valid: false,
        code: "PARENT_NOT_FOUND",
        error: "Parent delegation does not exist.",
      };
    }

    if (parentNode.status !== "active") {
      return {
        valid: false,
        code: "PARENT_NOT_ACTIVE",
        error: `Parent delegation is ${parentNode.status}. Only active delegations can be delegated downstream.`,
      };
    }

    if (parentNode.delegatedToOrgId !== delegatingOrgId) {
      return {
        valid: false,
        code: "CALLER_NOT_DELEGATED_TO",
        error: "Delegating organization does not match the recipient of the parent delegation.",
      };
    }

    // 4. Cycle prevention: targetOrgId must not be in ancestor chain
    const ancestors = getAncestorDelegationsFromNodes(allNodes, parentDelegationId);
    for (const anc of ancestors) {
      if (anc.delegatedByOrgId === targetOrgId || anc.delegatedToOrgId === targetOrgId) {
        return {
          valid: false,
          code: "CYCLE_DETECTED",
          error: "Target organization is already an ancestor in this task's delegation path.",
        };
      }
    }
  } else {
    // Root delegation directly from owner: delegatingOrgId must be taskOwnerOrgId
    if (delegatingOrgId !== taskOwnerOrgId) {
      return {
        valid: false,
        code: "ROOT_DELEGATION_NOT_OWNER",
        error: "Root delegations without a parent delegation must be created by the task owner organization.",
      };
    }
  }

  // 5. Active organization uniqueness: Target org must not appear in any active or pending node for this task
  const duplicateActive = allNodes.some(
    (n) => n.delegatedToOrgId === targetOrgId && (n.status === "pending" || n.status === "active")
  );

  if (duplicateActive) {
    return {
      valid: false,
      code: "DUPLICATE_ACTIVE_ORGANIZATION",
      error: "Target organization is already an active or pending participant on this task.",
    };
  }

  return { valid: true };
}

// ============================================================================
// DATABASE-BACKED HELPERS (PostgreSQL Recursive CTEs / Drizzle)
// ============================================================================

/**
 * Loads all delegation nodes for a task from the database.
 */
export async function loadTaskDelegations(
  db: DbExecutor,
  taskId: string
): Promise<TaskDelegationNode[]> {
  const rows = await db
    .select({
      id: taskDelegations.id,
      taskId: taskDelegations.taskId,
      parentDelegationId: taskDelegations.parentDelegationId,
      delegatedByOrgId: taskDelegations.delegatedByOrgId,
      delegatedToOrgId: taskDelegations.delegatedToOrgId,
      delegatedByUserId: taskDelegations.delegatedByUserId,
      status: taskDelegations.status,
      notes: taskDelegations.notes,
      waitingNote: taskDelegations.waitingNote,
      createdAt: taskDelegations.createdAt,
      updatedAt: taskDelegations.updatedAt,
      revokedAt: taskDelegations.revokedAt,
    })
    .from(taskDelegations)
    .where(eq(taskDelegations.taskId, taskId));

  return rows as TaskDelegationNode[];
}

/**
 * Discovers the subtree delegation IDs (root + all descendants) in PostgreSQL.
 * Uses a single recursive query to avoid N+1 queries.
 */
export async function getSubtreeDelegationIds(
  db: DbExecutor,
  rootDelegationId: string
): Promise<string[]> {
  const result = await db
    .select({
      id: sql<string>`s.id`,
    })
    .from(
      sql`(
        WITH RECURSIVE Subtree AS (
          SELECT id FROM ${taskDelegations} WHERE id = ${rootDelegationId}::uuid
          UNION ALL
          SELECT td.id FROM ${taskDelegations} td
          INNER JOIN Subtree s ON td.parent_delegation_id = s.id
        )
        SELECT id FROM Subtree
      ) as s`
    );

  return result.map((r) => r.id);
}

/**
 * Returns all ancestor delegation IDs starting from parent up to root in PostgreSQL.
 */
export async function getAncestorDelegationIds(
  db: DbExecutor,
  parentDelegationId: string
): Promise<string[]> {
  const result = await db
    .select({
      id: sql<string>`a.id`,
    })
    .from(
      sql`(
        WITH RECURSIVE Ancestors AS (
          SELECT id, parent_delegation_id FROM ${taskDelegations} WHERE id = ${parentDelegationId}::uuid
          UNION ALL
          SELECT td.id, td.parent_delegation_id FROM ${taskDelegations} td
          INNER JOIN Ancestors a ON td.id = a.parent_delegation_id
        )
        SELECT id FROM Ancestors
      ) as a`
    );

  return result.map((r) => r.id);
}

/**
 * Checks if an organization is currently active or pending anywhere in a task's tree or is owner.
 */
export async function isOrganizationInTaskTree(
  db: DbExecutor,
  taskId: string,
  orgId: string,
  taskOwnerOrgId: string
): Promise<boolean> {
  if (orgId === taskOwnerOrgId) return true;

  const [row] = await db
    .select({ id: taskDelegations.id })
    .from(taskDelegations)
    .where(
      and(
        eq(taskDelegations.taskId, taskId),
        eq(taskDelegations.delegatedToOrgId, orgId),
        inArray(taskDelegations.status, ["pending", "active"])
      )
    )
    .limit(1);

  return Boolean(row);
}

/**
 * Validates that adding a delegation edge is safe and does not create cycles,
 * duplicate active organizations, or invalid parent relationships.
 */
export async function assertNoCycleOrDuplicate(
  db: DbExecutor,
  params: {
    taskId: string;
    taskOwnerOrgId: string;
    parentDelegationId: string | null;
    delegatingOrgId: string;
    targetOrgId: string;
  }
): Promise<DelegationValidationResult> {
  const { taskId, taskOwnerOrgId, parentDelegationId, delegatingOrgId, targetOrgId } = params;

  const allNodes = await loadTaskDelegations(db, taskId);

  return validateDelegationEdgeFromNodes({
    allNodes,
    taskOwnerOrgId,
    parentDelegationId,
    delegatingOrgId,
    targetOrgId,
  });
}
