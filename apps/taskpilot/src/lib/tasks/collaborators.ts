import { and, eq, inArray, or, sql } from "drizzle-orm";
import { memberships, profiles, taskCollaborators, invitations, tasks, contractorRoster } from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";
import type { OrgMembershipRole } from "@/lib/auth/roles";

export type TaskCollaboratorLite = {
  userId: string;
  displayName: string | null;
  email: string | null;
  avatarUrl: string | null;
  phoneNumber?: string | null;
  notes?: string | null;
  isPending?: boolean;
  invitedByUserId?: string | null;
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
  if (pendingEmailIds.length > 0) {
    return "Invite new collaborators by email first";
  }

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
          orgId ? eq(invitations.orgId, orgId) : sql`1=1`,
          eq(invitations.status, "pending")
        )
      );
    const validInvIds = new Set(pendingInvRows.map((i) => i.id));

    const stillMissing = remainingIds.filter(
      (id) => !validInvIds.has(id)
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
          eq(memberships.orgId, orgId),
          inArray(memberships.userId, Array.from(validProfileUserIds)),
          eq(memberships.status, "active")
        )
      );
    const validMemberUserIds = new Set(memberRows.map((m) => m.userId));
    if (validMemberUserIds.size !== validProfileUserIds.size) {
      const missingUserIds = Array.from(validProfileUserIds).filter(
        (uid) => !validMemberUserIds.has(uid)
      );
      if (missingUserIds.length > 0) {
        const rosterRows = await db
          .select({
            collaboratorUserId: contractorRoster.collaboratorUserId,
            contractorUserId: contractorRoster.contractorUserId,
          })
          .from(contractorRoster)
          .where(inArray(contractorRoster.collaboratorUserId, missingUserIds));

        for (const r of rosterRows) {
          if (r.collaboratorUserId) {
            await db
              .insert(memberships)
              .values({
                orgId,
                userId: r.collaboratorUserId,
                role: "collaborator",
                status: "active",
                invitedByUserId: r.contractorUserId,
              })
              .onConflictDoNothing();
            validMemberUserIds.add(r.collaboratorUserId);
          }
        }
      }

      if (validMemberUserIds.size !== validProfileUserIds.size) {
        return "One or more collaborators are not members of this organization";
      }
    }
  }

  return null;
}

/**
 * Computes the unified list of collaborator user IDs to persist on a task when a user updates collaborators,
 * ensuring multi-tier hierarchies are strictly preserved.
 */
function isDescendantOf(targetId: string, ancestorId: string, inviterMap: Map<string, string>): boolean {
  let curr = inviterMap.get(targetId);
  const seen = new Set<string>();
  while (curr && !seen.has(curr)) {
    if (curr === ancestorId) return true;
    seen.add(curr);
    curr = inviterMap.get(curr);
  }
  return false;
}

/**
 * @deprecated (Phase 5 Legacy Migration)
 * Computes merged collaborator user IDs for legacy individual-user hierarchy.
 * SUPERSEDED by canonical `task_delegations` architecture.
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
  } = params;

  // 1. Any collaborator who is NOT a descendant of callerUserId is preserved (e.g. upstream collaborators & caller)
  const keptNonDescendants = existingCollaboratorUserIds.filter((uid) => {
    if (uid === callerUserId) return true;
    return !isDescendantOf(uid, callerUserId, inviterMap);
  });

  if (
    isCallerCollaborator &&
    existingCollaboratorUserIds.includes(callerUserId) &&
    !keptNonDescendants.includes(callerUserId)
  ) {
    keptNonDescendants.push(callerUserId);
  }

  // 2. Direct choices made by caller
  const directChoices = new Set(newCollaboratorUserIds);

  // 3. For any descendant of callerUserId, preserve them only if their parent is kept
  const keptDescendants = new Set<string>(directChoices);
  let newlyKept = true;
  while (newlyKept) {
    newlyKept = false;
    for (const uid of existingCollaboratorUserIds) {
      if (!keptDescendants.has(uid) && isDescendantOf(uid, callerUserId, inviterMap)) {
        const parent = inviterMap.get(uid);
        if (parent && keptDescendants.has(parent)) {
          keptDescendants.add(uid);
          newlyKept = true;
        }
      }
    }
  }

  return [...new Set([...keptNonDescendants, ...keptDescendants])];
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
      const inviter = c.invitedByUserId ?? inviterMap.get(c.userId);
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
      const inviter = c.invitedByUserId ?? inviterMap.get(c.userId);
      return inviter === currentUserId;
    });
  } else {
    // Direct Collaborator (Tier 2):
    // Sees collaborators invited by them.
    return collaborators.filter((c) => {
      if (c.userId === currentUserId) return false;
      const inviter = c.invitedByUserId ?? inviterMap.get(c.userId);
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

