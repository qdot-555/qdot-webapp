import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth";
import { loadSettingsHeaderUser } from "../load-settings-header-user";
import OrganizationSettingsShell from "./OrganizationSettingsShell";

/**
 * Organization settings are scoped by `?workspace=` (see OrganizationSettingsScope).
 * Opening another org's settings does not change the user's active workspace.
 */
export default async function OrganizationSettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getServerUser();
  if (!user) redirect("/login");

  const header = await loadSettingsHeaderUser();

  return (
    <OrganizationSettingsShell {...header}>{children}</OrganizationSettingsShell>
  );
}
