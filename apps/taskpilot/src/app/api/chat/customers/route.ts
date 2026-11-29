import { NextRequest, NextResponse } from "next/server";
import { and, eq, isNull, asc } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { db } from "@/data/store";
import { customers, profiles } from "@/db/schema";
import { isUuid, requireOrgChat } from "@/lib/chat/guard";
import { canCreateThreads, getOrgMembership } from "@/lib/chat/server";

/**
 * GET /api/chat/customers?orgId= — org customers for starting support threads.
 * Returns all active customers; `userId` is null until portal access is granted.
 */
export async function GET(req: NextRequest) {
  const disabled = requireOrgChat();
  if (disabled) return disabled;

  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const orgId = req.nextUrl.searchParams.get("orgId");
  if (!isUuid(orgId)) {
    return NextResponse.json({ ok: false, error: "Valid orgId required" }, { status: 400 });
  }

  const membership = await getOrgMembership(user.id, orgId);
  if (!membership || !canCreateThreads(membership.role)) {
    return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }

  const rows = await db
    .select({
      id: customers.id,
      customerName: customers.customerName,
      email: customers.email,
      userId: customers.userId,
      avatarUrl: profiles.avatarUrl,
    })
    .from(customers)
    .leftJoin(profiles, eq(profiles.userId, customers.userId))
    .where(and(eq(customers.orgId, orgId), isNull(customers.removedAt)))
    .orderBy(asc(customers.customerName))
    .limit(500);

  return NextResponse.json({ ok: true, customers: rows });
}
