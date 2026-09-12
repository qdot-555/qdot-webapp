import { SettingsPageLayout } from "@/components/settings";
import { Rocket } from "lucide-react";
import OrganizationSetupWizard from "./OrganizationSetupWizard";

export default function OrganizationSetupPage() {
  return (
    <SettingsPageLayout
      icon={Rocket}
      title="Organization Setup"
      description="Let's get your organization set up in a few quick steps"
      maxWidth="xl"
      variant="plain"
    >
      <OrganizationSetupWizard />
    </SettingsPageLayout>
  );
}

