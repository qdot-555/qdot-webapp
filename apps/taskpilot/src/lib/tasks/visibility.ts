import { and, eq, sql, type SQL } from "drizzle-orm";
import { canViewAllTasks, type OrgMembershipRole } from "@/lib/auth/roles";
import { taskAssignees, tasks } from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";

/**
 * SQL condition: the current user is an assignee on `tasks.id`.
 * Intended for use alongside a board/workspace filter on the `tasks` table.
 */
export function taskAssigneeVisibilityCondition(userId: string): SQL {
  return sql`exists (
    select 1 from ${taskAssignees} ta
    where ta.task_id = ${tasks.id}
      and ta.user_id = ${userId}::uuid
  )`;
}

/**
 * SQL condition: the current user is an assignee on `tasks.id` OR belongs to an org
 * that has an active task delegation for `tasks.id`.
 */
export function taskCollaboratorVisibilityCondition(userId: string): SQL {
  return sql`(
    exists (
      select 1 from ${taskAssignees} ta
      where ta.task_id = ${tasks.id}
        and ta.user_id = ${userId}::uuid
    )
    or exists (
      select 1 from task_delegations td
      inner join memberships m on m.org_id = td.delegated_to_org_id
      where td.task_id = ${tasks.id}
        and td.status = 'active'
        and m.user_id = ${userId}::uuid
        and m.status = 'active'
    )
  )`;
}

/**
 * Combine a base task filter with assignee visibility when the role is restricted.
 * Owners/admins get `base` unchanged; members/viewers must be an assignee;
 * collaborators can see assigned tasks or tasks delegated to their organization.
 */
export function restrictTasksWhere(args: {
  role: OrgMembershipRole;
  userId: string;
  base: SQL | undefined;
}): SQL | undefined {
  const { role, userId, base } = args;
  if (canViewAllTasks(role)) return base;
  const cond = role === "collaborator"
    ? taskCollaboratorVisibilityCondition(userId)
    : taskAssigneeVisibilityCondition(userId);
  return base ? and(base, cond) : cond;
}

/**
 * SQL condition: `tasks.id` is delegated to `orgId` through an active edge whose
 * ancestors are all active — the delegate rule getTaskRelationshipContext applies
 * to a single task. A live edge left under a revoked parent does not count.
 */
export function taskDelegatedToOrgCondition(orgId: string): SQL {
  return sql`exists (
    select 1 from task_delegations td
    where td.task_id = ${tasks.id}
      and td.delegated_to_org_id = ${orgId}::uuid
      and td.status = 'active'
      and td.revoked_at is null
      and not exists (
        with recursive ancestors(id) as (
          select td.parent_delegation_id
          union
          select p.parent_delegation_id
          from task_delegations p
          join ancestors a on p.id = a.id
          where p.parent_delegation_id is not null
        )
        select 1 from ancestors a
        join task_delegations anc on anc.id = a.id
        where anc.status <> 'active'
      )
  )`;
}

import { getTaskRelationshipContext } from "./task-access";

/**
 * Single-task gate: relationship context, owner/admin, or explicit task assignment row.
 */
export async function canUserViewTask(
  db: DbExecutor,
  args: { taskId: string; userId: string; role?: OrgMembershipRole }
): Promise<boolean> {
  const { taskId, userId, role } = args;

  // 1. Central relationship check via task delegation tree
  try {
    const rel = await getTaskRelationshipContext(db, taskId, userId);
    if (rel) {
      if (rel.canViewTask) return true;
      if (
        rel.relationship === "REVOKED_DELEGATE" ||
        rel.relationship === "DECLINED_DELEGATE" ||
        rel.relationship === "PENDING_DELEGATE" ||
        rel.relationship === "OWNER_ORG_UNASSIGNED" ||
        rel.relationship === "UNRELATED_ORGANIZATION"
      ) {
        return false;
      }
    }
  } catch {
    // Fall through if relationship lookup fails
  }

  // 2. Owner/Admin workspace role check
  if (role && canViewAllTasks(role)) return true;

  // 3. Direct assignment row check on taskAssignees
  const [row] = await db
    .select({ userId: taskAssignees.userId })
    .from(taskAssignees)
    .where(and(eq(taskAssignees.taskId, taskId), eq(taskAssignees.userId, userId)))
    .limit(1);

  return Boolean(row);
}

