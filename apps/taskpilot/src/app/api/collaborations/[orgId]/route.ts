import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { getUserContext } from "@/lib/auth";
import { loadPartnerCollaboration } from "@/lib/tasks/collaboration-partners";

type RouteContext = { params: Promise<{ orgId: string }> };

/**
 * GET /api/collaborations/:orgId
 * The tasks shared between the caller's active organization and one immediate collaboration
 * neighbour over live delegation edges. Not found for anything that is not such a neighbour.
 */
export async function GET(_req: NextRequest, context: RouteContext) {
  const ctx = await getUserContext();
  if (!ctx) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const { orgId } = await context.params;
  const view = await loadPartnerCollaboration(db, {
    userId: ctx.id,
    callerOrgId: ctx.activeWorkspace?.orgId,
    partnerOrgId: orgId,
  });
  if (!view) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true, ...view });
}
