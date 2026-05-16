import { getOrgContext } from "@/lib/auth";
import ProductivityReportClient from "@/components/reports/ProductivityReportClient";

export default async function ProductivityReportPage() {
  const org = await getOrgContext();
  if (!org) return null;
  return <ProductivityReportClient orgId={org.orgId} />;
}
