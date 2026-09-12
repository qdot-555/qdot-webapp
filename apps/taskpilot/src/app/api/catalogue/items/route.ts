import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, ilike, isNotNull, isNull, or, sql } from "drizzle-orm";
import { db } from "@/data/store";
import { catalogueItems } from "@/db/schema";
import { getServerUser, getUserContext } from "@/lib/auth";
import { buildIlikePattern } from "@/lib/search/normalize";

export async function GET(req: NextRequest) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const ctx = await getUserContext();
    const orgId = ctx?.activeWorkspace?.orgId;
    if (!orgId) {
      return NextResponse.json({ ok: true, items: [], total: 0 });
    }

    const { searchParams } = new URL(req.url);
    const search = (searchParams.get("q") ?? "").trim();
    const showDeleted = searchParams.get("deleted") === "true";
    const category = searchParams.get("category");
    const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10));
    const pageSize = Math.min(100, Math.max(1, parseInt(searchParams.get("pageSize") ?? "50", 10)));
    const offset = (page - 1) * pageSize;

    const conditions = [eq(catalogueItems.orgId, orgId)];
    if (showDeleted) {
      conditions.push(isNotNull(catalogueItems.deletedAt));
    } else {
      conditions.push(isNull(catalogueItems.deletedAt));
    }

    if (category) {
      conditions.push(eq(catalogueItems.category, category));
    }

    if (search.length > 0) {
      const like = buildIlikePattern(search);
      conditions.push(
        or(
          ilike(catalogueItems.name, like),
          ilike(catalogueItems.hsn, like),
          ilike(catalogueItems.sku, like),
          ilike(catalogueItems.barcode, like)
        )!
      );
    }

    const whereClause = and(...conditions);

    const [itemsList, countResult] = await Promise.all([
      db
        .select()
        .from(catalogueItems)
        .where(whereClause)
        .orderBy(desc(catalogueItems.createdAt))
        .limit(pageSize)
        .offset(offset),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(catalogueItems)
        .where(whereClause),
    ]);

    return NextResponse.json({
      ok: true,
      items: itemsList,
      total: countResult[0]?.count ?? 0,
      page,
      pageSize,
    });
  } catch (error) {
    console.error("Error fetching catalogue items:", error);
    return NextResponse.json({ ok: false, error: "Failed to fetch items" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const ctx = await getUserContext();
    const orgId = ctx?.activeWorkspace?.orgId;
    if (!orgId) {
      return NextResponse.json({ ok: false, error: "Organization required" }, { status: 400 });
    }

    const body = await req.json();
    const [newItem] = await db
      .insert(catalogueItems)
      .values({
        orgId,
        workspaceId: ctx.activeWorkspace.id,
        name: body.item || body.name,
        type: body.type || "product",
        sku: body.sku || null,
        hsn: body.hsn || null,
        primaryUnit: body.primaryUnit || "PCS",
        sellingPrice: body.sellingPrice || null,
        sellingPriceTaxMode: body.sellingPriceTaxMode || "without",
        taxRate: body.taxRate || "18%",
        purchasePrice: body.purchasePrice || null,
        purchasePriceTaxMode: body.purchasePriceTaxMode || "without",
        barcode: body.barcode || null,
        category: body.category || null,
        description: body.description || null,
        media: body.media || [],
        serviceDuration: body.serviceDuration || null,
        serviceLocation: body.serviceLocation || null,
        serviceIncludes: body.serviceIncludes || null,
        serviceArea: body.serviceArea || null,
        serviceAvailability: body.serviceAvailability || null,
        serviceCancellation: body.serviceCancellation || null,
        taxableValue: body.taxableValue || null,
        tax: body.tax || null,
        invoiceValue: body.invoiceValue || null,
        total: body.total || null,
        discount: body.discount || null,
        discountMode: body.discountMode || "percentage",
        lowStockAlert: body.lowStockAlert || null,
        showInOnlineStore: body.showInOnlineStore ?? true,
        notForSale: body.notForSale ?? false,
        createdByUserId: user.id,
      })
      .returning();

    return NextResponse.json({ ok: true, item: newItem }, { status: 201 });
  } catch (error) {
    console.error("Error creating catalogue item:", error);
    return NextResponse.json({ ok: false, error: "Failed to create item" }, { status: 500 });
  }
}
