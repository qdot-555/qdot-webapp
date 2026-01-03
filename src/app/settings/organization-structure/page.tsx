import { SettingsPageLayout } from "@/components/settings";
import { GitBranch } from "lucide-react";
import OrganizationStructureManagement from "./OrganizationStructureManagement";

export default function OrganizationStructurePage() {
  return (
    <SettingsPageLayout
      icon={GitBranch}
      title="Organization Structure"
      description="Define your organizational hierarchy with departments, offices, teams, and custom units"
      maxWidth="xl"
    >
      <OrganizationStructureManagement />
    </SettingsPageLayout>
  );
}

