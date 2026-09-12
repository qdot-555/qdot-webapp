import SettingsLayoutClient from "../SettingsLayoutClient";
import { loadSettingsHeaderUser } from "../load-settings-header-user";

export default async function PersonalSettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const header = await loadSettingsHeaderUser();

  return (
    <SettingsLayoutClient shell="personal" {...header}>
      {children}
    </SettingsLayoutClient>
  );
}
