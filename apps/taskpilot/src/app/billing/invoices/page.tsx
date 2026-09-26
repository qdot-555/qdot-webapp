import { Suspense } from "react";
import { DocumentList } from "@/components/billing/DocumentList";

export default function InvoicesPage() {
  return (
    <Suspense>
      <DocumentList type="invoice" />
    </Suspense>
  );
}
