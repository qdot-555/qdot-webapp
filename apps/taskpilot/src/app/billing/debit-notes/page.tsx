import { Suspense } from "react";
import { DocumentList } from "@/components/billing/DocumentList";

export default function DebitNotesPage() {
  return (
    <Suspense>
      <DocumentList type="debit_note" />
    </Suspense>
  );
}
