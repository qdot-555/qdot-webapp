import { and, eq, inArray } from "drizzle-orm";
import { memberships, orgDelegationLinks, organizations, profiles } from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";
import { createNotifications } from "@/lib/notifications/create";

/**
 * A partnership request sent by email reaches the invitee's organization: its owners and admins
 * answer it, but the person whose email was used was invited too. Tell them how their
 * organization answered (unless they answered themselves). Best effort: never fails the answer.
 */
export async function notifyInvitedMemberOfAnswer(
  db: DbExecutor,
  params: { linkId: string; accepted: boolean; actorUserId: string }
): Promise<void> {
  try {
    const [link] = await db
      .select({
        invitedEmail: orgDelegationLinks.invitedEmail,
        sourceOrgId: orgDelegationLinks.sourceOrgId,
        targetOrgId: orgDelegationLinks.targetOrgId,
      })
      .from(orgDelegationLinks)
      .where(eq(orgDelegationLinks.id, params.linkId))
      .limit(1);
    if (!link?.invitedEmail) return;

    const [person] = await db
      .select({ userId: profiles.userId })
      .from(profiles)
      .where(eq(profiles.email, link.invitedEmail.toLowerCase()))
      .limit(1);
    if (!person || person.userId === params.actorUserId) return;

    // Only while they still belong to the organization that answered.
    const [member] = await db
      .select({ id: memberships.id })
      .from(memberships)
      .where(and(eq(memberships.orgId, link.targetOrgId), eq(memberships.userId, person.userId), eq(memberships.status, "active")))
      .limit(1);
    if (!member) return;

    const orgs = await db
      .select({ id: organizations.id, name: organizations.name })
      .from(organizations)
      .where(inArray(organizations.id, [link.sourceOrgId, link.targetOrgId]));
    const nameOf = (id: string) => orgs.find((o) => o.id === id)?.name ?? "An organization";
    const inviter = nameOf(link.sourceOrgId);
    const own = nameOf(link.targetOrgId);

    await createNotifications([
      {
        recipientUserId: person.userId,
        type: "delegation_link",
        title: params.accepted
          ? `${own} accepted ${inviter}'s collaboration invitation`
          : `${own} declined ${inviter}'s collaboration invitation`,
        body: params.accepted
          ? `${inviter} invited your organization through you. An owner or admin of ${own} accepted it.`
          : `${inviter} invited your organization through you. An owner or admin of ${own} declined it.`,
        entityType: "delegation_link",
        entityId: params.linkId,
        recipientKind: "member" as const,
        meta: { linkId: params.linkId, sourceOrgId: link.sourceOrgId, targetOrgId: link.targetOrgId, href: "/dashboard" },
      },
    ]);
  } catch (err) {
    console.warn("[link-answer-notify] could not notify the invited member:", err);
  }
}
