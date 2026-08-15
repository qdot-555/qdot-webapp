import { NextResponse } from "next/server";
import { isUuid } from "@/lib/files/http";
import { validateWorkspaceInOrg } from "@/lib/reports/utils";

/**
 * Optional workspaceId query param: omit / invalid UUID → null filter;
 * UUID not in org → 400 response.
 */
export async function resolveExplorerWorkspaceFilter(
  orgId: string,
  workspaceId: string | null
): Promise<{ workspaceId: string | null } | { error: NextResponse }> {
  if (!workspaceId) return { workspaceId: null };
  if (!isUuid(workspaceId)) {
    return {
      error: NextResponse.json({ ok: false, error: "Invalid workspaceId" }, { status: 400 }),
    };
  }
  const ok = await validateWorkspaceInOrg(workspaceId, orgId);
  if (!ok) {
    return {
      error: NextResponse.json({ ok: false, error: "Invalid workspaceId" }, { status: 400 }),
    };
  }
  return { workspaceId };
}
