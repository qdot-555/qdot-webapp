import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { credentialCustomColumns, memberships } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { z } from "zod";

const ColumnSchema = z.object({
  columnName: z.string().min(1, "Column name is required").max(100),
  columnType: z.enum(["text", "number", "date", "url", "email", "boolean", "password"]).default("text"),
  isRequired: z.boolean().default(false),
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
 * GET /api/credentials/columns?orgId=xxx
 * List custom columns for an organization
 */
export async function GET(req: NextRequest) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const orgId = req.nextUrl.searchParams.get("orgId");
  if (!orgId) return NextResponse.json({ ok: false, error: "Organization ID is required" }, { status: 400 });

  const { hasAccess } = await checkAdminAccess(user.id, orgId);
  if (!hasAccess) return NextResponse.json({ ok: false, error: "Access denied" }, { status: 403 });

  try {
    const columns = await db
      .select()
      .from(credentialCustomColumns)
      .where(eq(credentialCustomColumns.orgId, orgId))
      .orderBy(credentialCustomColumns.position);

    return NextResponse.json({ ok: true, columns });
  } catch (error) {
    console.error("Error fetching columns:", error);
    return NextResponse.json({ ok: false, error: "Failed to fetch columns" }, { status: 500 });
  }
}

/**
 * POST /api/credentials/columns
 * Create a new custom column
 */
export async function POST(req: NextRequest) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  let json: unknown;
  try { json = await req.json(); } catch { return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 }); }

  const { orgId, ...data } = json as { orgId: string } & z.infer<typeof ColumnSchema>;
  if (!orgId) return NextResponse.json({ ok: false, error: "Organization ID is required" }, { status: 400 });

  const { hasAccess } = await checkAdminAccess(user.id, orgId);
  if (!hasAccess) return NextResponse.json({ ok: false, error: "Access denied" }, { status: 403 });

  const parse = ColumnSchema.safeParse(data);
  if (!parse.success) {
    return NextResponse.json({ ok: false, error: parse.error.issues[0]?.message || "Validation failed" }, { status: 400 });
  }

  try {
    // Get the next position
    const maxPosResult = await db
      .select({ maxPos: sql<number>`COALESCE(MAX(position), -1) + 1` })
      .from(credentialCustomColumns)
      .where(eq(credentialCustomColumns.orgId, orgId));
    const nextPosition = maxPosResult[0]?.maxPos ?? 0;

    const [newColumn] = await db
      .insert(credentialCustomColumns)
      .values({
        orgId,
        columnName: parse.data.columnName,
        columnType: parse.data.columnType,
        isRequired: parse.data.isRequired,
        position: nextPosition,
      })
      .returning();

    return NextResponse.json({ ok: true, column: newColumn });
  } catch (error: unknown) {
    // Check for unique constraint violation
    if ((error as { code?: string }).code === "23505") {
      return NextResponse.json({ ok: false, error: "A column with this name already exists" }, { status: 409 });
    }
    console.error("Error creating column:", error);
    return NextResponse.json({ ok: false, error: "Failed to create column" }, { status: 500 });
  }
}

