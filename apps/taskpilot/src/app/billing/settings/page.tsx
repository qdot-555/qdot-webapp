import { BillingSettingsForm } from "@/components/billing/BillingSettingsForm";

export default function BillingSettingsPage() {
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Invoice settings</h2>
      <BillingSettingsForm />
    </div>
  );
}
