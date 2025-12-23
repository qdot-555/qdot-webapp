import { PlaceholderPage } from "@/components/settings";
import { FileText } from "lucide-react";

export default function DocInOutPage() {
  return (
    <PlaceholderPage
      icon={FileText}
      title="Document In-Out"
      description="Track incoming and outgoing documents, manage document workflows"
      featureMessage="The document tracking feature is currently being developed. You will be able to log and track document movements here soon."
    />
  );
}

