import { SettingsPageLayout } from "@/components/settings";
import { UserPlus } from "lucide-react";
import CustomerManagement from "./CustomerManagement";

export default function CustomerSettingsPage() {
  return (
    <SettingsPageLayout
      icon={UserPlus}
      title="Customer Management"
      description="Create and manage customer profiles with individual and company information"
      maxWidth="xl"
      variant="plain"
    >
      <CustomerManagement />
    </SettingsPageLayout>
  );
}

