import { redirect } from "next/navigation";
import { canAccessOrgReports, getOrgContext } from "@/lib/auth";
import ReportsEmptyState from "@/components/reports/ReportsEmptyState";
import ReportsPageHeading from "@/components/reports/ReportsPageHeading";
import { APP_ROUTES } from "@/lib/app-routes";

/**
 * Admin gate and padded chrome for organization-scoped reports.
 *
 * The outer `/reports` layout is open to any signed-in workspace user (so they
 * can reach Team workload). Org analytics live under this nested layout and
 * are restricted to org owners and admins.
 */
export default async function OrgReportsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const org = await getOrgContext();
  if (!org) {
    return (
      <div className="p-6">
        <ReportsEmptyState
          title="Organization reports require an organization"
          description="Switch to an organization workspace to access these reports."
        />
      </div>
    );
  }
  if (!canAccessOrgReports(org.role)) {
    redirect(APP_ROUTES.WORKLOAD);
  }
  return (
    <div className="space-y-4 p-6">
      <ReportsPageHeading />
      {children}
    </div>
  );
}
