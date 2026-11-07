import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { columns, memberships, organizations, profiles, taskDelegationEvents, taskDelegations, tasks } from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";
import { createNotifications } from "@/lib/notifications/create";
import { DELEGATION_MANAGER_ROLES } from "@/lib/tasks/delegation-service";
import { fail, loadOpenEdge, type CollaborationResult } from "@/lib/tasks/collaboration-service";
import { describeFields } from "@/lib/tasks/collaboration-update-fields";

// The history of one collaboration (task_delegation_events, append-only) as both of its
// organizations read it, and the column moves that feed it.

/** The collaboration's root edge, whatever its status (an ended one is still the pair's record). */
async function loadRootEdge(db: DbExecutor, subtaskId: string) {
  const [edge] = await db
    .select()
    .from(taskDelegations)
    .where(and(eq(taskDelegations.taskId, subtaskId), isNull(taskDelegations.parentDelegationId)))
    .orderBy(desc(taskDelegations.createdAt))
    .limit(1);
  return edge ?? null;
}

/** Which of the pair's two organizations the user acts for, or null. */
async function pairOrgOf(db: DbExecutor, userId: string, edge: { delegatedByOrgId: string; delegatedToOrgId: string }) {
  const rows = await db
    .select({ orgId: memberships.orgId })
    .from(memberships)
    .where(
      and(
        eq(memberships.userId, userId),
        eq(memberships.status, "active"),
        inArray(memberships.orgId, [edge.delegatedByOrgId, edge.delegatedToOrgId])
      )
    );
  const ids = new Set(rows.map((r) => r.orgId));
  return ids.has(edge.delegatedByOrgId) ? edge.delegatedByOrgId : ids.has(edge.delegatedToOrgId) ? edge.delegatedToOrgId : null;
}

/**
 * A collaboration task moved to another column: recorded in its history, and the other
 * organization's owners and admins are told where it is now. Nothing for an ordinary task.
 * Never throws: the move itself has already happened.
 */
export async function recordCollaborationColumnChange(
  db: DbExecutor,
  args: { taskId: string; actorUserId: string; fromColumnId: string; toColumnId: string }
): Promise<void> {
  if (args.fromColumnId === args.toColumnId) return;
  try {
    const [task] = await db
      .select({ title: tasks.title, boardId: tasks.boardId, parentTaskId: tasks.parentTaskId })
      .from(tasks)
      .where(eq(tasks.id, args.taskId))
      .limit(1);
    if (!task?.parentTaskId) return;
    const edge = await loadOpenEdge(db, args.taskId);
    if (!edge) return;
    const actorOrgId = await pairOrgOf(db, args.actorUserId, edge);
    const names = await db
      .select({ id: columns.id, name: columns.name })
      .from(columns)
      .where(inArray(columns.id, [args.fromColumnId, args.toColumnId]));
    const nameOf = new Map(names.map((c) => [c.id, c.name]));
    const to = nameOf.get(args.toColumnId) ?? "another column";

    await db.insert(taskDelegationEvents).values({
      delegationId: edge.id,
      taskId: args.taskId,
      event: "column_changed",
      actorUserId: args.actorUserId,
      actorOrgId,
      details: { fromColumnId: args.fromColumnId, toColumnId: args.toColumnId, from: nameOf.get(args.fromColumnId) ?? null, to },
    });

    // Only while both sides are working on it, and only to the other side.
    if (edge.status !== "active" || !actorOrgId) return;
    const otherOrgId = actorOrgId === edge.delegatedByOrgId ? edge.delegatedToOrgId : edge.delegatedByOrgId;
    const recipients = await db
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(
        and(
          eq(memberships.orgId, otherOrgId),
          eq(memberships.status, "active"),
          inArray(memberships.role, DELEGATION_MANAGER_ROLES as ["owner", "admin"])
        )
      );
    if (recipients.length === 0) return;
    const [byOrg] = await db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, actorOrgId)).limit(1);
    const byName = byOrg?.name ?? "Your partner";
    await createNotifications(
      recipients.map((r) => ({
        recipientUserId: r.userId,
        type: "collaboration_column_changed",
        title: `${byName} moved the collaboration to ${to}`,
        body: `"${task.title}"`,
        entityType: "task",
        entityId: args.taskId,
        recipientKind: "member" as const,
        meta: { taskId: args.taskId, parentTaskId: task.parentTaskId, boardId: task.boardId, delegationId: edge.id, to },
      }))
    );
  } catch (err) {
    console.warn("[collaborations] column change record warning:", err);
  }
}

type Edit = { from: string | null; to: string | null };

/**
 * Edits to a collaboration task's shared fields (priority, due date, brief) go into the pair's
 * history, so one list holds the whole record. Nothing for an ordinary task, never throws.
 */
export async function recordCollaborationEdits(
  db: DbExecutor,
  args: {
    taskId: string;
    actorUserId: string;
    before: { title: string; description: string | null; priority: string | null; dueDate: Date | null };
    after: { title?: string; description?: string | null; priority?: string; dueDate?: Date | null };
  }
): Promise<void> {
  try {
    const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
    const changes: Record<string, Edit | true> = {};
    const { before, after } = args;
    if (after.priority !== undefined && after.priority !== before.priority) changes.priority = { from: before.priority, to: after.priority };
    if (after.dueDate !== undefined && day(after.dueDate) !== day(before.dueDate)) changes.dueDate = { from: day(before.dueDate), to: day(after.dueDate) };
    if (after.title !== undefined && after.title !== before.title) changes.title = true;
    if (after.description !== undefined && (after.description || null) !== (before.description || null)) changes.description = true;
    if (Object.keys(changes).length === 0) return;

    const [task] = await db.select({ parentTaskId: tasks.parentTaskId }).from(tasks).where(eq(tasks.id, args.taskId)).limit(1);
    if (!task?.parentTaskId) return;
    const edge = await loadOpenEdge(db, args.taskId);
    if (!edge) return;
    await db.insert(taskDelegationEvents).values({
      delegationId: edge.id,
      taskId: args.taskId,
      event: "edited",
      actorUserId: args.actorUserId,
      actorOrgId: await pairOrgOf(db, args.actorUserId, edge),
      details: changes,
    });
  } catch (err) {
    console.warn("[collaborations] edit record warning:", err);
  }
}

export type CollaborationHistoryEntry = {
  id: string;
  at: string;
  /** What happened, in a sentence (without who did it). */
  text: string;
  reason: string | null;
  actorName: string | null;
  actorOrgName: string | null;
};

const STATUS_TEXT: Record<string, string> = {
  pending: "Invitation sent",
  active: "Invitation accepted",
  declined: "Invitation declined",
  revoked: "Collaboration stopped",
};

function describe(e: {
  event: string;
  fromStatus: string | null;
  toStatus: string | null;
  details: unknown;
}): string | null {
  const d = (e.details ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  switch (e.event) {
    case "created":
      return e.toStatus === "on_hold" ? "Collaboration prepared (on hold)" : "Collaboration created";
    case "status_changed":
      if (e.toStatus === "revoked" && e.fromStatus !== "active") return "Invitation withdrawn";
      return STATUS_TEXT[e.toStatus ?? ""] ?? `Status changed to ${e.toStatus}`;
    case "waiting_note_changed":
      return d.waiting_note ? `Waiting note: ${str(d.waiting_note)}` : "Waiting note cleared";
    case "column_changed":
      return `Moved to ${str(d.to)}`;
    case "column_added":
      return `Column "${str(d.name)}" added`;
    case "column_renamed":
      return `Column "${str(d.from)}" renamed to "${str(d.to)}"`;
    case "column_removed":
      return `Column "${str(d.name)}" removed`;
    case "columns_reordered":
      return "Columns reordered";
    case "edited": {
      const parts: string[] = [];
      const edit = (v: unknown) => (v && typeof v === "object" ? (v as { from: string | null; to: string | null }) : null);
      const priority = edit(d.priority);
      if (priority) parts.push(`Priority ${priority.from ?? "none"} → ${priority.to ?? "none"}`);
      const due = edit(d.dueDate);
      if (due) parts.push(due.to ? `Due date ${due.from ?? "none"} → ${due.to}` : "Due date cleared");
      if (d.title) parts.push("Brief title changed");
      if (d.description) parts.push("Brief description changed");
      return parts.length ? parts.join(" · ") : null;
    }
    case "update_received":
      return `Update shared: ${describeFields(Array.isArray(d.fields) ? (d.fields as string[]) : [])}`;
    case "handed_over":
      return `Files handed over (${Number(d.fileCount ?? 0)})`;
    default:
      return null;
  }
}

/**
 * The history of a collaboration, oldest first, for a member of either of its two
 * organizations (also after it ended: it is both sides' record).
 */
export async function listCollaborationHistory(
  db: DbExecutor,
  params: { subtaskId: string; actorUserId: string }
): Promise<CollaborationResult<CollaborationHistoryEntry[]>> {
  const edge = await loadRootEdge(db, params.subtaskId);
  if (!edge) return fail("NOT_A_COLLABORATION", "Collaboration not found");
  if (!(await pairOrgOf(db, params.actorUserId, edge))) {
    return fail("NOT_AUTHORIZED", "Only the two organizations in this collaboration can read its history");
  }
  const rows = await db
    .select({
      id: taskDelegationEvents.id,
      event: taskDelegationEvents.event,
      fromStatus: taskDelegationEvents.fromStatus,
      toStatus: taskDelegationEvents.toStatus,
      reason: taskDelegationEvents.reason,
      details: taskDelegationEvents.details,
      createdAt: taskDelegationEvents.createdAt,
      actorName: profiles.displayName,
      actorEmail: profiles.email,
      actorOrgName: organizations.name,
    })
    .from(taskDelegationEvents)
    .leftJoin(profiles, eq(profiles.userId, taskDelegationEvents.actorUserId))
    .leftJoin(organizations, eq(organizations.id, taskDelegationEvents.actorOrgId))
    .where(eq(taskDelegationEvents.taskId, params.subtaskId))
    .orderBy(asc(taskDelegationEvents.createdAt));

  const out: CollaborationHistoryEntry[] = [];
  for (const r of rows) {
    const text = describe(r);
    if (!text) continue;
    out.push({
      id: r.id,
      at: r.createdAt.toISOString(),
      text,
      reason: r.reason,
      actorName: r.actorName ?? r.actorEmail ?? null,
      actorOrgName: r.actorOrgName,
    });
  }
  return { ok: true, data: out };
}
