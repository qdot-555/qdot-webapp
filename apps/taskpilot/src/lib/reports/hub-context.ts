import { cache } from "react";
import { getOrgContext, getUserContext } from "@/lib/auth";
import { canAccessOrgReports, type OrgMembershipRole } from "@/lib/auth/roles";

export type ReportsHubContext = {
  /** Role used to filter the report catalog. */
  role: OrgMembershipRole | null;
  /** Organization or org-workspace label for the page header. */
  orgName: string | null;
  /** Whether the active workspace is tied to an organization. */
  isOrgWorkspace: boolean;
  /** User may open org-scoped analytics (owner/admin on an org workspace). */
  canSeeOrgReports: boolean;
  /** Shown when org reports are hidden (personal workspace or insufficient role). */
  hint: string | null;
};

/**
 * Resolves what the Reports hub should show for the current user.
 *
 * Uses the active workspace role when it is an organization workspace, and falls
 * back to {@link getOrgContext} so catalog visibility stays in sync with the
 * rest of the app even if one lookup path differs.
 */
export const getReportsHubContext = cache(async function getReportsHubContext(): Promise<ReportsHubContext> {
  const [ctx, org] = await Promise.all([getUserContext(), getOrgContext()]);
  const ws = ctx?.activeWorkspace ?? null;
  const isOrgWorkspace = ws?.type === "organization" && !!ws.orgId;

  const role: OrgMembershipRole | null = org?.role ?? (isOrgWorkspace ? ws!.role : null);
  const orgName =
    org?.organizationName ?? (ws?.type === "organization" ? ws.name : null);
  const canSeeOrgReports = role ? canAccessOrgReports(role) : false;

  let hint: string | null = null;
  if (!canSeeOrgReports) {
    if (!isOrgWorkspace) {
      hint =
        "Switch to your organization workspace (top-left) to access organization-wide reports.";
    } else if (role) {
      hint = "Organization reports are available to organization owners and admins.";
    }
  }

  return { role, orgName, isOrgWorkspace, canSeeOrgReports, hint };
});
