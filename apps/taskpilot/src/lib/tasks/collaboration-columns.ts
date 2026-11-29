import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { boards, columns, taskDelegationEvents, taskDelegations, tasks } from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";
import { BACKLOG_COLUMN_KIND, DONE_COLUMN_KIND } from "@/lib/tasks/completion";
import {
  COLLABORATION_BOARD_KIND,
  COLUMN_KINDS,
  MAX_COLUMNS,
  OPEN_STATUSES,
  fail,
  runInTransaction,
  type CollaborationResult,
} from "@/lib/tasks/collaboration-service";
import { isUserAuthorizedInOrg, lockOrgPair, type LifecycleDb } from "@/lib/tasks/delegation-service";

/**
 * The columns of a partnership's collaboration board (migrations 0077, 0080): one board per
 * owner → partner direction, holding every task the owner shares with that partner. Both
 * organizations see the same columns; either may add or reorder; only the organization that
 * added a column renames or removes it, never while a task is in it. Every change is recorded in
 * the history of each collaboration running on the board.
 */

const MEMBER_ROLES = ["owner", "admin", "member"];
/** Adding, renaming and removing a partnership's columns: owners and admins only. */
const MANAGER_ROLES = ["owner", "admin"];
const MAX_NAME = 80;

export interface CollaborationColumn {
  id: string;
  name: string;
  columnKind: string;
  position: number;
  /** Added by the caller's organization: it may rename or remove it. */
  mine: boolean;
  /** A task of the board is in this column (it cannot be removed). */
  current: boolean;
}

type BoardContext = {
  boardOrgId: string;
  partnerOrgId: string;
  /** The collaborations on the board that are still running (their histories record changes). */
  edges: Array<{ id: string; taskId: string; status: string }>;
  actorOrgId: string;
};

/**
 * The partnership a collaboration board belongs to, and the organization the caller acts for on
 * it: a member of the owner organization, or of the partner while one of its collaborations on
 * the board is active.
 */
async function resolveBoard(
  db: DbExecutor,
  boardId: string,
  actorUserId: string,
  roles: string[] = MEMBER_ROLES
): Promise<CollaborationResult<BoardContext>> {
  const [board] = await db
    .select({ kind: boards.kind, orgId: boards.orgId, partnerOrgId: boards.collaborationPartnerOrgId })
    .from(boards)
    .where(eq(boards.id, boardId))
    .limit(1);
  if (!board || board.kind !== COLLABORATION_BOARD_KIND || !board.orgId) {
    return fail("NOT_A_COLLABORATION", "Collaboration board not found");
  }
  const edges = await db
    .select({ id: taskDelegations.id, taskId: taskDelegations.taskId, status: taskDelegations.status, partnerOrgId: taskDelegations.delegatedToOrgId })
    .from(taskDelegations)
    .innerJoin(tasks, eq(tasks.id, taskDelegations.taskId))
    .where(and(eq(tasks.boardId, boardId), isNull(taskDelegations.parentDelegationId), inArray(taskDelegations.status, [...OPEN_STATUSES])));
  const partnerOrgId = board.partnerOrgId ?? edges[0]?.partnerOrgId ?? null;
  if (!partnerOrgId) return fail("NOT_A_COLLABORATION", "Collaboration board not found");

  let actorOrgId: string | null = null;
  if (await isUserAuthorizedInOrg(db, actorUserId, board.orgId, roles)) actorOrgId = board.orgId;
  else if (edges.some((e) => e.status === "active") && (await isUserAuthorizedInOrg(db, actorUserId, partnerOrgId, roles))) {
    actorOrgId = partnerOrgId;
  }
  if (!actorOrgId) return fail("NOT_AUTHORIZED", "Only the two organizations in this collaboration can change its columns");
  return { ok: true, data: { boardOrgId: board.orgId, partnerOrgId, edges, actorOrgId } };
}

async function record(tx: DbExecutor, ctx: BoardContext, actorUserId: string, event: string, details: Record<string, unknown>) {
  if (ctx.edges.length === 0) return;
  await tx.insert(taskDelegationEvents).values(
    ctx.edges.map((edge) => ({ delegationId: edge.id, taskId: edge.taskId, event, actorUserId, actorOrgId: ctx.actorOrgId, details }))
  );
}

/** The columns a task of the board is in (they cannot be removed). */
async function usedColumnIds(db: DbExecutor, boardId: string) {
  return new Set((await db.select({ columnId: tasks.columnId }).from(tasks).where(eq(tasks.boardId, boardId))).map((t) => t.columnId));
}

/** Columns added before creators were recorded belong to the board's (delegating) organization. */
const creatorOf = (col: { createdByOrgId: string | null }, ctx: BoardContext) => col.createdByOrgId ?? ctx.boardOrgId;

/** The collaboration's columns, in order, with what the caller may do with each. */
export async function listCollaborationColumns(
  db: DbExecutor,
  params: { boardId: string; actorUserId: string }
): Promise<CollaborationResult<CollaborationColumn[]>> {
  const ctx = await resolveBoard(db, params.boardId, params.actorUserId);
  if (!ctx.ok) return ctx;
  const rows = await db
    .select({ id: columns.id, name: columns.name, columnKind: columns.columnKind, position: columns.position, createdByOrgId: columns.createdByOrgId })
    .from(columns)
    .where(eq(columns.boardId, params.boardId))
    .orderBy(asc(columns.position));
  const used = await usedColumnIds(db, params.boardId);
  return {
    ok: true,
    data: rows.map((c) => ({
      id: c.id,
      name: c.name,
      columnKind: c.columnKind,
      position: c.position,
      mine: creatorOf(c, ctx.data) === ctx.data.actorOrgId,
      current: used.has(c.id),
    })),
  };
}

function cleanName(name: string): CollaborationResult<string> {
  const trimmed = name.trim();
  if (!trimmed) return fail("INVALID_COLUMNS", "Every column needs a name.");
  if (trimmed.length > MAX_NAME) return fail("INVALID_COLUMNS", `Column names are at most ${MAX_NAME} characters.`);
  return { ok: true, data: trimmed };
}

/** Adds a column (either organization). It belongs to the caller's organization. */
export async function addCollaborationColumn(
  db: LifecycleDb,
  params: { boardId: string; actorUserId: string; name: string; columnKind: string }
): Promise<CollaborationResult<{ id: string; name: string; columnKind: string; position: number }>> {
  const name = cleanName(params.name);
  if (!name.ok) return name;
  if (!COLUMN_KINDS.has(params.columnKind)) return fail("INVALID_COLUMNS", `Unknown column kind "${params.columnKind}".`);
  return runInTransaction(db, async (tx) => {
    const ctx = await resolveBoard(tx, params.boardId, params.actorUserId, MANAGER_ROLES);
    if (!ctx.ok) return ctx;
    await lockOrgPair(tx, ctx.data.boardOrgId, ctx.data.partnerOrgId);
    const existing = await tx
      .select({ id: columns.id, name: columns.name, position: columns.position, columnKind: columns.columnKind })
      .from(columns)
      .where(eq(columns.boardId, params.boardId))
      .orderBy(asc(columns.position));
    if (existing.length >= MAX_COLUMNS) return fail("INVALID_COLUMNS", `At most ${MAX_COLUMNS} columns.`);
    if (existing.some((c) => c.name.toLowerCase() === name.data.toLowerCase())) {
      return fail("INVALID_COLUMNS", `Column "${name.data}" already exists.`);
    }
    // A new working column goes before the Done columns, so the board still ends with them.
    const firstDone = params.columnKind === DONE_COLUMN_KIND ? -1 : existing.findIndex((c) => c.columnKind === DONE_COLUMN_KIND);
    const doneColumn = firstDone >= 0 ? existing.at(firstDone) : undefined;
    const last = existing.at(-1);
    const position = doneColumn ? doneColumn.position : last ? last.position + 1 : 0;
    if (doneColumn) {
      for (const c of existing.slice(firstDone).reverse()) {
        await tx.update(columns).set({ position: c.position + 1 }).where(eq(columns.id, c.id));
      }
    }
    const [col] = await tx
      .insert(columns)
      .values({
        boardId: params.boardId,
        name: name.data,
        columnKind: params.columnKind,
        position,
        quickAddEnabled: false,
        createdByOrgId: ctx.data.actorOrgId,
      })
      .returning({ id: columns.id, name: columns.name, columnKind: columns.columnKind, position: columns.position });
    await record(tx, ctx.data, params.actorUserId, "column_added", { columnId: col.id, name: col.name, columnKind: col.columnKind });
    return { ok: true, data: col };
  });
}

async function loadOwnColumn(tx: DbExecutor, ctx: BoardContext, boardId: string, columnId: string) {
  const [col] = await tx
    .select({ id: columns.id, name: columns.name, columnKind: columns.columnKind, createdByOrgId: columns.createdByOrgId })
    .from(columns)
    .where(and(eq(columns.id, columnId), eq(columns.boardId, boardId)))
    .limit(1);
  if (!col) return fail<typeof col>("INVALID_COLUMNS", "Column not found");
  if (creatorOf(col, ctx) !== ctx.actorOrgId) {
    return fail<typeof col>("NOT_AUTHORIZED", "Only the organization that added this column can change or remove it");
  }
  return { ok: true as const, data: col };
}

/** Renames a column (only the organization that added it). */
export async function renameCollaborationColumn(
  db: LifecycleDb,
  params: { boardId: string; columnId: string; actorUserId: string; name: string }
): Promise<CollaborationResult<{ id: string; name: string }>> {
  const name = cleanName(params.name);
  if (!name.ok) return name;
  return runInTransaction(db, async (tx) => {
    const ctx = await resolveBoard(tx, params.boardId, params.actorUserId, MANAGER_ROLES);
    if (!ctx.ok) return ctx;
    await lockOrgPair(tx, ctx.data.boardOrgId, ctx.data.partnerOrgId);
    const col = await loadOwnColumn(tx, ctx.data, params.boardId, params.columnId);
    if (!col.ok) return col;
    const others = await tx.select({ id: columns.id, name: columns.name }).from(columns).where(eq(columns.boardId, params.boardId));
    if (others.some((c) => c.id !== params.columnId && c.name.toLowerCase() === name.data.toLowerCase())) {
      return fail("INVALID_COLUMNS", `Column "${name.data}" already exists.`);
    }
    await tx.update(columns).set({ name: name.data }).where(eq(columns.id, params.columnId));
    await record(tx, ctx.data, params.actorUserId, "column_renamed", { columnId: params.columnId, from: col.data.name, to: name.data });
    return { ok: true, data: { id: params.columnId, name: name.data } };
  });
}

/**
 * Removes a column (only the organization that added it), unless the collaboration's task is in
 * it or it is the last To Do column (a collaboration always has one to start from).
 */
export async function removeCollaborationColumn(
  db: LifecycleDb,
  params: { boardId: string; columnId: string; actorUserId: string }
): Promise<CollaborationResult<{ id: string }>> {
  return runInTransaction(db, async (tx) => {
    const ctx = await resolveBoard(tx, params.boardId, params.actorUserId, MANAGER_ROLES);
    if (!ctx.ok) return ctx;
    await lockOrgPair(tx, ctx.data.boardOrgId, ctx.data.partnerOrgId);
    const col = await loadOwnColumn(tx, ctx.data, params.boardId, params.columnId);
    if (!col.ok) return col;
    if ((await usedColumnIds(tx, params.boardId)).has(params.columnId)) {
      return fail("INVALID_STATE", "A task is in this column. Move it to another column first.");
    }
    if (col.data.columnKind === BACKLOG_COLUMN_KIND) {
      const todos = await tx
        .select({ id: columns.id })
        .from(columns)
        .where(and(eq(columns.boardId, params.boardId), eq(columns.columnKind, BACKLOG_COLUMN_KIND)));
      if (todos.length <= 1) return fail("INVALID_COLUMNS", "A collaboration keeps at least one To Do column.");
    }
    await tx.delete(columns).where(eq(columns.id, params.columnId));
    await record(tx, ctx.data, params.actorUserId, "column_removed", { columnId: params.columnId, name: col.data.name });
    return { ok: true, data: { id: params.columnId } };
  });
}

/** Puts the columns in a new order (either organization); `columnIds` lists every column once. */
export async function reorderCollaborationColumns(
  db: LifecycleDb,
  params: { boardId: string; actorUserId: string; columnIds: string[] }
): Promise<CollaborationResult<{ columnIds: string[] }>> {
  return runInTransaction(db, async (tx) => {
    const ctx = await resolveBoard(tx, params.boardId, params.actorUserId, MANAGER_ROLES);
    if (!ctx.ok) return ctx;
    await lockOrgPair(tx, ctx.data.boardOrgId, ctx.data.partnerOrgId);
    const existing = await tx.select({ id: columns.id }).from(columns).where(eq(columns.boardId, params.boardId));
    const ids = new Set(existing.map((c) => c.id));
    if (params.columnIds.length !== ids.size || !params.columnIds.every((id) => ids.has(id)) || new Set(params.columnIds).size !== ids.size) {
      return fail("INVALID_COLUMNS", "List every column of this collaboration once.");
    }
    for (const [position, id] of params.columnIds.entries()) {
      await tx.update(columns).set({ position }).where(eq(columns.id, id));
    }
    await record(tx, ctx.data, params.actorUserId, "columns_reordered", { columnIds: params.columnIds });
    return { ok: true, data: { columnIds: params.columnIds } };
  });
}
