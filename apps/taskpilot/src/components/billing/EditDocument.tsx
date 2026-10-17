"use client";

import Link from "next/link";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { DOC_TYPE_BASE, canEditDocument, isNote, type BillingDocType } from "@/lib/billing/types";
import { DocumentEditor } from "./DocumentEditor";
import { useBillingDocument } from "./hooks";

function Loading() {
  return (
    <div className="flex items-center gap-2 text-sm text-muted-foreground">
      <LoadingSpinner size="sm" /> Loading…
    </div>
  );
}

export function EditDocument({ id, type }: { id: string; type: BillingDocType }) {
  const { data: doc, isLoading, error } = useBillingDocument(id);
  // A note is edited beside the invoice it adjusts, which it follows.
  const invoice = useBillingDocument(isNote(type) ? doc?.adjusts?.id : undefined);
  const base = DOC_TYPE_BASE[type];

  if (isLoading || (isNote(type) && doc?.adjusts && invoice.isLoading)) return <Loading />;
  if (error || !doc || doc.docType !== type) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-destructive">{(error as Error)?.message ?? "Document not found."}</p>
        <Link href={base} className="text-sm text-primary underline">
          Back to the list
        </Link>
      </div>
    );
  }
  const hasNotes = type === "invoice" && doc.adjustments.some((a) => a.status === "active");
  if (!canEditDocument(doc)) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          {hasNotes
            ? `${doc.number} has credit or debit notes issued against it, so it can no longer be edited. Raise another note to adjust it.`
            : `${doc.number} is ${doc.status} and can no longer be edited.`}
        </p>
        <Link href={`${base}/${doc.id}`} className="text-sm text-primary underline">
          View it
        </Link>
      </div>
    );
  }
  if (isNote(type) && !invoice.data) {
    return <p className="text-sm text-destructive">The invoice this note adjusts could not be loaded.</p>;
  }
  return <DocumentEditor type={type} existing={doc} against={invoice.data} />;
}
