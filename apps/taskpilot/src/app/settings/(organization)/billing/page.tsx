import { PlaceholderPage } from "@/components/settings";
import { Receipt } from "lucide-react";

export default function BillingPage() {
  return (
    <PlaceholderPage
      icon={Receipt}
      title="Billing Management"
      description="Manage invoices, payment tracking, and billing configurations"
      featureMessage="Billing and invoicing features are currently being developed. You will be able to manage your billing here soon."
    />
  );
}

