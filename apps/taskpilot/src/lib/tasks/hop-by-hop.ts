import { inArray, or } from "drizzle-orm";
import { memberships, contractorRoster } from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";

/**
 * @deprecated (Phase 5 Legacy Migration)
 * Builds an inviter map scoped only to the relevant organization(s) and users.
 * Replaces global table scans of `contractor_roster`.
 * SUPERSEDED by canonical `task_delegations` architecture.
 */
export async function buildScopedInviterMap(
  db: DbExecutor,
  orgIds: string[],
  userIds?: string[]
): Promise<Map<string, string>> {
  const inviterMap = new Map<string, string>();
  if (orgIds.length === 0 && (!userIds || userIds.length === 0)) return inviterMap;

  // 1. Memberships
  let membershipQuery = db
    .select({ userId: memberships.userId, invitedByUserId: memberships.invitedByUserId })
    .from(memberships);
  
  if (orgIds.length > 0) {
    membershipQuery = membershipQuery.where(inArray(memberships.orgId, orgIds)) as any;
  }
  
  const membershipRows = await membershipQuery;
  for (const m of membershipRows) {
    if (m.invitedByUserId) inviterMap.set(m.userId, m.invitedByUserId);
  }

  // 2. Contractor Roster (scoped to specific inviters if possible, or we fetch all relevant to these orgs)
  let rosterQuery = db
    .select({
      contractorUserId: contractorRoster.contractorUserId,
      collaboratorUserId: contractorRoster.collaboratorUserId,
    })
    .from(contractorRoster);

  if (userIds && userIds.length > 0) {
    rosterQuery = rosterQuery.where(
      or(
        inArray(contractorRoster.contractorUserId, userIds),
        inArray(contractorRoster.collaboratorUserId, userIds)
      )
    ) as any;
  } else if (orgIds.length > 0) {
      // If we only have orgIds, we need to find members of those orgs first
      const orgMembers = await db.select({ userId: memberships.userId }).from(memberships).where(inArray(memberships.orgId, orgIds));
      const memberIds = orgMembers.map(m => m.userId);
      if (memberIds.length > 0) {
          rosterQuery = rosterQuery.where(
              or(
                  inArray(contractorRoster.contractorUserId, memberIds),
                  inArray(contractorRoster.collaboratorUserId, memberIds)
              )
          ) as any;
      }
  }

  const rosterRows = await rosterQuery;
  for (const r of rosterRows) {
    if (r.collaboratorUserId && !inviterMap.has(r.collaboratorUserId)) {
      inviterMap.set(r.collaboratorUserId, r.contractorUserId);
    }
  }

  return inviterMap;
}
