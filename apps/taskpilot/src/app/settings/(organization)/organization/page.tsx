import { SettingsPageLayout } from "@/components/settings";
import { Building2 } from "lucide-react";
import CompanyProfileForm from "../../CompanyProfileForm";

export default function OrganizationSettingsPage() {
  return (
    <SettingsPageLayout
      icon={Building2}
      title="Company / Organization Profile"
      description="Legal identity, GST/TDS statutory details, company features, addresses, and branches"
      maxWidth="xl"
      variant="plain"
      className="space-y-3"
    >
      <CompanyProfileForm />
    </SettingsPageLayout>
  );
}

