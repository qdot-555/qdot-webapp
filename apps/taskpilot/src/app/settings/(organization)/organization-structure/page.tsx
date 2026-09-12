import { SettingsPageLayout } from "@/components/settings";
import { GitBranch } from "lucide-react";
import OrganizationStructureManagement from "./OrganizationStructureManagement";

export default function OrganizationStructurePage() {
  return (
    <SettingsPageLayout
      icon={GitBranch}
      title="Organization Structure"
      description="Define departments, offices, teams, and how your org is structured"
      maxWidth="xl"
      variant="plain"
    >
      <OrganizationStructureManagement />
    </SettingsPageLayout>
  );
}

