import { SettingsPageLayout } from "@/components/settings";
import { Building2 } from "lucide-react";
import OrganizationHub from "./OrganizationHub";

export default function OrganizationHubPage() {
  return (
    <SettingsPageLayout
      icon={Building2}
      title="Organization Settings"
      description="Manage all aspects of your organization from one central location"
      maxWidth="xl"
      variant="plain"
    >
      <OrganizationHub />
    </SettingsPageLayout>
  );
}

