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
import { eq, and, inArray, isNull } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { encryptPassword } from "@/lib/credential-crypto";
import { getOrgCredentialAccess, isValidUuid } from "@/lib/credentials/access";
import { z } from "zod";

// Phone number validation regex
const phoneNumberRegex = /^[+]?[\d\s\-()]+$/;

// Validation schema for a single credential in bulk import
const BulkCredentialSchema = z.object({
  customerId: z.string().uuid().optional().nullable(),
  companyName: z.string().min(1, "Company name is required").max(255),
  userIdValue: z.string().max(255).optional().nullable(),
  password: z.string().max(500).optional().nullable(),
  applicationRefNo: z.string().max(100).optional().nullable(),
  fssLicenseNo: z.string().max(100).optional().nullable(),
  phoneNumber: z
    .string()
    .max(20)
    .regex(phoneNumberRegex, "Invalid phone number format")
    .optional()
    .nullable()
    .or(z.literal("")),
  mailId: z.string().email().max(255).optional().nullable().or(z.literal("")),
  notes: z.string().max(1000).optional().nullable(),
  customValues: z.record(z.string(), z.string().nullable()).optional(),
});

type BulkCredential = z.infer<typeof BulkCredentialSchema>;

interface ImportResult {
  success: boolean;
  rowIndex: number;
  companyName?: string;
  error?: string;
  credentialId?: string;
}

/**
 * POST /api/credentials/bulk
 * Bulk import credentials (admin/owner only)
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

  const { orgId, credentialTypeId, customerId, credentials } = json as {
    orgId: string;
    credentialTypeId?: string;
    customerId?: string | null;
    credentials: BulkCredential[];
  };

  if (!orgId) {
    return NextResponse.json({ ok: false, error: "Organization ID is required" }, { status: 400 });
  }

  if (!Array.isArray(credentials) || credentials.length === 0) {
    return NextResponse.json({ ok: false, error: "No credentials to import" }, { status: 400 });
  }

  if (credentials.length > 500) {
    return NextResponse.json({ ok: false, error: "Maximum 500 records per import" }, { status: 400 });
  }

  const { canManage } = await getOrgCredentialAccess(user.id, orgId);
  if (!canManage) {
    return NextResponse.json(
      { ok: false, error: "Access denied. Only admins and owners can import credentials." },
      { status: 403 }
    );
  }

  // Batch-validate all distinct referenced customer IDs against orgId
  const candidateCustomerIds = Array.from(
    new Set(
      [customerId, ...credentials.map((c) => c?.customerId)].filter(
        (id): id is string => typeof id === "string" && isValidUuid(id)
      )
    )
  );
  const validCustomerIds = new Set<string>();
  if (candidateCustomerIds.length > 0) {
    const existingCustomers = await db
      .select({ id: customers.id })
      .from(customers)
      .where(
        and(
          eq(customers.orgId, orgId),
          inArray(customers.id, candidateCustomerIds),
          isNull(customers.removedAt)
        )
      );
    for (const c of existingCustomers) validCustomerIds.add(c.id);
  }

  if (customerId && !validCustomerIds.has(customerId)) {
    return NextResponse.json(
      { ok: false, error: "Selected customer does not belong to this organization." },
      { status: 400 }
    );
  }

  const customCols = await db
    .select()
    .from(credentialCustomColumns)
    .where(eq(credentialCustomColumns.orgId, orgId));
  const customColIds = new Set(customCols.map((c) => c.id));

  let typeColumnIds = new Set<string>();
  if (credentialTypeId) {
    const typeCols = await db
      .select({ id: credentialTypeColumns.id })
      .from(credentialTypeColumns)
      .where(eq(credentialTypeColumns.typeId, credentialTypeId));
    typeColumnIds = new Set(typeCols.map((c) => c.id));
  }

  const results: ImportResult[] = [];
  let successCount = 0;
  let failCount = 0;

  for (let i = 0; i < credentials.length; i++) {
    const cred = credentials[i];
    const parse = BulkCredentialSchema.safeParse(cred);

    if (!parse.success) {
      results.push({
        success: false,
        rowIndex: i + 1,
        companyName: cred.companyName || `Row ${i + 1}`,
        error: parse.error.issues[0]?.message || "Validation failed",
      });
      failCount++;
      continue;
    }

    const validated = parse.data;
    // Row-level customerId intentionally overrides the request-level default.
    const effectiveCustomerId = validated.customerId ?? customerId ?? null;
    if (!effectiveCustomerId) {
      results.push({
        success: false,
        rowIndex: i + 1,
        companyName: validated.companyName,
        error: "Customer is required",
      });
      failCount++;
      continue;
    }
    if (!validCustomerIds.has(effectiveCustomerId)) {
      results.push({
        success: false,
        rowIndex: i + 1,
        companyName: validated.companyName,
        error: "Referenced customer does not belong to this organization",
      });
      failCount++;
      continue;
    }

    try {
      // Encrypt password if provided
      let encryptedPassword: string | null = null;
      if (validated.password) {
        encryptedPassword = encryptPassword(validated.password);
      }

      const newEntry = await db.transaction(async (tx) => {
        const [inserted] = await tx
          .insert(credentialEntries)
          .values({
            orgId,
            customerId: effectiveCustomerId,
            credentialTypeId: credentialTypeId || null,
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

        if (validated.customValues) {
          const legacyInserts = Object.entries(validated.customValues)
            .filter(([colId, val]) => customColIds.has(colId) && val != null)
            .map(([columnId, value]) => ({ entryId: inserted.id, columnId, value: value as string }));
          const typeInserts = Object.entries(validated.customValues)
            .filter(([colId, val]) => typeColumnIds.has(colId) && val != null)
            .map(([columnId, value]) => ({ entryId: inserted.id, columnId, value: value as string }));
          if (legacyInserts.length > 0) await tx.insert(credentialCustomValues).values(legacyInserts);
          if (typeInserts.length > 0) await tx.insert(credentialTypeValues).values(typeInserts);
        }

        return inserted;
      });

      results.push({
        success: true,
        rowIndex: i + 1,
        companyName: validated.companyName,
        credentialId: newEntry.id,
      });
      successCount++;
    } catch (error) {
      console.error(`Error importing row ${i + 1}:`, error);
      results.push({
        success: false,
        rowIndex: i + 1,
        companyName: validated.companyName,
        error: "Database error",
      });
      failCount++;
    }
  }

  return NextResponse.json({
    ok: true,
    results,
    summary: { total: credentials.length, success: successCount, failed: failCount },
  });
}
