import { getOrgContext } from "@/lib/auth";
import TasksReportClient from "@/components/reports/TasksReportClient";

export default async function TasksReportPage() {
  const org = await getOrgContext();
  if (!org) return null;
  return <TasksReportClient orgId={org.orgId} />;
}
