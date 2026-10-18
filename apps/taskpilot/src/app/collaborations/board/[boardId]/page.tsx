import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/data/store";
import { boards } from "@/db/schema";
import { getUserContext, validateWorkspaceAccess } from "@/lib/auth";
import BoardAccessDenied from "@/components/access/BoardAccessDenied";
import { ProjectedBoardClient } from "@/components/collaborators/ProjectedBoardClient";
import { TaskDetailClient } from "@/app/tasks/[taskId]/TaskDetailClient";
import { loadTaskDetailView } from "@/app/tasks/[taskId]/load-task-detail";
import { loadDelegatedBoardProjection } from "@/lib/tasks/delegated-board";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

/**
 * /collaborations/board/:boardId — a collaborator's projection of another organization's board
 * (Decision D): its workflow columns with only the tasks delegated to the active organization,
 * and the selected task's panel over it. Not membership: members of the board's own workspace
 * are sent to the real board, everyone else without a delegated task there gets not found.
 */
export default async function DelegatedBoardPage({
  params,
  searchParams,
}: {
  params: Promise<{ boardId: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login");
  if (!ctx.activeWorkspace) redirect("/dashboard");

  const { boardId } = await params;
  const taskId = first((await searchParams).task);
  const boardHref = `/collaborations/board/${boardId}`;

  if (UUID_RE.test(boardId)) {
    const [board] = await db.select({ workspaceId: boards.workspaceId }).from(boards).where(eq(boards.id, boardId)).limit(1);
    if (board?.workspaceId && (await validateWorkspaceAccess(ctx.id, board.workspaceId))) {
      redirect(`/board/${boardId}${taskId ? `?task=${encodeURIComponent(taskId)}` : ""}`);
    }
  }

  const projection = await loadDelegatedBoardProjection(db, {
    userId: ctx.id,
    callerOrgId: ctx.activeWorkspace.orgId,
    boardId,
  });
  if (!projection) return <BoardAccessDenied reason="not_found" resource="board" />;

  const boardView = (
    <ProjectedBoardClient
      boardId={boardId}
      title={projection.title}
      workspaceName={ctx.activeWorkspace.name}
      columns={projection.columns}
      tasks={projection.tasks}
      selectedTaskId={taskId}
    />
  );
  if (!taskId) return boardView;

  // The selected task must be one of the projected tasks of this very board.
  if (!projection.tasks.some((t) => t.id === taskId)) {
    return <BoardAccessDenied reason="not_found" resource="task" />;
  }
  const view = await loadTaskDetailView(ctx, taskId);
  if (view.kind === "denied" || view.boardId !== boardId) {
    return <BoardAccessDenied reason="not_found" resource="task" />;
  }
  return <TaskDetailClient {...view.props} backdrop={boardView} closeHref={boardHref} />;
}
