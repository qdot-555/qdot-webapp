import { NextResponse } from "next/server";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/data/store";
import { catalogueCollections, type CatalogueCollectionKind } from "@/db/schema";
import { requireCatalogueContext } from "@/lib/catalogue/server";

/**
 * GET /api/catalogue/collections
 *
 * Categories, groups and price lists, each in the order the tabs show it, with
 * each row's `updatedAt` in `versions` for the client to send back as
 * `baseUpdatedAt`. Removed rows stay out. Only someone who can open the
 * catalogue sees them; the shop never reads these.
 */
export async function GET() {
  const { ctx, response } = await requireCatalogueContext();
  if (!ctx) return response;

  const collections: Record<CatalogueCollectionKind, unknown[]> = {
    category: [],
    group: [],
    price_list: [],
  };
  const versions: Record<string, string> = {};

  try {
    if (ctx.view) {
      const rows = await db
        .select({
          id: catalogueCollections.id,
          kind: catalogueCollections.kind,
          data: catalogueCollections.data,
          updatedAt: catalogueCollections.updatedAt,
        })
        .from(catalogueCollections)
        .where(and(eq(catalogueCollections.workspaceId, ctx.workspaceId), isNull(catalogueCollections.deletedAt)))
        .orderBy(asc(catalogueCollections.position), asc(catalogueCollections.createdAt));
      for (const row of rows) {
        collections[row.kind]?.push(row.data);
        versions[row.id] = row.updatedAt.toISOString();
      }
    }

    return NextResponse.json({
      ok: true,
      workspaceId: ctx.workspaceId,
      workspaceName: ctx.workspaceName,
      collections,
      versions,
      permissions: { view: ctx.view, edit: ctx.edit, purge: ctx.purge },
    });
  } catch (e) {
    console.error("Catalogue: collections load failed:", e);
    return NextResponse.json({ ok: false, error: "Could not load categories, groups and price lists." }, { status: 500 });
  }
}
