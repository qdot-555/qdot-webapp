import { redirect } from "next/navigation";
import { APP_ROUTES } from "@/lib/app-routes";

/** @deprecated Workload now lives at {@link APP_ROUTES.WORKLOAD}. */
export default function LegacyDashboardWorkloadPage() {
  redirect(APP_ROUTES.WORKLOAD);
}
