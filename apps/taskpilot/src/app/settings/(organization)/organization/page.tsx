import { SettingsPageLayout } from "@/components/settings";
import { Building2 } from "lucide-react";
import CompanyProfileForm from "../../CompanyProfileForm";

export default function OrganizationSettingsPage() {
  return (
    <SettingsPageLayout
      icon={Building2}
      title="Company / Organization Profile"
      description="Manage your company or organization details including registration numbers, addresses, and branch information"
      maxWidth="lg"
      variant="plain"
    >
      <CompanyProfileForm />
    </SettingsPageLayout>
  );
}

