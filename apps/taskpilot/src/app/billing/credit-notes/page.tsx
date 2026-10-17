import { Suspense } from "react";
import { DocumentList } from "@/components/billing/DocumentList";

export default function CreditNotesPage() {
  return (
    <Suspense>
      <DocumentList type="credit_note" />
    </Suspense>
  );
}
