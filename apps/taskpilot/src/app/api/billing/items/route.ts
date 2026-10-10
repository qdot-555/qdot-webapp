import { NextResponse } from "next/server";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/data/store";
import { catalogueEntries } from "@/db/schema";
import { billingFailure, requireBillingContext } from "@/lib/billing/server";

/**
 * GET /api/billing/items
 * The catalogue as an invoice sees it: just what goes on a line. Anyone who can
 * open billing can pick items, even without access to the catalogue screens,
 * so purchase prices and the rest of the record stay out of this.
 */
export async function GET() {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;

  try {
    const rows = await db
      .select({
        id: catalogueEntries.id,
        type: catalogueEntries.type,
        name: catalogueEntries.name,
        hsn: catalogueEntries.hsn,
        unit: catalogueEntries.unit,
        taxRate: catalogueEntries.taxRate,
        sellingPrice: catalogueEntries.sellingPrice,
        priceIncludesTax: catalogueEntries.priceIncludesTax,
      })
      .from(catalogueEntries)
      .where(and(eq(catalogueEntries.workspaceId, ctx.workspaceId), isNull(catalogueEntries.deletedAt)))
      .orderBy(asc(catalogueEntries.position), asc(catalogueEntries.name));

    return NextResponse.json({
      ok: true,
      // numeric(6,2) reads back as "18.00"; the rate picker knows it as "18".
      items: rows.map((r) => ({ ...r, taxRate: String(Number(r.taxRate)) })),
    });
  } catch (e) {
    return billingFailure(e, "load items");
  }
}
