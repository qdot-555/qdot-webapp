import { Suspense } from "react";
import { SettingsPageLayout } from "@/components/settings";
import { ListPageSkeleton } from "@/components/loading";
import { HardDrive } from "lucide-react";
import { StorageIntegrationClient } from "./StorageIntegrationClient";

export default function StorageIntegrationPage() {
  return (
    <SettingsPageLayout
      icon={HardDrive}
      title="File storage"
      description="Optionally store board and task attachments in your Google Drive"
      maxWidth="lg"
      variant="plain"
    >
      <Suspense fallback={<ListPageSkeleton />}>
        <StorageIntegrationClient />
      </Suspense>
    </SettingsPageLayout>
  );
}
