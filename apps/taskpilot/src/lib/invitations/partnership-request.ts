import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { db as appDb } from "@/data/store";
import { memberships, orgDelegationLinks } from "@/db/schema";
import { createCollaboration } from "@/lib/tasks/collaboration-service";
import { resolveCollaboratingOrg } from "@/lib/tasks/collaboration-queries";
import { notifyIncomingDelegation } from "@/lib/tasks/delegation-notify";
import { createNotifications } from "@/lib/notifications/create";

type Db = typeof appDb;

/**
 * A partnership request from one organization to another: its owners and admins answer it (and
 * the person whose email was used, if any, is told). Used when an organization is invited by
 * name/code, by the email of someone in exactly one organization, and when a person who received
 * an email invitation sends it on to an organization they are only a member of.
 *
 * - `existed`: a link was already there (partners, or a request waiting) and was left as it is.
 * - `taskShared`: the task the request travels with, if any, was sent along.
 */
export async function sendPartnershipRequest(
  db: Db,
  args: {
    sourceOrgId: string;
    sourceOrgName: string;
    targetOrgId: string;
    targetOrgName: string;
    requestedByUserId: string;
    requestedByName: string;
    invitedEmail: string | null;
    /** Told about the request besides the target's owners/admins (the invited person). */
    recipientUserId: string | null;
    taskId: string | null;
  }
): Promise<{ linkId: string; status: string; existed: boolean; taskShared: boolean }> {
  const { sourceOrgId, targetOrgId, requestedByUserId } = args;
  const invitedEmail = args.invitedEmail ? args.invitedEmail.toLowerCase().trim() : null;
  const taskAlong = () => sendTaskAlong(db, args.taskId, sourceOrgId, requestedByUserId, targetOrgId);

  const [existing] = await db
    .select({ id: orgDelegationLinks.id, status: orgDelegationLinks.status })
    .from(orgDelegationLinks)
    .where(
      or(
        and(eq(orgDelegationLinks.sourceOrgId, sourceOrgId), eq(orgDelegationLinks.targetOrgId, targetOrgId)),
        and(eq(orgDelegationLinks.sourceOrgId, targetOrgId), eq(orgDelegationLinks.targetOrgId, sourceOrgId))
      )
    )
    .limit(1);

  let link: { id: string; status: string };
  if (existing && existing.status !== "revoked") {
    // Already partners (or a request is waiting): no new request; the task, if any, travels with
    // it. A request this organization sent before the email was remembered gets it now.
    if (invitedEmail) {
      await db
        .update(orgDelegationLinks)
        .set({ invitedEmail })
        .where(
          and(
            eq(orgDelegationLinks.id, existing.id),
            eq(orgDelegationLinks.sourceOrgId, sourceOrgId),
            eq(orgDelegationLinks.status, "pending"),
            isNull(orgDelegationLinks.invitedEmail)
          )
        );
    }
    return { linkId: existing.id, status: existing.status, existed: true, taskShared: await taskAlong() };
  } else if (existing) {
    const [reopened] = await db
      .update(orgDelegationLinks)
      .set({
        sourceOrgId,
        targetOrgId,
        status: "pending",
        requestedByUserId,
        approvedByUserId: null,
        approvedAt: null,
        createdAt: new Date(),
        invitedEmail,
      })
      .where(eq(orgDelegationLinks.id, existing.id))
      .returning();
    link = reopened;
  } else {
    const [inserted] = await db
      .insert(orgDelegationLinks)
      .values({ sourceOrgId, targetOrgId, status: "pending", requestedByUserId, invitedEmail })
      .returning();
    link = inserted;
  }

  // Notify the target organization's owners/admins (and the invited person).
  const targetAdmins = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(
      and(
        eq(memberships.orgId, targetOrgId),
        inArray(memberships.role, ["owner", "admin"]),
        eq(memberships.status, "active")
      )
    );
  const recipients = new Set<string>(targetAdmins.map((m) => m.userId));
  if (args.recipientUserId) recipients.add(args.recipientUserId);

  try {
    await createNotifications(
      Array.from(recipients).map((recipientUserId) => ({
        recipientUserId,
        type: "delegation_link",
        title: `${args.sourceOrgName} wants to collaborate with ${args.targetOrgName}`,
        body: `${args.requestedByName} from ${args.sourceOrgName} sent an organization collaboration invitation.`,
        entityType: "delegation_link",
        entityId: link.id,
        recipientKind: "member" as const,
        meta: {
          linkId: link.id,
          sourceOrgId,
          targetOrgId,
          sourceOrgName: args.sourceOrgName,
          href: "/settings/team?tab=collaborators",
        },
      }))
    );
  } catch (notifErr) {
    console.warn("Could not dispatch organization collaborator invitation notifications:", notifErr);
  }

  return { linkId: link.id, status: link.status, existed: false, taskShared: await taskAlong() };
}

/**
 * Invited from a task: starts a collaboration on it (pending) with the other organization,
 * together with the partnership request — one invitation, one answer. False when the task cannot
 * travel (the requester may not collaborate from it, or a request the other organization sent is
 * still waiting for the requester's answer).
 */
async function sendTaskAlong(
  db: Db,
  taskId: string | null | undefined,
  orgId: string,
  userId: string,
  targetOrgId: string
): Promise<boolean> {
  if (!taskId) return false;
  const travelling = await delegableTaskFor(db, taskId, orgId, userId);
  if (!travelling) return false;
  const created = await createCollaboration(db, {
    parentTaskId: taskId,
    actorUserId: userId,
    actingOrgId: orgId,
    targetOrgId,
    allowPendingLinkRequest: true,
  });
  if (!created.ok) return false;
  await notifyIncomingDelegation(db, { taskId: created.data.subtaskId, delegation: created.data.delegation });
  return true;
}

/**
 * The task the caller's organization may collaborate from (its own ordinary task, or a
 * collaboration it is the active partner on; owners and admins only). Null otherwise.
 */
export async function delegableTaskFor(
  db: Db,
  taskId: string,
  orgId: string,
  userId: string
): Promise<{ taskId: string; parentDelegationId: string | null } | null> {
  const acting = await resolveCollaboratingOrg(db, { taskId, userId, activeOrgId: orgId });
  return acting === orgId ? { taskId, parentDelegationId: null } : null;
}
