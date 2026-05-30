import { getOrgContext } from "@/lib/auth";
import CustomersReportClient from "@/components/reports/CustomersReportClient";

export default async function CustomersReportPage() {
  const org = await getOrgContext();
  if (!org) return null;
  return <CustomersReportClient orgId={org.orgId} />;
}
