import { getOrgContext } from "@/lib/auth";
import MembersReportClient from "@/components/reports/MembersReportClient";

export default async function MembersReportPage() {
  const org = await getOrgContext();
  if (!org) return null;
  return <MembersReportClient orgId={org.orgId} />;
}
