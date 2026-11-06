import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { memberships, profiles, taskAssignees, tasks, invitations, organizations, workspaces, contractorRoster } from "@/db/schema";
import { eq, and, or, inArray, sql, isNotNull, isNull, desc } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { canManageOrgCollaborators, type OrgMembershipRole } from "@/lib/auth/roles";
import { canUserViewTask } from "@/lib/tasks/visibility";
import {
  generateInvitationToken,
  calculateExpirationDate,
  validateInvitationEmail,
  generateInvitationUrl,
} from "@/lib/invitation-tokens";
import { sendInvitationEmail } from "@/lib/email";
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

    let regularMemberIds = new Set<string>([user.id]);

    // 1. Fetch caller's personal contractor roster
    const callerRosterRows = await db
      .select({
        id: contractorRoster.id,
        collaboratorUserId: contractorRoster.collaboratorUserId,
        email: contractorRoster.email,
        displayName: contractorRoster.displayName,
        createdAt: contractorRoster.createdAt,
      })
      .from(contractorRoster)
      .where(eq(contractorRoster.contractorUserId, user.id));

    // Resolve any roster rows that don't have collaboratorUserId yet, but have matching profiles
    for (const r of callerRosterRows) {
      if (!r.collaboratorUserId && r.email) {
        const [prof] = await db
          .select({ userId: profiles.userId })
          .from(profiles)
          .where(eq(profiles.email, r.email.toLowerCase()))
          .limit(1);
        if (prof) {
          r.collaboratorUserId = prof.userId;
          await db
            .update(contractorRoster)
            .set({ collaboratorUserId: prof.userId })
            .where(eq(contractorRoster.id, r.id));
        }
      }
    }

    if (callerRole === "collaborator") {
      // Collaborator sees collaborators they personally invited across their workspaces/tasks and in contractor_roster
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
      for (const r of callerRosterRows) {
        if (r.collaboratorUserId && !dedupedMap.has(r.collaboratorUserId)) {
          dedupedMap.set(r.collaboratorUserId, {
            userId: r.collaboratorUserId,
            membershipId: "",
          });
        }
      }

      collabMembershipList = Array.from(dedupedMap.values());
      allCollabUserIds = collabMembershipList.map((m) => m.userId);
    } else {
      // Owner/Admin/Member of the organization:
      // See direct collaborators of this org plus any collaborators invited by caller or regular members of this org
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
      regularMemberIds = new Set(orgRegularMembers.map((m) => m.userId));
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
            or(
              eq(memberships.invitedByUserId, user.id),
              and(
                eq(memberships.orgId, orgId),
                inArray(memberships.invitedByUserId, Array.from(regularMemberIds))
              )
            ),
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
            or(
              eq(invitations.orgId, orgId),
              eq(invitations.invitedByUserId, user.id)
            ),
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

      // Merge caller's personal contractor roster for owners/admins as well
      const dedupedCollabMap = new Map<string, { userId: string; membershipId: string }>();
      for (const m of filtered) {
        dedupedCollabMap.set(m.userId, m);
      }
      for (const r of callerRosterRows) {
        if (r.collaboratorUserId && !dedupedCollabMap.has(r.collaboratorUserId)) {
          dedupedCollabMap.set(r.collaboratorUserId, {
            userId: r.collaboratorUserId,
            membershipId: "",
          });
        }
      }

      collabMembershipList = Array.from(dedupedCollabMap.values());
      allCollabUserIds = collabMembershipList.map((m) => m.userId);
    }

    allCollabUserIds = allCollabUserIds.filter((uid) => uid !== user.id);

    // Query pending collaborator invitations scoped by caller
    let pendingInvs: Array<{ id: string; email: string; createdAt: Date | null }> = [];
    if (callerRole === "collaborator") {
      pendingInvs = await db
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
            eq(invitations.invitedByUserId, user.id)
          )
        );
    } else {
      pendingInvs = await db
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
              eq(invitations.invitedByUserId, user.id),
              and(
                eq(invitations.orgId, orgId),
                or(
                  sql`${invitations.invitedByUserId} IS NULL`,
                  inArray(invitations.invitedByUserId, Array.from(regularMemberIds))
                )
              )
            )
          )
        );
    }

    // Legacy task collaborator invitations are decommissioned in Phase 5H
    const taskInvRows: Array<{ id: string; email: string; createdAt: Date | null }> = [];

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

    for (const r of callerRosterRows) {
      if (!r.collaboratorUserId && r.email) {
        if (!combinedPendingInvsMap.has(r.email.toLowerCase())) {
          combinedPendingInvsMap.set(r.email.toLowerCase(), {
            id: r.id,
            email: r.email,
            createdAt: r.createdAt,
          });
        }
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
              userId: taskAssignees.userId,
              taskId: taskAssignees.taskId,
              taskTitle: tasks.title,
            })
            .from(taskAssignees)
            .innerJoin(tasks, eq(tasks.id, taskAssignees.taskId))
            .where(inArray(taskAssignees.userId, allCollabUserIds))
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
      const rosterEntry = callerRosterRows.find(
        (r) => r.collaboratorUserId === p.userId || (r.email && r.email.toLowerCase() === p.email?.toLowerCase())
      );
      return {
        id: p.userId,
        userId: p.userId,
        displayName: p.displayName || rosterEntry?.displayName || p.email.split("@")[0],
        email: p.email,
        avatarUrl: p.avatarUrl,
        phoneNumber: p.phoneNumber,
        membershipId: membershipIdByUserId.get(p.userId) || null,
        assignedTasks: userTasks,
        tasks: userTasks,
      };
    });

    const activeEmails = new Set(activeList.map((c) => c.email.toLowerCase()));
    const pendingEmails = allPendingInvs
      .map((inv) => inv.email.toLowerCase())
      .filter((e) => !activeEmails.has(e));

    const pendingTaskRows: Array<{ email: string; taskId: string; taskTitle: string }> = [];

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
        const rosterEntry = callerRosterRows.find(
          (r) => r.id === inv.id || (r.email && r.email.toLowerCase() === inv.email.toLowerCase())
        );
        const nameBase = rosterEntry?.displayName || inv.email.split("@")[0];
        return {
          id: inv.id,
          userId: inv.id,
          displayName: `${nameBase} (Pending)`,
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

  if (taskId) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Task-scoped collaborator invitations are deprecated. Task collaboration is now organization-based; please use task_delegations.",
      },
      { status: 400 }
    );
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

    if (!canManageOrgCollaborators(callerRole)) {
      return NextResponse.json(
        { ok: false, error: "You do not have permission to invite collaborators" },
        { status: 403 }
      );
    }

    let inviterHomeOrgId = orgId;
    if (callerRole === "collaborator") {
      const [callerHomeMembership] = await db
        .select({ orgId: memberships.orgId })
        .from(memberships)
        .where(
          and(
            eq(memberships.userId, user.id),
            inArray(memberships.role, ["owner", "admin"]),
            eq(memberships.status, "active")
          )
        )
        .orderBy(desc(memberships.createdAt))
        .limit(1);

      if (callerHomeMembership?.orgId) {
        inviterHomeOrgId = callerHomeMembership.orgId;
      } else {
        return NextResponse.json(
          { 
            ok: false, 
            error: "You must create your own organization (workspace) before you can invite collaborators." 
          },
          { status: 400 }
        );
      }
    }

    let targetTaskId: string | null = null;
    let targetTaskTitle: string | null = null;
    let targetTaskOrgName: string | null = null;

    if (taskId) {
      const [taskRow] = await db
        .select({ id: tasks.id, title: tasks.title, orgId: tasks.orgId })
        .from(tasks)
        .where(
          and(
            eq(tasks.id, taskId),
            eq(tasks.orgId, orgId)
          )
        )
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

    // Maintain permanent contractor roster directory for the caller
    await db
      .insert(contractorRoster)
      .values({
        contractorUserId: user.id,
        collaboratorUserId: existingProfile?.userId ?? null,
        email,
        displayName: displayName || existingProfile?.displayName || email.split("@")[0],
      })
      .onConflictDoUpdate({
        target: [contractorRoster.contractorUserId, contractorRoster.email],
        set: {
          collaboratorUserId: existingProfile?.userId ?? sql`contractor_roster.collaborator_user_id`,
          displayName: displayName || existingProfile?.displayName || sql`contractor_roster.display_name`,
          updatedAt: new Date(),
        },
      });

    // If user already exists in profiles, immediately provision necessary memberships and assign to task
    if (existingProfile) {
      // 1. Ensure collaborator membership in inviter's home org
      const [existingHomeMem] = await db
        .select({ id: memberships.id })
        .from(memberships)
        .where(
          and(
            eq(memberships.orgId, inviterHomeOrgId),
            eq(memberships.userId, existingProfile.userId),
            eq(memberships.status, "active")
          )
        )
        .limit(1);

      if (!existingHomeMem) {
        const [homeWs] = await db
          .select({ id: workspaces.id })
          .from(workspaces)
          .where(and(eq(workspaces.orgId, inviterHomeOrgId), eq(workspaces.type, "organization")))
          .limit(1);

        await db
          .insert(memberships)
          .values({
            orgId: inviterHomeOrgId,
            workspaceId: homeWs?.id ?? null,
            userId: existingProfile.userId,
            role: "collaborator",
            status: "active",
            invitedByUserId: user.id,
          })
          .onConflictDoNothing();
      }

      // 2. Ensure collaborator membership in task org (if different from inviter's home org)
      if (targetTaskId && orgId !== inviterHomeOrgId) {
        const [existingTaskMem] = await db
          .select({ id: memberships.id })
          .from(memberships)
          .where(
            and(
              eq(memberships.orgId, orgId),
              eq(memberships.userId, existingProfile.userId),
              eq(memberships.status, "active")
            )
          )
          .limit(1);

        if (!existingTaskMem) {
          const [taskWs] = await db
            .select({ id: workspaces.id })
            .from(workspaces)
            .where(and(eq(workspaces.orgId, orgId), eq(workspaces.type, "organization")))
            .limit(1);

          await db
            .insert(memberships)
            .values({
              orgId,
              workspaceId: taskWs?.id ?? null,
              userId: existingProfile.userId,
              role: "collaborator",
              status: "active",
              invitedByUserId: user.id,
            })
            .onConflictDoNothing();
        }
      }
    }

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
