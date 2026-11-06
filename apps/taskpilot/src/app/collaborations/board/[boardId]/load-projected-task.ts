import { eq } from "drizzle-orm";
import { db } from "@/data/store";
import { boards } from "@/db/schema";
import { validateWorkspaceAccess, type UserContext } from "@/lib/auth";
import { loadTaskDetailView } from "@/app/tasks/[taskId]/load-task-detail";
import { loadDelegatedBoardProjection } from "@/lib/tasks/delegated-board";

type Ctx = UserContext;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Members of the board's own workspace use the real board, not the projection. */
export async function isOwnBoardMember(ctx: Ctx, boardId: string): Promise<boolean> {
  if (!UUID_RE.test(boardId)) return false;
  const [board] = await db.select({ workspaceId: boards.workspaceId }).from(boards).where(eq(boards.id, boardId)).limit(1);
  return Boolean(board?.workspaceId && (await validateWorkspaceAccess(ctx.id, board.workspaceId)));
}

/**
 * The task panel of one task on a collaborator's delegated board — the same checks for the page
 * (direct links) and the panel API (opening from the board): the task must be one of the
 * projected tasks of this very board, and its detail view must load for the caller.
 */
export async function loadProjectedTaskPanel(
  ctx: Ctx,
  boardId: string,
  taskId: string,
  /** The board's projection when the caller already loaded it (the page). */
  loaded?: Awaited<ReturnType<typeof loadDelegatedBoardProjection>>
) {
  if (!ctx.activeWorkspace || !UUID_RE.test(taskId)) return null;
  const projection =
    loaded !== undefined
      ? loaded
      : await loadDelegatedBoardProjection(db, { userId: ctx.id, callerOrgId: ctx.activeWorkspace.orgId, boardId });
  if (!projection || !projection.tasks.some((t) => t.id === taskId)) return null;
  const view = await loadTaskDetailView(ctx, taskId);
  if (view.kind === "denied" || view.boardId !== boardId) return null;
  return view.props;
}
