"use client";

import Link from "next/link";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import type { BillingDocType } from "@/lib/billing/types";
import { DocumentEditor } from "./DocumentEditor";
import { useBillingDocument } from "./hooks";

export function EditDocument({ id, type }: { id: string; type: BillingDocType }) {
  const { data: doc, isLoading, error } = useBillingDocument(id);
  const base = type === "invoice" ? "/billing/invoices" : "/billing/quotations";

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <LoadingSpinner size="sm" /> Loading…
      </div>
    );
  }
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
  const editable =
    doc.status === "draft" ||
    (type === "invoice" ? doc.status === "active" : doc.status === "open" || doc.status === "declined");
  if (!editable) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">{doc.number} is {doc.status} and can no longer be edited.</p>
        <Link href={`${base}/${doc.id}`} className="text-sm text-primary underline">
          View it
        </Link>
      </div>
    );
  }
  return <DocumentEditor type={type} existing={doc} />;
}
