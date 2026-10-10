import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db } from "@/data/store";
import { catalogueEntries } from "@/db/schema";
import { isBuyable } from "@/app/marketplace/shop/cart-math";
import { forShopper, requireCatalogueContext } from "@/lib/catalogue/server";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";

/**
 * GET /api/catalogue/entries
 *
 * The whole catalogue, deleted items included, in the order the screens show
 * it. Someone who cannot open the catalogue (a shopper) gets only what the
 * shop sells, without purchase prices.
 *
 * `versions` is each item's server `updatedAt`, which the client sends back as
 * `baseUpdatedAt` so a save made from an old copy is caught (see the batch
 * route).
 */
export async function GET() {
  const { ctx, response } = await requireCatalogueContext();
  if (!ctx) return response;

  try {
    const rows = await db
      .select({ id: catalogueEntries.id, data: catalogueEntries.data, updatedAt: catalogueEntries.updatedAt })
      .from(catalogueEntries)
      .where(eq(catalogueEntries.workspaceId, ctx.workspaceId))
      .orderBy(asc(catalogueEntries.position), asc(catalogueEntries.createdAt));

    let items = rows.map((r) => r.data as GoodsServiceRecord);
    // Only for those who can save: a shopper is not told what hidden items exist.
    const versions = ctx.view ? Object.fromEntries(rows.map((r) => [r.id, r.updatedAt.toISOString()])) : {};
    if (!ctx.view) {
      items = items.filter((r) => !r.deletedAt && isBuyable(r)).map(forShopper);
    }

    return NextResponse.json({
      ok: true,
      workspaceId: ctx.workspaceId,
      workspaceName: ctx.workspaceName,
      items,
      versions,
      permissions: { view: ctx.view, edit: ctx.edit, purge: ctx.purge },
    });
  } catch (e) {
    console.error("Catalogue: load failed:", e);
    return NextResponse.json({ ok: false, error: "Could not load items." }, { status: 500 });
  }
}
