import { Suspense } from "react";
import { NewNote } from "@/components/billing/NewNote";

export default function NewCreditNotePage() {
  return (
    <Suspense>
      <NewNote type="credit_note" />
    </Suspense>
  );
}
