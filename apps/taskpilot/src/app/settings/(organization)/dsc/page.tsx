import { PlaceholderPage } from "@/components/settings";
import { FileKey } from "lucide-react";

export default function DSCPage() {
  return (
    <PlaceholderPage
      icon={FileKey}
      title="DSC Management"
      description="Manage Digital Signature Certificates, track expiry dates, and renewals"
      featureMessage="DSC management features are currently being developed. You will be able to track and manage digital signature certificates here soon."
    />
  );
}

