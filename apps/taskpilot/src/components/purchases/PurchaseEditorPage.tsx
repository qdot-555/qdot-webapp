"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { PurchaseEditor } from "./PurchaseEditor";
import { usePurchase, usePurchases } from "./hooks";

/** The editor, once the company's GSTINs (and the bill, when editing) are in. */
export function PurchaseEditorPage({ id }: { id?: string }) {
  const company = usePurchases({ only: "company" });
  const bill = usePurchase(id ?? null);
  if (company.isLoading || (id && bill.isLoading)) return <Skeleton className="h-96 rounded-xl" />;
  if (company.error || (id && (bill.error || !bill.data))) {
    return <p className="rounded-xl border p-6 text-sm text-destructive">Could not load this page. Please reload.</p>;
  }
  if (company.data && !company.data.canEdit) {
    return <p className="rounded-xl border p-6 text-sm">You can view purchases, but not record them.</p>;
  }
  return (
    <PurchaseEditor
      existing={bill.data?.bill}
      registrations={company.data?.registrations ?? []}
      companyStateCode={company.data?.companyStateCode ?? null}
    />
  );
}
