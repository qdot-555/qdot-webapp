import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { credentialEntries, credentialCustomValues, credentialCustomColumns, memberships } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { z } from "zod";

// Phone number validation regex
const phoneNumberRegex = /^[+]?[\d\s\-()]+$/;

// Validation schema for a single credential in bulk import
const BulkCredentialSchema = z.object({
  companyName: z.string().min(1, "Company name is required").max(255),
  userIdValue: z.string().max(255).optional().nullable(),
  password: z.string().max(500).optional().nullable(),
  applicationRefNo: z.string().max(100).optional().nullable(),
  fssLicenseNo: z.string().max(100).optional().nullable(),
  phoneNumber: z.string()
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

// Helper to check admin access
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

const ENCRYPTION_KEY = process.env.CREDENTIAL_ENCRYPTION_KEY || "taskpilot-credential-key-2024";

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

  const { orgId, credentials } = json as { orgId: string; credentials: BulkCredential[] };

  if (!orgId) {
    return NextResponse.json({ ok: false, error: "Organization ID is required" }, { status: 400 });
  }

  if (!Array.isArray(credentials) || credentials.length === 0) {
    return NextResponse.json({ ok: false, error: "No credentials to import" }, { status: 400 });
  }

  if (credentials.length > 500) {
    return NextResponse.json({ ok: false, error: "Maximum 500 records per import" }, { status: 400 });
  }

  const { hasAccess } = await checkAdminAccess(user.id, orgId);
  if (!hasAccess) {
    return NextResponse.json({ ok: false, error: "Access denied. Only admins and owners can import credentials." }, { status: 403 });
  }

  // Get custom columns for validation
  const customCols = await db
    .select()
    .from(credentialCustomColumns)
    .where(eq(credentialCustomColumns.orgId, orgId));
  const customColIds = new Set(customCols.map(c => c.id));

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

    try {
      // Encrypt password if provided
      let encryptedPassword: string | null = null;
      if (validated.password) {
        const encryptResult = await db.execute<{ encrypted: string }>(
          sql`SELECT encrypt_credential_password(${validated.password}, ${ENCRYPTION_KEY}) as encrypted`
        );
        encryptedPassword = encryptResult[0]?.encrypted ?? null;
      }

      // Insert credential
      const [newEntry] = await db
        .insert(credentialEntries)
        .values({
          orgId,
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

      // Insert custom values
      if (validated.customValues) {
        const customInserts = Object.entries(validated.customValues)
          .filter(([colId, val]) => customColIds.has(colId) && val !== null && val !== undefined)
          .map(([columnId, value]) => ({ entryId: newEntry.id, columnId, value: value as string }));
        if (customInserts.length > 0) {
          await db.insert(credentialCustomValues).values(customInserts);
        }
      }

      results.push({ success: true, rowIndex: i + 1, companyName: validated.companyName, credentialId: newEntry.id });
      successCount++;
    } catch (error) {
      console.error(`Error importing row ${i + 1}:`, error);
      results.push({ success: false, rowIndex: i + 1, companyName: validated.companyName, error: "Database error" });
      failCount++;
    }
  }

  return NextResponse.json({ ok: true, results, summary: { total: credentials.length, success: successCount, failed: failCount } });
}

