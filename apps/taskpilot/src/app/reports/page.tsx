import { getOrgContext } from "@/lib/auth";
import ReportsCatalogGrid from "@/components/reports/ReportsCatalogGrid";

export default async function ReportsPage() {
  const org = await getOrgContext();
  return (
    <div className="p-6">
      <ReportsCatalogGrid role={org?.role ?? null} />
    </div>
  );
}
