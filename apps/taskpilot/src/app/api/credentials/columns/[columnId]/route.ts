import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { credentialCustomColumns, credentialCustomValues, memberships } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { z } from "zod";

type RouteContext = { params: Promise<{ columnId: string }> };

const UpdateColumnSchema = z.object({
  columnName: z.string().min(1).max(100).optional(),
  columnType: z.enum(["text", "number", "date", "url", "email", "boolean", "password"]).optional(),
  isRequired: z.boolean().optional(),
  position: z.number().int().min(0).optional(),
});

async function checkAdminAccess(userId: string, orgId: string) {
  const membership = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.orgId, orgId), eq(memberships.userId, userId), eq(memberships.status, "active")))
    .limit(1);
  if (!membership[0]) return { hasAccess: false, role: null };
  const role = membership[0].role;
  return { hasAccess: role === "owner" || role === "admin", role };
}

/**
 * PATCH /api/credentials/columns/[columnId]
 * Update a custom column
 */
export async function PATCH(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const { columnId } = await context.params;

  let json: unknown;
  try { json = await req.json(); } catch { return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 }); }

  const parse = UpdateColumnSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json({ ok: false, error: parse.error.issues[0]?.message || "Validation failed" }, { status: 400 });
  }

  try {
    const [column] = await db.select().from(credentialCustomColumns).where(eq(credentialCustomColumns.id, columnId)).limit(1);
    if (!column) return NextResponse.json({ ok: false, error: "Column not found" }, { status: 404 });

    const { hasAccess } = await checkAdminAccess(user.id, column.orgId);
    if (!hasAccess) return NextResponse.json({ ok: false, error: "Access denied" }, { status: 403 });

    const validated = parse.data;
    const updateData: Record<string, unknown> = { updatedAt: new Date() };

    if (validated.columnName !== undefined) updateData.columnName = validated.columnName;
    if (validated.columnType !== undefined) updateData.columnType = validated.columnType;
    if (validated.isRequired !== undefined) updateData.isRequired = validated.isRequired;
    if (validated.position !== undefined) updateData.position = validated.position;

    const [updated] = await db.update(credentialCustomColumns).set(updateData).where(eq(credentialCustomColumns.id, columnId)).returning();

    return NextResponse.json({ ok: true, column: updated });
  } catch (error: unknown) {
    if ((error as { code?: string }).code === "23505") {
      return NextResponse.json({ ok: false, error: "A column with this name already exists" }, { status: 409 });
    }
    console.error("Error updating column:", error);
    return NextResponse.json({ ok: false, error: "Failed to update column" }, { status: 500 });
  }
}

/**
 * DELETE /api/credentials/columns/[columnId]
 * Delete a custom column and all its values
 */
export async function DELETE(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const { columnId } = await context.params;

  try {
    const [column] = await db.select().from(credentialCustomColumns).where(eq(credentialCustomColumns.id, columnId)).limit(1);
    if (!column) return NextResponse.json({ ok: false, error: "Column not found" }, { status: 404 });

    const { hasAccess } = await checkAdminAccess(user.id, column.orgId);
    if (!hasAccess) return NextResponse.json({ ok: false, error: "Access denied" }, { status: 403 });

    // Delete all values for this column first (cascade should handle, but being explicit)
    await db.delete(credentialCustomValues).where(eq(credentialCustomValues.columnId, columnId));
    
    // Delete the column
    await db.delete(credentialCustomColumns).where(eq(credentialCustomColumns.id, columnId));

    return NextResponse.json({ ok: true, message: "Column deleted successfully" });
  } catch (error) {
    console.error("Error deleting column:", error);
    return NextResponse.json({ ok: false, error: "Failed to delete column" }, { status: 500 });
  }
}

