import { redirect } from "next/navigation";
import { db } from "@/data/store";
import { getUserContext } from "@/lib/auth";
import BoardAccessDenied from "@/components/access/BoardAccessDenied";
import { PartnerCollaborationView } from "@/components/collaborators/PartnerCollaborationView";
import { loadPartnerCollaboration } from "@/lib/tasks/collaboration-partners";

/**
 * /collaborations/:orgId — one immediate collaboration neighbour, from the active organization.
 * Not found unless the partner is a live, direct neighbour with at least one task this user
 * may open; this never reveals whether the organization exists.
 */
export default async function CollaborationPartnerPage({ params }: { params: Promise<{ orgId: string }> }) {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login");
  const { orgId } = await params;
  const view = await loadPartnerCollaboration(db, {
    userId: ctx.id,
    callerOrgId: ctx.activeWorkspace?.orgId,
    partnerOrgId: orgId,
  });
  if (!view) return <BoardAccessDenied reason="not_found" resource="collaboration" />;
  return <PartnerCollaborationView partner={view.partner} tasks={view.tasks} workspaceName={ctx.activeWorkspace?.name} />;
}
