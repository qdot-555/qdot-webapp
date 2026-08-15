import { NextResponse } from "next/server";
import { getServerUser, validateOrgAdminAccess } from "@/lib/auth";
import { FILE_EXPLORER_ENABLED } from "@/lib/files/feature";

export async function requireFileExplorerAdmin(identifier: string) {
  if (!FILE_EXPLORER_ENABLED) {
    return {
      error: NextResponse.json({ ok: false, error: "Not found" }, { status: 404 }),
    } as const;
  }
  const user = await getServerUser();
  if (!user) {
    return {
      error: NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 }),
    } as const;
  }
  const org = await validateOrgAdminAccess(user.id, identifier);
  if (!org) {
    return {
      error: NextResponse.json(
        { ok: false, error: "ORG_ADMIN_REQUIRED", message: "Only owners and admins can browse files" },
        { status: 403 }
      ),
    } as const;
  }
  return { user, org } as const;
}
