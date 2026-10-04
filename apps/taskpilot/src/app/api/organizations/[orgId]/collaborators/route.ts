import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { memberships, profiles, taskCollaborators, taskAssignees, taskCollaboratorInvitations, tasks, invitations, organizations } from "@/db/schema";
import { eq, and, inArray, sql, isNotNull } from "drizzle-orm";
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
    } else if (!canManageOrgCollaborators(callerRole)) {
      return NextResponse.json(
        { ok: false, error: "You do not have permission to view collaborators" },
        { status: 403 }
      );
    }

    const orgIdsToSearch = [orgId];
    if (callerRole === "collaborator") {
      const ownOrgMemberships = await db
        .select({ orgId: memberships.orgId })
        .from(memberships)
        .where(
          and(
            eq(memberships.userId, user.id),
            eq(memberships.status, "active"),
            inArray(memberships.role, ["owner", "admin", "member"])
          )
        );
      for (const m of ownOrgMemberships) {
        if (m.orgId && !orgIdsToSearch.includes(m.orgId)) {
          orgIdsToSearch.push(m.orgId);
        }
      }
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
      collabMembershipList = invitedCollabMembers;
      allCollabUserIds = invitedCollabMembers.map((m) => m.userId);
    } else {
      // Owner/Admin/Member of the organization:
      // Only see direct collaborators of this org (invited by regular org members, NOT by collaborators)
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

      const collabMembers = await db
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
        if (inviter && !regularMemberIds.has(inviter)) {
          return false;
        }
        return true;
      });
      collabMembershipList = filtered;
      allCollabUserIds = filtered.map((m) => m.userId);
    }

    allCollabUserIds = allCollabUserIds.filter((uid) => uid !== user.id);

    if (allCollabUserIds.length === 0) {
      return NextResponse.json({ ok: true, collaborators: [] });
    }

    // 3. Load profile data for all collaborators
    const profileRows = await db
      .select({
        userId: profiles.userId,
        displayName: profiles.displayName,
        email: profiles.email,
        avatarUrl: profiles.avatarUrl,
        phoneNumber: profiles.phoneNumber,
      })
      .from(profiles)
      .where(inArray(profiles.userId, allCollabUserIds));

    // 4. Load task assignments for each collaborator
    const taskAssignmentRows = await db
      .select({
        userId: taskCollaborators.userId,
        taskId: taskCollaborators.taskId,
        taskTitle: tasks.title,
      })
      .from(taskCollaborators)
      .innerJoin(tasks, eq(tasks.id, taskCollaborators.taskId))
      .where(
        and(
          inArray(tasks.orgId, orgIdsToSearch),
          inArray(taskCollaborators.userId, allCollabUserIds)
        )
      );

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

    return NextResponse.json({
      ok: true,
      collaborators: profileRows.map((p) => {
        const userTasks = tasksByUserId.get(p.userId) ?? [];
        return {
          id: p.userId,
          userId: p.userId,
          displayName: p.displayName,
          email: p.email,
          avatarUrl: p.avatarUrl,
          phoneNumber: p.phoneNumber,
          membershipId: membershipIdByUserId.get(p.userId) ?? null,
          assignedTasks: userTasks,
          tasks: userTasks,
        };
      }),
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

    let inviteOrgId = orgId;
    if (callerMembership[0].role === "collaborator") {
      const ownOrgMemberships = await db
        .select({ orgId: memberships.orgId })
        .from(memberships)
        .where(
          and(
            eq(memberships.userId, user.id),
            eq(memberships.status, "active"),
            inArray(memberships.role, ["owner", "admin", "member"])
          )
        );
      const ownOrg = ownOrgMemberships.find((m) => m.orgId !== orgId);
      if (ownOrg?.orgId) {
        inviteOrgId = ownOrg.orgId;
      }
    }

    if (taskId) {
      const [taskRow] = await db
        .select({ id: tasks.id, orgId: tasks.orgId })
        .from(tasks)
        .where(and(eq(tasks.id, taskId), eq(tasks.orgId, inviteOrgId)))
        .limit(1);

      if (!taskRow) {
        return NextResponse.json(
          { ok: false, error: "Task not found in this organization" },
          { status: 404 }
        );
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

    if (existingProfile) {
      // Check if already a member/collaborator of this org
      const [existingMem] = await db
        .select({ id: memberships.id, role: memberships.role })
        .from(memberships)
        .where(
          and(
            eq(memberships.orgId, inviteOrgId),
            eq(memberships.userId, existingProfile.userId),
            eq(memberships.status, "active")
          )
        )
        .limit(1);

      if (!existingMem) {
        // Add as collaborator membership
        await db.insert(memberships).values({
          orgId: inviteOrgId,
          userId: existingProfile.userId,
          role: "collaborator",
          status: "active",
          invitedByUserId: user.id,
        });
      }

      if (taskId) {
        await db
          .insert(taskCollaborators)
          .values({
            taskId,
            userId: existingProfile.userId,
          })
          .onConflictDoNothing();

        await db
          .insert(taskAssignees)
          .values({
            taskId,
            userId: existingProfile.userId,
          })
          .onConflictDoNothing();
      }

      return NextResponse.json({
        ok: true,
        collaborator: {
          userId: existingProfile.userId,
          displayName: existingProfile.displayName || existingProfile.email.split("@")[0],
          email: existingProfile.email,
          avatarUrl: existingProfile.avatarUrl,
        },
      });
    }

    // If user doesn't exist yet, create an invitation for role 'collaborator'
    const token = generateInvitationToken();
    const expiresAt = calculateExpirationDate(7);

    const [invitation] = await db
      .insert(invitations)
      .values({
        orgId: inviteOrgId,
        email,
        role: "collaborator",
        token,
        status: "pending",
        invitedByUserId: user.id,
        expiresAt,
      })
      .returning();

    if (taskId) {
      await db
        .insert(taskCollaboratorInvitations)
        .values({
          taskId,
          email,
          invitedByUserId: user.id,
        })
        .onConflictDoNothing();
    }

    const invitationUrl = generateInvitationUrl(token);

    const [inviterOrg] = await db
      .select({ name: organizations.name })
      .from(organizations)
      .where(eq(organizations.id, inviteOrgId))
      .limit(1);

    const [inviterProfile] = await db
      .select({ displayName: profiles.displayName })
      .from(profiles)
      .where(eq(profiles.userId, user.id))
      .limit(1);

    // Try sending invitation email
    try {
      await sendInvitationEmail({
        recipientEmail: email,
        organizationName: inviterOrg?.name ?? "TaskPilot",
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
      invitationUrl,
      collaborator: {
        userId: null,
        displayName: displayName || email.split("@")[0],
        email,
        avatarUrl: null,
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
