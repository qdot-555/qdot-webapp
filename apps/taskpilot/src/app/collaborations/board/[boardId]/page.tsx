import { redirect } from "next/navigation";
import { db } from "@/data/store";
import { getUserContext } from "@/lib/auth";
import BoardAccessDenied from "@/components/access/BoardAccessDenied";
import { CollaborationInvitationGate } from "@/components/collaborators/CollaborationInvitationGate";
import { findPendingCollaborationInvitation } from "@/lib/tasks/collaboration-invitation";
import { ProjectedBoardClient } from "@/components/collaborators/ProjectedBoardClient";
import { isOwnBoardMember, loadProjectedTaskPanel } from "./load-projected-task";
import { loadDelegatedBoardProjection } from "@/lib/tasks/delegated-board";
import { loadOwnerPartnershipBoard, loadPartnershipNav } from "@/lib/tasks/partnership-boards";
import { boards, organizations } from "@/db/schema";
import { eq } from "drizzle-orm";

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

  // The owner's partnership board: every collaboration it shares with that partner.
  const ownerView = await loadOwnerPartnershipBoard(db, { userId: ctx.id, callerOrgId: ctx.activeWorkspace.orgId, boardId });
  if (ownerView) {
    // A link to one of its collaborations: open it (next to its original).
    const linked = taskId ? new Map(Object.entries(ownerView.taskHrefs)).get(taskId) : undefined;
    if (linked) redirect(linked);
    const known = ownerView.partnerName !== "an invited organization";
    const nav = known
      ? await loadPartnershipNav(db, {
          callerOrgId: ctx.activeWorkspace.orgId!,
          partnerOrgId: ownerView.partnerOrgId,
          partnerName: ownerView.partnerName,
          current: "outgoing",
          userId: ctx.id,
        })
      : null;
    return (
      <ProjectedBoardClient
        boardId={boardId}
        title={`Shared with ${ownerView.partnerName}`}
        isCollaborationBoard
        workspaceName={ctx.activeWorkspace.name}
        columns={ownerView.columns}
        tasks={ownerView.tasks}
        taskHrefs={ownerView.taskHrefs}
        partnerName={ownerView.partnerName}
        nav={nav}
      />
    );
  }

  // The partnership board of the caller's own organization, for a member or viewer: the
  // partnership is for owners and admins (the normal board page would only send them back here).
  const [ownKind] = /^[0-9a-f-]{36}$/i.test(boardId)
    ? await db.select({ kind: boards.kind, orgId: boards.orgId }).from(boards).where(eq(boards.id, boardId)).limit(1)
    : [];
  if (ownKind?.kind === "collaboration" && ownKind.orgId === ctx.activeWorkspace.orgId) {
    return <BoardAccessDenied reason="not_found" resource="board" />;
  }

  if (await isOwnBoardMember(ctx, boardId)) {
    redirect(`/board/${boardId}${taskId ? `?task=${encodeURIComponent(taskId)}` : ""}`);
  }

  const projection = await loadDelegatedBoardProjection(db, {
    userId: ctx.id,
    callerOrgId: ctx.activeWorkspace.orgId,
    boardId,
  });
  if (!projection) {
    // A collaboration board opens once its invitation is accepted.
    const invitation = await findPendingCollaborationInvitation(db, { userId: ctx.id, orgId: ctx.activeWorkspace.orgId, boardId });
    if (invitation) return <CollaborationInvitationGate invitation={invitation} />;
    return <BoardAccessDenied reason="not_found" resource="board" />;
  }

  // A direct link (or a refresh) with ?task= renders that task's panel; opening and closing
  // panels from the board itself happens in the browser (ProjectedBoardClient) without a
  // page navigation.
  const initialPanel = taskId ? await loadProjectedTaskPanel(ctx, boardId, taskId, projection) : null;
  if (taskId && !initialPanel) {
    // A new invitation on a partnership board already in use: it opens once accepted.
    const invitation = await findPendingCollaborationInvitation(db, { userId: ctx.id, orgId: ctx.activeWorkspace.orgId, taskId });
    if (invitation) return <CollaborationInvitationGate invitation={invitation} />;
    return <BoardAccessDenied reason="not_found" resource="task" />;
  }

  // A partnership's board, seen by the partner: the switch to its other direction (owners and
  // admins; members and viewers only see the tasks assigned to them, nothing of the partnership).
  const managesPartnership = ctx.activeWorkspace.role === "owner" || ctx.activeWorkspace.role === "admin";
  const owner = projection.isCollaborationBoard ? await boardOwner(boardId) : null;
  const nav =
    owner && ctx.activeWorkspace.orgId && managesPartnership
      ? await loadPartnershipNav(db, { callerOrgId: ctx.activeWorkspace.orgId, partnerOrgId: owner.id, partnerName: owner.name, current: "incoming", userId: ctx.id })
      : null;

  return (
    <ProjectedBoardClient
      canManagePartnership={managesPartnership}
      partnerName={owner?.name ?? null}
      nav={nav}
      boardId={boardId}
      title={projection.title}
      isCollaborationBoard={projection.isCollaborationBoard}
      workspaceName={ctx.activeWorkspace.name}
      columns={projection.columns}
      tasks={projection.tasks}
      selectedTaskId={taskId}
      initialPanel={initialPanel}
    />
  );
}

/** The organization that owns a board (the one sharing a partnership's board). */
async function boardOwner(boardId: string) {
  const [row] = await db
    .select({ id: organizations.id, name: organizations.name })
    .from(boards)
    .innerJoin(organizations, eq(organizations.id, boards.orgId))
    .where(eq(boards.id, boardId))
    .limit(1);
  return row ?? null;
}
