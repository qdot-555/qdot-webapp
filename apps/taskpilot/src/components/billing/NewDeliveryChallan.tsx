"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { DOC_TYPE_BASE } from "@/lib/billing/types";
import { DocumentEditor } from "./DocumentEditor";
import { useBillingDocument } from "./hooks";

/** A new delivery challan, optionally pre-filled with the items and consignee of `?invoice=`. */
export function NewDeliveryChallan() {
  const params = useSearchParams();
  const invoiceId = params.get("invoice") ?? undefined;
  const { data: invoice, isLoading, error } = useBillingDocument(invoiceId);

  if (!invoiceId) return <DocumentEditor type="delivery_challan" />;
  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <LoadingSpinner size="sm" /> Loading…
      </div>
    );
  }
  const problem =
    error || !invoice || invoice.docType !== "invoice"
      ? "That invoice was not found."
      : invoice.status !== "active"
        ? invoice.status === "draft"
          ? "Issue the invoice before creating a delivery challan from it."
          : `${invoice.number} is cancelled, so a delivery challan cannot be created from it.`
        : null;
  if (problem || !invoice) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-destructive">{problem}</p>
        <Link href={`${DOC_TYPE_BASE.delivery_challan}/new`} className="text-sm text-primary underline">
          Create a blank delivery challan
        </Link>
      </div>
    );
  }
  return <DocumentEditor key={invoice.id} type="delivery_challan" fromInvoice={invoice} />;
}
