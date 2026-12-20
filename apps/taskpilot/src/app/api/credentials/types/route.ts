import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { credentialTypes, credentialTypeColumns } from "@/db/schema";
import { eq, asc } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { z } from "zod";

const FIXED_COLUMN_KEYS = ["companyName", "userIdValue", "password", "applicationRefNo", "fssLicenseNo", "phoneNumber", "mailId", "notes", "custom"] as const;

const CreateCredentialTypeSchema = z.object({
  name: z.string().min(1, "Name is required").max(100),
  slug: z.string().max(100).optional(),
  columns: z.array(
    z.object({
      columnName: z.string().min(1, "Column name is required").max(100),
      columnKey: z.enum([...FIXED_COLUMN_KEYS]),
      columnType: z.enum(["text", "number", "date", "email", "url", "password"]).default("text"),
      position: z.number().int().min(0).optional(),
      isPasswordColumn: z.boolean().optional(),
    })
  ).min(1, "At least one column is required"),
});

function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "");
}

/**
 * GET /api/credentials/types
 * List all credential types with their column definitions
 */
export async function GET() {
  try {
    const [types, allColumns] = await Promise.all([
      db.select().from(credentialTypes).orderBy(asc(credentialTypes.position)),
      db.select().from(credentialTypeColumns).orderBy(asc(credentialTypeColumns.position)),
    ]);

    const columnsByTypeId = new Map<string, typeof allColumns>();
    for (const col of allColumns) {
      const list = columnsByTypeId.get(col.typeId);
      if (list) {
        list.push(col);
      } else {
        columnsByTypeId.set(col.typeId, [col]);
      }
    }

    const typesWithColumns = types.map((type) => ({
      ...type,
      columns: columnsByTypeId.get(type.id) ?? [],
    }));

    return NextResponse.json({ ok: true, types: typesWithColumns });
  } catch (error) {
    console.error("Error fetching credential types:", error);
    return NextResponse.json({ ok: false, error: "Failed to fetch credential types" }, { status: 500 });
  }
}

/**
 * POST /api/credentials/types
 * Create a new credential type with columns (authenticated users only)
 */
export async function POST(req: NextRequest) {
  const user = await getServerUser();
  if (!user?.id) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = CreateCredentialTypeSchema.safeParse(json);
  if (!parse.success) {
    const msg = parse.error.issues[0]?.message ?? "Validation failed";
    return NextResponse.json({ ok: false, error: msg }, { status: 400 });
  }

  const { name, columns } = parse.data;
  let slug = parse.data.slug?.trim() || slugify(name);
  if (!slug) slug = "custom-type";

  try {
    const existing = await db.select({ id: credentialTypes.id }).from(credentialTypes).where(eq(credentialTypes.slug, slug)).limit(1);
    if (existing.length > 0) {
      slug = `${slug}-${Date.now().toString(36)}`;
    }

    const maxPos = await db.select({ position: credentialTypes.position }).from(credentialTypes).orderBy(asc(credentialTypes.position));
    const nextPosition = maxPos.length > 0 ? (maxPos[maxPos.length - 1]?.position ?? 0) + 1 : 0;

    const [newType] = await db
      .insert(credentialTypes)
      .values({ name, slug, position: nextPosition })
      .returning();

    for (let i = 0; i < columns.length; i++) {
      const col = columns[i];
      const isPassword = col.columnKey === "password" || col.columnType === "password" || col.isPasswordColumn;
      await db.insert(credentialTypeColumns).values({
        typeId: newType.id,
        columnName: col.columnName,
        columnKey: col.columnKey,
        columnType: col.columnType,
        position: col.position ?? i,
        isPasswordColumn: isPassword,
      });
    }

    const typeColumns = await db
      .select()
      .from(credentialTypeColumns)
      .where(eq(credentialTypeColumns.typeId, newType.id))
      .orderBy(asc(credentialTypeColumns.position));

    return NextResponse.json({
      ok: true,
      type: { ...newType, columns: typeColumns },
    });
  } catch (error) {
    console.error("Error creating credential type:", error);
    return NextResponse.json({ ok: false, error: "Failed to create credential type" }, { status: 500 });
  }
}
