import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/data/store";
import { catalogueItems } from "@/db/schema";
import { getServerUser, getUserContext } from "@/lib/auth";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const ctx = await getUserContext();
    const orgId = ctx?.activeWorkspace?.orgId;
    const { id } = await context.params;

    const [item] = await db
      .select()
      .from(catalogueItems)
      .where(and(eq(catalogueItems.id, id), orgId ? eq(catalogueItems.orgId, orgId) : undefined))
      .limit(1);

    if (!item) return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    return NextResponse.json({ ok: true, item });
  } catch (error) {
    console.error("Error fetching catalogue item:", error);
    return NextResponse.json({ ok: false, error: "Failed to fetch item" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const ctx = await getUserContext();
    const orgId = ctx?.activeWorkspace?.orgId;
    const { id } = await context.params;
    const body = await req.json();

    // Support restore action
    if (body.action === "restore") {
      const [restored] = await db
        .update(catalogueItems)
        .set({ deletedAt: null, updatedAt: new Date() })
        .where(and(eq(catalogueItems.id, id), orgId ? eq(catalogueItems.orgId, orgId) : undefined))
        .returning();
      return NextResponse.json({ ok: true, item: restored });
    }

    const updateData: Record<string, unknown> = { updatedAt: new Date() };
    if (body.item !== undefined || body.name !== undefined) updateData.name = body.item || body.name;
    if (body.type !== undefined) updateData.type = body.type;
    if (body.sku !== undefined) updateData.sku = body.sku || null;
    if (body.hsn !== undefined) updateData.hsn = body.hsn || null;
    if (body.primaryUnit !== undefined) updateData.primaryUnit = body.primaryUnit;
    if (body.sellingPrice !== undefined) updateData.sellingPrice = body.sellingPrice || null;
    if (body.sellingPriceTaxMode !== undefined) updateData.sellingPriceTaxMode = body.sellingPriceTaxMode;
    if (body.taxRate !== undefined) updateData.taxRate = body.taxRate;
    if (body.purchasePrice !== undefined) updateData.purchasePrice = body.purchasePrice || null;
    if (body.purchasePriceTaxMode !== undefined) updateData.purchasePriceTaxMode = body.purchasePriceTaxMode;
    if (body.barcode !== undefined) updateData.barcode = body.barcode || null;
    if (body.category !== undefined) updateData.category = body.category || null;
    if (body.description !== undefined) updateData.description = body.description || null;
    if (body.media !== undefined) updateData.media = body.media;
    if (body.taxableValue !== undefined) updateData.taxableValue = body.taxableValue || null;
    if (body.tax !== undefined) updateData.tax = body.tax || null;
    if (body.invoiceValue !== undefined) updateData.invoiceValue = body.invoiceValue || null;
    if (body.total !== undefined) updateData.total = body.total || null;
    if (body.discount !== undefined) updateData.discount = body.discount || null;
    if (body.discountMode !== undefined) updateData.discountMode = body.discountMode;
    if (body.lowStockAlert !== undefined) updateData.lowStockAlert = body.lowStockAlert || null;
    if (body.showInOnlineStore !== undefined) updateData.showInOnlineStore = body.showInOnlineStore;
    if (body.notForSale !== undefined) updateData.notForSale = body.notForSale;

    const [updated] = await db
      .update(catalogueItems)
      .set(updateData)
      .where(and(eq(catalogueItems.id, id), orgId ? eq(catalogueItems.orgId, orgId) : undefined))
      .returning();

    return NextResponse.json({ ok: true, item: updated });
  } catch (error) {
    console.error("Error updating catalogue item:", error);
    return NextResponse.json({ ok: false, error: "Failed to update item" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const ctx = await getUserContext();
    const orgId = ctx?.activeWorkspace?.orgId;
    const { id } = await context.params;

    // Soft delete: set deletedAt
    const [deleted] = await db
      .update(catalogueItems)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(catalogueItems.id, id), orgId ? eq(catalogueItems.orgId, orgId) : undefined))
      .returning();

    return NextResponse.json({ ok: true, item: deleted });
  } catch (error) {
    console.error("Error deleting catalogue item:", error);
    return NextResponse.json({ ok: false, error: "Failed to delete item" }, { status: 500 });
  }
}
