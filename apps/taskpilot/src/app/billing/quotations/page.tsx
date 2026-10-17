import { Suspense } from "react";
import { DocumentList } from "@/components/billing/DocumentList";

export default function QuotationsPage() {
  return (
    <Suspense>
      <DocumentList type="quotation" />
    </Suspense>
  );
}
