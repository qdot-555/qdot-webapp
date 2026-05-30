import ReportsCatalogGrid from "@/components/reports/ReportsCatalogGrid";
import ReportsHubNotice from "@/components/reports/ReportsHubNotice";
import { getReportsHubContext } from "@/lib/reports/hub-context";

export default async function ReportsPage() {
  const hub = await getReportsHubContext();

  return (
    <div className="space-y-4 p-6">
      {hub.hint ? <ReportsHubNotice message={hub.hint} /> : null}
      <ReportsCatalogGrid role={hub.role} />
    </div>
  );
}
