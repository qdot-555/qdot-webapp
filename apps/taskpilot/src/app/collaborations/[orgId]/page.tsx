import { redirect } from "next/navigation";
import { db } from "@/data/store";
import { getUserContext } from "@/lib/auth";
import BoardAccessDenied from "@/components/access/BoardAccessDenied";
import { collaboratorDetailsHref, findPartnershipBoard, partnershipBoardHref } from "@/lib/tasks/partnership-boards";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * /collaborations/:orgId — where "this partner" links lead (the workspace dropdown, the partner
 * chips on a task). It has no screen of its own: it opens the partnership's board (what they
 * share with us, else what we share with them); without one, an owner or admin gets the
 * collaborator's details in settings. Anyone else gets not found, which never reveals whether
 * the organization exists.
 */
export default async function CollaborationPartnerPage({ params }: { params: Promise<{ orgId: string }> }) {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login");
  const { orgId } = await params;
  const callerOrgId = ctx.activeWorkspace?.orgId;
  if (!callerOrgId || orgId === callerOrgId || !UUID_RE.test(orgId)) {
    return <BoardAccessDenied reason="not_found" resource="collaboration" />;
  }

  const incoming = await findPartnershipBoard(db, { ownerOrgId: orgId, partnerOrgId: callerOrgId });
  const board = incoming ?? (await findPartnershipBoard(db, { ownerOrgId: callerOrgId, partnerOrgId: orgId }));
  if (board) redirect(partnershipBoardHref(board));

  const details = await collaboratorDetailsHref(db, { userId: ctx.id, callerOrgId, partnerOrgId: orgId });
  if (details) redirect(details);

  return <BoardAccessDenied reason="not_found" resource="collaboration" />;
}
