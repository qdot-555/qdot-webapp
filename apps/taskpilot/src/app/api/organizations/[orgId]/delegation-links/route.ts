import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, or, inArray, isNull } from "drizzle-orm";
import { db } from "@/data/store";
import { memberships, organizations, orgDelegationLinks, profiles, taskDelegations, tasks, invitations } from "@/db/schema";
import { getTaskRelationshipContext } from "@/lib/tasks/task-access";
import { recordInvitationTask } from "@/lib/invitations/task-invitation";
import { createTaskDelegation } from "@/lib/tasks/delegation-service";
import { notifyIncomingDelegation } from "@/lib/tasks/delegation-notify";
import { rateLimit, rateLimitHeaders, type RateLimitOptions } from "@/lib/auth/rate-limit";
import { getServerUser } from "@/lib/auth";
import { canManageOrgCollaborators, type OrgMembershipRole } from "@/lib/auth/roles";
import { liveDelegationEdgeCondition } from "@/lib/tasks/visibility";
import { createNotifications } from "@/lib/notifications/create";
import { generateInvitationToken, calculateExpirationDate, generateInvitationUrl } from "@/lib/invitation-tokens";
import { sendInvitationEmail } from "@/lib/email";

type RouteContext = {
  params: Promise<{ orgId: string }>;
};

const CreateLinkSchema = z.object({
  targetOrgId: z.string().uuid().optional(),
  email: z.string().email().optional(),
  contactUserId: z.string().uuid().optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
  // Invited from this task: it travels with the invitation (validated below, never trusted).
  taskId: z.string().uuid().optional().nullable(),
}).refine((data) => Boolean(data.targetOrgId || data.email), {
  message: "Either targetOrgId or email is required",
});

/**
 * GET /api/organizations/[orgId]/delegation-links
 * Lists all incoming and outgoing delegation links for an organization with enriched partner metadata and delegated tasks.
 * Also includes pending outgoing collaborator email invitations.
 */
export async function GET(_req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await context.params;

  const callerMembership = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(
      and(
        eq(memberships.orgId, orgId),
        eq(memberships.userId, user.id),
        eq(memberships.status, "active")
      )
    )
    .limit(1);

  if (!callerMembership[0] || !canManageOrgCollaborators(callerMembership[0].role as OrgMembershipRole)) {
    return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }

  const rawLinks = await db
    .select({
      id: orgDelegationLinks.id,
      sourceOrgId: orgDelegationLinks.sourceOrgId,
      targetOrgId: orgDelegationLinks.targetOrgId,
      status: orgDelegationLinks.status,
      requestedByUserId: orgDelegationLinks.requestedByUserId,
      approvedByUserId: orgDelegationLinks.approvedByUserId,
      approvedAt: orgDelegationLinks.approvedAt,
      createdAt: orgDelegationLinks.createdAt,
    })
    .from(orgDelegationLinks)
    .where(
      or(
        eq(orgDelegationLinks.sourceOrgId, orgId),
        eq(orgDelegationLinks.targetOrgId, orgId)
      )
    );

  const partnerOrgIds = new Set<string>();
  const userIds = new Set<string>();

  for (const l of rawLinks) {
    const partnerId = l.sourceOrgId === orgId ? l.targetOrgId : l.sourceOrgId;
    partnerOrgIds.add(partnerId);
    if (l.requestedByUserId) userIds.add(l.requestedByUserId);
    if (l.approvedByUserId) userIds.add(l.approvedByUserId);
  }

  const orgMap = new Map<string, { id: string; name: string; organizationCode: string; orgIdentifier: string; logoUrl: string | null }>();
  if (partnerOrgIds.size > 0) {
    const orgRows = await db
      .select({
        id: organizations.id,
        name: organizations.name,
        organizationCode: organizations.organizationCode,
        orgIdentifier: organizations.orgIdentifier,
        logoUrl: organizations.logoUrl,
      })
      .from(organizations)
      .where(inArray(organizations.id, Array.from(partnerOrgIds)));

    for (const o of orgRows) {
      orgMap.set(o.id, o);
    }
  }

  const userMap = new Map<string, { userId: string; displayName: string | null; email: string | null; avatarUrl: string | null }>();
  if (userIds.size > 0) {
    const profRows = await db
      .select({
        userId: profiles.userId,
        displayName: profiles.displayName,
        email: profiles.email,
        avatarUrl: profiles.avatarUrl,
      })
      .from(profiles)
      .where(inArray(profiles.userId, Array.from(userIds)));

    for (const p of profRows) {
      userMap.set(p.userId, p);
    }
  }

  // Fetch active delegated tasks between orgId and partner orgs
  const delegatedTaskMap = new Map<string, Array<{ id: string; title: string; status: string }>>();
  if (partnerOrgIds.size > 0) {
    const activeDelegations = await db
      .select({
        taskId: taskDelegations.taskId,
        taskTitle: tasks.title,
        delegatedByOrgId: taskDelegations.delegatedByOrgId,
        delegatedToOrgId: taskDelegations.delegatedToOrgId,
        status: taskDelegations.status,
      })
      .from(taskDelegations)
      .innerJoin(tasks, eq(tasks.id, taskDelegations.taskId))
      .where(
        and(
          or(
            and(
              eq(taskDelegations.delegatedByOrgId, orgId),
              inArray(taskDelegations.delegatedToOrgId, Array.from(partnerOrgIds))
            ),
            and(
              inArray(taskDelegations.delegatedByOrgId, Array.from(partnerOrgIds)),
              eq(taskDelegations.delegatedToOrgId, orgId)
            )
          ),
          eq(taskDelegations.status, "active"),
          liveDelegationEdgeCondition(taskDelegations.id)
        )
      );

    for (const d of activeDelegations) {
      const partnerId = d.delegatedByOrgId === orgId ? d.delegatedToOrgId : d.delegatedByOrgId;
      const list = delegatedTaskMap.get(partnerId) || [];
      if (!list.some((item) => item.id === d.taskId)) {
        list.push({
          id: d.taskId,
          title: d.taskTitle,
          status: d.status,
        });
      }
      delegatedTaskMap.set(partnerId, list);
    }
  }

  const links = rawLinks.map((l) => {
    const isOutgoing = l.sourceOrgId === orgId;
    const partnerId = isOutgoing ? l.targetOrgId : l.sourceOrgId;
    // A request this organization sent (by email) that the other side never accepted: who that
    // is stays hidden until they accept — an email must not reveal which organization it
    // belongs to.
    const masked = isOutgoing && !l.approvedAt && l.status !== "approved";
    const partnerOrg = masked
      ? INVITED_ORGANIZATION
      : orgMap.get(partnerId) || {
          id: partnerId,
          name: "Partner Organization",
          organizationCode: "",
          orgIdentifier: "",
          logoUrl: null,
        };

    return {
      id: l.id,
      sourceOrgId: l.sourceOrgId,
      targetOrgId: masked ? "" : l.targetOrgId,
      status: l.status,
      direction: isOutgoing ? "outgoing" : "incoming",
      partnerOrg,
      requestedBy: l.requestedByUserId ? userMap.get(l.requestedByUserId) ?? null : null,
      approvedBy: l.approvedByUserId ? userMap.get(l.approvedByUserId) ?? null : null,
      approvedAt: l.approvedAt,
      createdAt: l.createdAt,
      delegatedTasks: masked ? [] : delegatedTaskMap.get(partnerId) || [],
    };
  });

  // Fetch pending outgoing collaborator email invitations
  const pendingInvitations = await db
    .select({
      id: invitations.id,
      email: invitations.email,
      role: invitations.role,
      status: invitations.status,
      token: invitations.token,
      expiresAt: invitations.expiresAt,
      createdAt: invitations.createdAt,
    })
    .from(invitations)
    .where(
      and(
        eq(invitations.orgId, orgId),
        eq(invitations.role, "collaborator"),
        eq(invitations.status, "pending"),
        isNull(invitations.archivedAt)
      )
    );

  const pendingEmailInvites = pendingInvitations.map((inv) => ({
    id: inv.id,
    email: inv.email,
    role: inv.role,
    status: inv.status,
    invitationUrl: generateInvitationUrl(inv.token),
    expiresAt: inv.expiresAt?.toISOString(),
    createdAt: inv.createdAt?.toISOString(),
  }));

  return NextResponse.json({ ok: true, links, pendingEmailInvitations: pendingEmailInvites });
}

/**
 * POST /api/organizations/[orgId]/delegation-links
 * Securely invites or requests a collaboration link by email address or partner organization ID.
 */
export async function POST(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await context.params;

  const callerMembership = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(
      and(
        eq(memberships.orgId, orgId),
        eq(memberships.userId, user.id),
        eq(memberships.status, "active")
      )
    )
    .limit(1);

  if (!callerMembership[0] || !canManageOrgCollaborators(callerMembership[0].role as OrgMembershipRole)) {
    return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }

  const limited = rateLimit(`collaborator-invite:${user.id}`, INVITE_RATE);
  if (!limited.ok) {
    return NextResponse.json(
      { ok: false, error: "Too many invitations. Please wait a few minutes and try again." },
      { status: 429, headers: rateLimitHeaders(limited, INVITE_RATE.limit) }
    );
  }

  const body = await req.json();
  const parsed = CreateLinkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  const { targetOrgId: explicitTargetOrgId, email: rawEmail, contactUserId, taskId: fromTaskId } = parsed.data;

  const [callerOrg] = await db
    .select({ id: organizations.id, name: organizations.name })
    .from(organizations)
    .where(eq(organizations.id, orgId))
    .limit(1);

  const [callerProfile] = await db
    .select({ displayName: profiles.displayName, email: profiles.email })
    .from(profiles)
    .where(eq(profiles.userId, user.id))
    .limit(1);

  const callerOrgName = callerOrg?.name || "An organization";
  const callerName = callerProfile?.displayName || callerProfile?.email || "An administrator";

  let resolvedTargetOrgId: string | null = explicitTargetOrgId ?? null;
  let resolvedRecipientUserId: string | null = contactUserId ?? null;

  // If email was provided, securely determine recipient context without leaking directory
  if (rawEmail) {
    const targetEmail = rawEmail.toLowerCase().trim();

    // Look for existing user profile by email
    const [targetProfile] = await db
      .select({ userId: profiles.userId, displayName: profiles.displayName, email: profiles.email })
      .from(profiles)
      .where(eq(profiles.email, targetEmail))
      .limit(1);

    if (targetProfile) {
      resolvedRecipientUserId = targetProfile.userId;

      // Find target user's active organization (prefer owner/admin role)
      const userMemberships = await db
        .select({
          orgId: memberships.orgId,
          role: memberships.role,
          orgName: organizations.name,
        })
        .from(memberships)
        .innerJoin(organizations, eq(organizations.id, memberships.orgId))
        .where(
          and(
            eq(memberships.userId, targetProfile.userId),
            eq(memberships.status, "active")
          )
        );

      const preferredMembership =
        userMemberships.find((m) => m.role === "owner" && m.orgId !== orgId) ||
        userMemberships.find((m) => m.role === "admin" && m.orgId !== orgId) ||
        userMemberships.find((m) => m.orgId !== orgId);

      if (preferredMembership) {
        resolvedTargetOrgId = preferredMembership.orgId;
      }
    }

    // If no existing organization was resolved for the user, generate secure collaborator invitation
    if (!resolvedTargetOrgId) {
      const token = generateInvitationToken();
      const expiresAt = calculateExpirationDate(14);

      const [invitation] = await db
        .insert(invitations)
        .values({
          orgId,
          email: targetEmail,
          role: "collaborator",
          token,
          status: "pending",
          invitedByUserId: user.id,
          expiresAt,
        })
        .returning();

      // From a task the caller's organization may delegate: the task travels with the invitation.
      const travellingTask = fromTaskId ? await delegableTaskFor(fromTaskId, orgId, user.id) : null;
      const taskRecorded = travellingTask ? await recordInvitationTask(db, invitation.id, travellingTask) : false;

      // Send email
      sendInvitationEmail({
        recipientEmail: targetEmail,
        inviterName: callerName,
        organizationName: callerOrgName,
        role: "collaborator",
        token,
        expiresAt,
      }).catch((err) => console.error("Failed to send collaborator invitation email:", err));

      if (resolvedRecipientUserId) {
        await createNotifications([
          {
            recipientUserId: resolvedRecipientUserId,
            type: "delegation_link",
            title: `${callerOrgName} invited you to collaborate`,
            body: `${callerName} from ${callerOrgName} sent a collaboration invitation.`,
            entityType: "invitation",
            entityId: invitation.id,
            recipientKind: "member" as const,
            meta: {
              invitationId: invitation.id,
              token,
              sourceOrgId: orgId,
              sourceOrgName: callerOrgName,
              href: `/invite/${token}`,
            },
          },
        ]);
      }

      return emailInvitationSent(targetEmail, taskRecorded);
    }
  }

  if (!resolvedTargetOrgId) {
    return NextResponse.json({ ok: false, error: "Could not resolve target organization" }, { status: 400 });
  }

  if (resolvedTargetOrgId === orgId) {
    return NextResponse.json({ ok: false, error: "Cannot link organization to itself" }, { status: 400 });
  }

  const [targetOrg] = await db
    .select({ id: organizations.id, name: organizations.name })
    .from(organizations)
    .where(eq(organizations.id, resolvedTargetOrgId))
    .limit(1);

  if (!targetOrg) {
    return NextResponse.json({ ok: false, error: "Target organization not found" }, { status: 404 });
  }

  const [existing] = await db
    .select({ id: orgDelegationLinks.id, status: orgDelegationLinks.status })
    .from(orgDelegationLinks)
    .where(
      or(
        and(
          eq(orgDelegationLinks.sourceOrgId, orgId),
          eq(orgDelegationLinks.targetOrgId, resolvedTargetOrgId)
        ),
        and(
          eq(orgDelegationLinks.sourceOrgId, resolvedTargetOrgId),
          eq(orgDelegationLinks.targetOrgId, orgId)
        )
      )
    )
    .limit(1);

  let linkRecord: typeof orgDelegationLinks.$inferSelect;

  if (existing) {
    if (existing.status === "revoked") {
      const [reopened] = await db
        .update(orgDelegationLinks)
        .set({
          sourceOrgId: orgId,
          targetOrgId: resolvedTargetOrgId,
          status: "pending",
          requestedByUserId: user.id,
          approvedByUserId: null,
          approvedAt: null,
          createdAt: new Date(),
        })
        .where(eq(orgDelegationLinks.id, existing.id))
        .returning();
      linkRecord = reopened;
    } else if (!rawEmail) {
      return NextResponse.json({ ok: true, link: { id: existing.id, status: existing.status }, message: "Link already exists" });
    } else {
      // Invited by email again (already partners, or a request already pending): no new
      // request; the task, if any, travels with the existing one. The reply is the same.
      return emailInvitationSent(rawEmail.toLowerCase().trim(), await sendTaskAlong(fromTaskId, orgId, user.id, resolvedTargetOrgId));
    }
  } else {
    const [inserted] = await db
      .insert(orgDelegationLinks)
      .values({
        sourceOrgId: orgId,
        targetOrgId: resolvedTargetOrgId,
        status: "pending",
        requestedByUserId: user.id,
      })
      .returning();
    linkRecord = inserted;
  }

  // Notify representative/admins in target organization
  const targetAdminMembers = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(
      and(
        eq(memberships.orgId, resolvedTargetOrgId),
        inArray(memberships.role, ["owner", "admin"]),
        eq(memberships.status, "active")
      )
    );

  const recipients = new Set<string>();
  if (resolvedRecipientUserId) {
    recipients.add(resolvedRecipientUserId);
  }
  for (const m of targetAdminMembers) {
    recipients.add(m.userId);
  }

  const notificationsToCreate = Array.from(recipients).map((recipientUserId) => ({
    recipientUserId,
    type: "delegation_link",
    title: `${callerOrgName} wants to collaborate with ${targetOrg.name}`,
    body: `${callerName} from ${callerOrgName} sent an organization collaboration invitation.`,
    entityType: "delegation_link",
    entityId: linkRecord.id,
    recipientKind: "member" as const,
    meta: {
      linkId: linkRecord.id,
      sourceOrgId: orgId,
      targetOrgId: resolvedTargetOrgId,
      sourceOrgName: callerOrgName,
      href: "/settings/team?tab=collaborators",
    },
  }));

  try {
    await createNotifications(notificationsToCreate);
  } catch (notifErr) {
    console.warn("Could not dispatch organization collaborator invitation notifications:", notifErr);
  }

  if (rawEmail) {
    return emailInvitationSent(rawEmail.toLowerCase().trim(), await sendTaskAlong(fromTaskId, orgId, user.id, resolvedTargetOrgId));
  }
  // By organization id (the caller already knows it): the link only, never the organization's details.
  return NextResponse.json({ ok: true, link: { id: linkRecord.id, status: linkRecord.status } });
}

/** How a not-yet-accepted invitation's organization is shown to the organization that sent it. */
const INVITED_ORGANIZATION = { id: "", name: "Invited organization", organizationCode: "", orgIdentifier: "", logoUrl: null };

const INVITE_RATE: RateLimitOptions = { limit: 30, windowMs: 10 * 60_000 };

/**
 * The one reply for every invitation by email, whether or not the address has an account or an
 * organization: it never reveals which organization (if any) the person belongs to. That is
 * shown only once they accept.
 */
function emailInvitationSent(email: string, taskShared: boolean) {
  return NextResponse.json({
    ok: true,
    isEmailInvitation: true,
    message: `Invitation sent to ${email}`,
    taskShared,
  });
}

/**
 * Invited from a task: delegates it (pending) to the invitee's organization together with the
 * partnership request — one invitation, one answer. Server-side, so the browser never learns
 * the organization. False when the task cannot travel (not delegable by the caller, or a
 * request the other organization sent is still waiting for the caller's answer).
 */
async function sendTaskAlong(
  taskId: string | null | undefined,
  orgId: string,
  userId: string,
  targetOrgId: string
): Promise<boolean> {
  if (!taskId) return false;
  const travelling = await delegableTaskFor(taskId, orgId, userId);
  if (!travelling) return false;
  const created = await createTaskDelegation(db, {
    taskId,
    actorUserId: userId,
    targetOrgId,
    parentDelegationId: travelling.parentDelegationId,
    notes: null,
  });
  if (!created.ok) return false;
  await notifyIncomingDelegation(db, { taskId, delegation: created.data });
  return true;
}

/**
 * The task (and the edge it re-delegates from) the caller's organization may delegate: its owner,
 * or an organization the task is actively delegated to. Null otherwise.
 */
async function delegableTaskFor(
  taskId: string,
  orgId: string,
  userId: string
): Promise<{ taskId: string; parentDelegationId: string | null } | null> {
  const ctx = await getTaskRelationshipContext(db, taskId, userId);
  if (!ctx?.canViewTask || ctx.callerOrgId !== orgId) return null;
  if (ctx.relationship === "OWNER") return { taskId, parentDelegationId: null };
  if (ctx.relationship !== "DIRECT_DELEGATE" && ctx.relationship !== "DOWNSTREAM_DELEGATE") return null;
  const [edge] = await db
    .select({ id: taskDelegations.id })
    .from(taskDelegations)
    .where(
      and(
        eq(taskDelegations.taskId, taskId),
        eq(taskDelegations.delegatedToOrgId, orgId),
        eq(taskDelegations.status, "active")
      )
    )
    .limit(1);
  return edge ? { taskId, parentDelegationId: edge.id } : null;
}
