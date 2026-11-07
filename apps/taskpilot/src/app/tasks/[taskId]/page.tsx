import { redirect } from "next/navigation";
import { getUserContext } from "@/lib/auth";
import { db } from "@/data/store";
import BoardAccessDenied from "@/components/access/BoardAccessDenied";
import { CollaborationInvitationGate } from "@/components/collaborators/CollaborationInvitationGate";
import { findPendingCollaborationInvitation } from "@/lib/tasks/collaboration-invitation";
import { delegatingSideHref } from "@/lib/boards/board-kind";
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
  // A collaboration this organization started opens its original on its board, not as a second task.
  const openHref = await delegatingSideHref({ taskId, viewerOrgId: ctx.activeWorkspace.orgId });
  if (openHref) redirect(openHref);
  const view = await loadTaskDetailView(ctx, taskId);
  if (view.kind === "denied") {
    // An invited organization sees what it is asked to work on, and opens it once it accepts.
    const invitation = await findPendingCollaborationInvitation(db, { userId: ctx.id, orgId: ctx.activeWorkspace.orgId, taskId });
    if (invitation) return <CollaborationInvitationGate invitation={invitation} />;
    return <BoardAccessDenied reason={view.reason} resource="task" />;
  }
  return <TaskDetailClient {...view.props} />;
}
