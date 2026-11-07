import { and, asc, eq, inArray, sql } from "drizzle-orm";
import {
  boards,
  columns,
  labels,
  organizations,
  taskDelegationEvents,
  taskDelegations,
  taskLabels,
  tasks,
  workspaces,
} from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";
import { logAuditEvent } from "@/lib/audit/log";
import { BACKLOG_COLUMN_KIND, DONE_COLUMN_KIND, pickDefaultBacklogColumn } from "@/lib/tasks/completion";
import {
  DELEGATION_MANAGER_ROLES,
  acceptTaskDelegation,
  declineTaskDelegation,
  isOrgInCollaboratorCircle,
  isUserAuthorizedInOrg,
  lockOrgPair,
  lockTaskDelegations,
  pendingLinkRequest,
  revokeTaskDelegation,
  type DelegationServiceErrorCode,
  type LifecycleDb,
} from "@/lib/tasks/delegation-service";
import type { TaskDelegationNode } from "@/lib/tasks/delegation-tree";

/**
 * Collaboration subtasks (migration 0077). A collaboration between two organizations on a task
 * is a subtask of it: a real task owned by the delegating organization, alone on its own
 * collaboration board, delegated to the partner by one root edge (task_delegations.task_id =
 * the subtask). Everything the two organizations do there stays between them. Parent and
 * subtask never sync after creation. The tree is tasks.parent_task_id / root_task_id.
 *
 * Every transition records itself in task_delegation_events (trigger); this module only sets
 * the acting user and organization for the transaction.
 */

export type CollaborationErrorCode =
  | DelegationServiceErrorCode
  | "ALREADY_IN_CHAIN"
  | "DUPLICATE_COLLABORATION"
  | "INVALID_COLUMNS"
  | "NO_WORKSPACE"
  | "NOT_A_COLLABORATION"
  | "INVALID_STATE"
  | "REASON_REQUIRED";

export type CollaborationResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: CollaborationErrorCode; error: string };

export function collaborationErrorStatus(code: CollaborationErrorCode): number {
  switch (code) {
    case "TASK_NOT_FOUND":
    case "TARGET_ORGANIZATION_NOT_FOUND":
    case "DELEGATION_NOT_FOUND":
    case "NOT_A_COLLABORATION":
      return 404;
    case "NOT_AUTHORIZED":
    case "TARGET_ORGANIZATION_NOT_ALLOWED":
    case "ROOT_DELEGATION_NOT_OWNER":
    case "CALLER_NOT_DELEGATED_TO":
      return 403;
    case "DUPLICATE_COLLABORATION":
    case "DUPLICATE_ACTIVE_ORGANIZATION":
    case "DELEGATION_STATE_CHANGED":
      return 409;
    default:
      return 400;
  }
}

export const COLLABORATION_BOARD_KIND = "collaboration";
export const COLUMN_KINDS = new Set([BACKLOG_COLUMN_KIND, "active", DONE_COLUMN_KIND]);
export const MAX_COLUMNS = 30;
const MAX_COLUMN_NAME = 80;
const MAX_REASON = 2000;
/** Edge statuses that hold a partner's place: the collaboration is not over. */
export const OPEN_STATUSES = ["on_hold", "pending", "active"] as const;

export type CollaborationColumnInput = { name: string; columnKind: string };

/** The Collaborate dialog's info text (§5.1 of the design). */
export const COLLABORATE_INFO_TEXT =
  "Collaborating creates a linked task. We'll create a task for you and this partner to work on " +
  "together. Your conversation, files and updates with them stay on that task. The original isn't " +
  "changed, and you choose what progress to post back to it.";

export function fail<T>(code: CollaborationErrorCode, error: string): CollaborationResult<T> {
  return { ok: false, code, error };
}

/** Thrown inside a transaction to roll it back and return `rollbackResult` instead. */
type Rollback = Error & { rollbackResult: CollaborationResult<unknown> };

function isRollback(err: unknown): err is Rollback {
  return err instanceof Error && "rollbackResult" in err;
}

export async function runInTransaction<T>(
  db: LifecycleDb,
  fn: (tx: LifecycleDb) => Promise<CollaborationResult<T>>
): Promise<CollaborationResult<T>> {
  try {
    return await db.transaction(async (tx) => {
      const result = await fn(tx);
      if (!result.ok) throw Object.assign(new Error("collaboration rollback"), { rollbackResult: result });
      return result;
    });
  } catch (err) {
    if (isRollback(err)) return err.rollbackResult as CollaborationResult<T>;
    throw err;
  }
}

/** Who acted, for the event trigger. Transaction-local. */
async function setActor(tx: LifecycleDb, userId: string, orgId: string | null): Promise<void> {
  await tx.execute(
    sql`select set_config('app.actor_user_id', ${userId}, true), set_config('app.actor_org_id', ${orgId ?? ""}, true)`
  );
}

function normalizeReason(reason: string | null | undefined): string | null {
  const r = (reason ?? "").trim();
  return r.length > 0 ? r.slice(0, MAX_REASON) : null;
}

/** Validates the column set picked in the Collaborate dialog. */
export function validateCollaborationColumns(
  input: CollaborationColumnInput[]
): { ok: true; columns: CollaborationColumnInput[] } | { ok: false; error: string } {
  const cleaned = input.map((c) => ({ name: c.name.trim(), columnKind: c.columnKind }));
  if (cleaned.length === 0) return { ok: false, error: "Pick at least one column." };
  if (cleaned.length > MAX_COLUMNS) return { ok: false, error: `At most ${MAX_COLUMNS} columns.` };
  const seen = new Set<string>();
  for (const c of cleaned) {
    if (!c.name) return { ok: false, error: "Every column needs a name." };
    if (c.name.length > MAX_COLUMN_NAME) return { ok: false, error: `Column names are at most ${MAX_COLUMN_NAME} characters.` };
    if (!COLUMN_KINDS.has(c.columnKind)) return { ok: false, error: `Unknown column kind "${c.columnKind}".` };
    const key = c.name.toLowerCase();
    if (seen.has(key)) return { ok: false, error: `Column "${c.name}" appears twice.` };
    seen.add(key);
  }
  if (!cleaned.some((c) => c.columnKind === BACKLOG_COLUMN_KIND)) {
    return { ok: false, error: "Keep a To Do column: the collaboration starts there." };
  }
  return { ok: true, columns: cleaned };
}

/** The open (on hold, pending or active) collaboration edge of a subtask, if any. */
export async function loadOpenEdge(db: DbExecutor, subtaskId: string) {
  const [edge] = await db
    .select()
    .from(taskDelegations)
    .where(
      and(
        eq(taskDelegations.taskId, subtaskId),
        sql`${taskDelegations.parentDelegationId} is null`,
        inArray(taskDelegations.status, [...OPEN_STATUSES])
      )
    )
    .limit(1);
  return edge ?? null;
}

/**
 * Organizations already on the path from the root of the tree down to `taskId`: the owner of
 * every task on it and every open partner of those tasks. A new collaboration from `taskId`
 * cannot go to one of them (no organization collaborates with itself up its own chain).
 */
export async function orgsOnPath(db: DbExecutor, taskId: string): Promise<Set<string>> {
  const orgIds = new Set<string>();
  const seen = new Set<string>();
  let current: string | null = taskId;
  while (current && !seen.has(current)) {
    seen.add(current);
    const [row] = await db
      .select({ orgId: tasks.orgId, parentTaskId: tasks.parentTaskId })
      .from(tasks)
      .where(eq(tasks.id, current))
      .limit(1);
    if (!row) break;
    if (row.orgId) orgIds.add(row.orgId);
    current = row.parentTaskId;
  }
  const edges = await db
    .select({ to: taskDelegations.delegatedToOrgId })
    .from(taskDelegations)
    .where(and(inArray(taskDelegations.taskId, [...seen]), inArray(taskDelegations.status, [...OPEN_STATUSES])));
  for (const e of edges) orgIds.add(e.to);
  return orgIds;
}

/**
 * Which organization collaborates from `task` when `actingOrgId` does, or null when it may not:
 * - the owner of an ordinary task (not itself a collaboration subtask), or
 * - the partner of a collaboration subtask, through its active edge.
 * The delegating side of a subtask collaborates from its original instead.
 */
async function resolveDelegatingOrg(
  db: DbExecutor,
  task: { id: string; orgId: string | null; parentTaskId: string | null },
  actingOrgId: string
): Promise<string | null> {
  if (task.parentTaskId === null) return task.orgId === actingOrgId ? actingOrgId : null;
  const edge = await loadOpenEdge(db, task.id);
  if (edge && edge.status === "active" && edge.delegatedToOrgId === actingOrgId) return actingOrgId;
  return null;
}

async function workspaceForDelegatingOrg(
  db: DbExecutor,
  parent: { orgId: string | null; workspaceId: string | null },
  delegatingOrgId: string
): Promise<string | null> {
  if (parent.orgId === delegatingOrgId && parent.workspaceId) return parent.workspaceId;
  const [ws] = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(and(eq(workspaces.orgId, delegatingOrgId), eq(workspaces.type, "organization")))
    .orderBy(asc(workspaces.createdAt))
    .limit(1);
  return ws?.id ?? null;
}

export interface CreateCollaborationParams {
  /** The task collaborated on: an ordinary task, or a collaboration subtask the actor's org works on. */
  parentTaskId: string;
  actorUserId: string;
  /** The actor's active organization. */
  actingOrgId: string;
  targetOrgId: string;
  /** Columns for the collaboration board. Default: the parent board's columns. */
  columns?: CollaborationColumnInput[];
  /** Prepare it without showing it to the partner yet. */
  onHold?: boolean;
  /** "Waiting on …" shown to the partner (design D10). */
  waitingNote?: string | null;
  notes?: string | null;
  /**
   * An invitation by email to an organization that is not a partner yet: the collaboration
   * travels with the partnership request the delegating organization sent (one invitation, one
   * answer: accepting either accepts both).
   */
  allowPendingLinkRequest?: boolean;
  /** Internal: continueCollaboration pre-fills from the stopped subtask. */
  prefillFromTaskId?: string;
  continuesFromId?: string | null;
}

export interface CollaborationCreated {
  subtaskId: string;
  boardId: string;
  delegation: TaskDelegationNode;
}

/**
 * Creates a collaboration: the subtask (pre-filled from the parent, except the customer and the
 * parent organization's private work), its collaboration board with the chosen columns, and the
 * edge to the partner, pending (partner notified) or on hold. One transaction.
 * Locks: org pair, then the parent task's delegation lock (serializes sibling collaborations).
 */
export async function createCollaboration(
  db: LifecycleDb,
  params: CreateCollaborationParams
): Promise<CollaborationResult<CollaborationCreated>> {
  const { parentTaskId, actorUserId, actingOrgId, targetOrgId } = params;
  const onHold = params.onHold === true;

  const outcome = await runInTransaction<CollaborationCreated & { workspaceId: string }>(db, async (tx) => {
    await lockOrgPair(tx, actingOrgId, targetOrgId);
    await lockTaskDelegations(tx, parentTaskId);
    await setActor(tx, actorUserId, actingOrgId);

    const [parent] = await tx.select().from(tasks).where(eq(tasks.id, parentTaskId)).limit(1);
    if (!parent) return fail("TASK_NOT_FOUND", "Task not found");

    const delegatingOrgId = await resolveDelegatingOrg(tx, parent, actingOrgId);
    if (!delegatingOrgId) {
      return fail(
        "NOT_AUTHORIZED",
        parent.parentTaskId
          ? "Only the partner working on this collaboration can collaborate further from it"
          : "Only the organization that owns this task can start collaborations on it"
      );
    }
    if (!(await isUserAuthorizedInOrg(tx, actorUserId, delegatingOrgId, DELEGATION_MANAGER_ROLES))) {
      return fail("NOT_AUTHORIZED", "Only an owner or admin can start a collaboration");
    }
    if (targetOrgId === delegatingOrgId) return fail("SELF_DELEGATION", "An organization cannot collaborate with itself");

    const orgRows = await tx
      .select({ id: organizations.id, name: organizations.name })
      .from(organizations)
      .where(inArray(organizations.id, [delegatingOrgId, targetOrgId]));
    const orgName = new Map(orgRows.map((o) => [o.id, o.name]));
    if (!orgName.has(targetOrgId)) return fail("TARGET_ORGANIZATION_NOT_FOUND", "Partner organization not found");

    if (
      !(await isOrgInCollaboratorCircle(tx, delegatingOrgId, targetOrgId)) &&
      !(params.allowPendingLinkRequest && (await pendingLinkRequest(tx, delegatingOrgId, targetOrgId)))
    ) {
      return fail("TARGET_ORGANIZATION_NOT_ALLOWED", "This organization is not in your collaborator circle");
    }
    if ((await orgsOnPath(tx, parentTaskId)).has(targetOrgId)) {
      return fail("ALREADY_IN_CHAIN", "This organization is already part of this task's collaboration chain");
    }
    const [sibling] = await tx
      .select({ id: taskDelegations.id })
      .from(taskDelegations)
      .innerJoin(tasks, eq(tasks.id, taskDelegations.taskId))
      .where(
        and(
          eq(tasks.parentTaskId, parentTaskId),
          eq(taskDelegations.delegatedByOrgId, delegatingOrgId),
          eq(taskDelegations.delegatedToOrgId, targetOrgId),
          inArray(taskDelegations.status, [...OPEN_STATUSES])
        )
      )
      .limit(1);
    if (sibling) return fail("DUPLICATE_COLLABORATION", "You already collaborate with this organization on this task");

    // Content comes from the parent, or from the stopped subtask a continuation replaces.
    const [source] = params.prefillFromTaskId
      ? await tx.select().from(tasks).where(eq(tasks.id, params.prefillFromTaskId)).limit(1)
      : [parent];
    if (!source) return fail("TASK_NOT_FOUND", "Task to continue from not found");

    let columnSet: CollaborationColumnInput[];
    if (params.columns) {
      const v = validateCollaborationColumns(params.columns);
      if (!v.ok) return fail("INVALID_COLUMNS", v.error);
      columnSet = v.columns;
    } else {
      const sourceColumns = await tx
        .select({ name: columns.name, columnKind: columns.columnKind })
        .from(columns)
        .where(eq(columns.boardId, source.boardId))
        .orderBy(asc(columns.position));
      const v = validateCollaborationColumns(sourceColumns);
      if (!v.ok) return fail("INVALID_COLUMNS", v.error);
      columnSet = v.columns;
    }

    const workspaceId = await workspaceForDelegatingOrg(tx, parent, delegatingOrgId);
    if (!workspaceId) return fail("NO_WORKSPACE", "Your organization has no workspace to keep this collaboration in");

    // One board per partnership direction (migration 0080): the first collaboration with this
    // partner creates it with the chosen columns; later ones join it and use its columns.
    const [partnershipBoard] = await tx
      .select({ id: boards.id })
      .from(boards)
      .where(
        and(
          eq(boards.kind, COLLABORATION_BOARD_KIND),
          eq(boards.orgId, delegatingOrgId),
          eq(boards.collaborationPartnerOrgId, targetOrgId)
        )
      )
      .limit(1);
    let board: { id: string };
    let insertedColumns: Array<{ id: string; columnKind: string; position: number }>;
    if (partnershipBoard) {
      board = partnershipBoard;
      insertedColumns = await tx
        .select({ id: columns.id, columnKind: columns.columnKind, position: columns.position })
        .from(columns)
        .where(eq(columns.boardId, board.id))
        .orderBy(asc(columns.position));
    } else {
      [board] = await tx
        .insert(boards)
        .values({
          orgId: delegatingOrgId,
          workspaceId,
          // Each side sees it named after the other ("Shared with …" / "Shared by …").
          name: "Collaboration",
          kind: COLLABORATION_BOARD_KIND,
          collaborationPartnerOrgId: targetOrgId,
          // Tasks arrive by collaborating, never by adding them here.
          taskAddMode: "none",
        })
        .returning({ id: boards.id });
      insertedColumns = await tx
        .insert(columns)
        .values(
          columnSet.map((c, i) => ({
            boardId: board.id,
            name: c.name,
            columnKind: c.columnKind,
            position: i,
            quickAddEnabled: false,
            createdByOrgId: delegatingOrgId,
          }))
        )
        .returning({ id: columns.id, columnKind: columns.columnKind, position: columns.position });
    }
    const todo = pickDefaultBacklogColumn(insertedColumns);
    if (!todo) throw new Error("createCollaboration: validated column set has no To Do column");

    const [subtask] = await tx
      .insert(tasks)
      .values({
        orgId: delegatingOrgId,
        workspaceId,
        boardId: board.id,
        columnId: todo.id,
        title: source.title,
        description: source.description,
        priority: source.priority,
        dueDate: source.dueDate,
        originalEstimateMinutes: source.originalEstimateMinutes,
        remainingEstimateMinutes: source.originalEstimateMinutes,
        completedAt: null,
        // Last in its column on the partnership's board.
        position: (await tx.select({ id: tasks.id }).from(tasks).where(eq(tasks.columnId, todo.id))).length,
        parentTaskId,
        rootTaskId: parent.rootTaskId ?? parent.id,
      })
      .returning({ id: tasks.id });

    // Labels are board-scoped: recreate the source's labels on the collaboration board by name.
    const sourceLabels = await tx
      .select({ name: labels.name, color: labels.color, position: labels.position })
      .from(taskLabels)
      .innerJoin(labels, eq(labels.id, taskLabels.labelId))
      .where(eq(taskLabels.taskId, source.id));
    if (sourceLabels.length > 0) {
      // The partnership's board keeps one label per name.
      const onBoard = await tx.select({ id: labels.id, name: labels.name }).from(labels).where(eq(labels.boardId, board.id));
      const byName = new Map(onBoard.map((l) => [l.name.toLowerCase(), l.id]));
      const missing = sourceLabels.filter((l) => !byName.has(l.name.toLowerCase()));
      if (missing.length > 0) {
        const created = await tx
          .insert(labels)
          .values(missing.map((l) => ({ boardId: board.id, name: l.name, color: l.color, position: l.position })))
          .returning({ id: labels.id, name: labels.name });
        for (const l of created) byName.set(l.name.toLowerCase(), l.id);
      }
      const ids = [...new Set(sourceLabels.map((l) => byName.get(l.name.toLowerCase())).filter((id): id is string => Boolean(id)))];
      await tx.insert(taskLabels).values(ids.map((labelId) => ({ taskId: subtask.id, labelId })));
    }

    const waitingNote = normalizeReason(params.waitingNote);
    const [edge] = await tx
      .insert(taskDelegations)
      .values({
        taskId: subtask.id,
        parentDelegationId: null,
        delegatedByOrgId: delegatingOrgId,
        delegatedToOrgId: targetOrgId,
        delegatedByUserId: actorUserId,
        status: onHold ? "on_hold" : "pending",
        notes: params.notes ?? null,
        waitingNote,
        continuesFromId: params.continuesFromId ?? null,
        fromOrgName: orgName.get(delegatingOrgId) ?? null,
        toOrgName: orgName.get(targetOrgId) ?? null,
      })
      .returning();

    return {
      ok: true,
      data: { subtaskId: subtask.id, boardId: board.id, delegation: edge as TaskDelegationNode, workspaceId },
    };
  });

  if (!outcome.ok) return outcome;
  const { workspaceId, ...data } = outcome.data;
  await logAuditEvent({
    orgId: data.delegation.delegatedByOrgId,
    workspaceId,
    actorUserId,
    action: "collaboration.created",
    entityType: "task_delegation",
    entityId: data.delegation.id,
    meta: { parentTaskId, subtaskId: data.subtaskId, delegatedToOrgId: targetOrgId, status: data.delegation.status },
  });
  return { ok: true, data };
}

/** Whether a delegation is a collaboration (the root edge of a collaboration subtask). */
export async function isCollaborationDelegation(db: DbExecutor, delegationId: string, taskId?: string): Promise<boolean> {
  const edge = await loadCollaboration(db, delegationId);
  return edge !== null && (taskId === undefined || edge.taskId === taskId);
}

/** A collaboration edge with its subtask, for the lifecycle operations below. */
async function loadCollaboration(db: DbExecutor, delegationId: string) {
  const [row] = await db
    .select({ edge: taskDelegations, parentTaskId: tasks.parentTaskId })
    .from(taskDelegations)
    .innerJoin(tasks, eq(tasks.id, taskDelegations.taskId))
    .where(eq(taskDelegations.id, delegationId))
    .limit(1);
  if (!row || row.parentTaskId === null || row.edge.parentDelegationId !== null) return null;
  return row.edge;
}

/** On hold → pending: the partner is notified and can accept. Delegating side only. */
export async function startCollaboration(
  db: LifecycleDb,
  params: { delegationId: string; actorUserId: string }
): Promise<CollaborationResult<TaskDelegationNode>> {
  return runInTransaction(db, async (tx) => {
    const pre = await loadCollaboration(tx, params.delegationId);
    if (!pre) return fail("NOT_A_COLLABORATION", "Collaboration not found");
    await lockOrgPair(tx, pre.delegatedByOrgId, pre.delegatedToOrgId);
    await lockTaskDelegations(tx, pre.taskId);
    await setActor(tx, params.actorUserId, pre.delegatedByOrgId);
    if (!(await isUserAuthorizedInOrg(tx, params.actorUserId, pre.delegatedByOrgId, DELEGATION_MANAGER_ROLES))) {
      return fail("NOT_AUTHORIZED", "Only an owner or admin of the organization that set this up can start it");
    }
    // The partnership may have ended while it waited.
    if (!(await isOrgInCollaboratorCircle(tx, pre.delegatedByOrgId, pre.delegatedToOrgId))) {
      return fail("TARGET_ORGANIZATION_NOT_ALLOWED", "This organization is no longer in your collaborator circle");
    }
    const [updated] = await tx
      .update(taskDelegations)
      .set({ status: "pending", updatedAt: new Date() })
      .where(and(eq(taskDelegations.id, pre.id), eq(taskDelegations.status, "on_hold")))
      .returning();
    if (!updated) return fail("INVALID_STATE", "Only a collaboration on hold can be started");
    return { ok: true, data: updated as TaskDelegationNode };
  });
}

/**
 * The "waiting on" note the partner sees on its task, e.g. while it waits for another partner's
 * work. Any open collaboration; cleared (null) when the partner can go ahead. Delegating side only.
 */
export async function setWaitingNote(
  db: LifecycleDb,
  params: { delegationId: string; actorUserId: string; note: string | null }
): Promise<CollaborationResult<TaskDelegationNode>> {
  return runInTransaction(db, async (tx) => {
    const pre = await loadCollaboration(tx, params.delegationId);
    if (!pre) return fail("NOT_A_COLLABORATION", "Collaboration not found");
    await lockTaskDelegations(tx, pre.taskId);
    await setActor(tx, params.actorUserId, pre.delegatedByOrgId);
    if (!(await isUserAuthorizedInOrg(tx, params.actorUserId, pre.delegatedByOrgId, DELEGATION_MANAGER_ROLES))) {
      return fail("NOT_AUTHORIZED", "Only an owner or admin of the organization that set this up can change its note");
    }
    const [updated] = await tx
      .update(taskDelegations)
      .set({ waitingNote: normalizeReason(params.note), updatedAt: new Date() })
      .where(and(eq(taskDelegations.id, pre.id), inArray(taskDelegations.status, [...OPEN_STATUSES])))
      .returning();
    if (!updated) return fail("INVALID_STATE", "This collaboration has ended");
    return { ok: true, data: updated as TaskDelegationNode };
  });
}

/** Partner accepts a pending collaboration (existing delegation rules apply). */
export async function acceptCollaboration(
  db: LifecycleDb,
  params: { delegationId: string; actorUserId: string }
): Promise<CollaborationResult<TaskDelegationNode>> {
  return runInTransaction(db, async (tx) => {
    const pre = await loadCollaboration(tx, params.delegationId);
    if (!pre) return fail("NOT_A_COLLABORATION", "Collaboration not found");
    await setActor(tx, params.actorUserId, pre.delegatedToOrgId);
    return acceptTaskDelegation(tx, { taskId: pre.taskId, delegationId: pre.id, actorUserId: params.actorUserId });
  });
}

function endedFields(reason: string, userId: string, orgId: string) {
  return { endedReason: reason, endedByUserId: userId, endedByOrgId: orgId, endedAt: new Date() };
}

/** Partner declines a pending collaboration, with a reason both sides see. */
export async function declineCollaboration(
  db: LifecycleDb,
  params: { delegationId: string; actorUserId: string; reason: string }
): Promise<CollaborationResult<TaskDelegationNode>> {
  const reason = normalizeReason(params.reason);
  if (!reason) return fail("REASON_REQUIRED", "Say why you are declining");
  return runInTransaction(db, async (tx) => {
    const pre = await loadCollaboration(tx, params.delegationId);
    if (!pre) return fail("NOT_A_COLLABORATION", "Collaboration not found");
    // Lock order everywhere: org pair, then task (the locks are re-entrant for declineTaskDelegation).
    await lockOrgPair(tx, pre.delegatedByOrgId, pre.delegatedToOrgId);
    await lockTaskDelegations(tx, pre.taskId);
    await setActor(tx, params.actorUserId, pre.delegatedToOrgId);
    // The reason is on the row before the status changes, so the trigger records it with the change.
    await tx
      .update(taskDelegations)
      .set(endedFields(reason, params.actorUserId, pre.delegatedToOrgId))
      .where(eq(taskDelegations.id, pre.id));
    return declineTaskDelegation(tx, { taskId: pre.taskId, delegationId: pre.id, actorUserId: params.actorUserId });
  });
}

/**
 * Ends a collaboration, with a reason both sides see. The delegating side may withdraw one on
 * hold or pending; either side may stop an active one. The subtask and everything on it stay as
 * a record. Collaborations the subtask has of its own are not touched (each is its own pair).
 */
export async function stopCollaboration(
  db: LifecycleDb,
  params: { delegationId: string; actorUserId: string; reason: string; actingOrgId?: string }
): Promise<CollaborationResult<TaskDelegationNode>> {
  const reason = normalizeReason(params.reason);
  if (!reason) return fail("REASON_REQUIRED", "Say why you are stopping this collaboration");
  return runInTransaction(db, async (tx) => {
    const pre = await loadCollaboration(tx, params.delegationId);
    if (!pre) return fail("NOT_A_COLLABORATION", "Collaboration not found");

    const sides = [pre.delegatedByOrgId, pre.delegatedToOrgId].filter(
      (o) => !params.actingOrgId || o === params.actingOrgId
    );
    let actorOrgId: string | null = null;
    for (const orgId of sides) {
      if (await isUserAuthorizedInOrg(tx, params.actorUserId, orgId, DELEGATION_MANAGER_ROLES)) {
        actorOrgId = orgId;
        break;
      }
    }
    if (!actorOrgId) return fail("NOT_AUTHORIZED", "Only an owner or admin of either organization can stop this collaboration");
    const byDelegatingSide = actorOrgId === pre.delegatedByOrgId;

    // Lock order everywhere: org pair, then task (re-entrant for revokeTaskDelegation below).
    await lockOrgPair(tx, pre.delegatedByOrgId, pre.delegatedToOrgId);
    await lockTaskDelegations(tx, pre.taskId);
    await setActor(tx, params.actorUserId, actorOrgId);
    // Status as it is now that the locks are held.
    const [{ status }] = await tx
      .select({ status: taskDelegations.status })
      .from(taskDelegations)
      .where(eq(taskDelegations.id, pre.id));

    if (status === "on_hold") {
      if (!byDelegatingSide) return fail("NOT_AUTHORIZED", "This collaboration has not been shared with you yet");
      const [updated] = await tx
        .update(taskDelegations)
        .set({ ...endedFields(reason, params.actorUserId, actorOrgId), status: "revoked", revokedAt: new Date(), updatedAt: new Date() })
        .where(and(eq(taskDelegations.id, pre.id), eq(taskDelegations.status, "on_hold")))
        .returning();
      if (!updated) return fail("DELEGATION_STATE_CHANGED", "The collaboration changed while you were stopping it");
      return { ok: true, data: updated as TaskDelegationNode };
    }
    if (status === "pending" && !byDelegatingSide) {
      return fail("INVALID_STATE", "Decline the invitation instead");
    }
    if (status !== "pending" && status !== "active") {
      return fail("INVALID_STATE", `This collaboration is already ${status === "revoked" ? "stopped" : status}`);
    }

    await tx
      .update(taskDelegations)
      .set(endedFields(reason, params.actorUserId, actorOrgId))
      .where(eq(taskDelegations.id, pre.id));
    const revoked = await revokeTaskDelegation(
      tx,
      { taskId: pre.taskId, delegationId: pre.id, actorUserId: params.actorUserId },
      { allowRecipient: true }
    );
    if (!revoked.ok) return revoked;
    const [after] = await tx.select().from(taskDelegations).where(eq(taskDelegations.id, pre.id)).limit(1);
    return { ok: true, data: after as TaskDelegationNode };
  });
}

/**
 * "Continue as new collaboration": a stopped (or declined) collaboration is never reopened. A new
 * one is created under the same parent, pre-filled from the stopped subtask and linked to it, to
 * the same partner or another.
 */
export async function continueCollaboration(
  db: LifecycleDb,
  params: Omit<CreateCollaborationParams, "parentTaskId" | "prefillFromTaskId" | "continuesFromId"> & {
    stoppedDelegationId: string;
  }
): Promise<CollaborationResult<CollaborationCreated>> {
  const [row] = await db
    .select({ edge: taskDelegations, parentTaskId: tasks.parentTaskId })
    .from(taskDelegations)
    .innerJoin(tasks, eq(tasks.id, taskDelegations.taskId))
    .where(eq(taskDelegations.id, params.stoppedDelegationId))
    .limit(1);
  if (!row || row.parentTaskId === null) return fail("NOT_A_COLLABORATION", "Collaboration not found");
  if (row.edge.status !== "revoked" && row.edge.status !== "declined") {
    return fail("INVALID_STATE", "Only a stopped or declined collaboration can be continued");
  }
  if (row.edge.delegatedByOrgId !== params.actingOrgId) {
    return fail("NOT_AUTHORIZED", "Only the organization that started this collaboration can continue it");
  }
  const { stoppedDelegationId, ...rest } = params;
  return createCollaboration(db, {
    ...rest,
    parentTaskId: row.parentTaskId,
    prefillFromTaskId: row.edge.taskId,
    continuesFromId: stoppedDelegationId,
  });
}

