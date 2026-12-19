import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { credentialTypes, memberships } from "@/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { z } from "zod";

type RouteContext = { params: Promise<{ typeId: string }> };

const UpdateCredentialTypeSchema = z.object({
  siteUrl: z.string().max(2000).nullable().optional(),
});

/**
 * PATCH /api/credentials/types/[typeId]
 * Update fields on a credential type (e.g. its default site URL).
 * Restricted to active organization owners and admins.
 */
export async function PATCH(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user?.id) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const [adminMembership] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(
      and(
        eq(memberships.userId, user.id),
        eq(memberships.status, "active"),
        inArray(memberships.role, ["owner", "admin"])
      )
    )
    .limit(1);

  if (!adminMembership) {
    return NextResponse.json(
      { ok: false, error: "Access denied. Only owners and admins can update credential types." },
      { status: 403 }
    );
  }

  const { typeId } = await context.params;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = UpdateCredentialTypeSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message ?? "Validation failed" },
      { status: 400 }
    );
  }

  try {
    const [existing] = await db
      .select({ id: credentialTypes.id })
      .from(credentialTypes)
      .where(eq(credentialTypes.id, typeId))
      .limit(1);
    if (!existing) {
      return NextResponse.json({ ok: false, error: "Credential type not found" }, { status: 404 });
    }

    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (parse.data.siteUrl !== undefined) {
      updates.siteUrl = parse.data.siteUrl;
    }

    const [updated] = await db
      .update(credentialTypes)
      .set(updates)
      .where(eq(credentialTypes.id, typeId))
      .returning();

    return NextResponse.json({ ok: true, type: updated });
  } catch (error) {
    console.error("Error updating credential type:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to update credential type" },
      { status: 500 }
    );
  }
}
