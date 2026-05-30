import { SettingsPageLayout } from "@/components/settings";
import { Users } from "lucide-react";
import TeamManagement from "./TeamManagement";

export default function TeamSettingsPage() {
  return (
    <SettingsPageLayout
      icon={Users}
      title="Team Management"
      description="Manage your organization members, invite new team members, and configure roles and permissions"
      maxWidth="xl"
      variant="plain"
    >
      <TeamManagement />
    </SettingsPageLayout>
  );
}

