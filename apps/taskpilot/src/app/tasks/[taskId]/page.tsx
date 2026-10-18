import { redirect } from "next/navigation";
import { getUserContext } from "@/lib/auth";
import BoardAccessDenied from "@/components/access/BoardAccessDenied";
import { TaskDetailClient } from "./TaskDetailClient";
import { loadTaskDetailView } from "./load-task-detail";

export default async function TaskDetailPage({
  params,
}: {
  params: Promise<{ taskId: string }>;
}) {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login");

  if (!ctx.activeWorkspace) {
    redirect("/dashboard");
  }

  const { taskId } = await params;
  const view = await loadTaskDetailView(ctx, taskId);
  if (view.kind === "denied") {
    return <BoardAccessDenied reason={view.reason} resource="task" />;
  }
  return <TaskDetailClient {...view.props} />;
}
