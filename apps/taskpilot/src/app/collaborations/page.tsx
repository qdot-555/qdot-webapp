import { redirect } from "next/navigation";

/**
 * /collaborations — no landing page: collaborator organizations are reached from the workspace
 * dropdown (Collaborators) and open their own screen (/collaborations/:orgId). Old links and
 * bookmarks go to the dashboard instead of a dead page.
 */
export default function CollaborationsPage() {
  redirect("/dashboard");
}
