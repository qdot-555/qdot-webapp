import { NextRequest, NextResponse } from "next/server";
import { getServerUser, getUserContext } from "@/lib/auth";
import { isUuid, requireOrgChat } from "@/lib/chat/guard";
import { countUnreadForUser, listPortalCustomerOrgs } from "@/lib/chat/server";

/** GET /api/chat/unread — FAB badge count (active inbox only) */
export async function GET(req: NextRequest) {
  const disabled = requireOrgChat();
  if (disabled) return disabled;

  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const portalMode = req.nextUrl.searchParams.get("portal") === "1";
  const orgIdRaw = req.nextUrl.searchParams.get("orgId");
  if (orgIdRaw !== null && !isUuid(orgIdRaw)) {
    return NextResponse.json({ ok: false, error: "Invalid orgId" }, { status: 400 });
  }
  const orgId = orgIdRaw ?? undefined;
  const portalOrgs = portalMode ? await listPortalCustomerOrgs(user.id) : [];
  const ctx = !portalMode && !orgId ? await getUserContext() : null;
  const scopeOrg = portalMode
    ? undefined
    : orgId ?? ctx?.activeWorkspace?.orgId ?? undefined;
  const count = await countUnreadForUser(user.id, {
    orgId: scopeOrg,
    portalOrgIds: portalMode ? portalOrgs.map((o) => o.orgId) : undefined,
  });
  return NextResponse.json({ ok: true, count });
}
