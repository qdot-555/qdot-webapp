import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import {
  credentialEntries,
  credentialCustomValues,
  credentialCustomColumns,
  credentialTypeValues,
  credentialTypeColumns,
} from "@/db/schema";
import { eq } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { encryptPassword, decryptPassword } from "@/lib/credential-crypto";
import { logAuditEvent } from "@/lib/audit/log";
import { findOrgCustomer, getOrgCredentialAccess } from "@/lib/credentials/access";
import { z } from "zod";

type RouteContext = { params: Promise<{ credentialId: string }> };

// Phone number validation regex - allows digits, spaces, hyphens, parentheses, and optional leading +
const phoneNumberRegex = /^[+]?[\d\s\-()]+$/;

// Validation schema for updating credentials
const UpdateCredentialSchema = z.object({
  customerId: z.string().uuid().optional(),
  companyName: z.string().min(1).max(255).optional(),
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
 * GET /api/credentials/[credentialId]?revealPassword=true
 * Get a single credential with optional password reveal.
 * Owners/admins can view and reveal passwords; members can view masked credentials only.
 */
export async function GET(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const { credentialId } = await context.params;
  const revealPassword = req.nextUrl.searchParams.get("revealPassword") === "true";

  try {
    const [entry] = await db
      .select()
      .from(credentialEntries)
      .where(eq(credentialEntries.id, credentialId))
      .limit(1);
    if (!entry) return NextResponse.json({ ok: false, error: "Credential not found" }, { status: 404 });

    const { canView, canManage } = await getOrgCredentialAccess(user.id, entry.orgId);
    if (!canView) {
      return NextResponse.json({ ok: false, error: "Access denied" }, { status: 403 });
    }
    if (revealPassword && !canManage) {
      return NextResponse.json(
        { ok: false, error: "Access denied. Only owners and admins can reveal passwords." },
        { status: 403 }
      );
    }

    // Get custom values (legacy + type-specific) and linked customer in parallel
    const [customVals, typeVals, linkedCustomer] = await Promise.all([
      db.select().from(credentialCustomValues).where(eq(credentialCustomValues.entryId, credentialId)),
      db.select().from(credentialTypeValues).where(eq(credentialTypeValues.entryId, credentialId)),
      entry.customerId ? findOrgCustomer(entry.orgId, entry.customerId) : Promise.resolve(null),
    ]);
    const customValuesMap: Record<string, string | null> = {};
    customVals.forEach((v) => {
      customValuesMap[v.columnId] = v.value;
    });
    typeVals.forEach((v) => {
      customValuesMap[v.columnId] = v.value;
    });

    // Decrypt password if requested
    let decryptedPassword: string | null = null;
    if (revealPassword && entry.passwordEncrypted) {
      decryptedPassword = decryptPassword(entry.passwordEncrypted);
      logAuditEvent({
        orgId: entry.orgId,
        actorUserId: user.id,
        action: "credential.revealed",
        entityType: "credential",
        entityId: credentialId,
        meta: { customerId: entry.customerId, companyName: entry.companyName },
      }).catch(() => {});
    }

    const customerSummary = linkedCustomer
      ? {
          id: linkedCustomer.id,
          customerName: linkedCustomer.customerName,
          companyName: linkedCustomer.companyName,
          gstin: linkedCustomer.gstin,
          email: linkedCustomer.email,
          phoneNumber: linkedCustomer.phoneNumber,
        }
      : null;

    return NextResponse.json({
      ok: true,
      credential: {
        ...entry,
        customer: customerSummary,
        password: revealPassword ? decryptedPassword : entry.passwordEncrypted ? "••••••••" : null,
        hasPassword: !!entry.passwordEncrypted,
        customValues: customValuesMap,
      },
    });
  } catch (error) {
    console.error("Error fetching credential:", error);
    return NextResponse.json({ ok: false, error: "Failed to fetch credential" }, { status: 500 });
  }
}

/**
 * PATCH /api/credentials/[credentialId]
 * Update a credential entry (owner/admin only)
 */
export async function PATCH(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const { credentialId } = await context.params;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = UpdateCredentialSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Validation failed" },
      { status: 400 }
    );
  }

  try {
    const [entry] = await db
      .select()
      .from(credentialEntries)
      .where(eq(credentialEntries.id, credentialId))
      .limit(1);
    if (!entry) return NextResponse.json({ ok: false, error: "Credential not found" }, { status: 404 });

    const { canManage } = await getOrgCredentialAccess(user.id, entry.orgId);
    if (!canManage) return NextResponse.json({ ok: false, error: "Access denied" }, { status: 403 });

    const validated = parse.data;
    const updateData: Record<string, unknown> = { updatedAt: new Date() };

    if (validated.customerId !== undefined) {
      const linkedCustomer = await findOrgCustomer(entry.orgId, validated.customerId);
      if (!linkedCustomer) {
        return NextResponse.json(
          { ok: false, error: "Selected customer does not belong to this organization." },
          { status: 400 }
        );
      }
      updateData.customerId = validated.customerId;
    }

    if (validated.companyName !== undefined) updateData.companyName = validated.companyName;
    if (validated.userIdValue !== undefined) updateData.userIdValue = validated.userIdValue;
    if (validated.applicationRefNo !== undefined) updateData.applicationRefNo = validated.applicationRefNo;
    if (validated.fssLicenseNo !== undefined) updateData.fssLicenseNo = validated.fssLicenseNo;
    if (validated.phoneNumber !== undefined) updateData.phoneNumber = validated.phoneNumber;
    if (validated.mailId !== undefined) updateData.mailId = validated.mailId;
    if (validated.notes !== undefined) updateData.notes = validated.notes;

    // Handle password update
    if (validated.password !== undefined) {
      if (validated.password) {
        updateData.passwordEncrypted = encryptPassword(validated.password);
      } else {
        updateData.passwordEncrypted = null;
      }
    }

    const [updated] = await db
      .update(credentialEntries)
      .set(updateData)
      .where(eq(credentialEntries.id, credentialId))
      .returning();

    // Handle custom values (legacy + type-specific) — batched (no 3N+1 loop)
    if (validated.customValues && Object.keys(validated.customValues).length > 0) {
      const [typeCols, legacyCols, existingLegacy, existingType] = await Promise.all([
        entry.credentialTypeId
          ? db
              .select({ id: credentialTypeColumns.id })
              .from(credentialTypeColumns)
              .where(eq(credentialTypeColumns.typeId, entry.credentialTypeId))
          : Promise.resolve([] as { id: string }[]),
        db
          .select({ id: credentialCustomColumns.id })
          .from(credentialCustomColumns)
          .where(eq(credentialCustomColumns.orgId, entry.orgId)),
        db
          .select({ id: credentialCustomValues.id, columnId: credentialCustomValues.columnId })
          .from(credentialCustomValues)
          .where(eq(credentialCustomValues.entryId, credentialId)),
        db
          .select({ id: credentialTypeValues.id, columnId: credentialTypeValues.columnId })
          .from(credentialTypeValues)
          .where(eq(credentialTypeValues.entryId, credentialId)),
      ]);

      const typeColumnIds = new Set(typeCols.map((c) => c.id));
      const legacyColumnIds = new Set(legacyCols.map((c) => c.id));
      const legacyByCol = new Map(existingLegacy.map((v) => [v.columnId, v.id]));
      const typeByCol = new Map(existingType.map((v) => [v.columnId, v.id]));

      const now = new Date();
      const updateOps: Promise<unknown>[] = [];
      const newTypeValues: Array<{ entryId: string; columnId: string; value: string }> = [];
      const newLegacyValues: Array<{ entryId: string; columnId: string; value: string }> = [];

      for (const [columnId, value] of Object.entries(validated.customValues)) {
        const legacyId = legacyByCol.get(columnId);
        const typeId = typeByCol.get(columnId);

        if (legacyId) {
          updateOps.push(
            db
              .update(credentialCustomValues)
              .set({ value, updatedAt: now })
              .where(eq(credentialCustomValues.id, legacyId))
          );
        } else if (typeId) {
          updateOps.push(
            db
              .update(credentialTypeValues)
              .set({ value, updatedAt: now })
              .where(eq(credentialTypeValues.id, typeId))
          );
        } else if (value !== null) {
          if (typeColumnIds.has(columnId)) {
            newTypeValues.push({ entryId: credentialId, columnId, value });
          } else if (legacyColumnIds.has(columnId)) {
            newLegacyValues.push({ entryId: credentialId, columnId, value });
          } else {
            console.warn(
              `[PATCH credential] Ignoring unknown columnId ${columnId} for entry ${credentialId}`
            );
          }
        }
      }

      if (newTypeValues.length > 0) {
        updateOps.push(db.insert(credentialTypeValues).values(newTypeValues));
      }
      if (newLegacyValues.length > 0) {
        updateOps.push(db.insert(credentialCustomValues).values(newLegacyValues));
      }
      if (updateOps.length > 0) {
        await Promise.all(updateOps);
      }
    }

    logAuditEvent({
      orgId: entry.orgId,
      actorUserId: user.id,
      action: "credential.updated",
      entityType: "credential",
      entityId: credentialId,
      meta: { customerId: updated.customerId, companyName: updated.companyName },
    }).catch(() => {});

    return NextResponse.json({
      ok: true,
      credential: { ...updated, hasPassword: !!updated.passwordEncrypted },
    });
  } catch (error) {
    console.error("Error updating credential:", error);
    return NextResponse.json({ ok: false, error: "Failed to update credential" }, { status: 500 });
  }
}

/**
 * DELETE /api/credentials/[credentialId]
 * Delete a credential entry (owner/admin only)
 */
export async function DELETE(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const { credentialId } = await context.params;

  try {
    const [entry] = await db
      .select()
      .from(credentialEntries)
      .where(eq(credentialEntries.id, credentialId))
      .limit(1);
    if (!entry) return NextResponse.json({ ok: false, error: "Credential not found" }, { status: 404 });

    const { canManage } = await getOrgCredentialAccess(user.id, entry.orgId);
    if (!canManage) return NextResponse.json({ ok: false, error: "Access denied" }, { status: 403 });

    // Delete entry (custom values are cascade deleted via FK)
    await db.delete(credentialEntries).where(eq(credentialEntries.id, credentialId));

    logAuditEvent({
      orgId: entry.orgId,
      actorUserId: user.id,
      action: "credential.deleted",
      entityType: "credential",
      entityId: credentialId,
      meta: { customerId: entry.customerId, companyName: entry.companyName },
    }).catch(() => {});

    return NextResponse.json({ ok: true, message: "Credential deleted successfully" });
  } catch (error) {
    console.error("Error deleting credential:", error);
    return NextResponse.json({ ok: false, error: "Failed to delete credential" }, { status: 500 });
  }
}
