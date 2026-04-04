import { redirect } from "next/navigation";
import { APP_ROUTES } from "@/lib/app-routes";

/** @deprecated Workload lives in the main app at APP_ROUTES.WORKLOAD */
export default function SettingsWorkloadRedirectPage() {
  redirect(APP_ROUTES.WORKLOAD);
}
