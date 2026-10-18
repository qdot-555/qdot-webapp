import { redirect } from "next/navigation";
import { db } from "@/data/store";
import { getUserContext } from "@/lib/auth";
import BoardAccessDenied from "@/components/access/BoardAccessDenied";
import { CollaborationLanding } from "@/components/collaborators/CollaborationLanding";
import { listCollaborationPartners } from "@/lib/tasks/collaboration-partners";

/** /collaborations — the active organization's immediate collaboration neighbours. */
export default async function CollaborationsPage() {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login");
  if (!ctx.activeWorkspace) redirect("/dashboard");
  const partners = await listCollaborationPartners(db, { userId: ctx.id, callerOrgId: ctx.activeWorkspace.orgId });
  if (!partners) return <BoardAccessDenied reason="not_found" resource="collaboration" />;
  const role = ctx.activeWorkspace.role;
  return (
    <CollaborationLanding
      partners={partners}
      workspaceName={ctx.activeWorkspace.name}
      canInvite={role === "owner" || role === "admin"}
    />
  );
}
