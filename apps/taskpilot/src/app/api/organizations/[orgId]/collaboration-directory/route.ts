import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/data/store";
import { memberships } from "@/db/schema";
import { getServerUser } from "@/lib/auth";
import { canManageOrgCollaborators, type OrgMembershipRole } from "@/lib/auth/roles";
import { rateLimit, rateLimitHeaders, type RateLimitOptions } from "@/lib/auth/rate-limit";
import { DIRECTORY_MIN_QUERY, searchCollaborationDirectory } from "@/lib/collaborators/directory";

type RouteContext = { params: Promise<{ orgId: string }> };

const SEARCH_RATE: RateLimitOptions = { limit: 60, windowMs: 60_000 };

/**
 * GET /api/organizations/[orgId]/collaboration-directory?q=
 * Organizations an owner/admin of [orgId] can invite for collaboration, found by name or code
 * (at least 3 characters, at most 10 results). Name and code only; organizations that opted out,
 * the caller's own and those already connected or requested are left out.
 */
export async function GET(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const { orgId } = await context.params;

  const [member] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.orgId, orgId), eq(memberships.userId, user.id), eq(memberships.status, "active")))
    .limit(1);
  if (!member || !canManageOrgCollaborators(member.role as OrgMembershipRole)) {
    return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }

  const limited = await rateLimit(`collaboration-directory:${user.id}`, SEARCH_RATE);
  if (!limited.ok) {
    return NextResponse.json(
      { ok: false, error: "Too many searches. Please wait a moment." },
      { status: 429, headers: rateLimitHeaders(limited, SEARCH_RATE.limit) }
    );
  }

  const q = (req.nextUrl.searchParams.get("q") ?? "").slice(0, 100);
  if (q.trim().length < DIRECTORY_MIN_QUERY) return NextResponse.json({ ok: true, organizations: [] });
  const organizations = await searchCollaborationDirectory(db, { callerOrgId: orgId, query: q });
  return NextResponse.json({ ok: true, organizations });
}
