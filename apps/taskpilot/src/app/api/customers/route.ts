import { NextRequest, NextResponse } from "next/server";
import { getServerUser, getUserContext } from "@/lib/auth";
import { canManageCustomers } from "@/lib/auth/roles";
import { db } from "@/data/store";
import { customers } from "@/db/schema";
import { eq, and, or, isNull, isNotNull, ilike, sql } from "drizzle-orm";
import { createCustomerSchema } from "@/lib/validations";
import { customerSearchFields } from "@/lib/search/search-fields";
import { logAuditEvent } from "@/lib/audit/log";

/**
 * GET /api/customers
 * List all customers for the current workspace
 * 
 * Query parameters:
 * - search: Search by customer name, email, or company name
 * - isActive: Filter by active status (true/false)
 * - status: "removed" to list removed customers (owner/admin only)
 * - page: Page number (optional, 1-indexed)
 * - pageSize: Items per page (optional, max 100)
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
    const pageParam = searchParams.get("page");
    const pageSizeParam = searchParams.get("pageSize") || searchParams.get("limit");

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

    // Filter by search in SQL (indexed / ILIKE)
    if (search && search.trim()) {
      const s = `%${search.trim()}%`;
      conditions.push(
        or(
          ilike(customers.customerName, s),
          ilike(customers.email, s),
          ilike(customers.companyName, s)
        )!
      );
    }

    const whereClause = and(...conditions);

    // If pagination requested or defaulting
    if (pageParam || pageSizeParam) {
      const page = Math.max(1, parseInt(pageParam || "1", 10));
      const pageSize = Math.min(100, Math.max(1, parseInt(pageSizeParam || "50", 10)));
      const offset = (page - 1) * pageSize;

      const [customersList, countResult] = await Promise.all([
        db
          .select()
          .from(customers)
          .where(whereClause)
          .orderBy(customers.customerName)
          .limit(pageSize)
          .offset(offset),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(customers)
          .where(whereClause),
      ]);

      const total = countResult[0]?.count ?? 0;

      return NextResponse.json({
        ok: true,
        customers: customersList,
        total,
        page,
        pageSize,
      });
    }

    // Unpaginated fallback (for full list exports / small lists)
    const result = await db
      .select()
      .from(customers)
      .where(whereClause)
      .orderBy(customers.customerName);

    return NextResponse.json({
      ok: true,
      customers: result,
      total: result.length,
      page: 1,
      pageSize: result.length,
    });
  } catch (e) {
    console.error("Error fetching customers:", e);
    return handleApiError(e, "An unexpected error occurred");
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

    if (inserted[0]) {
      logAuditEvent({
        orgId: ctx.activeWorkspace.orgId,
        workspaceId: ctx.activeWorkspace.id,
        actorUserId: user.id,
        action: "customer.created",
        entityType: "customer",
        entityId: inserted[0].id,
        meta: { customerName: inserted[0].customerName, companyName: inserted[0].companyName },
      }).catch(() => {});
    }

    return NextResponse.json({ ok: true, customer: inserted[0] }, { status: 201 });
  } catch (e) {
    console.error("Error creating customer:", e);
    return handleApiError(e, "An unexpected error occurred");
  }
}

import { handleApiError } from "@/lib/api-error";
