import { NextRequest, NextResponse } from "next/server";
import { getServerUser, getUserContext } from "@/lib/auth";
import { canManageCustomers } from "@/lib/auth/roles";
import { db } from "@/data/store";
import { customers } from "@/db/schema";
import { eq, and, isNull, isNotNull } from "drizzle-orm";
import { createCustomerSchema } from "@/lib/validations";
import { customerSearchFields } from "@/lib/search/search-fields";

/**
 * GET /api/customers
 * List all customers for the current workspace
 * 
 * Query parameters:
 * - search: Search by customer name, email, or company name
 * - isActive: Filter by active status (true/false)
 * - status: "removed" to list removed customers (owner/admin only)
 */
export async function GET(req: NextRequest) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await getUserContext();
  if (!ctx?.activeWorkspace) {
    return NextResponse.json(
      { ok: false, error: "No active workspace. Please select a workspace." },
      { status: 400 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search");
    const isActiveParam = searchParams.get("isActive");
    const status = searchParams.get("status");

    // Build conditions array
    const conditions = [eq(customers.workspaceId, ctx.activeWorkspace.id)];

    if (status === "removed") {
      if (!canManageCustomers(ctx.activeWorkspace.role)) {
        return NextResponse.json(
          { ok: false, error: "Only owners and admins can view removed customers." },
          { status: 403 }
        );
      }
      conditions.push(isNotNull(customers.removedAt));
    } else {
      conditions.push(isNull(customers.removedAt));
    }

    // Add active filter if specified
    if (isActiveParam !== null) {
      conditions.push(eq(customers.isActive, isActiveParam === "true"));
    }

    // Base query with workspace filter
    let query = db
      .select()
      .from(customers)
      .where(and(...conditions))
      .orderBy(customers.customerName);

    const result = await query;

    // Filter by search if provided (client-side for simplicity)
    let filteredResult = result;
    if (search) {
      const searchLower = search.toLowerCase();
      filteredResult = result.filter(
        (c) =>
          c.customerName.toLowerCase().includes(searchLower) ||
          c.email.toLowerCase().includes(searchLower) ||
          (c.companyName && c.companyName.toLowerCase().includes(searchLower))
      );
    }

    return NextResponse.json({ ok: true, customers: filteredResult });
  } catch (e) {
    console.error("Error fetching customers:", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}

/**
 * POST /api/customers
 * Create a new customer in the current workspace
 */
export async function POST(req: NextRequest) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await getUserContext();
  if (!ctx?.activeWorkspace) {
    return NextResponse.json(
      { ok: false, error: "No active workspace. Please select a workspace." },
      { status: 400 }
    );
  }

  // Only allow in organization workspaces
  if (ctx.activeWorkspace.type !== "organization" || !ctx.activeWorkspace.orgId) {
    return NextResponse.json(
      { ok: false, error: "Customer management requires an organization workspace." },
      { status: 400 }
    );
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = createCustomerSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Validation failed" },
      { status: 400 }
    );
  }

  const data = parse.data;

  try {
    const now = new Date();
    const gstinValue = data.gstin ? data.gstin.toUpperCase() : null;
    const inserted = await db
      .insert(customers)
      .values({
        orgId: ctx.activeWorkspace.orgId,
        workspaceId: ctx.activeWorkspace.id,
        customerName: data.customerName,
        phoneNumber: data.phoneNumber,
        email: data.email,
        companyName: data.companyName || null,
        companyAddress: data.companyAddress || null,
        companyPhone: data.companyPhone || null,
        gstin: gstinValue,
        ...customerSearchFields({
          phoneNumber: data.phoneNumber,
          companyPhone: data.companyPhone || null,
          gstin: gstinValue,
        }),
        openingBalance: data.openingBalance || null,
        balanceType: data.balanceType || null,
        isActive: true,
        createdByUserId: user.id,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return NextResponse.json({ ok: true, customer: inserted[0] }, { status: 201 });
  } catch (e) {
    console.error("Error creating customer:", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}

