import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { memberships, organizations, tasks, taskCollaborators } from "@/db/schema";
import { eq, and, inArray } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";

type RouteContext = {
  params: Promise<{ orgId: string; memberId: string }>;
};

// Schema for updating member role
const UpdateMemberSchema = z.object({
  role: z.enum(["admin", "member", "viewer"]), // Cannot set to 'owner'
});

/**
 * PATCH /api/organizations/[orgId]/members/[memberId]
 * Update member role (owner/admin only)
 */
export async function PATCH(
  req: NextRequest,
  context: RouteContext
) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId, memberId } = await context.params;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = UpdateMemberSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Invalid role" },
      { status: 400 }
    );
  }

  const { role: newRole } = parse.data;

  try {
    // Verify requester is owner or admin
    const requesterMembership = await db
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

    if (!requesterMembership[0] || !["owner", "admin"].includes(requesterMembership[0].role)) {
      return NextResponse.json(
        { ok: false, error: "Only owners and admins can update member roles" },
        { status: 403 }
      );
    }

    // Get the target member
    const targetMember = await db
      .select({ userId: memberships.userId, role: memberships.role })
      .from(memberships)
      .where(
        and(
          eq(memberships.id, memberId),
          eq(memberships.orgId, orgId)
        )
      )
      .limit(1);

    if (!targetMember[0]) {
      return NextResponse.json(
        { ok: false, error: "Member not found" },
        { status: 404 }
      );
    }

    // Cannot change owner's role
    if (targetMember[0].role === "owner") {
      return NextResponse.json(
        { ok: false, error: "Cannot change the owner's role" },
        { status: 403 }
      );
    }

    // Admins cannot promote to admin (only owner can)
    if (requesterMembership[0].role === "admin" && newRole === "admin") {
      return NextResponse.json(
        { ok: false, error: "Only the organization owner can promote members to admin" },
        { status: 403 }
      );
    }

    // Update the member's role
    const [updated] = await db
      .update(memberships)
      .set({ role: newRole, updatedAt: new Date() })
      .where(eq(memberships.id, memberId))
      .returning();

    return NextResponse.json({
      ok: true,
      member: {
        id: updated.id,
        role: updated.role,
        updatedAt: updated.updatedAt?.toISOString(),
      },
    });
  } catch (error) {
    console.error("Error updating member:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to update member" },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/organizations/[orgId]/members/[memberId]
 * Remove member from organization (owner/admin, or self-removal)
 */
export async function DELETE(
  req: NextRequest,
  context: RouteContext
) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId, memberId } = await context.params;

  try {
    // Get the target member
    const targetMember = await db
      .select({ userId: memberships.userId, role: memberships.role })
      .from(memberships)
      .where(
        and(
          eq(memberships.id, memberId),
          eq(memberships.orgId, orgId)
        )
      )
      .limit(1);

    if (!targetMember[0]) {
      return NextResponse.json(
        { ok: false, error: "Member not found" },
        { status: 404 }
      );
    }

    // Cannot remove the owner
    if (targetMember[0].role === "owner") {
      return NextResponse.json(
        { ok: false, error: "Cannot remove the organization owner" },
        { status: 403 }
      );
    }

    // Check if self-removal or admin action
    const isSelfRemoval = targetMember[0].userId === user.id;

    if (!isSelfRemoval) {
      // Verify requester is owner or admin
      const requesterMembership = await db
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

      if (!requesterMembership[0] || !["owner", "admin"].includes(requesterMembership[0].role)) {
        return NextResponse.json(
          { ok: false, error: "Only owners and admins can remove members" },
          { status: 403 }
        );
      }
    }

    // Clean up task_collaborators if any
    const memberTasks = await db
      .select({ id: tasks.id })
      .from(tasks)
      .where(eq(tasks.orgId, orgId));
    if (memberTasks.length > 0) {
      const taskIdsList = memberTasks.map((t) => t.id);
      await db
        .delete(taskCollaborators)
        .where(
          and(
            eq(taskCollaborators.userId, targetMember[0].userId),
            inArray(taskCollaborators.taskId, taskIdsList)
          )
        );
    }

    // Remove the member
    await db
      .delete(memberships)
      .where(eq(memberships.id, memberId));

    return NextResponse.json({
      ok: true,
      message: isSelfRemoval ? "You have left the organization" : "Member removed successfully",
    });
  } catch (error) {
    console.error("Error removing member:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to remove member" },
      { status: 500 }
    );
  }
}

