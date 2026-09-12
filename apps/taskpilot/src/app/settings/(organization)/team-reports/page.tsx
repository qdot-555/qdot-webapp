import { redirect } from "next/navigation";
import { APP_ROUTES } from "@/lib/app-routes";

/** @deprecated Use APP_ROUTES.WORKLOAD */
export default function TeamReportsPage() {
  redirect(APP_ROUTES.WORKLOAD);
}