import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import {
  organizations,
  invitations,
  profiles,
  invitationBranches,
  branches,
  memberships,
  workspaces,
  tasks,
  taskCollaboratorInvitations,
  boards,
} from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import {
  validateTokenFormat,
  getEffectiveInvitationStatus,
} from "@/lib/invitation-tokens";

type RouteContext = {
  params: Promise<{ token: string }>;
};

async function getViewerContext(orgId: string, inviteEmail: string) {
  const user = await getServerUser();
  if (!user) {
    return {
      authenticated: false,
      email: null as string | null,
      emailMatches: false,
      alreadyMember: false,
      workspaceId: null as string | null,
      orgIdentifier: null as string | null,
    };
  }

  const userProfile = await db
    .select({ email: profiles.email })
    .from(profiles)
    .where(eq(profiles.userId, user.id))
    .limit(1);

  const email = userProfile[0]?.email?.toLowerCase() ?? user.email?.toLowerCase() ?? null;
  const emailMatches = !!email && email === inviteEmail.toLowerCase();

  const existingMembership = await db
    .select({
      id: memberships.id,
      workspaceId: memberships.workspaceId,
    })
    .from(memberships)
    .where(
      and(
        eq(memberships.orgId, orgId),
        eq(memberships.userId, user.id),
        eq(memberships.status, "active")
      )
    )
    .limit(1);

  let workspaceId = existingMembership[0]?.workspaceId ?? null;
  if (!workspaceId && existingMembership[0]) {
    const orgWorkspace = await db
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(and(eq(workspaces.orgId, orgId), eq(workspaces.type, "organization")))
      .limit(1);
    workspaceId = orgWorkspace[0]?.id ?? null;
  }

  const org = await db
    .select({ orgIdentifier: organizations.orgIdentifier })
    .from(organizations)
    .where(eq(organizations.id, orgId))
    .limit(1);

  return {
    authenticated: true,
    email,
    emailMatches,
    alreadyMember: !!existingMembership[0],
    workspaceId,
    orgIdentifier: org[0]?.orgIdentifier ?? null,
  };
}

/**
 * GET /api/invitations/[token]
 * Get invitation details by token (PUBLIC - no auth required).
 * When authenticated, includes viewer context (email match, membership).
 */
export async function GET(req: NextRequest, context: RouteContext) {
  const { token } = await context.params;

  const tokenValidation = validateTokenFormat(token);
  if (!tokenValidation.valid) {
    return NextResponse.json(
      { ok: false, error: tokenValidation.message, code: "invalid_format" },
      { status: 400 }
    );
  }

  try {
    const invitation = await db
      .select({
        id: invitations.id,
        orgId: invitations.orgId,
        email: invitations.email,
        role: invitations.role,
        status: invitations.status,
        expiresAt: invitations.expiresAt,
        createdAt: invitations.createdAt,
        invitedByUserId: invitations.invitedByUserId,
      })
      .from(invitations)
      .where(eq(invitations.token, token))
      .limit(1);

    if (!invitation[0]) {
      return NextResponse.json(
        { ok: false, error: "Invitation not found", code: "not_found" },
        { status: 404 }
      );
    }

    const inv = invitation[0];
    const expiresAt = inv.expiresAt ? new Date(inv.expiresAt) : new Date();
    const effectiveStatus = getEffectiveInvitationStatus(inv.status, expiresAt);

    const org = await db
      .select({
        id: organizations.id,
        name: organizations.name,
        logoUrl: organizations.logoUrl,
        description: organizations.description,
        slug: organizations.slug,
        orgIdentifier: organizations.orgIdentifier,
      })
      .from(organizations)
      .where(eq(organizations.id, inv.orgId))
      .limit(1);

    if (!org[0]) {
      return NextResponse.json(
        { ok: false, error: "Organization not found", code: "org_not_found" },
        { status: 404 }
      );
    }

    let targetOrg = org[0];
    let taskTitle: string | null = null;
    let targetWorkspaceId: string | null = null;
    let redirectUrl: string | null = null;

    if (inv.role === "collaborator") {
      const pendingTaskRows = await db
        .select({
          taskId: taskCollaboratorInvitations.taskId,
          taskTitle: tasks.title,
          taskOrgId: tasks.orgId,
          boardId: tasks.boardId,
          workspaceId: tasks.workspaceId,
        })
        .from(taskCollaboratorInvitations)
        .innerJoin(tasks, eq(tasks.id, taskCollaboratorInvitations.taskId))
        .where(eq(taskCollaboratorInvitations.email, inv.email.toLowerCase()))
        .limit(1);

      if (pendingTaskRows[0]) {
        taskTitle = pendingTaskRows[0].taskTitle;
        if (pendingTaskRows[0].taskOrgId) {
          const [tOrg] = await db
            .select({
              id: organizations.id,
              name: organizations.name,
              logoUrl: organizations.logoUrl,
              description: organizations.description,
              slug: organizations.slug,
              orgIdentifier: organizations.orgIdentifier,
            })
            .from(organizations)
            .where(eq(organizations.id, pendingTaskRows[0].taskOrgId))
            .limit(1);

          if (tOrg) {
            targetOrg = tOrg;
          }
        }
        targetWorkspaceId = pendingTaskRows[0].workspaceId;
        if (!targetWorkspaceId && pendingTaskRows[0].boardId) {
          const [b] = await db.select({ workspaceId: boards.workspaceId }).from(boards).where(eq(boards.id, pendingTaskRows[0].boardId)).limit(1);
          targetWorkspaceId = b?.workspaceId ?? null;
        }
        if (pendingTaskRows[0].boardId) {
          redirectUrl = `/board/${pendingTaskRows[0].boardId}?task=${pendingTaskRows[0].taskId}`;
        }
      }
    }

    const inviter = await db
      .select({
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
        email: profiles.email,
      })
      .from(profiles)
      .where(eq(profiles.userId, inv.invitedByUserId))
      .limit(1);

    const branchAssignments = await db
      .select({
        branchId: invitationBranches.branchId,
        branchRole: invitationBranches.branchRole,
        isPrimary: invitationBranches.isPrimary,
        branchName: branches.name,
        branchType: branches.type,
      })
      .from(invitationBranches)
      .innerJoin(branches, eq(branches.id, invitationBranches.branchId))
      .where(eq(invitationBranches.invitationId, inv.id));

    const viewer = await getViewerContext(targetOrg.id, inv.email);

    const invitationPayload = {
      id: inv.id,
      email: inv.email,
      role: inv.role,
      status: effectiveStatus,
      expiresAt: inv.expiresAt?.toISOString(),
      taskTitle,
      redirectUrl,
      organization: {
        id: targetOrg.id,
        name: targetOrg.name,
        logoUrl: targetOrg.logoUrl,
        description: targetOrg.description,
        slug: targetOrg.slug,
        orgIdentifier: targetOrg.orgIdentifier,
      },
      invitedBy: inviter[0]
        ? {
            displayName: inviter[0].displayName,
            avatarUrl: inviter[0].avatarUrl,
          }
        : null,
      branches: branchAssignments.map((ba) => ({
        id: ba.branchId,
        name: ba.branchName,
        type: ba.branchType,
        role: ba.branchRole,
        isPrimary: ba.isPrimary,
      })),
    };

    if (effectiveStatus !== "pending") {
      const code =
        effectiveStatus === "expired"
          ? "expired"
          : effectiveStatus === "accepted"
            ? "already_accepted"
            : effectiveStatus === "declined"
              ? "already_declined"
              : "invalid";

      return NextResponse.json(
        {
          ok: false,
          error:
            effectiveStatus === "expired"
              ? "This invitation has expired"
              : effectiveStatus === "accepted"
                ? "This invitation has already been accepted"
                : effectiveStatus === "declined"
                  ? "This invitation has been declined"
                  : "This invitation is no longer valid",
          code,
          invitation: invitationPayload,
          viewer,
        },
        { status: 410 }
      );
    }

    return NextResponse.json({
      ok: true,
      invitation: invitationPayload,
      viewer,
    });
  } catch (error) {
    console.error("Error fetching invitation by token:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to fetch invitation", code: "server_error" },
      { status: 500 }
    );
  }
}
