import { getOrgContext } from "@/lib/auth";
import AuditReportClient from "@/components/reports/AuditReportClient";

export default async function AuditReportPage() {
  const org = await getOrgContext();
  if (!org) return null;
  return <AuditReportClient orgId={org.orgId} />;
}
