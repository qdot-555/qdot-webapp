import { redirect } from "next/navigation";
import { getOrgContext, canAccessOrgReports } from "@/lib/auth";
import ReportsHeader from "@/components/reports/ReportsHeader";
import ReportsSidebar from "@/components/reports/ReportsSidebar";
import ReportsEmptyState from "@/components/reports/ReportsEmptyState";

export default async function ReportsLayout({ children }: { children: React.ReactNode }) {
  const org = await getOrgContext();
  if (!org) {
    return (
      <div className="p-6">
        <ReportsEmptyState title="Reports require an organization" description="Switch to an organization workspace to access reports." />
      </div>
    );
  }
  if (!canAccessOrgReports(org.role)) redirect("/dashboard");
  return (
    <div className="min-h-screen">
      <ReportsHeader orgName={org.organizationName} />
      <div className="flex flex-col md:flex-row">
        <ReportsSidebar />
        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
