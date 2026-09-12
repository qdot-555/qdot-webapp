import { SettingsPageLayout } from "@/components/settings";
import { Plug } from "lucide-react";
import { IntegrationsIndexClient } from "./IntegrationsIndexClient";

export default function IntegrationsPage() {
  return (
    <SettingsPageLayout
      icon={Plug}
      title="Integrations"
      description="Connect your own cloud storage and other services"
      maxWidth="lg"
      variant="plain"
    >
      <IntegrationsIndexClient />
    </SettingsPageLayout>
  );
}
