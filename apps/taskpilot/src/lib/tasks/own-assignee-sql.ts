import { sql } from "drizzle-orm";

/**
 * SQL twin of filterAssigneesForRelationship for the task's own organization: the assignment
 * rows that organization made (no delegation edge; source org unset or the task's org).
 * A collaborator organization's internal assignees are its own business and never appear in the
 * owner's reports, workload or "unassigned" counts. Expects aliases `ta` (task_assignees) and
 * `t` (tasks).
 */
export const ownOrgAssigneeSql = sql`(ta.delegation_id IS NULL AND (ta.source_org_id IS NULL OR ta.source_org_id = t.org_id))`;

/** The same rule for rows already loaded (owner org of the task given). */
export function isOwnOrgAssignee(a: { delegationId?: string | null; sourceOrgId?: string | null }, taskOrgId: string | null): boolean {
  return !a.delegationId && (!a.sourceOrgId || a.sourceOrgId === taskOrgId);
}
