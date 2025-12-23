import { PlaceholderPage } from "@/components/settings";
import { Users } from "lucide-react";

export default function ClientPage() {
  return (
    <PlaceholderPage
      icon={Users}
      title="Client Management"
      description="Manage your clients, their details, and associated projects"
      featureMessage="The client management feature is currently being developed. You will be able to add, edit, and manage your clients here soon."
    />
  );
}

