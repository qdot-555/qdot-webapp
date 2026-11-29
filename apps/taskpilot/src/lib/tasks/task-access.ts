import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { db as defaultDb } from "@/data/store";
import {
  tasks,
  memberships,
  taskAssignees,
} from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";
import { canViewAllTasks, type OrgMembershipRole } from "@/lib/auth/roles";
import { wasAcceptedCollaboration } from "@/lib/tasks/collaboration-record";
import {
  loadTaskDelegations,
  getAncestorDelegationsFromNodes,
  isLiveDelegationNode,
  type TaskDelegationNode,
} from "@/lib/tasks/delegation-tree";

// ============================================================================
// RELATIONSHIP TYPES
// ============================================================================

export type TaskAccessRelationship =
  | "OWNER"
  | "DIRECT_DELEGATE"
  | "DOWNSTREAM_DELEGATE"
  | "PENDING_DELEGATE"
  | "DECLINED_DELEGATE"
  | "REVOKED_DELEGATE"
  /** Member of the task's own organization whose role only reaches assigned tasks, and who is not assigned. */
  | "OWNER_ORG_UNASSIGNED"
  /** Member/viewer of the partner organization a task is shared with, not assigned to it. */
  | "DELEGATE_UNASSIGNED"
  | "UNRELATED_ORGANIZATION";

export interface TaskRelationshipContext {
  taskId: string;
  taskOwnerOrgId: string;
  relationship: TaskAccessRelationship;
  callerUserId: string;
  callerOrgId: string | null;
  /** The caller's role in the organization they act for here (absent when not resolved). */
  callerOrgRole?: OrgMembershipRole | null;
  delegationId: string | null;
  parentDelegationId: string | null;
  canViewTask: boolean;
  canModifyTask: boolean;
  canViewCustomer: boolean;
  canViewInternalAssignees: boolean;
  canComment: boolean;
  canAccessAttachments: boolean;
  delegationPath: string[]; // List of orgIds from owner to caller
  /** The task is a collaboration task (migration 0077): its partner gets the wider field set. */
  isCollaborationTask?: boolean;
  /**
   * A collaboration the caller's organization accepted and that has since been stopped: the
   * pair's record, read-only for the partner (no edits, messages, moves or time).
   */
  endedCollaborationRecord?: boolean;
}

export type TaskAssigneeLite = {
  id?: string;
  userId: string;
  displayName?: string | null;
  avatarUrl?: string | null;
  delegationId?: string | null;
  sourceOrgId?: string | null;
  isUpstreamLocked?: boolean;
};

export type TaskCustomerLite = {
  id: string;
  customerName: string;
  companyName?: string | null;
  email?: string | null;
  phoneNumber?: string | null;
  gstin?: string | null;
};

// ============================================================================
// CENTRAL TASK RELATIONSHIP RESOLUTION
// ============================================================================

type OwnerOrgAccess = { role: OrgMembershipRole; readOnly: boolean; hideCustomers: boolean };

/**
 * Rights inside the task's own organization — the same rule the board list
 * applies (restrictTasksWhere): owners and admins reach every task; members,
 * viewers and collaborators only tasks they are assigned to. Viewers are
 * read-only, and collaborators are never shown the task's customers (the board
 * shows them the delegator instead). Returns null when the role gives no access.
 */
async function resolveOwnerOrgAccess(
  db: DbExecutor,
  taskId: string,
  userId: string,
  role: OrgMembershipRole
): Promise<OwnerOrgAccess | null> {
  if (canViewAllTasks(role)) return { role, readOnly: false, hideCustomers: false };

  const [assigned] = await db
    .select({ userId: taskAssignees.userId })
    .from(taskAssignees)
    .where(and(eq(taskAssignees.taskId, taskId), eq(taskAssignees.userId, userId)))
    .limit(1);
  if (!assigned) return null;

  return { role, readOnly: role === "viewer", hideCustomers: role === "collaborator" };
}

function ownerContext(
  taskId: string,
  taskOwnerOrgId: string,
  userId: string,
  access: OwnerOrgAccess
): TaskRelationshipContext {
  return {
    taskId,
    taskOwnerOrgId,
    relationship: "OWNER",
    callerUserId: userId,
    callerOrgId: taskOwnerOrgId,
    callerOrgRole: access.role,
    delegationId: null,
    parentDelegationId: null,
    canViewTask: true,
    canModifyTask: !access.readOnly,
    canViewCustomer: !access.hideCustomers,
    canViewInternalAssignees: true,
    canComment: true,
    canAccessAttachments: true,
    delegationPath: [taskOwnerOrgId],
  };
}

/**
 * Resolves the authenticated user's organization-to-task relationship context.
 * Derives all rights from database records and tree lineage; never trusts client-supplied org IDs.
 */
export async function getTaskRelationshipContext(
  db: DbExecutor,
  taskId: string,
  userId: string,
  preferredOrgId?: string | null
): Promise<TaskRelationshipContext | null> {
  const task = { isCollaborationTask: false };
  const context = await resolveTaskRelationshipContext(db, taskId, userId, preferredOrgId, task);
  return context ? { ...context, isCollaborationTask: task.isCollaborationTask } : null;
}

async function resolveTaskRelationshipContext(
  db: DbExecutor,
  taskId: string,
  userId: string,
  preferredOrgId: string | null | undefined,
  out: { isCollaborationTask: boolean }
): Promise<TaskRelationshipContext | null> {
  // 1. Fetch task
  const [task] = await db
    .select({
      id: tasks.id,
      orgId: tasks.orgId,
      workspaceId: tasks.workspaceId,
      boardId: tasks.boardId,
      parentTaskId: tasks.parentTaskId,
    })
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1);

  if (!task || !task.orgId) {
    return null;
  }
  out.isCollaborationTask = Boolean(task.parentTaskId);

  const taskOwnerOrgId = task.orgId;

  // 2. Discover user's active organization memberships
  const userMemberships = await db
    .select({
      orgId: memberships.orgId,
      role: memberships.role,
    })
    .from(memberships)
    .where(
      and(
        eq(memberships.userId, userId),
        eq(memberships.status, "active")
      )
    );

  const userOrgIds = new Set(userMemberships.map((m) => m.orgId));
  const ownerMembership = userMemberships.find((m) => m.orgId === taskOwnerOrgId);
  const isOwnerOrgMember = Boolean(ownerMembership);
  const ownerAccess = ownerMembership
    ? await resolveOwnerOrgAccess(db, taskId, userId, ownerMembership.role as OrgMembershipRole)
    : null;

  // If preferredOrgId is explicitly provided and caller is active member of it:
  const effectivePreferredOrgId =
    preferredOrgId && userOrgIds.has(preferredOrgId) ? preferredOrgId : null;

  // 3. Root Task Owner Organization
  // If user explicitly requests preferredOrgId === taskOwnerOrgId, OR if no other preferredOrgId is given and user is owner org member.
  // Membership alone is not enough: the role must reach this task (see resolveOwnerOrgAccess). A member who
  // is not assigned falls through, so a delegate membership elsewhere can still apply.
  if (
    ownerAccess &&
    ((effectivePreferredOrgId && effectivePreferredOrgId === taskOwnerOrgId) ||
      (!effectivePreferredOrgId && isOwnerOrgMember))
  ) {
    return ownerContext(taskId, taskOwnerOrgId, userId, ownerAccess);
  }

  // 4. Check delegation tree for this task
  const allNodes = await loadTaskDelegations(db, taskId);

  // Filter nodes matching any organization the user actively belongs to
  // An on-hold collaboration is not shown to its partner yet: it is no relationship at all.
  let matchingNodes = allNodes.filter((node) => userOrgIds.has(node.delegatedToOrgId) && node.status !== "on_hold");

  if (effectivePreferredOrgId) {
    const preferredMatches = matchingNodes.filter(
      (node) => node.delegatedToOrgId === effectivePreferredOrgId
    );
    if (preferredMatches.length > 0) {
      matchingNodes = preferredMatches;
    }
  }

  if (matchingNodes.length === 0) {
    // If user's owner-org role reaches this task and no specific workspace was preferred, fall back to OWNER
    if (ownerAccess && !effectivePreferredOrgId) {
      return ownerContext(taskId, taskOwnerOrgId, userId, ownerAccess);
    }

    // Owner-org member, acting as the owner org, whose role does not reach this task (not assigned): no rights.
    if (
      isOwnerOrgMember &&
      !ownerAccess &&
      (!effectivePreferredOrgId || effectivePreferredOrgId === taskOwnerOrgId)
    ) {
      return {
        taskId,
        taskOwnerOrgId,
        relationship: "OWNER_ORG_UNASSIGNED",
        callerUserId: userId,
        callerOrgId: taskOwnerOrgId,
        delegationId: null,
        parentDelegationId: null,
        canViewTask: false,
        canModifyTask: false,
        canViewCustomer: false,
        canViewInternalAssignees: false,
        canComment: false,
        canAccessAttachments: false,
        delegationPath: [],
      };
    }

    // Phase 5G: Legacy task_collaborators fallback disconnected.
    // Collaboration authorization is strictly derived from canonical task_delegations.
    return {
      taskId,
      taskOwnerOrgId,
      relationship: "UNRELATED_ORGANIZATION",
      callerUserId: userId,
      callerOrgId: effectivePreferredOrgId || null,
      delegationId: null,
      parentDelegationId: null,
      canViewTask: false,
      canModifyTask: false,
      canViewCustomer: false,
      canViewInternalAssignees: false,
      canComment: false,
      canAccessAttachments: false,
      delegationPath: [],
    };
  }

  // Deterministically sort matching nodes:
  // 1. active status first
  // 2. root-most / shortest tree depth (parentDelegationId === null first)
  // 3. oldest createdAt first
  matchingNodes.sort((a, b) => {
    if (a.status === "active" && b.status !== "active") return -1;
    if (b.status === "active" && a.status !== "active") return 1;
    if (a.parentDelegationId === null && b.parentDelegationId !== null) return -1;
    if (b.parentDelegationId === null && a.parentDelegationId !== null) return 1;
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });

  const node = matchingNodes[0];

  // 5. Handle non-active statuses
  if (node.status === "declined") {
    return {
      taskId,
      taskOwnerOrgId,
      relationship: "DECLINED_DELEGATE",
      callerUserId: userId,
      callerOrgId: node.delegatedToOrgId,
      delegationId: node.id,
      parentDelegationId: node.parentDelegationId,
      canViewTask: false,
      canModifyTask: false,
      canViewCustomer: false,
      canViewInternalAssignees: false,
      canComment: false,
      canAccessAttachments: false,
      delegationPath: [],
    };
  }

  if (node.status === "pending") {
    return {
      taskId,
      taskOwnerOrgId,
      relationship: "PENDING_DELEGATE",
      callerUserId: userId,
      callerOrgId: node.delegatedToOrgId,
      delegationId: node.id,
      parentDelegationId: node.parentDelegationId,
      canViewTask: false, // Pending delegate cannot view normal task details until accepted
      canModifyTask: false,
      canViewCustomer: false,
      canViewInternalAssignees: false,
      canComment: false,
      canAccessAttachments: false,
      delegationPath: [],
    };
  }

  // In the partner organization, as in its own boards: owners and admins reach every shared task,
  // members and viewers only the ones they are assigned to.
  const nodeRole =
    (userMemberships.find((m) => m.orgId === node.delegatedToOrgId)?.role as OrgMembershipRole | undefined) ?? null;
  const reachesTask = nodeRole !== null && (canViewAllTasks(nodeRole) || (await isAssignedTo(db, taskId, userId)));

  // A stopped collaboration the partner had accepted stays its record: readable, never editable.
  if (node.status === "revoked" && node.parentDelegationId === null && reachesTask && (await wasAcceptedCollaboration(db, node.id, taskId))) {
    return {
      taskId,
      taskOwnerOrgId,
      relationship: "DIRECT_DELEGATE",
      callerUserId: userId,
      callerOrgId: node.delegatedToOrgId,
      callerOrgRole: (userMemberships.find((m) => m.orgId === node.delegatedToOrgId)?.role as OrgMembershipRole | undefined) ?? null,
      delegationId: node.id,
      parentDelegationId: null,
      canViewTask: true,
      canModifyTask: false,
      canViewCustomer: false,
      canViewInternalAssignees: true,
      canComment: false,
      canAccessAttachments: true,
      delegationPath: [taskOwnerOrgId, node.delegatedToOrgId],
      endedCollaborationRecord: true,
    };
  }

  if (node.status === "revoked") {
    return {
      taskId,
      taskOwnerOrgId,
      relationship: "REVOKED_DELEGATE",
      callerUserId: userId,
      callerOrgId: node.delegatedToOrgId,
      delegationId: node.id,
      parentDelegationId: node.parentDelegationId,
      canViewTask: false,
      canModifyTask: false,
      canViewCustomer: false,
      canViewInternalAssignees: false,
      canComment: false,
      canAccessAttachments: false,
      delegationPath: [],
    };
  }

  // 6. Active node: it only grants access while it is live — no revoked_at, and every
  // ancestor on this task active up to a root (see isLiveDelegationNode).
  const ancestors = getAncestorDelegationsFromNodes(allNodes, node.parentDelegationId);

  if (!isLiveDelegationNode(allNodes, node)) {
    return {
      taskId,
      taskOwnerOrgId,
      relationship: "REVOKED_DELEGATE",
      callerUserId: userId,
      callerOrgId: node.delegatedToOrgId,
      delegationId: node.id,
      parentDelegationId: node.parentDelegationId,
      canViewTask: false,
      canModifyTask: false,
      canViewCustomer: false,
      canViewInternalAssignees: false,
      canComment: false,
      canAccessAttachments: false,
      delegationPath: [],
    };
  }

  if (!reachesTask) {
    return {
      taskId,
      taskOwnerOrgId,
      relationship: "DELEGATE_UNASSIGNED",
      callerUserId: userId,
      callerOrgId: node.delegatedToOrgId,
      callerOrgRole: nodeRole,
      delegationId: node.id,
      parentDelegationId: node.parentDelegationId,
      canViewTask: false,
      canModifyTask: false,
      canViewCustomer: false,
      canViewInternalAssignees: false,
      canComment: false,
      canAccessAttachments: false,
      delegationPath: [],
    };
  }

  // 7. Active Delegation Edge
  const isDirect = node.parentDelegationId === null;
  const relationship: TaskAccessRelationship = isDirect ? "DIRECT_DELEGATE" : "DOWNSTREAM_DELEGATE";

  const delegateRole =
    (userMemberships.find((m) => m.orgId === node.delegatedToOrgId)?.role as OrgMembershipRole | undefined) ?? null;

  const delegationPath = [
    taskOwnerOrgId,
    ...ancestors.map((a) => a.delegatedToOrgId).reverse(),
    node.delegatedToOrgId,
  ];

  return {
    taskId,
    taskOwnerOrgId,
    relationship,
    callerUserId: userId,
    callerOrgId: node.delegatedToOrgId,
    callerOrgRole: delegateRole,
    delegationId: node.id,
    parentDelegationId: node.parentDelegationId,
    canViewTask: true,
    // Owners/admins of the recipient org, and members/viewers assigned to the task, may open it;
    // viewers (and legacy collaborator memberships) may not change it.
    canModifyTask: delegateRole !== null && DELEGATE_WRITE_ROLES.has(delegateRole),
    canViewCustomer: false, // Customer identity masked for external delegates
    canViewInternalAssignees: true, // Only for caller's own org
    canComment: true,
    canAccessAttachments: true,
    delegationPath,
  };
}

// ============================================================================
// CONVENIENCE BOOLEAN CHECKERS
// ============================================================================

export async function canUserAccessTask(
  db: DbExecutor,
  taskId: string,
  userId: string
): Promise<boolean> {
  const ctx = await getTaskRelationshipContext(db, taskId, userId);
  return Boolean(ctx?.canViewTask);
}

export async function canOrganizationAccessTask(
  db: DbExecutor,
  taskId: string,
  orgId: string
): Promise<boolean> {
  const [task] = await db
    .select({ orgId: tasks.orgId })
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1);

  if (!task || !task.orgId) return false;
  if (task.orgId === orgId) return true;

  const allNodes = await loadTaskDelegations(db, taskId);
  return allNodes.some((n) => n.delegatedToOrgId === orgId && isLiveDelegationNode(allNodes, n));
}

// ============================================================================
// PRIVACY & RESPONSE FILTERING
// ============================================================================

/**
 * Filters task customer details based on relationship.
 * Non-owner delegates have customer identity strictly hidden.
 */
export function filterCustomersForRelationship<T extends Record<string, any>>(
  customersList: T[],
  context: TaskRelationshipContext
): T[] {
  if (context.canViewCustomer) {
    return customersList;
  }
  return [];
}

/**
 * Filters internal task assignees based on relationship.
 * - Owner sees assignees with delegationId = null or matching owner org.
 * - Delegates ONLY see assignees belonging to their own delegationId or org.
 * - Sibling and cross-tier assignees are completely excluded.
 */
export function filterAssigneesForRelationship(
  assigneesList: TaskAssigneeLite[],
  context: TaskRelationshipContext
): TaskAssigneeLite[] {
  if (context.relationship === "OWNER") {
    // The owner's own rows: no delegation edge, and made by the owner org (or untagged).
    return assigneesList.filter(
      (a) => !a.delegationId && (!a.sourceOrgId || a.sourceOrgId === context.taskOwnerOrgId)
    );
  }

  if (context.relationship === "DIRECT_DELEGATE" || context.relationship === "DOWNSTREAM_DELEGATE") {
    return assigneesList.filter((a) => {
      if (context.delegationId && a.delegationId === context.delegationId) return true;
      if (context.callerOrgId && a.sourceOrgId === context.callerOrgId) return true;
      return false;
    });
  }

  return [];
}

/**
 * Filters external delegation nodes visible to caller.
 * - Owner sees direct root children.
 * - Delegate sees incoming parent edge and direct downstream children only.
 */
export function filterDelegationsForRelationship(
  allNodes: TaskDelegationNode[],
  context: TaskRelationshipContext
): TaskDelegationNode[] {
  if (context.relationship === "OWNER") {
    return allNodes.filter((n) => n.delegatedByOrgId === context.taskOwnerOrgId);
  }

  if (context.relationship === "DIRECT_DELEGATE" || context.relationship === "DOWNSTREAM_DELEGATE") {
    const callerOrgId = context.callerOrgId;
    if (!callerOrgId) return [];

    return allNodes.filter(
      (n) => n.delegatedToOrgId === callerOrgId || n.delegatedByOrgId === callerOrgId
    );
  }

  return [];
}

/**
 * Masks customer-sensitive and internal fields on a task object for API responses.
 */
export function sanitizeTaskForCaller<T extends Record<string, any>>(
  task: T,
  context: TaskRelationshipContext
): T {
  const sanitized: Record<string, any> = { ...task };

  if (!context.canViewCustomer) {
    sanitized.customerName = null;
    sanitized.companyName = null;
    sanitized.customerEmail = null;
    sanitized.customerPhone = null;
    sanitized.customerGstin = null;
    sanitized.customers = [];
    sanitized.customerIds = [];
  }

  return sanitized as T;
}

// ============================================================================
// FIELD PERMISSIONS (S4)
// ============================================================================

/** Roles in a delegated recipient organization that may change the task. */
const DELEGATE_WRITE_ROLES = new Set<OrgMembershipRole>(["owner", "admin", "member"]);

/** Every field PATCH /api/tasks/:id accepts. Owner-org writers may change all of them. */
export const OWNER_EDITABLE_TASK_FIELDS: readonly string[] = [
  "title",
  "description",
  "descriptionAttachments",
  "columnId",
  "priority",
  "dueDate",
  "originalEstimateMinutes",
  "remainingEstimateMinutes",
  "assigneeUserIds",
  "customerIds",
  "delegationReason",
  "delegationAttachments",
];

/**
 * An active delegate writer (owner/admin/member of the collaborator org) may change the shared
 * status and assign members of its own organization, with a handoff note and attachments
 * (validateAssigneesForRelationship enforces the org boundary). Title, description, priority,
 * due date, estimates, customers and description attachments stay with the owner organization.
 */
export const DELEGATE_EDITABLE_TASK_FIELDS: readonly string[] = [
  "columnId",
  "assigneeUserIds",
  "delegationReason",
  "delegationAttachments",
];

/**
 * The partner on a collaboration task (migration 0077) works on it as its own (status, its own
 * assignees, estimates, time, conversation) but never changes what it was given: the title,
 * description and its files, due date and priority belong to the upper side, which passes its
 * changes down (lib/tasks/collaboration-updates.ts). The customer is the delegating organization.
 */
export const COLLABORATION_PARTNER_EDITABLE_TASK_FIELDS: readonly string[] = [
  ...DELEGATE_EDITABLE_TASK_FIELDS,
  "originalEstimateMinutes",
  "remainingEstimateMinutes",
];

/** Delegate-org viewers may change only the shared status. */
export const DELEGATE_VIEWER_EDITABLE_TASK_FIELDS: readonly string[] = ["columnId"];

/** Legacy collaborator memberships in the owner org keep their narrow, existing set. */
export const LEGACY_COLLABORATOR_EDITABLE_TASK_FIELDS: readonly string[] = [
  "columnId",
  "assigneeUserIds",
  "delegationReason",
  "delegationAttachments",
];

/**
 * The fields the caller may change on this task — the single server-side field policy
 * used by every mutation path and reported to the UI. Unknown role, no access, or a
 * non-active relationship yields an empty set.
 */
export function editableTaskFields(context: TaskRelationshipContext | null | undefined): ReadonlySet<string> {
  if (!context?.canViewTask || context.endedCollaborationRecord) return new Set();
  const role = context.callerOrgRole ?? null;
  if (!role) return new Set();
  const isDelegate = context.relationship === "DIRECT_DELEGATE" || context.relationship === "DOWNSTREAM_DELEGATE";
  // Every authorized member of the collaborator org may move the shared status, viewers included.
  if (isDelegate && role === "viewer") return new Set(DELEGATE_VIEWER_EDITABLE_TASK_FIELDS);
  if (!context.canModifyTask) return new Set();

  if (context.relationship === "OWNER") {
    if (role === "collaborator") return new Set(LEGACY_COLLABORATOR_EDITABLE_TASK_FIELDS);
    if (role === "owner" || role === "admin" || role === "member") return new Set(OWNER_EDITABLE_TASK_FIELDS);
    return new Set();
  }
  if (context.relationship === "DIRECT_DELEGATE" || context.relationship === "DOWNSTREAM_DELEGATE") {
    if (!DELEGATE_WRITE_ROLES.has(role)) return new Set();
    return new Set(context.isCollaborationTask ? COLLABORATION_PARTNER_EDITABLE_TASK_FIELDS : DELEGATE_EDITABLE_TASK_FIELDS);
  }
  return new Set();
}

/**
 * Validates whether a delegate may update the given fields: anything outside
 * DELEGATE_EDITABLE_TASK_FIELDS is refused. Owner-org callers are checked by role
 * through editableTaskFields.
 */
export function validateCollaboratorTaskMutation(
  updates: Record<string, any>,
  context: TaskRelationshipContext
): { valid: boolean; forbiddenField?: string } {
  if (context.relationship === "OWNER") {
    return { valid: true };
  }

  const allowed = new Set(
    context.isCollaborationTask ? COLLABORATION_PARTNER_EDITABLE_TASK_FIELDS : DELEGATE_EDITABLE_TASK_FIELDS
  );
  for (const field of Object.keys(updates)) {
    if (updates[field] !== undefined && !allowed.has(field)) {
      return { valid: false, forbiddenField: field };
    }
  }

  return { valid: true };
}

/**
 * Validates that assignee user IDs belong strictly to the caller's authorized organization context.
 * - OWNER can only assign active members of the root task owner organization.
 * - DELEGATE can ONLY assign active members of their own delegate organization.
 * - Cross-organization assignment attempts (e.g. B assigning A or C assigning B) are rejected.
 */
export async function validateAssigneesForRelationship(
  db: DbExecutor,
  userIds: string[],
  context: TaskRelationshipContext
): Promise<string | null> {
  if (userIds.length === 0) return null;

  const uniqueIds = [...new Set(userIds)];
  if (uniqueIds.length > 50) {
    return "A task can have at most 50 assignees";
  }

  if (context.relationship === "OWNER") {
    const rows = await db
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(
        and(
          eq(memberships.orgId, context.taskOwnerOrgId),
          eq(memberships.status, "active"),
          inArray(memberships.userId, uniqueIds)
        )
      );
    if (rows.length !== uniqueIds.length) {
      return "One or more assignees are not active members of this organization";
    }
    return null;
  }

  if (context.relationship === "DIRECT_DELEGATE" || context.relationship === "DOWNSTREAM_DELEGATE") {
    if (!context.callerOrgId) {
      return "Caller organization context missing";
    }
    const rows = await db
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(
        and(
          eq(memberships.orgId, context.callerOrgId),
          eq(memberships.status, "active"),
          inArray(memberships.userId, uniqueIds)
        )
      );
    if (rows.length !== uniqueIds.length) {
      return "One or more assignees are not active members of your organization";
    }
    return null;
  }

  return "You do not have permission to assign members to this task";
}

/**
 * Relationship-scoped sync of assignees.
 * - OWNER replaces only owner-level assignees (delegationId IS NULL or sourceOrgId === taskOwnerOrgId).
 *   Delegate organizations' assignees are preserved.
 * - DELEGATE replaces only their own internal assignees (delegationId === context.delegationId).
 *   Upstream and sibling assignees are preserved. Foreign delegation IDs cannot be submitted.
 */
export async function syncAssigneesForRelationship(
  db: DbExecutor,
  taskId: string,
  userIds: string[],
  context: TaskRelationshipContext
): Promise<void> {
  const uniqueIds = [...new Set(userIds)];

  if (context.relationship === "OWNER") {
    await db
      .delete(taskAssignees)
      .where(
        and(
          eq(taskAssignees.taskId, taskId),
          isNull(taskAssignees.delegationId),
          or(isNull(taskAssignees.sourceOrgId), eq(taskAssignees.sourceOrgId, context.taskOwnerOrgId))
        )
      );

    if (uniqueIds.length > 0) {
      await db.insert(taskAssignees).values(
        uniqueIds.map((userId) => ({
          taskId,
          userId,
          delegationId: null,
          sourceOrgId: context.taskOwnerOrgId,
          isUpstreamLocked: false,
        }))
      );
    }
    return;
  }

  if (context.relationship === "DIRECT_DELEGATE" || context.relationship === "DOWNSTREAM_DELEGATE") {
    if (!context.callerOrgId || !context.delegationId) return;

    await db
      .delete(taskAssignees)
      .where(
        and(
          eq(taskAssignees.taskId, taskId),
          or(
            eq(taskAssignees.delegationId, context.delegationId),
            eq(taskAssignees.sourceOrgId, context.callerOrgId)
          )
        )
      );

    if (uniqueIds.length > 0) {
      await db.insert(taskAssignees).values(
        uniqueIds.map((userId) => ({
          taskId,
          userId,
          delegationId: context.delegationId,
          sourceOrgId: context.callerOrgId,
          isUpstreamLocked: false,
        }))
      );
    }
  }
}

/** Whether the user is assigned to the task (on their own organization's side). */
async function isAssignedTo(db: DbExecutor, taskId: string, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ userId: taskAssignees.userId })
    .from(taskAssignees)
    .where(and(eq(taskAssignees.taskId, taskId), eq(taskAssignees.userId, userId)))
    .limit(1);
  return Boolean(row);
}
