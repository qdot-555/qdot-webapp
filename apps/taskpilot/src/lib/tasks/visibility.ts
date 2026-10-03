import { and, eq, sql, type SQL } from "drizzle-orm";
import { canViewAllTasks, type OrgMembershipRole } from "@/lib/auth/roles";
import { taskAssignees, taskCollaborators, mentions, tasks } from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";

/**
 * SQL condition: the current user is an assignee, collaborator, or mentioned on `tasks.id`.
 * Intended for use alongside a board/workspace filter on the `tasks` table.
 */
export function taskAssigneeVisibilityCondition(userId: string): SQL {
  return sql`(
    exists (
      select 1 from ${taskAssignees} ta
      where ta.task_id = ${tasks.id}
        and ta.user_id = ${userId}::uuid
    )
    or exists (
      select 1 from ${taskCollaborators} tc
      where tc.task_id = ${tasks.id}
        and tc.user_id = ${userId}::uuid
    )
    or exists (
      select 1 from ${mentions} m
      where m.task_id = ${tasks.id}
        and m.mentioned_user_id = ${userId}::uuid
    )
  )`;
}

/**
 * Combine a base task filter with assignee/collaborator visibility when the role is restricted.
 * Owners/admins get `base` unchanged; members/viewers/collaborators must be an assignee or collaborator.
 */
export function restrictTasksWhere(args: {
  role: OrgMembershipRole;
  userId: string;
  base: SQL | undefined;
}): SQL | undefined {
  const { role, userId, base } = args;
  if (canViewAllTasks(role)) return base;
  const assigneeCond = taskAssigneeVisibilityCondition(userId);
  return base ? and(base, assigneeCond) : assigneeCond;
}

/**
 * Single-task gate: owners/admins always true; otherwise requires a task_assignees, task_collaborators, or mentions row.
 */
export async function canUserViewTask(
  db: DbExecutor,
  args: { taskId: string; userId: string; role: OrgMembershipRole }
): Promise<boolean> {
  const { taskId, userId, role } = args;
  if (canViewAllTasks(role)) return true;

  const [row] = await db
    .select({ userId: taskAssignees.userId })
    .from(taskAssignees)
    .where(and(eq(taskAssignees.taskId, taskId), eq(taskAssignees.userId, userId)))
    .limit(1);

  if (row) return true;

  const [collabRow] = await db
    .select({ userId: taskCollaborators.userId })
    .from(taskCollaborators)
    .where(and(eq(taskCollaborators.taskId, taskId), eq(taskCollaborators.userId, userId)))
    .limit(1);

  if (collabRow) return true;

  const [mentionRow] = await db
    .select({ id: mentions.id })
    .from(mentions)
    .where(and(eq(mentions.taskId, taskId), eq(mentions.mentionedUserId, userId)))
    .limit(1);

  return Boolean(mentionRow);
}
