import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { memberships, profiles } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { canManageCollaborators } from "@/lib/auth/roles";
import { z } from "zod";

type RouteContext = {
  params: Promise<{ orgId: string; userId: string }>;
};

const UpdateCollaboratorSchema = z.object({
  displayName: z.string().min(1, "Name cannot be empty").max(80).optional(),
  phoneNumber: z.string().max(30).optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
});

/**
 * PATCH /api/organizations/[orgId]/collaborators/[userId]
 * Allows owner/admin/authorized member to update a collaborator's display details.
 * Only editable fields: displayName, phoneNumber.
 */
export async function PATCH(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId, userId } = await context.params;

  // Check caller has permission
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
    return NextResponse.json({ ok: false, error: "Organization not found or access denied" }, { status: 404 });
  }

  if (!canManageCollaborators(callerMembership[0].role)) {
    return NextResponse.json(
      { ok: false, error: "You do not have permission to edit collaborator details" },
      { status: 403 }
    );
  }

  // Verify the target user is a collaborator in this org
  const targetMembership = await db
    .select({ id: memberships.id })
    .from(memberships)
    .where(
      and(
        eq(memberships.orgId, orgId),
        eq(memberships.userId, userId),
        eq(memberships.role, "collaborator"),
        eq(memberships.status, "active")
      )
    )
    .limit(1);

  if (!targetMembership[0]) {
    return NextResponse.json({ ok: false, error: "Collaborator not found" }, { status: 404 });
  }

  const body = await req.json();
  const parsed = UpdateCollaboratorSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }

  const { displayName, phoneNumber } = parsed.data;
  const updateFields: Record<string, unknown> = {};
  if (displayName !== undefined) updateFields.displayName = displayName;
  if (phoneNumber !== undefined) updateFields.phoneNumber = phoneNumber ?? null;

  if (Object.keys(updateFields).length === 0) {
    return NextResponse.json({ ok: true, message: "Nothing to update" });
  }

  await db.update(profiles).set(updateFields).where(eq(profiles.userId, userId));

  return NextResponse.json({ ok: true });
}
