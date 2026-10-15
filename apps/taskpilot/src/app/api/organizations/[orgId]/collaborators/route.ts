import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { memberships, profiles, taskCollaborators, taskAssignees, taskCollaboratorInvitations, tasks, invitations, organizations } from "@/db/schema";
import { eq, and, or, inArray, sql, isNotNull } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { canManageOrgCollaborators, type OrgMembershipRole } from "@/lib/auth/roles";
import { canInviteToTask } from "@/lib/tasks/collaborators";
import { canUserViewTask } from "@/lib/tasks/visibility";
import {
  generateInvitationToken,
  calculateExpirationDate,
  validateInvitationEmail,
  generateInvitationUrl,
} from "@/lib/invitation-tokens";
import { sendInvitationEmail } from "@/lib/email";
import { syncCrossOrgTaskDelegation } from "@/lib/tasks/cross-org-delegation";
import { createNotification } from "@/lib/notifications/create";
import { z } from "zod";

type RouteContext = {
  params: Promise<{ orgId: string }>;
};

const InviteCollaboratorSchema = z.object({
  email: z.string().email("Invalid email address"),
  displayName: z.string().min(1, "Name is required").optional(),
  taskId: z.string().uuid().optional(),
});

/**
 * GET /api/organizations/[orgId]/collaborators
 * Returns list of collaborators for an organization.
 * Accessible to owner, admin, and member.
 */
export async function GET(
  req: NextRequest,
  context: RouteContext
) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await context.params;

  try {
    // Check caller's membership in the organization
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

    if (!callerMembership[0]) {
      return NextResponse.json(
        { ok: false, error: "Organization not found or access denied" },
        { status: 404 }
      );
    }

    const callerRole = callerMembership[0].role as OrgMembershipRole;
    const taskIdParam = req.nextUrl.searchParams.get("taskId");
    if (taskIdParam) {
      const allowed = await canUserViewTask(db, { taskId: taskIdParam, userId: user.id, role: callerRole });
      if (!allowed) {
        return NextResponse.json(
          { ok: false, error: "Task not found or access denied" },
          { status: 404 }
        );
      }
    } else if (!canManageOrgCollaborators(callerRole) && callerRole !== "collaborator") {
      return NextResponse.json(
        { ok: false, error: "You do not have permission to view collaborators" },
        { status: 403 }
      );
    }

    let allCollabUserIds: string[] = [];
    let collabMembershipList: Array<{ userId: string; membershipId: string }> = [];

    if (callerRole === "collaborator") {
      // Collaborator only sees collaborators they personally invited
      const invitedCollabMembers = await db
        .select({ userId: memberships.userId, membershipId: memberships.id })
        .from(memberships)
        .where(
          and(
            eq(memberships.invitedByUserId, user.id),
            eq(memberships.role, "collaborator"),
            eq(memberships.status, "active")
          )
        );

      const dedupedMap = new Map<string, { userId: string; membershipId: string }>();
      for (const m of invitedCollabMembers) {
        if (!dedupedMap.has(m.userId)) {
          dedupedMap.set(m.userId, m);
        }
      }

      collabMembershipList = Array.from(dedupedMap.values());
      allCollabUserIds = collabMembershipList.map((m) => m.userId);
    } else {
      // Owner/Admin/Member of the organization:
      // See direct collaborators of this org plus any collaborators invited by members of this org
      const orgRegularMembers = await db
        .select({ userId: memberships.userId })
        .from(memberships)
        .where(
          and(
            eq(memberships.orgId, orgId),
            eq(memberships.status, "active"),
            inArray(memberships.role, ["owner", "admin", "member"])
          )
        );
      const regularMemberIds = new Set(orgRegularMembers.map((m) => m.userId));
      regularMemberIds.add(user.id);

      const directCollabMembers = await db
        .select({
          userId: memberships.userId,
          membershipId: memberships.id,
          invitedByUserId: memberships.invitedByUserId,
        })
        .from(memberships)
        .where(
          and(
            eq(memberships.orgId, orgId),
            eq(memberships.role, "collaborator"),
            eq(memberships.status, "active")
          )
        );

      const invitedByMeCollabMembers = await db
        .select({
          userId: memberships.userId,
          membershipId: memberships.id,
          invitedByUserId: memberships.invitedByUserId,
        })
        .from(memberships)
        .where(
          and(
            inArray(memberships.invitedByUserId, Array.from(regularMemberIds)),
            eq(memberships.role, "collaborator"),
            eq(memberships.status, "active")
          )
        );

      const combinedCollabMap = new Map<string, { userId: string; membershipId: string; invitedByUserId: string | null }>();
      for (const m of [...directCollabMembers, ...invitedByMeCollabMembers]) {
        if (!combinedCollabMap.has(m.userId)) {
          combinedCollabMap.set(m.userId, m);
        }
      }
      const collabMembers = Array.from(combinedCollabMap.values());

      const inviterMap = new Map<string, string>();
      for (const m of collabMembers) {
        if (m.invitedByUserId) {
          inviterMap.set(m.userId, m.invitedByUserId);
        }
      }

      const allOrgInvitations = await db
        .select({
          acceptedByUserId: invitations.acceptedByUserId,
          invitedByUserId: invitations.invitedByUserId,
        })
        .from(invitations)
        .where(
          and(
            eq(invitations.orgId, orgId),
            isNotNull(invitations.acceptedByUserId),
            isNotNull(invitations.invitedByUserId)
          )
        );
      for (const inv of allOrgInvitations) {
        if (inv.acceptedByUserId && inv.invitedByUserId && !inviterMap.has(inv.acceptedByUserId)) {
          inviterMap.set(inv.acceptedByUserId, inv.invitedByUserId);
        }
      }

      const filtered = collabMembers.filter((m) => {
        const inviter = inviterMap.get(m.userId) ?? m.invitedByUserId;
        if (inviter === user.id) return true;
        if (inviter && !regularMemberIds.has(inviter)) {
          return false;
        }
        return true;
      });
      collabMembershipList = filtered;
      allCollabUserIds = filtered.map((m) => m.userId);
    }

    allCollabUserIds = allCollabUserIds.filter((uid) => uid !== user.id);

    // Query pending collaborator invitations
    const pendingInvs = await db
      .select({
        id: invitations.id,
        email: invitations.email,
        createdAt: invitations.createdAt,
      })
      .from(invitations)
      .where(
        and(
          eq(invitations.role, "collaborator"),
          eq(invitations.status, "pending"),
          or(
            eq(invitations.orgId, orgId),
            eq(invitations.invitedByUserId, user.id)
          )
        )
      );

    // Also find any pending task collaborator invitations created by user or in org
    const taskInvRows = await db
      .select({
        id: taskCollaboratorInvitations.id,
        email: taskCollaboratorInvitations.email,
        createdAt: taskCollaboratorInvitations.createdAt,
      })
      .from(taskCollaboratorInvitations)
      .where(eq(taskCollaboratorInvitations.invitedByUserId, user.id));

    const combinedPendingInvsMap = new Map<string, { id: string; email: string; createdAt: Date | null }>();
    for (const inv of pendingInvs) {
      combinedPendingInvsMap.set(inv.email.toLowerCase(), inv);
    }
    for (const tinv of taskInvRows) {
      if (!combinedPendingInvsMap.has(tinv.email.toLowerCase())) {
        combinedPendingInvsMap.set(tinv.email.toLowerCase(), {
          id: tinv.id,
          email: tinv.email,
          createdAt: tinv.createdAt,
        });
      }
    }
    const allPendingInvs = Array.from(combinedPendingInvsMap.values());

    // 3. Load profile data for all active collaborators
    const profileRows =
      allCollabUserIds.length > 0
        ? await db
            .select({
              userId: profiles.userId,
              displayName: profiles.displayName,
              email: profiles.email,
              avatarUrl: profiles.avatarUrl,
              phoneNumber: profiles.phoneNumber,
            })
            .from(profiles)
            .where(inArray(profiles.userId, allCollabUserIds))
        : [];

    // 4. Load task assignments for each collaborator
    const taskAssignmentRows =
      allCollabUserIds.length > 0
        ? await db
            .select({
              userId: taskCollaborators.userId,
              taskId: taskCollaborators.taskId,
              taskTitle: tasks.title,
            })
            .from(taskCollaborators)
            .innerJoin(tasks, eq(tasks.id, taskCollaborators.taskId))
            .where(inArray(taskCollaborators.userId, allCollabUserIds))
        : [];

    // 5. Build membership id map for removal
    const membershipIdByUserId = new Map(
      collabMembershipList.map((m) => [m.userId, m.membershipId] as const)
    );

    // 6. Group task assignments by userId
    const tasksByUserId = new Map<string, { taskId: string; taskTitle: string }[]>();
    for (const row of taskAssignmentRows) {
      const list = tasksByUserId.get(row.userId) ?? [];
      list.push({ taskId: row.taskId, taskTitle: row.taskTitle });
      tasksByUserId.set(row.userId, list);
    }

    const activeList = profileRows.map((p) => {
      const userTasks = tasksByUserId.get(p.userId) ?? [];
      return {
        id: p.userId,
        userId: p.userId,
        displayName: p.displayName || p.email.split("@")[0],
        email: p.email,
        avatarUrl: p.avatarUrl,
        phoneNumber: p.phoneNumber,
        membershipId: membershipIdByUserId.get(p.userId) ?? null,
        assignedTasks: userTasks,
        tasks: userTasks,
      };
    });

    const activeEmails = new Set(activeList.map((c) => c.email.toLowerCase()));
    const pendingEmails = allPendingInvs
      .map((inv) => inv.email.toLowerCase())
      .filter((e) => !activeEmails.has(e));

    const pendingTaskRows =
      pendingEmails.length > 0
        ? await db
            .select({
              email: taskCollaboratorInvitations.email,
              taskId: taskCollaboratorInvitations.taskId,
              taskTitle: tasks.title,
            })
            .from(taskCollaboratorInvitations)
            .innerJoin(tasks, eq(tasks.id, taskCollaboratorInvitations.taskId))
            .where(inArray(taskCollaboratorInvitations.email, pendingEmails))
        : [];

    const pendingTasksByEmail = new Map<string, { taskId: string; taskTitle: string }[]>();
    for (const row of pendingTaskRows) {
      const list = pendingTasksByEmail.get(row.email.toLowerCase()) ?? [];
      list.push({ taskId: row.taskId, taskTitle: row.taskTitle });
      pendingTasksByEmail.set(row.email.toLowerCase(), list);
    }

    const pendingList = allPendingInvs
      .filter((inv) => !activeEmails.has(inv.email.toLowerCase()))
      .map((inv) => {
        const invTasks = pendingTasksByEmail.get(inv.email.toLowerCase()) ?? [];
        return {
          id: inv.id,
          userId: inv.id,
          displayName: `${inv.email.split("@")[0]} (Pending)`,
          email: inv.email,
          avatarUrl: null,
          phoneNumber: null,
          membershipId: null,
          isPending: true,
          assignedTasks: invTasks,
          tasks: invTasks,
        };
      });

    return NextResponse.json({
      ok: true,
      collaborators: [...activeList, ...pendingList],
    });
  } catch (error) {
    console.error("Error fetching collaborators:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to fetch collaborators" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/organizations/[orgId]/collaborators
 * Invites a collaborator by email.
 * If user already exists: adds collaborator membership and optionally links to taskId.
 * If user does not exist: creates an invitation token, records pending task link, sends email.
 */
export async function POST(
  req: NextRequest,
  context: RouteContext
) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await context.params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = InviteCollaboratorSchema.safeParse(body);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Validation failed" },
      { status: 400 }
    );
  }

  const { email: rawEmail, displayName, taskId } = parse.data;
  const email = rawEmail.toLowerCase().trim();

  const emailValidation = validateInvitationEmail(email);
  if (!emailValidation.valid) {
    return NextResponse.json({ ok: false, error: emailValidation.message }, { status: 400 });
  }

  try {
    // Check caller permission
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

    if (!callerMembership[0]) {
      return NextResponse.json(
        { ok: false, error: "Organization not found or access denied" },
        { status: 404 }
      );
    }

    const callerRole = callerMembership[0].role as OrgMembershipRole;
    if (taskId) {
      const allowed = await canInviteToTask(db, { taskId, userId: user.id, role: callerRole });
      if (!allowed) {
        return NextResponse.json(
          { ok: false, error: "You do not have permission to invite collaborators to this task" },
          { status: 403 }
        );
      }
    } else if (!canManageOrgCollaborators(callerRole)) {
      return NextResponse.json(
        { ok: false, error: "You do not have permission to invite collaborators" },
        { status: 403 }
      );
    }

    // Determine inviter's home organization (their own circle)
    let inviterHomeOrgId = orgId;
    if (callerRole === "collaborator") {
      const homeOrgs = await db
        .select({ orgId: memberships.orgId })
        .from(memberships)
        .where(
          and(
            eq(memberships.userId, user.id),
            eq(memberships.status, "active"),
            inArray(memberships.role, ["owner", "admin"])
          )
        )
        .limit(1);

      if (homeOrgs[0]?.orgId) {
        inviterHomeOrgId = homeOrgs[0].orgId;
      }
    }

    let targetTaskId: string | null = null;
    let targetTaskTitle: string | null = null;
    let targetTaskOrgName: string | null = null;

    if (taskId) {
      const [taskRow] = await db
        .select({ id: tasks.id, title: tasks.title, orgId: tasks.orgId })
        .from(tasks)
        .where(eq(tasks.id, taskId))
        .limit(1);

      if (!taskRow) {
        return NextResponse.json(
          { ok: false, error: "Task not found" },
          { status: 404 }
        );
      }
      targetTaskId = taskRow.id;
      targetTaskTitle = taskRow.title;
      if (taskRow.orgId) {
        const [taskOrg] = await db
          .select({ name: organizations.name })
          .from(organizations)
          .where(eq(organizations.id, taskRow.orgId))
          .limit(1);
        targetTaskOrgName = taskOrg?.name ?? null;
      }
    }

    // Check if user with this email already exists in profiles
    const [existingProfile] = await db
      .select({
        userId: profiles.userId,
        displayName: profiles.displayName,
        email: profiles.email,
        avatarUrl: profiles.avatarUrl,
      })
      .from(profiles)
      .where(eq(profiles.email, email))
      .limit(1);

    // Create invitation token and expiration
    const token = generateInvitationToken();
    const expiresAt = calculateExpirationDate(7);

    // Delete any previous pending invitation for the same email in inviter's home org to avoid duplicates
    await db
      .delete(invitations)
      .where(
        and(
          eq(invitations.orgId, inviterHomeOrgId),
          eq(invitations.email, email),
          eq(invitations.status, "pending")
        )
      );

    const [invitation] = await db
      .insert(invitations)
      .values({
        orgId: inviterHomeOrgId,
        email,
        role: "collaborator",
        token,
        status: "pending",
        invitedByUserId: user.id,
        expiresAt,
      })
      .returning();

    if (targetTaskId) {
      await db
        .insert(taskCollaboratorInvitations)
        .values({
          taskId: targetTaskId,
          email,
          invitedByUserId: user.id,
        })
        .onConflictDoNothing();
    }

    const invitationUrl = generateInvitationUrl(token);

    const [inviterOrg] = await db
      .select({ name: organizations.name })
      .from(organizations)
      .where(eq(organizations.id, inviterHomeOrgId))
      .limit(1);

    const [inviterProfile] = await db
      .select({ displayName: profiles.displayName })
      .from(profiles)
      .where(eq(profiles.userId, user.id))
      .limit(1);

    const displayOrgName = targetTaskOrgName ?? inviterOrg?.name ?? "TaskPilot";

    // If user already exists, send in-app notification with accept link
    if (existingProfile) {
      try {
        await createNotification({
          recipientUserId: existingProfile.userId,
          type: "invitation",
          title: targetTaskTitle
            ? `You've been invited to collaborate on "${targetTaskTitle}" in ${displayOrgName}`
            : `You've been invited to collaborate in ${displayOrgName}`,
          body: `${inviterProfile?.displayName ?? "A team member"} invited you to collaborate on ${targetTaskTitle ? `"${targetTaskTitle}"` : "tasks"}`,
          recipientKind: "member",
          meta: {
            invitationId: invitation.id,
            token,
            orgId: inviterHomeOrgId,
            taskId: taskId ?? null,
            href: `/invite/${token}`,
          },
          entityType: "invitation",
          entityId: invitation.id,
        });
      } catch (notifErr) {
        console.warn("Could not create in-app invitation notification:", notifErr);
      }
    }

    // Send invitation email
    try {
      await sendInvitationEmail({
        recipientEmail: email,
        organizationName: displayOrgName,
        inviterName: inviterProfile?.displayName ?? "Team",
        token,
        role: "collaborator",
        expiresAt,
      });
    } catch (emailErr) {
      console.warn("Could not send collaborator invitation email:", emailErr);
    }

    return NextResponse.json({
      ok: true,
      invited: true,
      isPending: true,
      invitationUrl,
      collaborator: {
        id: invitation.id,
        userId: existingProfile?.userId ?? invitation.id,
        displayName: (existingProfile?.displayName || displayName || email.split("@")[0]) + " (Pending)",
        email,
        avatarUrl: existingProfile?.avatarUrl ?? null,
        isPending: true,
      },
    });
  } catch (error) {
    console.error("Error creating collaborator:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to invite collaborator" },
      { status: 500 }
    );
  }
}
