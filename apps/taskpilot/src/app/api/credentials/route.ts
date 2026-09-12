import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import {
  credentialEntries,
  credentialCustomValues,
  credentialCustomColumns,
  credentialTypeValues,
  credentialTypeColumns,
  memberships,
} from "@/db/schema";
import { eq, and, desc } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { encryptPassword } from "@/lib/credential-crypto";
import { logAuditEvent } from "@/lib/audit/log";
import { z } from "zod";

// Phone number validation regex - allows digits, spaces, hyphens, parentheses, and optional leading +
const phoneNumberRegex = /^[+]?[\d\s\-()]+$/;

// Validation schema for creating/updating credentials
const CredentialSchema = z.object({
  credentialTypeId: z.string().uuid().optional().nullable(),
  companyName: z.string().max(255).default("-"),
  userIdValue: z.string().max(255).optional().nullable(),
  password: z.string().max(500).optional().nullable(),
  applicationRefNo: z.string().max(100).optional().nullable(),
  fssLicenseNo: z.string().max(100).optional().nullable(),
  phoneNumber: z.string()
    .max(20)
    .regex(phoneNumberRegex, "Invalid phone number format. Use only digits, spaces, hyphens, parentheses, and optional + prefix.")
    .optional()
    .nullable()
    .or(z.literal("")),
  mailId: z.string().email().max(255).optional().nullable().or(z.literal("")),
  notes: z.string().max(1000).optional().nullable(),
  customValues: z.record(z.string(), z.string().nullable()).optional(),
});

// Helper to check if user has admin/owner role in org
async function checkAdminAccess(userId: string, orgId: string) {
  const membership = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(
      and(
        eq(memberships.orgId, orgId),
        eq(memberships.userId, userId),
        eq(memberships.status, "active")
      )
    )
    .limit(1);

  if (!membership[0]) return { hasAccess: false, role: null };
  
  const role = membership[0].role;
  const hasAccess = role === "owner" || role === "admin";
  return { hasAccess, role };
}


/**
 * GET /api/credentials?orgId=xxx
 * List all credentials for an organization (admin/owner only)
 */
export async function GET(req: NextRequest) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const orgId = req.nextUrl.searchParams.get("orgId");
  if (!orgId) {
    return NextResponse.json({ ok: false, error: "Organization ID is required" }, { status: 400 });
  }

  // Check admin access
  const { hasAccess } = await checkAdminAccess(user.id, orgId);
  if (!hasAccess) {
    return NextResponse.json(
      { ok: false, error: "Access denied. Only admins and owners can view credentials." },
      { status: 403 }
    );
  }

  const typeId = req.nextUrl.searchParams.get("typeId");

  try {
    // Build where clause - filter by type when provided
    const whereClause = typeId
      ? and(eq(credentialEntries.orgId, orgId), eq(credentialEntries.credentialTypeId, typeId))
      : eq(credentialEntries.orgId, orgId);

    const entries = await db
      .select()
      .from(credentialEntries)
      .where(whereClause)
      .orderBy(desc(credentialEntries.serialNumber));

    const entryIds = entries.map((e) => e.id);
    let customValuesMap: Record<string, Record<string, string | null>> = {};

    if (entryIds.length > 0) {
      // Legacy: credential_custom_values (org-level columns)
      for (const entry of entries) {
        const legacyVals = await db
          .select({ columnId: credentialCustomValues.columnId, value: credentialCustomValues.value })
          .from(credentialCustomValues)
          .where(eq(credentialCustomValues.entryId, entry.id));
        customValuesMap[entry.id] = {};
        legacyVals.forEach((v) => { customValuesMap[entry.id][v.columnId] = v.value; });
      }

      // Type-specific: credential_type_values
      for (const entry of entries) {
        const vals = await db
          .select({ columnId: credentialTypeValues.columnId, value: credentialTypeValues.value })
          .from(credentialTypeValues)
          .where(eq(credentialTypeValues.entryId, entry.id));
        if (!customValuesMap[entry.id]) customValuesMap[entry.id] = {};
        vals.forEach((v) => { customValuesMap[entry.id][v.columnId] = v.value; });
      }
    }

    const customCols = await db
      .select()
      .from(credentialCustomColumns)
      .where(eq(credentialCustomColumns.orgId, orgId))
      .orderBy(credentialCustomColumns.position);

    const formattedEntries = entries.map((entry) => ({
      ...entry,
      password: entry.passwordEncrypted ? "••••••••" : null,
      hasPassword: !!entry.passwordEncrypted,
      customValues: customValuesMap[entry.id] || {},
    }));

    return NextResponse.json({
      ok: true,
      credentials: formattedEntries,
      customColumns: customCols,
    });
  } catch (error) {
    console.error("Error fetching credentials:", error);
    return NextResponse.json({ ok: false, error: "Failed to fetch credentials" }, { status: 500 });
  }
}

/**
 * POST /api/credentials
 * Create a new credential entry (admin/owner only)
 */
export async function POST(req: NextRequest) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const { orgId, ...data } = json as { orgId: string } & z.infer<typeof CredentialSchema>;
  
  if (!orgId) {
    return NextResponse.json({ ok: false, error: "Organization ID is required" }, { status: 400 });
  }

  // Check admin access
  const { hasAccess } = await checkAdminAccess(user.id, orgId);
  if (!hasAccess) {
    return NextResponse.json(
      { ok: false, error: "Access denied. Only admins and owners can create credentials." },
      { status: 403 }
    );
  }

  const parse = CredentialSchema.safeParse(data);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Validation failed" },
      { status: 400 }
    );
  }

  const validated = parse.data;

  try {
    // Encrypt password if provided
    let encryptedPassword: string | null = null;
    if (validated.password) {
      encryptedPassword = encryptPassword(validated.password);
    }

    // Insert credential entry (serial_number is auto-generated by trigger)
    const [newEntry] = await db
      .insert(credentialEntries)
      .values({
        orgId,
        credentialTypeId: validated.credentialTypeId || null,
        serialNumber: 0,
        companyName: validated.companyName,
        userIdValue: validated.userIdValue || null,
        passwordEncrypted: encryptedPassword,
        applicationRefNo: validated.applicationRefNo || null,
        fssLicenseNo: validated.fssLicenseNo || null,
        phoneNumber: validated.phoneNumber || null,
        mailId: validated.mailId || null,
        notes: validated.notes || null,
        createdByUserId: user.id,
      })
      .returning();

    // Insert custom values - credential_type_columns (type-specific) or credential_custom_columns (legacy)
    if (validated.customValues && Object.keys(validated.customValues).length > 0) {
      const typeValueInserts: { entryId: string; columnId: string; value: string }[] = [];
      const legacyInserts: { entryId: string; columnId: string; value: string }[] = [];

      const typeColumnIds = validated.credentialTypeId
        ? (await db.select({ id: credentialTypeColumns.id }).from(credentialTypeColumns).where(eq(credentialTypeColumns.typeId, validated.credentialTypeId))).map((c) => c.id)
        : [];
      const typeColumnIdSet = new Set(typeColumnIds);

      for (const [columnId, value] of Object.entries(validated.customValues)) {
        if (value === null || value === undefined) continue;
        if (typeColumnIdSet.has(columnId)) {
          typeValueInserts.push({ entryId: newEntry.id, columnId, value });
        } else {
          legacyInserts.push({ entryId: newEntry.id, columnId, value });
        }
      }
      if (typeValueInserts.length > 0) {
        await db.insert(credentialTypeValues).values(typeValueInserts);
      }
      if (legacyInserts.length > 0) {
        await db.insert(credentialCustomValues).values(legacyInserts);
      }
    }

    logAuditEvent({
      orgId,
      actorUserId: user.id,
      action: "credential.created",
      entityType: "credential",
      entityId: newEntry.id,
      meta: { companyName: newEntry.companyName },
    }).catch(() => {});

    return NextResponse.json({
      ok: true,
      credential: {
        ...newEntry,
        password: newEntry.passwordEncrypted ? "••••••••" : null,
        hasPassword: !!newEntry.passwordEncrypted,
        customValues: validated.customValues || {},
      },
    });
  } catch (error) {
    console.error("Error creating credential:", error);
    return NextResponse.json({ ok: false, error: "Failed to create credential" }, { status: 500 });
  }
}
