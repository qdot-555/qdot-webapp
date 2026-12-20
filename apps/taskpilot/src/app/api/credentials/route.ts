import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import {
  credentialEntries,
  credentialCustomValues,
  credentialCustomColumns,
  credentialTypeValues,
  credentialTypeColumns,
  customers,
} from "@/db/schema";
import { eq, and, desc, inArray, type SQL } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { encryptPassword } from "@/lib/credential-crypto";
import { logAuditEvent } from "@/lib/audit/log";
import {
  findOrgCustomer,
  getOrgCredentialAccess,
  isValidUuid,
} from "@/lib/credentials/access";
import { z } from "zod";

// Phone number validation regex - allows digits, spaces, hyphens, parentheses, and optional leading +
const phoneNumberRegex = /^[+]?[\d\s\-()]+$/;

// Validation schema for creating/updating credentials
const CredentialSchema = z.object({
  customerId: z.string().uuid("Customer is required"),
  credentialTypeId: z.string().uuid().optional().nullable(),
  companyName: z.string().max(255).default("-"),
  userIdValue: z.string().max(255).optional().nullable(),
  password: z.string().max(500).optional().nullable(),
  applicationRefNo: z.string().max(100).optional().nullable(),
  fssLicenseNo: z.string().max(100).optional().nullable(),
  phoneNumber: z
    .string()
    .max(20)
    .regex(
      phoneNumberRegex,
      "Invalid phone number format. Use only digits, spaces, hyphens, parentheses, and optional + prefix."
    )
    .optional()
    .nullable()
    .or(z.literal("")),
  mailId: z.string().email().max(255).optional().nullable().or(z.literal("")),
  notes: z.string().max(1000).optional().nullable(),
  customValues: z.record(z.string(), z.string().nullable()).optional(),
});

/**
 * GET /api/credentials?orgId=xxx&typeId=xxx&customerId=xxx
 * List credentials for an organization:
 * - owners/admins may list all or filter by typeId/customerId
 * - members must provide a valid customerId belonging to the org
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

  const { canView, canManage } = await getOrgCredentialAccess(user.id, orgId);
  if (!canView) {
    return NextResponse.json(
      { ok: false, error: "Access denied. You do not have permission to view credentials." },
      { status: 403 }
    );
  }

  const typeId = req.nextUrl.searchParams.get("typeId");
  const customerId = req.nextUrl.searchParams.get("customerId");

  try {
    if (!canManage) {
      if (!customerId || !isValidUuid(customerId)) {
        return NextResponse.json(
          { ok: false, error: "Access denied. Members can only view credentials for a specific customer." },
          { status: 403 }
        );
      }
      const customerRecord = await findOrgCustomer(orgId, customerId);
      if (!customerRecord) {
        return NextResponse.json({ ok: false, error: "Customer not found" }, { status: 404 });
      }
    }

    const conditions: SQL[] = [eq(credentialEntries.orgId, orgId)];
    if (typeId) {
      conditions.push(eq(credentialEntries.credentialTypeId, typeId));
    }
    if (customerId) {
      if (!isValidUuid(customerId)) {
        return NextResponse.json({ ok: false, error: "Invalid customer ID" }, { status: 400 });
      }
      conditions.push(eq(credentialEntries.customerId, customerId));
    }

    const [rows, customCols] = await Promise.all([
      db
        .select({
          entry: credentialEntries,
          customer: {
            id: customers.id,
            customerName: customers.customerName,
            companyName: customers.companyName,
            gstin: customers.gstin,
            email: customers.email,
            phoneNumber: customers.phoneNumber,
          },
        })
        .from(credentialEntries)
        .leftJoin(customers, eq(credentialEntries.customerId, customers.id))
        .where(and(...conditions))
        .orderBy(desc(credentialEntries.serialNumber)),
      db
        .select()
        .from(credentialCustomColumns)
        .where(eq(credentialCustomColumns.orgId, orgId))
        .orderBy(credentialCustomColumns.position),
    ]);

    const entryIds = rows.map((r) => r.entry.id);
    const customValuesMap: Record<string, Record<string, string | null>> = {};

    if (entryIds.length > 0) {
      const [legacyVals, typeVals] = await Promise.all([
        db
          .select({
            entryId: credentialCustomValues.entryId,
            columnId: credentialCustomValues.columnId,
            value: credentialCustomValues.value,
          })
          .from(credentialCustomValues)
          .where(inArray(credentialCustomValues.entryId, entryIds)),
        db
          .select({
            entryId: credentialTypeValues.entryId,
            columnId: credentialTypeValues.columnId,
            value: credentialTypeValues.value,
          })
          .from(credentialTypeValues)
          .where(inArray(credentialTypeValues.entryId, entryIds)),
      ]);

      for (const v of legacyVals) {
        if (!customValuesMap[v.entryId]) customValuesMap[v.entryId] = {};
        customValuesMap[v.entryId][v.columnId] = v.value;
      }
      for (const v of typeVals) {
        if (!customValuesMap[v.entryId]) customValuesMap[v.entryId] = {};
        customValuesMap[v.entryId][v.columnId] = v.value;
      }
    }

    const formattedEntries = rows.map(({ entry, customer }) => ({
      ...entry,
      customer: customer?.id ? customer : null,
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

  const { canManage } = await getOrgCredentialAccess(user.id, orgId);
  if (!canManage) {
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
    const linkedCustomer = await findOrgCustomer(orgId, validated.customerId);
    if (!linkedCustomer) {
      return NextResponse.json(
        { ok: false, error: "Selected customer does not belong to this organization." },
        { status: 400 }
      );
    }

    const rawCompanyName = validated.companyName?.trim();
    const effectiveCompanyName =
      rawCompanyName && rawCompanyName !== "-"
        ? rawCompanyName
        : linkedCustomer.companyName || linkedCustomer.customerName || "-";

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
        customerId: validated.customerId,
        credentialTypeId: validated.credentialTypeId || null,
        serialNumber: 0,
        companyName: effectiveCompanyName,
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
        ? (
            await db
              .select({ id: credentialTypeColumns.id })
              .from(credentialTypeColumns)
              .where(eq(credentialTypeColumns.typeId, validated.credentialTypeId))
          ).map((c) => c.id)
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
      meta: {
        customerId: newEntry.customerId,
        companyName: newEntry.companyName,
      },
    }).catch(() => {});

    const customerSummary = {
      id: linkedCustomer.id,
      customerName: linkedCustomer.customerName,
      companyName: linkedCustomer.companyName,
      gstin: linkedCustomer.gstin,
      email: linkedCustomer.email,
      phoneNumber: linkedCustomer.phoneNumber,
    };

    return NextResponse.json({
      ok: true,
      credential: {
        ...newEntry,
        customer: customerSummary,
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
