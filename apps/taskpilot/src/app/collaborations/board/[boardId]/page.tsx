import { redirect } from "next/navigation";
import { db } from "@/data/store";
import { getUserContext } from "@/lib/auth";
import BoardAccessDenied from "@/components/access/BoardAccessDenied";
import { ProjectedBoardClient } from "@/components/collaborators/ProjectedBoardClient";
import { isOwnBoardMember, loadProjectedTaskPanel } from "./load-projected-task";
import { loadDelegatedBoardProjection } from "@/lib/tasks/delegated-board";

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

  if (await isOwnBoardMember(ctx, boardId)) {
    redirect(`/board/${boardId}${taskId ? `?task=${encodeURIComponent(taskId)}` : ""}`);
  }

  const projection = await loadDelegatedBoardProjection(db, {
    userId: ctx.id,
    callerOrgId: ctx.activeWorkspace.orgId,
    boardId,
  });
  if (!projection) return <BoardAccessDenied reason="not_found" resource="board" />;

  // A direct link (or a refresh) with ?task= renders that task's panel; opening and closing
  // panels from the board itself happens in the browser (ProjectedBoardClient) without a
  // page navigation.
  const initialPanel = taskId ? await loadProjectedTaskPanel(ctx, boardId, taskId, projection) : null;
  if (taskId && !initialPanel) return <BoardAccessDenied reason="not_found" resource="task" />;

  return (
    <ProjectedBoardClient
      boardId={boardId}
      title={projection.title}
      workspaceName={ctx.activeWorkspace.name}
      columns={projection.columns}
      tasks={projection.tasks}
      selectedTaskId={taskId}
      initialPanel={initialPanel}
    />
  );
}
