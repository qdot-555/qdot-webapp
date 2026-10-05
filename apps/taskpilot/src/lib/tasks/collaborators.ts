import { and, eq, inArray, or } from "drizzle-orm";
import { memberships, profiles, taskCollaborators, taskCollaboratorInvitations, invitations } from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";
import { canUserViewTask } from "@/lib/tasks/visibility";
import type { OrgMembershipRole } from "@/lib/auth/roles";

/** Task-scoped invite: owner/admin, or a member/collaborator who can open and write on this task. */
export async function canInviteToTask(
  db: DbExecutor,
  args: { taskId: string; userId: string; role: OrgMembershipRole }
): Promise<boolean> {
  const { taskId, userId, role } = args;
  if (role === "owner" || role === "admin") return true;
  if (role === "viewer") return false;
  // member / collaborator: must be an assignee or collaborator on this task
  return canUserViewTask(db, { taskId, userId, role });
}

export type TaskCollaboratorLite = {
  userId: string;
  displayName: string | null;
  email: string | null;
  avatarUrl: string | null;
  phoneNumber?: string | null;
  notes?: string | null;
  isPending?: boolean;
};

export async function validateTaskCollaboratorIds(
  db: DbExecutor,
  userIds: string[],
  orgId: string | null
): Promise<string | null> {
  if (userIds.length === 0) return null;
  const uniqueIds = [...new Set(userIds.filter(Boolean))];
  if (uniqueIds.length === 0) return null;

  const pendingEmailIds = uniqueIds.filter(
    (id) => id.startsWith("pending-") || id.includes("@")
  );
  const potentialUuidIds = uniqueIds.filter(
    (id) => !id.startsWith("pending-") && !id.includes("@")
  );

  let validProfileUserIds = new Set<string>();
  if (potentialUuidIds.length > 0) {
    const profileRows = await db
      .select({ userId: profiles.userId })
      .from(profiles)
      .where(inArray(profiles.userId, potentialUuidIds));
    validProfileUserIds = new Set(profileRows.map((p) => p.userId));
  }

  const remainingIds = potentialUuidIds.filter((id) => !validProfileUserIds.has(id));
  if (remainingIds.length > 0) {
    const pendingInvRows = await db
      .select({ id: invitations.id, email: invitations.email })
      .from(invitations)
      .where(
        and(
          inArray(invitations.id, remainingIds),
          eq(invitations.status, "pending")
        )
      );
    const validInvIds = new Set(pendingInvRows.map((i) => i.id));

    const pendingTaskInvRows = await db
      .select({ id: taskCollaboratorInvitations.id, email: taskCollaboratorInvitations.email })
      .from(taskCollaboratorInvitations)
      .where(inArray(taskCollaboratorInvitations.id, remainingIds));
    const validTaskInvIds = new Set(pendingTaskInvRows.map((i) => i.id));

    const stillMissing = remainingIds.filter(
      (id) => !validInvIds.has(id) && !validTaskInvIds.has(id)
    );

    if (stillMissing.length > 0) {
      return "One or more collaborators were not found";
    }
  }

  if (orgId && validProfileUserIds.size > 0) {
    const memberRows = await db
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(
        and(
          inArray(memberships.userId, Array.from(validProfileUserIds)),
          eq(memberships.status, "active")
        )
      );
    const validMemberUserIds = new Set(memberRows.map((m) => m.userId));
    if (validMemberUserIds.size !== validProfileUserIds.size) {
      return "One or more collaborators are not members of this organization";
    }
  }

  return null;
}

/**
 * Replace all collaborator links for a task (delete missing + insert new).
 */
export async function syncTaskCollaborators(
  db: DbExecutor,
  taskId: string,
  userIds: string[],
  notes?: string | null,
  actorUserId?: string
): Promise<void> {
  const uniqueIds = [...new Set(userIds.filter(Boolean))];

  const emailIds = uniqueIds
    .filter((id) => id.startsWith("pending-") || id.includes("@"))
    .map((id) => id.replace(/^pending-/, "").toLowerCase());

  const potentialUuidIds = uniqueIds.filter(
    (id) => !id.startsWith("pending-") && !id.includes("@")
  );

  const profileRows = potentialUuidIds.length > 0
    ? await db
        .select({ userId: profiles.userId, email: profiles.email })
        .from(profiles)
        .where(inArray(profiles.userId, potentialUuidIds))
    : [];
  const activeProfileUserIds = new Set(profileRows.map((p) => p.userId));
  const activeProfileEmailByUserId = new Map(profileRows.map((p) => [p.userId, p.email]));

  const pendingUserInvs = potentialUuidIds.length > 0
    ? await db
        .select({ id: invitations.id, email: invitations.email, invitedByUserId: invitations.invitedByUserId, status: invitations.status })
        .from(invitations)
        .where(inArray(invitations.id, potentialUuidIds))
    : [];

  const pendingTaskInvs = potentialUuidIds.length > 0
    ? await db
        .select({ id: taskCollaboratorInvitations.id, email: taskCollaboratorInvitations.email, invitedByUserId: taskCollaboratorInvitations.invitedByUserId })
        .from(taskCollaboratorInvitations)
        .where(inArray(taskCollaboratorInvitations.id, potentialUuidIds))
    : [];

  const activeIdsToInsert = potentialUuidIds.filter((id) => activeProfileUserIds.has(id));

  // 1. Sync active taskCollaborators
  await db.delete(taskCollaborators).where(eq(taskCollaborators.taskId, taskId));
  await db.delete(taskCollaboratorInvitations).where(eq(taskCollaboratorInvitations.taskId, taskId));

  if (activeIdsToInsert.length > 0) {
    await db.insert(taskCollaborators).values(
      activeIdsToInsert.map((userId) => ({
        taskId,
        userId,
        notes: notes ?? null,
      }))
    );
  }

  // 2. Sync pending taskCollaboratorInvitations
  const pendingEmailsToInsert = new Set<string>(emailIds);
  for (const inv of pendingUserInvs) {
    if (inv.email) pendingEmailsToInsert.add(inv.email.toLowerCase());
  }
  for (const tinv of pendingTaskInvs) {
    if (tinv.email) pendingEmailsToInsert.add(tinv.email.toLowerCase());
  }

  if (activeIdsToInsert.length > 0) {
    const activeEmails = activeIdsToInsert
      .map((uid) => activeProfileEmailByUserId.get(uid))
      .filter(Boolean) as string[];
    if (activeEmails.length > 0) {
      const activePendingInvs = await db
        .select({ email: invitations.email })
        .from(invitations)
        .where(
          and(
            inArray(invitations.email, activeEmails),
            eq(invitations.status, "pending")
          )
        );
      for (const pi of activePendingInvs) {
        pendingEmailsToInsert.add(pi.email.toLowerCase());
      }
    }
  }

  for (const email of pendingEmailsToInsert) {
    await db
      .insert(taskCollaboratorInvitations)
      .values({
        taskId,
        email,
        invitedByUserId: actorUserId ?? null,
      })
      .onConflictDoNothing();
  }
}

/**
 * Load collaborator links for many tasks, grouped by task id (sorted by display name).
 */
export async function loadTaskCollaboratorsByTaskIds(
  db: DbExecutor,
  taskIds: string[]
): Promise<Map<string, TaskCollaboratorLite[]>> {
  const map = new Map<string, TaskCollaboratorLite[]>();
  if (taskIds.length === 0) return map;

  const rows = await db
    .select({
      taskId: taskCollaborators.taskId,
      userId: taskCollaborators.userId,
      notes: taskCollaborators.notes,
      displayName: profiles.displayName,
      avatarUrl: profiles.avatarUrl,
      email: profiles.email,
      phoneNumber: profiles.phoneNumber,
    })
    .from(taskCollaborators)
    .leftJoin(profiles, eq(profiles.userId, taskCollaborators.userId))
    .where(inArray(taskCollaborators.taskId, taskIds));

  for (const row of rows) {
    const list = map.get(row.taskId) ?? [];
    list.push({
      userId: row.userId,
      displayName: row.displayName,
      avatarUrl: row.avatarUrl,
      email: row.email,
      phoneNumber: row.phoneNumber,
      notes: row.notes,
      isPending: false,
    });
    map.set(row.taskId, list);
  }

  // Also include pending task collaborator invitations (invited by email, pending acceptance)
  const pendingRows = await db
    .select({
      taskId: taskCollaboratorInvitations.taskId,
      email: taskCollaboratorInvitations.email,
      userId: profiles.userId,
      displayName: profiles.displayName,
      avatarUrl: profiles.avatarUrl,
      phoneNumber: profiles.phoneNumber,
    })
    .from(taskCollaboratorInvitations)
    .leftJoin(profiles, eq(profiles.email, taskCollaboratorInvitations.email))
    .where(inArray(taskCollaboratorInvitations.taskId, taskIds));

  for (const row of pendingRows) {
    const list = map.get(row.taskId) ?? [];
    if (!list.some((c) => c.email?.toLowerCase() === row.email.toLowerCase())) {
      list.push({
        userId: row.userId || `pending-${row.email}`,
        displayName: row.displayName || row.email.split("@")[0],
        avatarUrl: row.avatarUrl ?? null,
        email: row.email,
        phoneNumber: row.phoneNumber ?? null,
        notes: null,
        isPending: true,
      });
      map.set(row.taskId, list);
    }
  }

  for (const [, list] of map) {
    list.sort((a, b) =>
      (a.displayName ?? a.userId).localeCompare(b.displayName ?? b.userId)
    );
  }

  return map;
}

/**
 * Load raw collaborator user ids for a single task (no profile join).
 */
export async function loadCollaboratorUserIdsForTask(
  db: DbExecutor,
  taskId: string
): Promise<string[]> {
  const rows = await db
    .select({ userId: taskCollaborators.userId })
    .from(taskCollaborators)
    .where(eq(taskCollaborators.taskId, taskId));
  return rows.map((r) => r.userId);
}

/**
 * Computes the unified list of collaborator user IDs to persist on a task when a user updates collaborators,
 * ensuring multi-tier hierarchies are strictly preserved.
 */
export function computeMergedCollaboratorUserIds(params: {
  callerUserId: string;
  isCallerCollaborator: boolean;
  newCollaboratorUserIds: string[];
  existingCollaboratorUserIds: string[];
  inviterMap: Map<string, string>;
  regularOrgMemberIds: Set<string>;
}): string[] {
  const {
    callerUserId,
    isCallerCollaborator,
    newCollaboratorUserIds,
    existingCollaboratorUserIds,
    inviterMap,
    regularOrgMemberIds,
  } = params;

  if (isCallerCollaborator) {
    // Caller is a Collaborator (Tier 2/3):
    // Preserves upstream collaborators (including caller themselves) and any collaborators not invited by caller.
    const preservedCollabs = existingCollaboratorUserIds.filter((uid) => {
      if (uid === callerUserId) return true;
      const inviter = inviterMap.get(uid);
      return inviter !== callerUserId;
    });

    if (
      existingCollaboratorUserIds.includes(callerUserId) &&
      !preservedCollabs.includes(callerUserId)
    ) {
      preservedCollabs.push(callerUserId);
    }

    return [...new Set([...preservedCollabs, ...newCollaboratorUserIds])];
  } else {
    // Caller is an Org Member / Owner (Tier 1):
    // Preserves downstream sub-collaborators whose inviter is still among the direct collaborators.
    const directCollabUserIds = new Set(newCollaboratorUserIds);
    const preservedSubCollabs = existingCollaboratorUserIds.filter((uid) => {
      const inviter = inviterMap.get(uid);
      if (inviter && !regularOrgMemberIds.has(inviter)) {
        return directCollabUserIds.has(inviter);
      }
      return false;
    });

    return [...new Set([...newCollaboratorUserIds, ...preservedSubCollabs])];
  }
}

/**
 * Filters visible collaborators for a specific tier/user on the board.
 */
export function filterVisibleCollaboratorsForTier(params: {
  collaborators: TaskCollaboratorLite[];
  currentUserId: string;
  isCollaboratorRole: boolean;
  isSubCollaborator?: boolean;
  delegatorUserId?: string | null;
  inviterMap: Map<string, string>;
  regularOrgMemberIds: Set<string>;
}): TaskCollaboratorLite[] {
  const {
    collaborators,
    currentUserId,
    isCollaboratorRole,
    isSubCollaborator,
    delegatorUserId,
    inviterMap,
    regularOrgMemberIds,
  } = params;

  if (!isCollaboratorRole) {
    // Main Owner / Org Member (Tier 1):
    // Only sees direct collaborators (invited by regular org members or direct members).
    // Sub-collaborators (invited by other collaborators) are hidden.
    return collaborators.filter((c) => {
      if (c.userId === currentUserId) return false;
      const inviter = inviterMap.get(c.userId);
      if (inviter && !regularOrgMemberIds.has(inviter)) {
        return false;
      }
      return true;
    });
  } else if (isSubCollaborator && delegatorUserId) {
    // Sub-collaborator (Tier 3+):
    // Sees only collaborators they invited (excluding themselves and their delegator).
    return collaborators.filter((c) => {
      if (c.userId === currentUserId || c.userId === delegatorUserId) return false;
      const inviter = inviterMap.get(c.userId);
      return inviter === currentUserId;
    });
  } else {
    // Direct Collaborator (Tier 2):
    // Sees collaborators invited by them.
    return collaborators.filter((c) => {
      if (c.userId === currentUserId) return false;
      const inviter = inviterMap.get(c.userId);
      return inviter === currentUserId;
    });
  }
}

/**
 * Filters visible assignees for a specific tier/user on the board.
 */
export function filterVisibleAssigneesForTier(params: {
  mergedAssignees: Array<{
    userId: string;
    displayName: string | null;
    avatarUrl: string | null;
    isUpstreamLocked?: boolean;
  }>;
  currentUserId: string;
  isCollaboratorRole: boolean;
  isSubCollaborator?: boolean;
  delegatorUserId?: string | null;
  inviterMap: Map<string, string>;
  regularOrgMemberIds: Set<string>;
}): Array<{
  userId: string;
  displayName: string | null;
  avatarUrl: string | null;
  isUpstreamLocked?: boolean;
}> {
  const {
    mergedAssignees,
    currentUserId,
    isCollaboratorRole,
    isSubCollaborator,
    delegatorUserId,
    inviterMap,
    regularOrgMemberIds,
  } = params;

  if (!isCollaboratorRole) {
    return mergedAssignees.filter((a) => {
      if (regularOrgMemberIds.has(a.userId)) return true;
      const inviter = inviterMap.get(a.userId);
      if (inviter && !regularOrgMemberIds.has(inviter)) {
        return false;
      }
      return true;
    });
  } else if (isSubCollaborator && delegatorUserId) {
    return mergedAssignees.filter(
      (a) => a.userId === currentUserId || a.userId === delegatorUserId
    );
  } else {
    return mergedAssignees;
  }
}

/**
 * Evaluates whether an escalation record is visible to a user.
 * Escalation records and messages are strictly confidential between the sender and the recipient only.
 */
export function canUserViewEscalation(params: {
  callerUserId: string;
  isCustomer?: boolean;
  isCollaboratorRole?: boolean;
  escalationSenderUserId: string;
  escalationRecipientUserId: string;
  regularOrgMemberIds?: Set<string>;
}): boolean {
  const {
    callerUserId,
    escalationSenderUserId,
    escalationRecipientUserId,
  } = params;

  return (
    escalationSenderUserId === callerUserId ||
    escalationRecipientUserId === callerUserId
  );
}

