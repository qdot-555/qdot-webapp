import { redirect } from "next/navigation";
import { db } from "@/data/store";
import { getUserContext } from "@/lib/auth";
import BoardAccessDenied from "@/components/access/BoardAccessDenied";
import { PartnerCollaborationView } from "@/components/collaborators/PartnerCollaborationView";
import { loadPartnerCollaboration } from "@/lib/tasks/collaboration-partners";
import { findPartnershipBoard, partnershipBoardHref } from "@/lib/tasks/partnership-boards";

/**
 * /collaborations/:orgId — one immediate collaboration neighbour, from the active organization.
 * Not found unless the partner is a live, direct neighbour with at least one task this user
 * may open; this never reveals whether the organization exists.
 */
export default async function CollaborationPartnerPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgId: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login");
  const { orgId } = await params;
  // The partnership's board opens first (what they share with us, else what we share with them);
  // ?view=list keeps this list of every task between the two.
  const mode = (await searchParams).view;
  if (mode !== "list" && ctx.activeWorkspace?.orgId && orgId !== ctx.activeWorkspace.orgId && /^[0-9a-f-]{36}$/i.test(orgId)) {
    const incoming = await findPartnershipBoard(db, { ownerOrgId: orgId, partnerOrgId: ctx.activeWorkspace.orgId });
    const outgoing = incoming ? null : await findPartnershipBoard(db, { ownerOrgId: ctx.activeWorkspace.orgId, partnerOrgId: orgId });
    const board = incoming ?? outgoing;
    if (board) redirect(partnershipBoardHref(board));
  }
  const view = await loadPartnerCollaboration(db, {
    userId: ctx.id,
    callerOrgId: ctx.activeWorkspace?.orgId,
    partnerOrgId: orgId,
  });
  if (!view) return <BoardAccessDenied reason="not_found" resource="collaboration" />;
  return <PartnerCollaborationView partner={view.partner} tasks={view.tasks} workspaceName={ctx.activeWorkspace?.name} />;
}
