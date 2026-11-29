import { and, asc, eq, isNull, ne, or } from "drizzle-orm";
import { invitations, memberships, orgDelegationLinks, organizations } from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";
import { completeTaskInvitation } from "@/lib/invitations/task-invitation";
import { approvePartnerLink, type LifecycleDb } from "@/lib/tasks/delegation-service";

/**
 * Collaborator invitations sent by email (role "collaborator"): one organization asks another to
 * become partners. The invitee may not have an organization yet when they accept; the invitation
 * then stays accepted but not archived, and connects as soon as they create one.
 */

export type CollaboratorInvitation = {
  id: string;
  orgId: string;
  email: string;
  invitedByUserId: string;
};

export type CollaborationOrgOption = {
  orgId: string;
  name: string;
  role: string;
  /** Owner/admin: accepting connects it. Otherwise it becomes a request its owners/admins answer. */
  canConnect: boolean;
};

const ROLE_ORDER: Record<string, number> = { owner: 0, admin: 1 };

/**
 * Every organization this person belongs to except the inviting one: owned first, then
 * administered, then the rest, each by name (a stable order). With two or more they choose
 * which one the invitation goes to when they accept.
 */
export async function collaborationOrgsFor(
  db: DbExecutor,
  userId: string,
  inviterOrgId: string
): Promise<CollaborationOrgOption[]> {
  const rows = await db
    .select({ orgId: memberships.orgId, role: memberships.role, name: organizations.name })
    .from(memberships)
    .innerJoin(organizations, eq(organizations.id, memberships.orgId))
    .where(
      and(
        eq(memberships.userId, userId),
        eq(memberships.status, "active"),
        ne(memberships.orgId, inviterOrgId)
      )
    )
    .orderBy(asc(organizations.name), asc(organizations.id));
  return rows
    .map((r) => ({ orgId: r.orgId, name: r.name, role: r.role, canConnect: r.role === "owner" || r.role === "admin" }))
    .sort((a, b) => (ROLE_ORDER[a.role] ?? 2) - (ROLE_ORDER[b.role] ?? 2));
}

/**
 * Makes the two organizations partners after the invitee accepted (approving the inviter's
 * pending request, with the tasks sent along with it), hands over the task the invitation was
 * sent from, if any, and archives the invitation.
 */
export async function connectCollaboratorInvitation(
  db: LifecycleDb,
  args: { invitation: CollaboratorInvitation; recipientOrgId: string; userId: string }
): Promise<void> {
  const { invitation: inv, recipientOrgId, userId } = args;
  const [existingLink] = await db
    .select({ id: orgDelegationLinks.id, status: orgDelegationLinks.status, sourceOrgId: orgDelegationLinks.sourceOrgId })
    .from(orgDelegationLinks)
    .where(
      or(
        and(eq(orgDelegationLinks.sourceOrgId, inv.orgId), eq(orgDelegationLinks.targetOrgId, recipientOrgId)),
        and(eq(orgDelegationLinks.sourceOrgId, recipientOrgId), eq(orgDelegationLinks.targetOrgId, inv.orgId))
      )
    )
    .limit(1);

  // A pending request from the inviter: approving it through the service also accepts the
  // tasks sent with it. Otherwise (or when the invitee may not approve), approve it directly.
  const approvedViaService =
    existingLink?.status === "pending" && existingLink.sourceOrgId === inv.orgId
      ? (await approvePartnerLink(db, { linkId: existingLink.id, actorUserId: userId })).ok
      : false;
  if (approvedViaService) {
    // Approved, with its tasks.
  } else if (existingLink) {
    await db
      .update(orgDelegationLinks)
      .set({ status: "approved", approvedByUserId: userId, approvedAt: new Date() })
      .where(eq(orgDelegationLinks.id, existingLink.id));
  } else {
    await db
      .insert(orgDelegationLinks)
      .values({
        sourceOrgId: inv.orgId,
        targetOrgId: recipientOrgId,
        status: "approved",
        requestedByUserId: inv.invitedByUserId,
        approvedByUserId: userId,
        approvedAt: new Date(),
        invitedEmail: inv.email.toLowerCase().trim(),
      })
      .onConflictDoNothing();
  }

  // Invited from a task: delegate it to the invitee's organization and accept it.
  await completeTaskInvitation(db, {
    invitationId: inv.id,
    inviterOrgId: inv.orgId,
    inviterUserId: inv.invitedByUserId,
    recipientOrgId,
    recipientUserId: userId,
  }).catch((err) => console.error("[collaborator-invitation] task hand-over failed:", err));

  await db
    .update(invitations)
    .set({ archivedAt: new Date() })
    .where(and(eq(invitations.id, inv.id), isNull(invitations.archivedAt)));
}

/** Collaborator invitations this user accepted while having no organization (not yet connected). */
export async function collaboratorInvitationsAwaitingOrg(db: DbExecutor, userId: string): Promise<CollaboratorInvitation[]> {
  return db
    .select({
      id: invitations.id,
      orgId: invitations.orgId,
      email: invitations.email,
      invitedByUserId: invitations.invitedByUserId,
    })
    .from(invitations)
    .where(
      and(
        eq(invitations.acceptedByUserId, userId),
        eq(invitations.role, "collaborator"),
        eq(invitations.status, "accepted"),
        isNull(invitations.archivedAt)
      )
    );
}
