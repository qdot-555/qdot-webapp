import { and, eq, sql, type AnyColumn, type SQL } from "drizzle-orm";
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
 * SQL condition: the delegation edge `edgeId` is live — the one rule for whether an
 * edge grants its recipient access, at every entry point. The edge is active with no
 * revoked_at, and walking up its parents only through active, non-revoked edges of
 * the same task reaches a root. A revoked ancestor, a parent on another task, a
 * missing parent or a cycle all stop the walk before a root, so the edge is not live.
 * One correlated query per candidate row (no extra round trips); the walk follows the
 * primary key upward. In-memory twin: isLiveDelegationNode.
 */
export function liveDelegationEdgeCondition(edgeId: SQL | AnyColumn): SQL {
  return sql`exists (
    select 1 from task_delegations live_e
    where live_e.id = ${edgeId}
      and live_e.status = 'active'
      and live_e.revoked_at is null
      and (
        with recursive chain(id, parent_id) as (
          select live_e.id, live_e.parent_delegation_id
          union
          select p.id, p.parent_delegation_id
          from task_delegations p
          join chain c on p.id = c.parent_id
          where p.task_id = live_e.task_id
            and p.status = 'active'
            and p.revoked_at is null
        )
        select coalesce(bool_or(c.parent_id is null), false) from chain c
      )
  )`;
}

/**
 * SQL condition: the current user is an assignee on `tasks.id` OR belongs to an org
 * that `tasks.id` is live-delegated to.
 */
export function taskCollaboratorVisibilityCondition(userId: string): SQL {
  return sql`(
    exists (
      select 1 from ${taskAssignees} ta
      where ta.task_id = ${tasks.id}
        and ta.user_id = ${userId}::uuid
    )
    or exists (
      select 1 from memberships m
      where m.user_id = ${userId}::uuid
        and m.status = 'active'
        and ${taskDelegatedToOrgCondition(sql`m.org_id`)}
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
 * SQL condition: `tasks.id` is delegated to `orgId` (a uuid, or an SQL column such as
 * `m.org_id`) through a live edge — see liveDelegationEdgeCondition.
 */
/**
 * A stopped collaboration its partner had accepted (migration 0077): a root edge, now revoked,
 * on a collaboration subtask, whose history shows it went active. It stays the partner's
 * read-only record (task-access.ts).
 */
export function acceptedCollaborationRecordCondition(edgeId: SQL | AnyColumn): SQL {
  return sql`exists (
    select 1 from task_delegations rec_e
    join tasks rec_t on rec_t.id = rec_e.task_id
    where rec_e.id = ${edgeId}
      and rec_e.status = 'revoked'
      and rec_e.parent_delegation_id is null
      and rec_t.parent_task_id is not null
      and exists (
        select 1 from task_delegation_events rec_ev
        where rec_ev.delegation_id = rec_e.id and rec_ev.event = 'status_changed' and rec_ev.to_status = 'active'
      )
  )`;
}

/** Tasks delegated to `orgId` over a live edge, or kept as its record of a stopped collaboration. */
export function taskDelegatedToOrgOrRecordCondition(orgId: string | SQL): SQL {
  const org = typeof orgId === "string" ? sql`${orgId}::uuid` : orgId;
  return sql`exists (
    select 1 from task_delegations td
    where td.task_id = ${tasks.id}
      and td.delegated_to_org_id = ${org}
      and (${liveDelegationEdgeCondition(sql`td.id`)} or ${acceptedCollaborationRecordCondition(sql`td.id`)})
  )`;
}

export function taskDelegatedToOrgCondition(orgId: string | SQL): SQL {
  const org = typeof orgId === "string" ? sql`${orgId}::uuid` : orgId;
  return sql`exists (
    select 1 from task_delegations td
    where td.task_id = ${tasks.id}
      and td.delegated_to_org_id = ${org}
      and ${liveDelegationEdgeCondition(sql`td.id`)}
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

