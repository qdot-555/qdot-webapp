import { Suspense } from "react";
import { NewNote } from "@/components/billing/NewNote";

export default function NewDebitNotePage() {
  return (
    <Suspense>
      <NewNote type="debit_note" />
    </Suspense>
  );
}
