import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/data/store";
import { companyProfiles, organizations } from "@/db/schema";
import { GSTIN_PATTERN } from "@/lib/billing/gst-states";
import { GSTIN_CHECKSUM_MESSAGE, gstinChecksumOk } from "@/lib/gstin";
import { billingError, billingFailure, loadCompany, requireBillingContext } from "@/lib/billing/server";

const answerSchema = z.discriminatedUnion("registered", [
  z.object({
    registered: z.literal(true),
    gstin: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .refine((v) => GSTIN_PATTERN.test(v), "Enter a valid 15-character GSTIN, like 29ABCDE1234F1ZW.")
      .refine((v) => !GSTIN_PATTERN.test(v) || gstinChecksumOk(v), GSTIN_CHECKSUM_MESSAGE),
  }),
  z.object({ registered: z.literal(false) }),
]);

/**
 * POST /api/billing/gst-answer — record, once, whether the business has a
 * GSTIN. Yes saves the GSTIN on the company profile; No turns GST off there,
 * so invoices are bills of supply. Owners and admins.
 */
export async function POST(req: NextRequest) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;
  if (!ctx.canManage) {
    return billingError("Only owners and admins can answer this. Ask one of them to set it up.", 403);
  }
  const parsed = answerSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return billingError(parsed.error.issues[0]?.message ?? "Invalid answer", 400);
  const answer = parsed.data;

  try {
    const company = await loadCompany(ctx.orgId);
    if (company.gstStatus === "registered") {
      return billingError("A GSTIN is already on your company profile.", 409);
    }
    const enableGst = answer.registered ? "true" : "false";
    const features = sql`COALESCE(CASE WHEN jsonb_typeof(${companyProfiles.companyFeatures}) = 'object' THEN ${companyProfiles.companyFeatures} END, '{}'::jsonb) || ${JSON.stringify({ enableGst })}::jsonb`;
    if (company.profile) {
      await db
        .update(companyProfiles)
        .set({
          companyFeatures: features,
          ...(answer.registered ? { gstNumber: answer.gstin } : {}),
          updatedAt: new Date(),
        })
        .where(eq(companyProfiles.id, company.profile.id));
    } else {
      const [org] = await db
        .select({ name: organizations.name })
        .from(organizations)
        .where(eq(organizations.id, ctx.orgId))
        .limit(1);
      await db.insert(companyProfiles).values({
        orgId: ctx.orgId,
        workspaceId: ctx.workspaceId,
        companyName: org?.name || "My company",
        gstNumber: answer.registered ? answer.gstin : null,
        companyFeatures: { enableGst },
      });
    }
    return NextResponse.json({ ok: true, gstStatus: answer.registered ? "registered" : "unregistered" });
  } catch (e) {
    return billingFailure(e, "save the GST answer");
  }
}
