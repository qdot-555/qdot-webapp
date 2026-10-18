import { and, asc, eq, ne } from "drizzle-orm";
import { boards, columns, memberships, tasks } from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";
import type { ColumnDTO } from "@/components/board/board-types";
import { loadTaskAssigneesByTaskIds } from "@/lib/tasks/assignees";
import { excludeArchivedClonesCondition } from "@/lib/tasks/clone-exclusion";
import { DELEGATED_BOARD_LABEL, isDelegateContext, loadUpstreamCustomer } from "@/lib/tasks/collaboration-display";
import { filterAssigneesForRelationship, getTaskRelationshipContext } from "@/lib/tasks/task-access";
import { taskDelegatedToOrgCondition } from "@/lib/tasks/visibility";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ProjectedTaskCard = {
  id: string;
  title: string;
  /** Read-only for collaborators; used for board search. */
  description: string | null;
  priority: "low" | "medium" | "high" | "urgent";
  columnId: string;
  position: number;
  dueDate: string | null;
  completedAt: string | null;
  /** The caller's own organization's assignees only. */
  assignees: Array<{ userId: string; displayName: string | null; avatarUrl: string | null }>;
  /** The caller's immediate upstream (delegating) organization for this task. */
  upstreamName: string | null;
};

export type DelegatedBoardProjection = {
  boardId: string;
  /** Neutral title: the owner's board name stays private. */
  title: string;
  columns: ColumnDTO[];
  tasks: ProjectedTaskCard[];
};

/**
 * A collaborator's restricted view of another organization's board (Decision D): the board's
 * workflow columns, holding only the tasks live-delegated to the caller's active organization
 * that this user may open — by the same per-task rule as opening a task. It stores nothing: the
 * cards are the canonical task rows. It is not membership: no other task, board setting, owner
 * person or customer is included. `null` when there is nothing the caller may see.
 */
export async function loadDelegatedBoardProjection(
  db: DbExecutor,
  args: { userId: string; callerOrgId: string | null | undefined; boardId: string }
): Promise<DelegatedBoardProjection | null> {
  const { userId, callerOrgId, boardId } = args;
  if (!callerOrgId || !UUID_RE.test(boardId)) return null;

  const [membership] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(
      and(
        eq(memberships.orgId, callerOrgId),
        eq(memberships.userId, userId),
        eq(memberships.status, "active"),
        ne(memberships.role, "collaborator")
      )
    )
    .limit(1);
  if (!membership) return null;

  const [board] = await db.select({ id: boards.id, orgId: boards.orgId }).from(boards).where(eq(boards.id, boardId)).limit(1);
  // The caller's own board is not a projection (it opens as the real board).
  if (!board || board.orgId === callerOrgId) return null;

  const candidates = await db
    .select({
      id: tasks.id,
      title: tasks.title,
      description: tasks.description,
      priority: tasks.priority,
      columnId: tasks.columnId,
      position: tasks.position,
      dueDate: tasks.dueDate,
      completedAt: tasks.completedAt,
    })
    .from(tasks)
    .where(and(eq(tasks.boardId, boardId), taskDelegatedToOrgCondition(callerOrgId), excludeArchivedClonesCondition()))
    .orderBy(asc(tasks.position))
    .limit(500);

  const visible: Array<{ row: (typeof candidates)[number]; ctx: NonNullable<Awaited<ReturnType<typeof getTaskRelationshipContext>>> }> = [];
  for (const row of candidates) {
    const ctx = await getTaskRelationshipContext(db, row.id, userId, callerOrgId);
    if (ctx?.canViewTask && isDelegateContext(ctx) && ctx.callerOrgId === callerOrgId) visible.push({ row, ctx });
  }
  if (visible.length === 0) return null;

  const assigneeMap = await loadTaskAssigneesByTaskIds(db, visible.map((v) => v.row.id));
  const cards: ProjectedTaskCard[] = [];
  for (const { row, ctx } of visible) {
    const own = filterAssigneesForRelationship(assigneeMap.get(row.id) ?? [], ctx);
    cards.push({
      id: row.id,
      title: row.title,
      description: row.description ?? null,
      priority: (row.priority as ProjectedTaskCard["priority"]) || "medium",
      columnId: row.columnId,
      position: row.position ?? 0,
      dueDate: row.dueDate ? row.dueDate.toISOString() : null,
      completedAt: row.completedAt ? row.completedAt.toISOString() : null,
      assignees: own.map((a) => ({ userId: a.userId, displayName: a.displayName ?? null, avatarUrl: a.avatarUrl ?? null })),
      upstreamName: (await loadUpstreamCustomer(db, ctx))?.name ?? null,
    });
  }

  const columnRows = await db
    .select({
      id: columns.id,
      name: columns.name,
      position: columns.position,
      columnKind: columns.columnKind,
      quickAddEnabled: columns.quickAddEnabled,
    })
    .from(columns)
    .where(eq(columns.boardId, boardId))
    .orderBy(asc(columns.position));

  return {
    boardId,
    title: DELEGATED_BOARD_LABEL,
    columns: columnRows.map((c) => ({ ...c, quickAddEnabled: false })),
    tasks: cards,
  };
}
