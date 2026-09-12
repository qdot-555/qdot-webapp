import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth";

/**
 * Shared auth gate for both personal and organization settings shells.
 * Each route-group layout owns its sidebar chrome and (for org) workspace gate.
 */
export default async function SettingsRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getServerUser();
  if (!user) redirect("/login");
  return children;
}
