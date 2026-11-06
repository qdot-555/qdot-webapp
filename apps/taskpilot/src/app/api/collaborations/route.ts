import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { getUserContext } from "@/lib/auth";
import { listCollaborationPartners } from "@/lib/tasks/collaboration-partners";

/**
 * GET /api/collaborations
 * The active organization's immediate collaboration neighbours on live delegation edges.
 * Working members only (a legacy collaborator membership gets no list).
 */
export async function GET(_req: NextRequest) {
  const ctx = await getUserContext();
  if (!ctx) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const partners = await listCollaborationPartners(db, { userId: ctx.id, callerOrgId: ctx.activeWorkspace?.orgId });
  if (!partners) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true, partners });
}
