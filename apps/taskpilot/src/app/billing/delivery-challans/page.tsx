import { Suspense } from "react";
import { DocumentList } from "@/components/billing/DocumentList";

export default function DeliveryChallansPage() {
  return (
    <Suspense>
      <DocumentList type="delivery_challan" />
    </Suspense>
  );
}
