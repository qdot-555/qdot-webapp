"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Ban, FileCheck2, IndianRupee, RotateCcw, Send, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/format-currency";
import { paymentModeLabel, balanceDue, type BillingDocType } from "@/lib/billing/types";
import { PrintableDocument, type CopyKind } from "./PrintableDocument";
import { PrintPortal, printAs } from "./DocumentPrint";
import { CopyChooser, ShareButtons, editHrefFor } from "./DocumentPreviewDialog";
import { RecordPaymentDialog } from "./RecordPaymentDialog";
import { StatusBadge } from "./StatusBadge";
import { formatDate } from "./format";
import {
  useBillingDocument,
  useBillingSettings,
  useConvertQuotation,
  useDeletePayment,
  useDocumentAction,
} from "./hooks";

export function DocumentView({ id, type }: { id: string; type: BillingDocType }) {
  const router = useRouter();
  const { data: doc, isLoading, isFetching, error } = useBillingDocument(id);
  const perms = useBillingSettings().data;
  const action = useDocumentAction(id);
  const convert = useConvertQuotation(id);
  const deletePayment = useDeletePayment();
  const [payOpen, setPayOpen] = useState(false);
  const [copies, setCopies] = useState<CopyKind[]>(["original"]);
  const params = useSearchParams();

  const base = type === "invoice" ? "/billing/invoices" : "/billing/quotations";

  // "Save and print" lands here with ?print=1: print once the sheet is on the
  // page. Wait out any refetch, so a cached copy from before a payment or an
  // edit is never what gets printed.
  const printed = useRef(false);
  const wantsPrint = params.get("print") === "1";
  useEffect(() => {
    if (!wantsPrint || !doc || isFetching || printed.current) return;
    // Marked only once it prints: a re-run (a refetch starting, or Strict
    // Mode in dev) cancels this timer and must be free to start another.
    const t = setTimeout(() => {
      printed.current = true;
      printAs(doc.number);
      router.replace(`${base}/${doc.id}`);
    }, 300);
    return () => clearTimeout(t);
  }, [wantsPrint, doc, isFetching, router, base]);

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

  const canEdit = perms?.canEdit ?? false;
  const canManage = perms?.canManage ?? false;
  const isInvoice = doc.docType === "invoice";
  const draft = doc.status === "draft";
  const due = Number(balanceDue(doc));

  const confirmThen = (message: string, run: () => void) => {
    if (window.confirm(message)) run();
  };

  return (
    <div className="space-y-5">
      <div className="billing-no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" asChild aria-label="Back">
            <Link href={base}>
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold">{draft ? `Draft ${type}` : doc.number}</h2>
              <StatusBadge doc={doc} />
            </div>
            <p className="text-sm text-muted-foreground">
              {doc.customer.name} · {formatCurrency(doc.total)}
              {isInvoice && doc.status === "active" && due > 0 && ` · ${formatCurrency(due)} due`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <ShareButtons doc={doc} editHref={editHrefFor(doc, canEdit)} size="default" />
          {draft && canEdit && (
            <>
              <Button
                disabled={action.isPending}
                onClick={() =>
                  action.mutate("issue", {
                    onSuccess: (res) => toast.success(`Issued as ${res.number ?? "a numbered document"}`),
                  })
                }
              >
                <Send className="mr-1.5 h-4 w-4" /> Issue {type}
              </Button>
              <Button
                variant="outline"
                className="text-destructive"
                disabled={action.isPending}
                onClick={() =>
                  confirmThen("Discard this draft? It has no number yet, so nothing is left behind.", () =>
                    action.mutate("discard", { onSuccess: () => router.push(`${base}?status=draft`) })
                  )
                }
              >
                <Trash2 className="mr-1.5 h-4 w-4" /> Discard draft
              </Button>
            </>
          )}
          {isInvoice && canEdit && doc.status === "active" && due > 0 && (
            <Button onClick={() => setPayOpen(true)}>
              <IndianRupee className="mr-1.5 h-4 w-4" /> Record payment
            </Button>
          )}
          {!isInvoice && canEdit && doc.status === "open" && (
            <>
              <Button
                variant="outline"
                disabled={action.isPending}
                onClick={() => action.mutate("decline")}
              >
                <XCircle className="mr-1.5 h-4 w-4" /> Mark declined
              </Button>
              <Button
                disabled={convert.isPending}
                onClick={() =>
                  convert.mutate(undefined, {
                    onSuccess: (res) => router.push(`/billing/invoices/${res.id}`),
                  })
                }
              >
                {convert.isPending ? (
                  <LoadingSpinner size="sm" className="mr-1.5" />
                ) : (
                  <FileCheck2 className="mr-1.5 h-4 w-4" />
                )}
                Convert to invoice
              </Button>
            </>
          )}
          {!isInvoice && canEdit && doc.status === "declined" && (
            <Button variant="outline" disabled={action.isPending} onClick={() => action.mutate("reopen")}>
              <RotateCcw className="mr-1.5 h-4 w-4" /> Reopen
            </Button>
          )}
          {canManage &&
            (isInvoice ? doc.status === "active" && Number(doc.amountPaid) === 0 : doc.status === "open" || doc.status === "declined") && (
              <Button
                variant="outline"
                className="text-destructive"
                disabled={action.isPending}
                onClick={() =>
                  confirmThen(
                    `Cancel ${doc.number}? The number stays used and the document is kept, marked cancelled.`,
                    () => action.mutate("cancel")
                  )
                }
              >
                <Ban className="mr-1.5 h-4 w-4" /> Cancel
              </Button>
            )}
        </div>
      </div>

      {(doc.convertedFrom || doc.convertedTo) && (
        <p className="billing-no-print text-sm text-muted-foreground">
          {doc.convertedFrom && (
            <>
              Made from quotation{" "}
              <Link href={`/billing/quotations/${doc.convertedFrom.id}`} className="text-primary underline">
                {doc.convertedFrom.number}
              </Link>
            </>
          )}
          {doc.convertedTo && (
            <>
              Converted to invoice{" "}
              <Link href={`/billing/invoices/${doc.convertedTo.id}`} className="text-primary underline">
                {doc.convertedTo.number}
              </Link>
            </>
          )}
        </p>
      )}

      {isInvoice && !draft && (
        <div className="billing-no-print flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <span>Print copies:</span>
          <CopyChooser copies={copies} onChange={setCopies} />
        </div>
      )}

      <div className="overflow-x-auto">
        <PrintableDocument doc={doc} copy={isInvoice && !draft ? copies[0] : undefined} />
      </div>
      <PrintPortal doc={doc} copies={copies} />

      {isInvoice && (
        <section className="billing-no-print space-y-2">
          <h3 className="text-sm font-semibold">Payments</h3>
          {doc.payments.length === 0 ? (
            <p className="text-sm text-muted-foreground">No payments recorded yet.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border bg-card">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2">Date</th>
                    <th className="px-4 py-2">Mode</th>
                    <th className="px-4 py-2">Reference</th>
                    <th className="px-4 py-2 text-right">Amount</th>
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {doc.payments.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-2">{formatDate(p.paidOn)}</td>
                      <td className="px-4 py-2">{paymentModeLabel(p.mode)}</td>
                      <td className="px-4 py-2 text-muted-foreground">
                        {[p.reference, p.notes].filter(Boolean).join(" · ") || "—"}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums">{formatCurrency(p.amount)}</td>
                      <td className="px-2 py-1">
                        {canManage && (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Delete payment"
                            disabled={deletePayment.isPending}
                            onClick={() =>
                              confirmThen(`Delete the ${formatCurrency(p.amount)} payment?`, () =>
                                deletePayment.mutate(p.id)
                              )
                            }
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {isInvoice && (
        <RecordPaymentDialog
          key={`${doc.id}:${doc.amountPaid}`}
          doc={doc}
          open={payOpen}
          onOpenChange={setPayOpen}
        />
      )}
    </div>
  );
}
