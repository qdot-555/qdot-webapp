import { getOrgContext } from "@/lib/auth";
import WorklogReportClient from "@/components/reports/WorklogReportClient";

export default async function WorklogReportPage() {
  const org = await getOrgContext();
  if (!org) return null;
  return <WorklogReportClient orgId={org.orgId} />;
}
