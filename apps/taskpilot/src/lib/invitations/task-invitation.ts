import { and, desc, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";
import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { DbExecutor } from "@/lib/clone/db-executor";
import { taskDelegations, tasks } from "@/db/schema";
import type { LifecycleDb } from "@/lib/tasks/delegation-service";
import { acceptCollaboration, createCollaboration } from "@/lib/tasks/collaboration-service";

/**
 * The task a collaborator invitation travels with (migration 0076).
 *
 * When an organization invites, from a task, an email that has no organization yet, the
 * invitation remembers the task; once the invitee's organization exists and the partnership is
 * approved, the task is delegated and accepted in the same step (one invitation, one answer).
 *
 * The columns are a separate view of `invitations`, deliberately not part of `@/db/schema`:
 * Drizzle names every schema column in an INSERT, so declaring them there would break every
 * invitation insert on a database the migration has not reached yet. Until it has, an
 * invitation from a task is an ordinary partnership invitation (the task can be delegated by
 * hand afterwards). Values come only from the server-validated task, never from the request.
 */
const invitationTask = pgTable("invitations", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id"),
  email: text("email"),
  role: text("role"),
  status: text("status"),
  invitedByUserId: uuid("invited_by_user_id"),
  acceptedByUserId: uuid("accepted_by_user_id"),
  createdAt: timestamp("created_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  taskId: uuid("task_id"),
  parentDelegationId: uuid("parent_delegation_id"),
});

type RawExecutor = DbExecutor & { execute(query: ReturnType<typeof sql>): Promise<unknown> };

const RECHECK_MS = 60_000;
let known: { at: number; available: boolean } | null = null;

/** Whether the database has the invitation task columns (cached; a missing result is re-checked). */
export async function taskInvitationAvailable(db: DbExecutor): Promise<boolean> {
  if (known?.available) return true;
  if (known && Date.now() - known.at < RECHECK_MS) return false;
  const rows = (await (db as RawExecutor).execute(sql`
    select count(*)::int as n from information_schema.columns
    where table_schema = current_schema() and table_name = 'invitations'
      and column_name in ('task_id', 'parent_delegation_id')
  `)) as Array<{ n: number }>;
  const available = Number(Array.from(rows)[0]?.n ?? 0) === 2;
  known = { at: Date.now(), available };
  return available;
}

/** Test hook: forget the cached capability. */
export function resetTaskInvitationCapability(): void {
  known = null;
}

/** Remembers the task on an invitation just created. Returns whether it was recorded. */
export async function recordInvitationTask(
  db: DbExecutor,
  invitationId: string,
  task: { taskId: string; parentDelegationId: string | null }
): Promise<boolean> {
  if (!(await taskInvitationAvailable(db))) return false;
  await db
    .update(invitationTask)
    .set({ taskId: task.taskId, parentDelegationId: task.parentDelegationId })
    .where(eq(invitationTask.id, invitationId));
  return true;
}

/** The task an invitation travels with (null when none, or before the migration). */
export async function loadInvitationTask(
  db: DbExecutor,
  invitationId: string
): Promise<{ taskId: string; parentDelegationId: string | null } | null> {
  if (!(await taskInvitationAvailable(db))) return null;
  const [row] = await db
    .select({ taskId: invitationTask.taskId, parentDelegationId: invitationTask.parentDelegationId })
    .from(invitationTask)
    .where(eq(invitationTask.id, invitationId))
    .limit(1);
  return row?.taskId ? { taskId: row.taskId, parentDelegationId: row.parentDelegationId } : null;
}

export type PendingTaskInvitation = { id: string; email: string; createdAt: string; expiresAt: string | null };

/** Unanswered email invitations an organization sent from a task (shown as "Invitation pending"). */
export async function listPendingTaskInvitations(
  db: DbExecutor,
  args: { taskId: string; orgId: string }
): Promise<PendingTaskInvitation[]> {
  if (!(await taskInvitationAvailable(db))) return [];
  const rows = await db
    .select({
      id: invitationTask.id,
      email: invitationTask.email,
      createdAt: invitationTask.createdAt,
      expiresAt: invitationTask.expiresAt,
    })
    .from(invitationTask)
    .where(
      and(
        eq(invitationTask.taskId, args.taskId),
        eq(invitationTask.orgId, args.orgId),
        eq(invitationTask.role, "collaborator"),
        eq(invitationTask.status, "pending"),
        isNull(invitationTask.archivedAt),
        gt(invitationTask.expiresAt, new Date())
      )
    )
    .orderBy(desc(invitationTask.createdAt));
  return rows.map((r) => ({
    id: r.id,
    email: r.email ?? "",
    createdAt: (r.createdAt ?? new Date()).toISOString(),
    expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
  }));
}

/**
 * Starts the invitation's collaboration with the invitee's organization and accepts it, once the
 * two organizations are partners. The inviter must still be allowed to collaborate from the task
 * and the invitee must be an owner/admin of their organization; otherwise nothing is shared (or
 * it stays pending, for their owner/admin to answer) and nothing else changes.
 */
export async function completeTaskInvitation(
  db: LifecycleDb,
  args: { invitationId: string; inviterOrgId: string; inviterUserId: string; recipientOrgId: string; recipientUserId: string }
): Promise<{ delegationId: string; status: "active" | "pending" } | null> {
  const task = await loadInvitationTask(db, args.invitationId);
  if (!task) return null;

  // Already collaborating with this organization on the task (e.g. accepted twice): nothing to do.
  const [existing] = await db
    .select({ id: taskDelegations.id, status: taskDelegations.status })
    .from(taskDelegations)
    .innerJoin(tasks, eq(tasks.id, taskDelegations.taskId))
    .where(
      and(
        eq(tasks.parentTaskId, task.taskId),
        eq(taskDelegations.delegatedByOrgId, args.inviterOrgId),
        eq(taskDelegations.delegatedToOrgId, args.recipientOrgId),
        sql`${taskDelegations.status} in ('pending', 'active')`
      )
    )
    .limit(1);
  if (existing) return { delegationId: existing.id, status: existing.status === "active" ? "active" : "pending" };

  const created = await createCollaboration(db, {
    parentTaskId: task.taskId,
    actorUserId: args.inviterUserId,
    actingOrgId: args.inviterOrgId,
    targetOrgId: args.recipientOrgId,
  });
  if (!created.ok) {
    console.warn("[task-invitation] collaboration not started:", created.code);
    return null;
  }
  const accepted = await acceptCollaboration(db, {
    delegationId: created.data.delegation.id,
    actorUserId: args.recipientUserId,
  });
  return { delegationId: created.data.delegation.id, status: accepted.ok ? "active" : "pending" };
}

/**
 * Invitations from a task that this user accepted before having an organization: the task is
 * handed over as soon as they create one (only invitations that carry a task; plain partnership
 * invitations are unchanged).
 */
export async function acceptedTaskInvitationsAwaitingOrg(
  db: DbExecutor,
  userId: string
): Promise<Array<{ id: string; orgId: string; invitedByUserId: string }>> {
  if (!(await taskInvitationAvailable(db))) return [];
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const rows = await db
    .select({ id: invitationTask.id, orgId: invitationTask.orgId, invitedByUserId: invitationTask.invitedByUserId })
    .from(invitationTask)
    .where(
      and(
        eq(invitationTask.acceptedByUserId, userId),
        eq(invitationTask.role, "collaborator"),
        eq(invitationTask.status, "accepted"),
        isNotNull(invitationTask.taskId),
        gt(invitationTask.acceptedAt, since)
      )
    );
  return rows.filter((r): r is { id: string; orgId: string; invitedByUserId: string } => Boolean(r.orgId && r.invitedByUserId));
}

/**
 * An open (pending, unexpired) collaborator invitation from `orgId` to `email` for the same task
 * (or, with no task, one that carries none). Inviting the same person again re-sends it instead
 * of adding a duplicate; a different task needs its own invitation (one task per invitation).
 */
export async function findOpenCollaboratorInvitation(
  db: DbExecutor,
  args: { orgId: string; email: string; taskId: string | null }
): Promise<{ id: string } | null> {
  const withTasks = await taskInvitationAvailable(db);
  const [row] = await db
    .select({ id: invitationTask.id })
    .from(invitationTask)
    .where(
      and(
        eq(invitationTask.orgId, args.orgId),
        eq(invitationTask.email, args.email),
        eq(invitationTask.role, "collaborator"),
        eq(invitationTask.status, "pending"),
        gt(invitationTask.expiresAt, new Date()),
        withTasks ? (args.taskId ? eq(invitationTask.taskId, args.taskId) : isNull(invitationTask.taskId)) : undefined
      )
    )
    .orderBy(desc(invitationTask.createdAt))
    .limit(1);
  return row ?? null;
}
