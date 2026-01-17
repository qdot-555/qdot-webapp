import { PlaceholderPage } from "@/components/settings";
import { ClipboardList } from "lucide-react";

export default function TaskSettingsPage() {
  return (
    <PlaceholderPage
      icon={ClipboardList}
      title="Task Settings"
      description="Configure task templates, default settings, and workflow preferences"
      featureMessage="Task settings and configuration options are currently being developed. You will be able to customize task workflows here soon."
    />
  );
}

