import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { organizations, memberships, invitations, profiles, branches, invitationBranches } from "@/db/schema";
import { createNotification } from "@/lib/notifications/create";
import { eq, and, or, sql, isNull, isNotNull, ne } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import {
  generateInvitationToken,
  calculateExpirationDate,
  validateInvitationEmail,
  generateInvitationUrl,
  MAX_INVITATIONS_PER_ORG_PER_HOUR,
} from "@/lib/invitation-tokens";
import { sendInvitationEmail } from "@/lib/email";
import { logAuditEvent } from "@/lib/audit/log";

type RouteContext = {
  params: Promise<{ orgId: string }>;
};

// Schema for branch assignment in invitation
const BranchAssignmentSchema = z.object({
  branchId: z.string().uuid(),
  role: z.enum(["branch_admin", "branch_member"]).default("branch_member"),
  isPrimary: z.boolean().default(false),
});

// Schema for creating an invitation
const CreateInvitationSchema = z.object({
  email: z.string().email("Invalid email address"),
  role: z.enum(["admin", "member", "viewer", "collaborator"]).default("member"),
  expirationDays: z.number().min(1).max(30).optional(),
  branches: z.array(BranchAssignmentSchema).optional(),
});

/**
 * GET /api/organizations/[orgId]/invitations
 * List all invitations for an organization (admin/owner only)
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
    // Check user has admin access to this organization
    const membership = await db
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

    if (!membership[0]) {
      return NextResponse.json(
        { ok: false, error: "Organization not found or access denied" },
        { status: 404 }
      );
    }

    const userRole = membership[0].role;
    if (userRole !== "owner" && userRole !== "admin") {
      return NextResponse.json(
        { ok: false, error: "Only admins can view invitations" },
        { status: 403 }
      );
    }

    // Get optional status / archive filters (default: hide archived, including accepted)
    const url = new URL(req.url);
    const statusFilter = url.searchParams.get("status");
    const showArchived = url.searchParams.get("archived") === "true";

    const conditions = [
      eq(invitations.orgId, orgId),
      ne(invitations.role, "collaborator"),
      showArchived ? isNotNull(invitations.archivedAt) : isNull(invitations.archivedAt),
    ];

    if (statusFilter && ["pending", "accepted", "declined", "expired", "revoked"].includes(statusFilter)) {
      conditions.push(
        eq(invitations.status, statusFilter as typeof invitations.status.enumValues[number])
      );
    }

    const query = db
      .select({
        id: invitations.id,
        email: invitations.email,
        role: invitations.role,
        status: invitations.status,
        token: invitations.token,
        expiresAt: invitations.expiresAt,
        createdAt: invitations.createdAt,
        invitedByUserId: invitations.invitedByUserId,
        archivedAt: invitations.archivedAt,
      })
      .from(invitations)
      .where(and(...conditions));

    const invitationList = await query.orderBy(invitations.createdAt);

    const [activeCountRow] = await db
      .select({ count: sql<number>`count(*)` })
      .from(invitations)
      .where(
        and(
          eq(invitations.orgId, orgId),
          ne(invitations.role, "collaborator"),
          isNull(invitations.archivedAt)
        )
      );
    const [archivedCountRow] = await db
      .select({ count: sql<number>`count(*)` })
      .from(invitations)
      .where(
        and(
          eq(invitations.orgId, orgId),
          ne(invitations.role, "collaborator"),
          isNotNull(invitations.archivedAt)
        )
      );

    // Get inviter profiles
    const inviterIds = [...new Set(invitationList.map((i) => i.invitedByUserId))];
    const inviters = inviterIds.length > 0
      ? await db
          .select({
            id: profiles.userId,
            displayName: profiles.displayName,
            email: profiles.email,
          })
          .from(profiles)
          .where(
            sql`${profiles.userId} IN (${sql.join(inviterIds.map((id) => sql`${id}::uuid`), sql`, `)})`
          )
      : [];

    const inviterMap = new Map(inviters.map((p) => [p.id, p]));

    // Get branch assignments for all invitations
    const invitationIds = invitationList.map((inv) => inv.id);
    let branchAssignmentsMap = new Map<string, Array<{ id: string; name: string; role: string; isPrimary: boolean }>>();

    if (invitationIds.length > 0) {
      const branchAssignments = await db
        .select({
          invitationId: invitationBranches.invitationId,
          branchId: invitationBranches.branchId,
          branchRole: invitationBranches.branchRole,
          isPrimary: invitationBranches.isPrimary,
          branchName: branches.name,
        })
        .from(invitationBranches)
        .innerJoin(branches, eq(branches.id, invitationBranches.branchId))
        .where(
          sql`${invitationBranches.invitationId} IN (${sql.join(invitationIds.map((id) => sql`${id}::uuid`), sql`, `)})`
        );

      // Group by invitation ID
      for (const assignment of branchAssignments) {
        const existing = branchAssignmentsMap.get(assignment.invitationId) || [];
        existing.push({
          id: assignment.branchId,
          name: assignment.branchName,
          role: assignment.branchRole,
          isPrimary: assignment.isPrimary,
        });
        branchAssignmentsMap.set(assignment.invitationId, existing);
      }
    }

    return NextResponse.json({
      ok: true,
      archived: showArchived,
      counts: {
        active: Number(activeCountRow?.count || 0),
        archived: Number(archivedCountRow?.count || 0),
      },
      invitations: invitationList.map((inv) => ({
        id: inv.id,
        email: inv.email,
        role: inv.role,
        status: inv.status,
        token: inv.token,
        invitationUrl: generateInvitationUrl(inv.token),
        expiresAt: inv.expiresAt?.toISOString(),
        createdAt: inv.createdAt?.toISOString(),
        archivedAt: inv.archivedAt?.toISOString() ?? null,
        invitedBy: inviterMap.get(inv.invitedByUserId) || null,
        branches: branchAssignmentsMap.get(inv.id) || [],
      })),
    });
  } catch (error) {
    console.error("Error fetching invitations:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to fetch invitations" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/organizations/[orgId]/invitations
 * Create a new invitation (admin/owner only)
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

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = CreateInvitationSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Validation failed" },
      { status: 400 }
    );
  }

  const { email: rawEmail, role, expirationDays, branches: branchAssignments } = parse.data;
  const email = rawEmail.toLowerCase().trim();

  // Validate email format
  const emailValidation = validateInvitationEmail(email);
  if (!emailValidation.valid) {
    return NextResponse.json(
      { ok: false, error: emailValidation.message },
      { status: 400 }
    );
  }

  try {
    // Check user has admin access to this organization
    const membership = await db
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

    if (!membership[0]) {
      return NextResponse.json(
        { ok: false, error: "Organization not found or access denied" },
        { status: 404 }
      );
    }

    const userRole = membership[0].role;
    if (userRole !== "owner" && userRole !== "admin" && !(userRole === "member" && role === "collaborator")) {
      return NextResponse.json(
        { ok: false, error: "Only admins can send invitations" },
        { status: 403 }
      );
    }

    // Validate branch assignments if provided
    let validatedBranches: Array<{ id: string; name: string; role: "branch_admin" | "branch_member"; isPrimary: boolean }> = [];
    if (branchAssignments && branchAssignments.length > 0) {
      // Get all requested branch IDs
      const branchIds = branchAssignments.map((b) => b.branchId);

      // Verify all branches exist and belong to this org
      const existingBranches = await db
        .select({ id: branches.id, name: branches.name, isActive: branches.isActive })
        .from(branches)
        .where(
          and(
            eq(branches.orgId, orgId),
            sql`${branches.id} IN (${sql.join(branchIds.map((id) => sql`${id}::uuid`), sql`, `)})`
          )
        );

      const existingBranchMap = new Map(existingBranches.map((b) => [b.id, b]));

      // Check all requested branches exist and are active
      for (const assignment of branchAssignments) {
        const branch = existingBranchMap.get(assignment.branchId);
        if (!branch) {
          return NextResponse.json(
            { ok: false, error: `Branch not found: ${assignment.branchId}` },
            { status: 400 }
          );
        }
        if (!branch.isActive) {
          return NextResponse.json(
            { ok: false, error: `Branch is not active: ${branch.name}` },
            { status: 400 }
          );
        }
        validatedBranches.push({
          id: branch.id,
          name: branch.name,
          role: assignment.role,
          isPrimary: assignment.isPrimary,
        });
      }

      // Ensure only one primary branch
      const primaryCount = branchAssignments.filter((b) => b.isPrimary).length;
      if (primaryCount > 1) {
        return NextResponse.json(
          { ok: false, error: "Only one branch can be marked as primary" },
          { status: 400 }
        );
      }
    }

    // Check if user is already a member
    const existingMember = await db
      .select({ id: profiles.userId })
      .from(profiles)
      .innerJoin(memberships, eq(memberships.userId, profiles.userId))
      .where(
        and(
          eq(profiles.email, email),
          eq(memberships.orgId, orgId),
          eq(memberships.status, "active")
        )
      )
      .limit(1);

    if (existingMember[0]) {
      return NextResponse.json(
        { ok: false, error: "User is already a member of this organization" },
        { status: 409 }
      );
    }

    // Check for pending invitation to this email
    const pendingInvite = await db
      .select({ id: invitations.id })
      .from(invitations)
      .where(
        and(
          eq(invitations.orgId, orgId),
          eq(invitations.email, email),
          eq(invitations.status, "pending")
        )
      )
      .limit(1);

    if (pendingInvite[0]) {
      return NextResponse.json(
        { ok: false, error: "An invitation is already pending for this email" },
        { status: 409 }
      );
    }

    // Rate limit check: max invitations per org per hour
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const recentInvites = await db
      .select({ count: sql<number>`count(*)` })
      .from(invitations)
      .where(
        and(
          eq(invitations.orgId, orgId),
          sql`${invitations.createdAt} > ${oneHourAgo.toISOString()}::timestamptz`
        )
      );

    if ((recentInvites[0]?.count || 0) >= MAX_INVITATIONS_PER_ORG_PER_HOUR) {
      return NextResponse.json(
        { ok: false, error: "Rate limit exceeded. Please try again later." },
        { status: 429 }
      );
    }

    // Generate secure token and expiration
    const token = generateInvitationToken();
    const expiresAt = calculateExpirationDate(expirationDays);

    // Create invitation
    const [invitation] = await db
      .insert(invitations)
      .values({
        orgId,
        email,
        role,
        token,
        status: "pending",
        invitedByUserId: user.id,
        expiresAt,
      })
      .returning();

    // Create invitation branch assignments if any
    if (validatedBranches.length > 0) {
      await db.insert(invitationBranches).values(
        validatedBranches.map((b) => ({
          invitationId: invitation.id,
          branchId: b.id,
          branchRole: b.role,
          isPrimary: b.isPrimary,
        }))
      );
    }

    // Update organization setup tracking - mark hasInvitedMembers as true
    await db
      .update(organizations)
      .set({
        hasInvitedMembers: true,
        updatedAt: new Date(),
      })
      .where(eq(organizations.id, orgId));

    // Get organization name for response
    const org = await db
      .select({ name: organizations.name })
      .from(organizations)
      .where(eq(organizations.id, orgId))
      .limit(1);

    // Get inviter's name for the email
    const inviterProfile = await db
      .select({ displayName: profiles.displayName, email: profiles.email })
      .from(profiles)
      .where(eq(profiles.userId, user.id))
      .limit(1);

    const inviterName = inviterProfile[0]?.displayName || inviterProfile[0]?.email || "A team member";

    const organizationName = org[0]?.name || "Organization";
    const invitationUrl = generateInvitationUrl(token);

    // Send invitation email (non-blocking)
    sendInvitationEmail({
      recipientEmail: email,
      inviterName,
      organizationName,
      role,
      token,
      expiresAt,
    }).catch((err) => {
      // Log but don't fail the request if email fails
      console.error("Failed to send invitation email:", err);
    });

    // In-app notification when invitee already has an account
    const inviteeProfile = await db
      .select({ userId: profiles.userId })
      .from(profiles)
      .where(eq(profiles.email, email))
      .limit(1);

    if (inviteeProfile[0]?.userId) {
      await createNotification({
        recipientUserId: inviteeProfile[0].userId,
        type: "invitation",
        title: `You've been invited to join ${organizationName}`,
        body: `${inviterName} invited you as ${role}`,
        recipientKind: "member",
        meta: {
          invitationId: invitation.id,
          token,
          orgId,
          href: `/invite/${token}`,
        },
        entityType: "invitation",
        entityId: invitation.id,
      });
    }

    logAuditEvent({
      orgId,
      actorUserId: user.id,
      action: "member.invited",
      entityType: "invitation",
      entityId: invitation.id,
      meta: { email: invitation.email, role: invitation.role, organizationName },
    }).catch(() => {});

    return NextResponse.json({
      ok: true,
      invitation: {
        id: invitation.id,
        email: invitation.email,
        role: invitation.role,
        status: invitation.status,
        token,
        expiresAt: invitation.expiresAt?.toISOString(),
        createdAt: invitation.createdAt?.toISOString(),
        invitationUrl,
        organization: org[0]?.name,
        branches: validatedBranches.map((b) => ({
          id: b.id,
          name: b.name,
          role: b.role,
          isPrimary: b.isPrimary,
        })),
      },
    });
  } catch (error) {
    console.error("Error creating invitation:", error);

    // Provide more specific error messages based on error type
    let errorMessage = "Failed to create invitation";
    let statusCode = 500;

    if (error instanceof Error) {
      // Check for common database errors
      const errorMsg = error.message.toLowerCase();

      if (errorMsg.includes("duplicate") || errorMsg.includes("unique")) {
        errorMessage = "An invitation with this token already exists. Please try again.";
        statusCode = 409;
      } else if (errorMsg.includes("foreign key") || errorMsg.includes("violates")) {
        errorMessage = "Organization not found or invalid reference";
        statusCode = 400;
      } else if (errorMsg.includes("not null") || errorMsg.includes("null value")) {
        errorMessage = "Missing required field for invitation";
        statusCode = 400;
      } else if (errorMsg.includes("enum") || errorMsg.includes("invalid input value")) {
        errorMessage = "Invalid role or status value";
        statusCode = 400;
      } else if (errorMsg.includes("connection") || errorMsg.includes("timeout")) {
        errorMessage = "Database connection error. Please try again.";
        statusCode = 503;
      }

      // Log the actual error for debugging
      console.error("Detailed invitation error:", {
        message: error.message,
        name: error.name,
        stack: error.stack,
      });
    }

    return NextResponse.json(
      { ok: false, error: errorMessage },
      { status: statusCode }
    );
  }
}

