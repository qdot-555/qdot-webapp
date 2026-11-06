import { and, desc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import {
  taskCollaborators,
  tasks,
  organizations,
  memberships,
  profiles,
  taskDelegations,
  taskAssignees,
  contractorRoster,
  taskConversationMessages,
  taskWorklogs,
} from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";
import { logAuditEvent } from "@/lib/audit/log";
import {
  loadTaskDelegations,
  validateDelegationEdgeFromNodes,
  type TaskDelegationNode,
} from "@/lib/tasks/delegation-tree";

export type LegacyClassificationCategory =
  | "CATEGORY_A" // Valid org-to-org delegation, safely convertible
  | "CATEGORY_B" // Contains enough info but requires transformation / manual review
  | "CATEGORY_C" // Historical record to remain read-only for audit
  | "CATEGORY_D" // Orphaned / invalid / inconsistent record
  | "CATEGORY_E"; // Different business concept (e.g. internal org collaborator)

export interface LegacyCollaboratorAuditItem {
  id: string;
  taskId: string;
  originalTaskId: string;
  userId: string;
  invitedByUserId: string | null;
  notes: string | null;
  createdAt: Date;
  category: LegacyClassificationCategory;
  reason: string;
  isClonedTask: boolean;
  clonedFromTaskId: string | null;
  taskOwnerOrgId: string | null;
  delegatedToOrgId: string | null;
  delegatedByOrgId: string | null;
  parentDelegationId: string | null;
}

export interface ClonedTaskAuditItem {
  id: string;
  title: string;
  orgId: string | null;
  delegatedFromTaskId: string;
  delegatedFromOrgId: string | null;
  hasComments: boolean;
  commentCount: number;
  hasWorklogs: boolean;
  worklogCount: number;
  hasAssignees: boolean;
  assigneeCount: number;
  hasCollaborators: boolean;
  collaboratorCount: number;
  createdAt: Date;
}

export interface LegacyCandidateDecision {
  legacyId: string;
  taskId: string;
  originalTaskId: string;
  userId: string;
  delegatingOrgId: string | null;
  targetOrgId: string | null;
  category: LegacyClassificationCategory;
  decision:
    | "WOULD_CONVERT"
    | "CONVERTED"
    | "ALREADY_EXISTS"
    | "TARGET_IS_OWNER"
    | "CYCLE_DETECTED"
    | "SELF_DELEGATION"
    | "PARENT_NOT_ACTIVE"
    | "PARENT_NOT_FOUND"
    | "INVALID_PARENT"
    | "CALLER_NOT_DELEGATED_TO"
    | "ROOT_DELEGATION_NOT_OWNER"
    | "DUPLICATE_ACTIVE_ORGANIZATION"
    | "AMBIGUOUS"
    | "HISTORICAL"
    | "INVALID"
    | "INTERNAL";
  reason: string;
}

export interface LegacyMigrationReport {
  timestamp: string;
  totalLegacyRecords: number;
  categoryCounts: Record<LegacyClassificationCategory, number>;
  convertibleCount: number;
  alreadyMigratedCount: number;
  migratedCount: number;
  skippedCount: number;
  ambiguousCount: number;
  migratedDelegationIds: string[];
  ambiguousRecords: LegacyCollaboratorAuditItem[];
  skippedRecords: LegacyCollaboratorAuditItem[];
  clonedTasks: ClonedTaskAuditItem[];
  errors: string[];
  candidateDecisions?: LegacyCandidateDecision[];
}

/**
 * Classifies an individual legacy collaboration record into Categories A-E.
 */
export function classifyLegacyRecord(params: {
  taskId: string;
  taskOwnerOrgId: string | null;
  isTaskArchivedOrDeleted?: boolean;
  userId: string;
  userActiveOrgIds: string[];
  invitedByUserId: string | null;
  inviterActiveOrgIds: string[];
  alreadyDelegatedToOrg: boolean;
  isClonedTask?: boolean;
}): {
  category: LegacyClassificationCategory;
  reason: string;
  delegatedToOrgId: string | null;
  delegatedByOrgId: string | null;
} {
  const {
    taskId,
    taskOwnerOrgId,
    isTaskArchivedOrDeleted,
    userId,
    userActiveOrgIds,
    invitedByUserId,
    inviterActiveOrgIds,
    alreadyDelegatedToOrg,
  } = params;

  // 1. Missing or deleted task / missing owner organization
  if (!taskOwnerOrgId) {
    return {
      category: "CATEGORY_D",
      reason: "Missing task or task owner organization ID is null (orphaned)",
      delegatedToOrgId: null,
      delegatedByOrgId: null,
    };
  }

  // 2. Historical records (archived / deleted tasks)
  if (isTaskArchivedOrDeleted) {
    return {
      category: "CATEGORY_C",
      reason: "Task is archived/completed historically; retained for audit",
      delegatedToOrgId: null,
      delegatedByOrgId: null,
    };
  }

  // 3. User external organization resolution
  const externalOrgs = userActiveOrgIds.filter((orgId) => orgId !== taskOwnerOrgId);

  // If user only belongs to the task owner organization:
  // This is an INTERNAL collaborator (membership_role = 'collaborator' within org A).
  // This represents a different business concept and must NOT be converted to task_delegations (which would violate A <> A constraint).
  if (externalOrgs.length === 0) {
    if (userActiveOrgIds.includes(taskOwnerOrgId)) {
      return {
        category: "CATEGORY_E",
        reason:
          "Internal organization collaborator within task owner org (same-org collaboration, not external org delegation)",
        delegatedToOrgId: null,
        delegatedByOrgId: null,
      };
    }
    return {
      category: "CATEGORY_D",
      reason: "Collaborator user does not belong to any active organization",
      delegatedToOrgId: null,
      delegatedByOrgId: null,
    };
  }

  // If user belongs to multiple external organizations, we cannot guess which organization the delegation was intended for!
  if (externalOrgs.length > 1) {
    return {
      category: "CATEGORY_B",
      reason: `Ambiguous target organization: user belongs to multiple external organizations (${externalOrgs.join(", ")}); manual review required`,
      delegatedToOrgId: null,
      delegatedByOrgId: null,
    };
  }

  // Uniquely resolved target organization
  const targetOrgId = externalOrgs[0];

  // Self-delegation check
  if (targetOrgId === taskOwnerOrgId) {
    return {
      category: "CATEGORY_E",
      reason: "Resolved target organization is identical to owner organization (self-delegation)",
      delegatedToOrgId: null,
      delegatedByOrgId: null,
    };
  }

  // Determine delegating organization:
  // If inviter belongs to task owner org (or no inviter), delegating org is taskOwnerOrgId.
  // If inviter belongs to another upstream org, delegating org is that org.
  let delegatingOrgId = taskOwnerOrgId;
  if (invitedByUserId && inviterActiveOrgIds.length > 0) {
    if (!inviterActiveOrgIds.includes(taskOwnerOrgId)) {
      if (inviterActiveOrgIds.length === 1) {
        delegatingOrgId = inviterActiveOrgIds[0];
      }
    }
  }

  // Already migrated check
  if (alreadyDelegatedToOrg) {
    return {
      category: "CATEGORY_A",
      reason: "Already converted or matching canonical delegation edge exists",
      delegatedToOrgId: targetOrgId,
      delegatedByOrgId: delegatingOrgId,
    };
  }

  // Safe to convert
  return {
    category: "CATEGORY_A",
    reason: `Valid external organization delegation: ${delegatingOrgId} -> ${targetOrgId}`,
    delegatedToOrgId: targetOrgId,
    delegatedByOrgId: delegatingOrgId,
  };
}

/**
 * Audits all legacy collaboration records across the database.
 */
export async function auditLegacyCollaborationData(
  executor: DbExecutor
): Promise<{
  report: LegacyMigrationReport;
  items: LegacyCollaboratorAuditItem[];
}> {
  // 1. Fetch all legacy task_collaborators
  const rawCollabs = await executor
    .select({
      id: taskCollaborators.id,
      taskId: taskCollaborators.taskId,
      userId: taskCollaborators.userId,
      invitedByUserId: taskCollaborators.invitedByUserId,
      notes: taskCollaborators.notes,
      createdAt: taskCollaborators.createdAt,
    })
    .from(taskCollaborators)
    .orderBy(taskCollaborators.createdAt);

  // 2. Fetch all cloned tasks (delegatedFromTaskId IS NOT NULL)
  const clonedTaskRows = await executor
    .select({
      id: tasks.id,
      title: tasks.title,
      orgId: tasks.orgId,
      delegatedFromTaskId: tasks.delegatedFromTaskId,
      delegatedFromOrgId: tasks.delegatedFromOrgId,
      createdAt: tasks.createdAt,
    })
    .from(tasks)
    .where(isNotNull(tasks.delegatedFromTaskId));

  const clonedAuditItems: ClonedTaskAuditItem[] = [];
  for (const ct of clonedTaskRows) {
    if (!ct.delegatedFromTaskId) continue;
    const [cCount] = await executor
      .select({ count: sql<number>`count(*)::int` })
      .from(taskConversationMessages)
      .where(eq(taskConversationMessages.taskId, ct.id));

    const [wCount] = await executor
      .select({ count: sql<number>`count(*)::int` })
      .from(taskWorklogs)
      .where(eq(taskWorklogs.taskId, ct.id));

    const [aCount] = await executor
      .select({ count: sql<number>`count(*)::int` })
      .from(taskAssignees)
      .where(eq(taskAssignees.taskId, ct.id));

    const [collabCount] = await executor
      .select({ count: sql<number>`count(*)::int` })
      .from(taskCollaborators)
      .where(eq(taskCollaborators.taskId, ct.id));

    clonedAuditItems.push({
      id: ct.id,
      title: ct.title,
      orgId: ct.orgId,
      delegatedFromTaskId: ct.delegatedFromTaskId,
      delegatedFromOrgId: ct.delegatedFromOrgId,
      hasComments: (cCount?.count ?? 0) > 0,
      commentCount: cCount?.count ?? 0,
      hasWorklogs: (wCount?.count ?? 0) > 0,
      worklogCount: wCount?.count ?? 0,
      hasAssignees: (aCount?.count ?? 0) > 0,
      assigneeCount: aCount?.count ?? 0,
      hasCollaborators: (collabCount?.count ?? 0) > 0,
      collaboratorCount: collabCount?.count ?? 0,
      createdAt: ct.createdAt,
    });
  }

  // 3. Collect all task IDs and user IDs referenced
  const taskIds = Array.from(new Set(rawCollabs.map((c) => c.taskId)));
  const userIds = Array.from(
    new Set([
      ...rawCollabs.map((c) => c.userId),
      ...rawCollabs.map((c) => c.invitedByUserId).filter(Boolean) as string[],
    ])
  );

  const taskMap = new Map<
    string,
    { id: string; orgId: string | null; delegatedFromTaskId: string | null }
  >();
  if (taskIds.length > 0) {
    const taskRows = await executor
      .select({
        id: tasks.id,
        orgId: tasks.orgId,
        delegatedFromTaskId: tasks.delegatedFromTaskId,
      })
      .from(tasks)
      .where(inArray(tasks.id, taskIds));
    for (const t of taskRows) {
      taskMap.set(t.id, t);
    }

    const parentTaskIds = taskRows
      .map((t) => t.delegatedFromTaskId)
      .filter((pid): pid is string => Boolean(pid) && !taskMap.has(pid as string));
    if (parentTaskIds.length > 0) {
      const parentTaskRows = await executor
        .select({
          id: tasks.id,
          orgId: tasks.orgId,
          delegatedFromTaskId: tasks.delegatedFromTaskId,
        })
        .from(tasks)
        .where(inArray(tasks.id, parentTaskIds));
      for (const pt of parentTaskRows) {
        taskMap.set(pt.id, pt);
      }
    }
  }

  const membershipMap = new Map<string, string[]>();
  if (userIds.length > 0) {
    const memRows = await executor
      .select({
        userId: memberships.userId,
        orgId: memberships.orgId,
      })
      .from(memberships)
      .where(
        and(
          inArray(memberships.userId, userIds),
          eq(memberships.status, "active")
        )
      );
    for (const m of memRows) {
      const list = membershipMap.get(m.userId) ?? [];
      list.push(m.orgId);
      membershipMap.set(m.userId, list);
    }
  }

  // 4. Fetch existing canonical task_delegations for these tasks
  const existingDelegationMap = new Map<string, TaskDelegationNode[]>();
  if (taskIds.length > 0) {
    for (const tid of taskIds) {
      const nodes = await loadTaskDelegations(executor, tid);
      existingDelegationMap.set(tid, nodes);
    }
  }

  // 5. Classify every legacy record
  const items: LegacyCollaboratorAuditItem[] = [];
  const categoryCounts: Record<LegacyClassificationCategory, number> = {
    CATEGORY_A: 0,
    CATEGORY_B: 0,
    CATEGORY_C: 0,
    CATEGORY_D: 0,
    CATEGORY_E: 0,
  };
  const ambiguousRecords: LegacyCollaboratorAuditItem[] = [];
  const skippedRecords: LegacyCollaboratorAuditItem[] = [];

  for (const c of rawCollabs) {
    const task = taskMap.get(c.taskId);
    let originalTaskId = c.taskId;
    let isClonedTask = false;
    let clonedFromTaskId: string | null = null;

    if (task?.delegatedFromTaskId) {
      isClonedTask = true;
      clonedFromTaskId = task.delegatedFromTaskId;
      originalTaskId = task.delegatedFromTaskId;
    }

    const taskOwnerOrgId = task?.orgId ?? null;
    const userOrgs = membershipMap.get(c.userId) ?? [];
    const inviterOrgs = c.invitedByUserId
      ? membershipMap.get(c.invitedByUserId) ?? []
      : [];

    const existingNodes = existingDelegationMap.get(originalTaskId) ?? [];
    const alreadyDelegated = existingNodes.some(
      (n) =>
        userOrgs.includes(n.delegatedToOrgId) &&
        (n.status === "active" || n.status === "pending")
    );

    const classification = classifyLegacyRecord({
      taskId: originalTaskId,
      taskOwnerOrgId,
      userId: c.userId,
      userActiveOrgIds: userOrgs,
      invitedByUserId: c.invitedByUserId,
      inviterActiveOrgIds: inviterOrgs,
      alreadyDelegatedToOrg: alreadyDelegated,
      isClonedTask,
    });

    categoryCounts[classification.category]++;

    const item: LegacyCollaboratorAuditItem = {
      id: c.id,
      taskId: c.taskId,
      originalTaskId,
      userId: c.userId,
      invitedByUserId: c.invitedByUserId,
      notes: c.notes,
      createdAt: c.createdAt,
      category: classification.category,
      reason: classification.reason,
      isClonedTask,
      clonedFromTaskId,
      taskOwnerOrgId,
      delegatedToOrgId: classification.delegatedToOrgId,
      delegatedByOrgId: classification.delegatedByOrgId,
      parentDelegationId: null,
    };

    items.push(item);

    if (classification.category === "CATEGORY_B") {
      ambiguousRecords.push(item);
    } else if (
      classification.category === "CATEGORY_C" ||
      classification.category === "CATEGORY_D" ||
      classification.category === "CATEGORY_E"
    ) {
      skippedRecords.push(item);
    }
  }

  const report: LegacyMigrationReport = {
    timestamp: new Date().toISOString(),
    totalLegacyRecords: rawCollabs.length,
    categoryCounts,
    convertibleCount: categoryCounts.CATEGORY_A,
    alreadyMigratedCount: items.filter(
      (i) => i.category === "CATEGORY_A" && i.reason.includes("Already converted")
    ).length,
    migratedCount: 0,
    skippedCount: skippedRecords.length,
    ambiguousCount: ambiguousRecords.length,
    migratedDelegationIds: [],
    ambiguousRecords,
    skippedRecords,
    clonedTasks: clonedAuditItems,
    errors: [],
  };

  return { report, items };
}

export interface CandidateValidationParams {
  candidate: LegacyCollaboratorAuditItem;
  currentNodes: TaskDelegationNode[];
  taskOwnerOrgId: string;
}

export interface CandidateValidationOutcome {
  valid: boolean;
  decision:
    | "WOULD_CONVERT"
    | "ALREADY_EXISTS"
    | "TARGET_IS_OWNER"
    | "CYCLE_DETECTED"
    | "SELF_DELEGATION"
    | "PARENT_NOT_ACTIVE"
    | "PARENT_NOT_FOUND"
    | "CALLER_NOT_DELEGATED_TO"
    | "ROOT_DELEGATION_NOT_OWNER"
    | "DUPLICATE_ACTIVE_ORGANIZATION"
    | "INVALID";
  reason: string;
  parentDelegationId: string | null;
  delegatingOrgId: string;
  targetOrgId: string;
}

/**
 * Shared candidate delegation-edge validator used identically by both dry-run and real execution.
 */
export function validateCandidateEdge(
  params: CandidateValidationParams
): CandidateValidationOutcome {
  const { candidate, currentNodes, taskOwnerOrgId } = params;
  const targetOrgId = candidate.delegatedToOrgId!;
  const delegatingOrgId = candidate.delegatedByOrgId!;

  // 1. Check if an active/pending delegation edge already exists for targetOrgId
  const existingEdge = currentNodes.find(
    (n) =>
      n.delegatedToOrgId === targetOrgId &&
      (n.status === "active" || n.status === "pending")
  );
  if (existingEdge) {
    return {
      valid: false,
      decision: "ALREADY_EXISTS",
      reason: `Matching delegation edge already exists in task_delegations (${existingEdge.id})`,
      parentDelegationId: null,
      delegatingOrgId,
      targetOrgId,
    };
  }

  // 2. Target cannot be original task owner organization (consistent with validateDelegationEdgeFromNodes)
  if (targetOrgId === taskOwnerOrgId) {
    return {
      valid: false,
      decision: "TARGET_IS_OWNER",
      reason: "Cannot delegate a task back to the original task owner organization.",
      parentDelegationId: null,
      delegatingOrgId,
      targetOrgId,
    };
  }

  // 3. Resolve parentDelegationId
  let parentDelegationId: string | null = null;
  if (delegatingOrgId !== taskOwnerOrgId) {
    const parentNode = currentNodes.find(
      (n) => n.delegatedToOrgId === delegatingOrgId && n.status === "active"
    );
    if (parentNode) {
      parentDelegationId = parentNode.id;
    } else {
      return {
        valid: false,
        decision: "PARENT_NOT_ACTIVE",
        reason: `Parent delegation for organization ${delegatingOrgId} is not active; cannot safely link downstream delegation`,
        parentDelegationId: null,
        delegatingOrgId,
        targetOrgId,
      };
    }
  }

  // 4. Canonical validation using pure tree invariants
  const val = validateDelegationEdgeFromNodes({
    allNodes: currentNodes,
    taskOwnerOrgId,
    parentDelegationId,
    delegatingOrgId,
    targetOrgId,
  });

  if (!val.valid) {
    return {
      valid: false,
      decision: (val.code as any) || "INVALID",
      reason: val.error || "Tree invariant validation failed",
      parentDelegationId,
      delegatingOrgId,
      targetOrgId,
    };
  }

  return {
    valid: true,
    decision: "WOULD_CONVERT",
    reason: `Valid canonical delegation edge: ${delegatingOrgId} -> ${targetOrgId}`,
    parentDelegationId,
    delegatingOrgId,
    targetOrgId,
  };
}

/**
 * Executes a safe, idempotent, transaction-safe migration of convertible legacy collaboration records.
 * In dry-run mode, executes the identical shared validation pipeline and returns predicted outcomes
 * without executing database writes.
 */
export async function migrateLegacyCollaborations(
  executor: DbExecutor,
  options?: { dryRun?: boolean; actorUserId?: string }
): Promise<LegacyMigrationReport> {
  const { report, items } = await auditLegacyCollaborationData(executor);
  const dryRun = options?.dryRun ?? false;
  const actorUserId = options?.actorUserId ?? "00000000-0000-0000-0000-000000000000";

  const candidateDecisions: LegacyCandidateDecision[] = [];

  // Populate candidate decisions for non-Category A items
  for (const item of items) {
    if (item.category === "CATEGORY_B") {
      candidateDecisions.push({
        legacyId: item.id,
        taskId: item.taskId,
        originalTaskId: item.originalTaskId,
        userId: item.userId,
        delegatingOrgId: item.delegatedByOrgId,
        targetOrgId: item.delegatedToOrgId,
        category: item.category,
        decision: "AMBIGUOUS",
        reason: item.reason,
      });
    } else if (item.category === "CATEGORY_C") {
      candidateDecisions.push({
        legacyId: item.id,
        taskId: item.taskId,
        originalTaskId: item.originalTaskId,
        userId: item.userId,
        delegatingOrgId: item.delegatedByOrgId,
        targetOrgId: item.delegatedToOrgId,
        category: item.category,
        decision: "HISTORICAL",
        reason: item.reason,
      });
    } else if (item.category === "CATEGORY_D") {
      candidateDecisions.push({
        legacyId: item.id,
        taskId: item.taskId,
        originalTaskId: item.originalTaskId,
        userId: item.userId,
        delegatingOrgId: item.delegatedByOrgId,
        targetOrgId: item.delegatedToOrgId,
        category: item.category,
        decision: "INVALID",
        reason: item.reason,
      });
    } else if (item.category === "CATEGORY_E") {
      candidateDecisions.push({
        legacyId: item.id,
        taskId: item.taskId,
        originalTaskId: item.originalTaskId,
        userId: item.userId,
        delegatingOrgId: item.delegatedByOrgId,
        targetOrgId: item.delegatedToOrgId,
        category: item.category,
        decision: "INTERNAL",
        reason: item.reason,
      });
    }
  }

  // Filter only Category A candidates
  const candidates = items.filter(
    (i) =>
      i.category === "CATEGORY_A" &&
      i.delegatedToOrgId &&
      i.delegatedByOrgId &&
      i.taskOwnerOrgId
  );

  if (candidates.length === 0) {
    report.candidateDecisions = candidateDecisions;
    return report;
  }

  // Group candidates by originalTaskId
  const candidatesByTask = new Map<string, LegacyCollaboratorAuditItem[]>();
  for (const c of candidates) {
    const list = candidatesByTask.get(c.originalTaskId) ?? [];
    list.push(c);
    candidatesByTask.set(c.originalTaskId, list);
  }

  let wouldConvertCount = 0;

  for (const [taskId, taskCandidates] of candidatesByTask.entries()) {
    // Load fresh tree nodes for this task
    let currentNodes = await loadTaskDelegations(executor, taskId);
    const [rootTaskRow] = await executor
      .select({ orgId: tasks.orgId })
      .from(tasks)
      .where(eq(tasks.id, taskId));
    const taskOwnerOrgId = rootTaskRow?.orgId ?? taskCandidates[0].taskOwnerOrgId!;

    // Topologically sort candidates: root delegations first (delegatedByOrgId === taskOwnerOrgId), then downstream
    taskCandidates.sort((a, b) => {
      const aIsRoot = a.delegatedByOrgId === taskOwnerOrgId;
      const bIsRoot = b.delegatedByOrgId === taskOwnerOrgId;
      if (aIsRoot && !bIsRoot) return -1;
      if (!aIsRoot && bIsRoot) return 1;
      return a.createdAt.getTime() - b.createdAt.getTime();
    });

    for (const candidate of taskCandidates) {
      // Execute shared final candidate validation
      const validation = validateCandidateEdge({
        candidate,
        currentNodes,
        taskOwnerOrgId,
      });

      if (validation.decision === "ALREADY_EXISTS") {
        candidateDecisions.push({
          legacyId: candidate.id,
          taskId: candidate.taskId,
          originalTaskId: candidate.originalTaskId,
          userId: candidate.userId,
          delegatingOrgId: validation.delegatingOrgId,
          targetOrgId: validation.targetOrgId,
          category: candidate.category,
          decision: "ALREADY_EXISTS",
          reason: validation.reason,
        });
        continue;
      }

      if (validation.decision === "PARENT_NOT_ACTIVE") {
        report.ambiguousCount++;
        report.ambiguousRecords.push({
          ...candidate,
          category: "CATEGORY_B",
          reason: validation.reason,
        });
        candidateDecisions.push({
          legacyId: candidate.id,
          taskId: candidate.taskId,
          originalTaskId: candidate.originalTaskId,
          userId: candidate.userId,
          delegatingOrgId: validation.delegatingOrgId,
          targetOrgId: validation.targetOrgId,
          category: "CATEGORY_B",
          decision: "INVALID_PARENT",
          reason: validation.reason,
        });
        continue;
      }

      if (!validation.valid) {
        report.errors.push(
          `Validation failed for task ${taskId} (${validation.delegatingOrgId} -> ${validation.targetOrgId}): ${validation.reason}`
        );
        report.skippedCount++;
        report.skippedRecords.push({
          ...candidate,
          category: "CATEGORY_D",
          reason: `Validation rejected: ${validation.reason}`,
        });
        candidateDecisions.push({
          legacyId: candidate.id,
          taskId: candidate.taskId,
          originalTaskId: candidate.originalTaskId,
          userId: candidate.userId,
          delegatingOrgId: validation.delegatingOrgId,
          targetOrgId: validation.targetOrgId,
          category: "CATEGORY_D",
          decision: validation.decision as any,
          reason: validation.reason,
        });
        continue;
      }

      // Valid canonical delegation edge
      if (dryRun) {
        wouldConvertCount++;
        candidateDecisions.push({
          legacyId: candidate.id,
          taskId: candidate.taskId,
          originalTaskId: candidate.originalTaskId,
          userId: candidate.userId,
          delegatingOrgId: validation.delegatingOrgId,
          targetOrgId: validation.targetOrgId,
          category: candidate.category,
          decision: "WOULD_CONVERT",
          reason: validation.reason,
        });

        // In dry-run, push simulated active node so subsequent downstream child candidates on this task validate properly
        currentNodes.push({
          id: `simulated-${candidate.id}`,
          taskId,
          parentDelegationId: validation.parentDelegationId,
          delegatedByOrgId: validation.delegatingOrgId,
          delegatedToOrgId: validation.targetOrgId,
          delegatedByUserId: candidate.invitedByUserId || actorUserId,
          status: "active",
          notes: "[Migrated from legacy collaboration]",
          createdAt: candidate.createdAt,
          updatedAt: new Date(),
        });
        continue;
      }

      // Real execution: safe insert with conflict protection
      try {
        const provenanceNote = candidate.notes
          ? `${candidate.notes} [Migrated from legacy collaboration]`
          : "[Migrated from legacy collaboration]";

        let delegatingUserId = candidate.invitedByUserId;
        if (!delegatingUserId) {
          const [orgOwner] = await executor
            .select({ userId: memberships.userId })
            .from(memberships)
            .where(
              and(
                eq(memberships.orgId, validation.delegatingOrgId),
                eq(memberships.status, "active"),
                or(eq(memberships.role, "owner"), eq(memberships.role, "admin"))
              )
            )
            .limit(1);
          delegatingUserId = orgOwner?.userId || actorUserId;
        }

        const [inserted] = await executor
          .insert(taskDelegations)
          .values({
            taskId,
            parentDelegationId: validation.parentDelegationId,
            delegatedByOrgId: validation.delegatingOrgId,
            delegatedToOrgId: validation.targetOrgId,
            delegatedByUserId: delegatingUserId,
            status: "active",
            notes: provenanceNote,
            createdAt: candidate.createdAt,
            updatedAt: new Date(),
          })
          .onConflictDoNothing()
          .returning({ id: taskDelegations.id });

        if (inserted) {
          report.migratedCount++;
          report.migratedDelegationIds.push(inserted.id);

          candidateDecisions.push({
            legacyId: candidate.id,
            taskId: candidate.taskId,
            originalTaskId: candidate.originalTaskId,
            userId: candidate.userId,
            delegatingOrgId: validation.delegatingOrgId,
            targetOrgId: validation.targetOrgId,
            category: candidate.category,
            decision: "CONVERTED",
            reason: `Successfully migrated into canonical delegation ${inserted.id}`,
          });

          // Update in-memory tree nodes for subsequent iterations on this task
          currentNodes.push({
            id: inserted.id,
            taskId,
            parentDelegationId: validation.parentDelegationId,
            delegatedByOrgId: validation.delegatingOrgId,
            delegatedToOrgId: validation.targetOrgId,
            delegatedByUserId: delegatingUserId,
            status: "active",
            notes: provenanceNote,
            createdAt: candidate.createdAt,
            updatedAt: new Date(),
          });

          // Log audit event for migration provenance
          await logAuditEvent({
            orgId: validation.delegatingOrgId,
            actorUserId,
            action: "legacy_collaboration_migrated",
            entityType: "task_delegation",
            entityId: inserted.id,
            meta: {
              taskId,
              targetOrgId: validation.targetOrgId,
              originalLegacyId: candidate.id,
              provenance: "Phase 5 Legacy Migration",
            },
          }).catch(() => {});
        }
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        report.errors.push(`Insert failed for legacy record ${candidate.id}: ${errMsg}`);
      }
    }
  }

  if (dryRun) {
    report.migratedCount = wouldConvertCount;
    report.convertibleCount = wouldConvertCount;
  }
  report.candidateDecisions = candidateDecisions;

  return report;
}
