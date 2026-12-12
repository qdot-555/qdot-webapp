"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Ban, Copy, FileCheck2, FileMinus, FilePlus, History, IndianRupee, PackageCheck, Pencil, RotateCcw, Send, ShieldCheck, Trash2, Truck, Undo2, Wallet, XCircle } from "lucide-react";
import { toast } from "sonner";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/format-currency";
import { convertAmountToInr, scaleToInrPaise, toPaise } from "@/lib/billing/calc";
import { challanInfo } from "@/lib/billing/challan";
import { DEFAULT_CURRENCY, isForeignCurrency, normalizeCurrencyCode } from "@/lib/billing/currencies";
import { gstStateLabel } from "@/lib/billing/gst-states";
import { SUPPLY_TYPE_LABELS } from "@/lib/billing/supply";
import {
  DOC_TYPE_BASE,
  DOC_TYPE_LABEL,
  EWAY_BILL_THRESHOLD,
  paymentModeLabel,
  balanceDue,
  payablePaise,
  type BillingDocType,
  type BillingDocument,
} from "@/lib/billing/types";
import { PrintableDocument, type CopyKind } from "./PrintableDocument";
import { PrintPortal, printAs } from "./DocumentPrint";
import { CopyChooser, ShareButtons, defaultCopies, editHrefFor } from "./DocumentPreviewDialog";
import { ChallanFacts, ChallanStepDialog } from "./ChallanPanel";
import { RecordPaymentDialog } from "./RecordPaymentDialog";
import { EditDateDialog } from "./EditDateDialog";
import { StatusBadge } from "./StatusBadge";
import { formatDate } from "./format";
import {
  useBillingDocument,
  useBillingSettings,
  useConvertQuotation,
  useDeletePayment,
  useDocumentAction,
  useDuplicateDocument,
} from "./hooks";

export function DocumentView({ id, type }: { id: string; type: BillingDocType }) {
  const router = useRouter();
  const { data: doc, isLoading, isFetching, error } = useBillingDocument(id);
  const perms = useBillingSettings().data;
  const action = useDocumentAction(id);
  const convert = useConvertQuotation(id);
  const deletePayment = useDeletePayment();
  const duplicate = useDuplicateDocument();
  const [payOpen, setPayOpen] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const [copies, setCopies] = useState<CopyKind[]>(() => defaultCopies(type));
  const [challanStep, setChallanStep] = useState<"deliver" | "return" | null>(null);
  const params = useSearchParams();

  const base = DOC_TYPE_BASE[type];
  const typeLabel = DOC_TYPE_LABEL[type].toLowerCase();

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
  const isQuotation = doc.docType === "quotation";
  const isChallan = doc.docType === "delivery_challan";
  const purpose = isChallan ? challanInfo(doc.challanType) : null;
  const printsCopies = (isInvoice || isChallan) && doc.status !== "draft";
  const draft = doc.status === "draft";
  const due = Number(balanceDue(doc));
  const hasActiveNotes = doc.adjustments.some((a) => a.status === "active");
  const cancellable = isQuotation
    ? doc.status === "open" || doc.status === "declined"
    : isChallan
      ? doc.status === "open" || doc.status === "delivered" || doc.status === "returned"
      : doc.status === "active" && (!isInvoice || (Number(doc.amountPaid) === 0 && !hasActiveNotes));
  const convertible =
    (isQuotation && doc.status === "open") ||
    (isChallan && !!purpose?.invoiceable && (doc.status === "open" || doc.status === "delivered"));

  const confirmThen = (message: string, run: () => void) => {
    if (window.confirm(message)) run();
  };

  return (
    <div className="space-y-5">
      <div className="billing-no-print flex flex-col gap-4 rounded-xl border bg-card p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 space-y-1.5">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Link href={base} className="inline-flex items-center gap-1 hover:text-foreground">
              <ArrowLeft className="h-3.5 w-3.5" />
              {DOC_TYPE_LABEL[type]}s
            </Link>
            <span>/</span>
            <span className="truncate text-foreground">{draft ? `Draft ${typeLabel}` : doc.number}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-2xl font-bold tracking-tight">{draft ? `Draft ${typeLabel}` : doc.number}</h2>
            <StatusBadge doc={doc} />
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{doc.customer.name}</span>
            {doc.customer.phone ? ` (${doc.customer.phone})` : ""}
            <span>·</span>
            <span>Issued {formatDate(doc.issueDate)}</span>
            {doc.dueDate && !isChallan ? <span>· Due {formatDate(doc.dueDate)}</span> : null}
            {isChallan && doc.returnable && doc.dueDate ? <span>· Return by {formatDate(doc.dueDate)}</span> : null}
            {canEdit && doc.status !== "cancelled" && (
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-1.5 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => setDateOpen(true)}
                title="Edit date"
              >
                <Pencil className="mr-1 h-3 w-3" /> Edit date
              </Button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isInvoice && !draft && (
            <div className="mr-1 flex items-stretch overflow-hidden rounded-lg border bg-background text-sm">
              <Figure label="Total" value={formatCurrency(doc.total, doc.currency)} />
              <Figure label="Paid" value={formatCurrency(doc.amountPaid, doc.currency)} tone="text-emerald-600 dark:text-emerald-400" />
              <Figure label="Balance due" value={formatCurrency(due, doc.currency)} tone="text-red-600 dark:text-red-400" />
            </div>
          )}
          {isInvoice && canEdit && doc.status === "active" && due > 0 && (
            <Button onClick={() => setPayOpen(true)}>
              <IndianRupee className="mr-1.5 h-4 w-4" /> Record payment
            </Button>
          )}
          {canEdit && (
            <Button
              variant="outline"
              disabled={duplicate.isPending}
              onClick={() =>
                duplicate.mutate(doc.id, {
                  onSuccess: (res) => {
                    toast.success(
                      res.number
                        ? `${DOC_TYPE_LABEL[type]} duplicated as ${res.number}`
                        : `${DOC_TYPE_LABEL[type]} duplicated`
                    );
                    router.push(`${base}/${res.id}`);
                  },
                })
              }
            >
              {duplicate.isPending ? (
                <LoadingSpinner size="sm" className="mr-1.5" />
              ) : (
                <Copy className="mr-1.5 h-4 w-4" />
              )}
              Duplicate
            </Button>
          )}
          <ShareButtons doc={doc} copies={copies} editHref={editHrefFor(doc, canEdit)} size="default" />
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
                <Send className="mr-1.5 h-4 w-4" /> Issue {typeLabel}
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
          {isChallan && !draft && (
            <div className="mr-1 flex items-stretch overflow-hidden rounded-lg border bg-background text-sm">
              <Figure label="Value of goods" value={formatCurrency(doc.total, doc.currency)} />
            </div>
          )}
          {isChallan && canEdit && doc.status === "open" && (
            <Button disabled={action.isPending} onClick={() => setChallanStep("deliver")}>
              <PackageCheck className="mr-1.5 h-4 w-4" /> Mark delivered
            </Button>
          )}
          {isChallan && canEdit && doc.returnable && (doc.status === "open" || doc.status === "delivered") && (
            <Button variant="outline" disabled={action.isPending} onClick={() => setChallanStep("return")}>
              <Undo2 className="mr-1.5 h-4 w-4" /> Mark returned
            </Button>
          )}
          {isChallan && canEdit && (doc.status === "delivered" || doc.status === "returned") && (
            <Button
              variant="outline"
              disabled={action.isPending}
              onClick={() =>
                confirmThen(
                  doc.status === "returned" ? "Undo the return? The goods count as out again." : "Undo the delivery? The challan goes back to open.",
                  () => action.mutate("reopen")
                )
              }
            >
              <RotateCcw className="mr-1.5 h-4 w-4" /> {doc.status === "returned" ? "Undo return" : "Undo delivery"}
            </Button>
          )}
          {isQuotation && canEdit && doc.status === "open" && (
            <Button
              variant="outline"
              disabled={action.isPending}
              onClick={() => action.mutate("decline")}
            >
              <XCircle className="mr-1.5 h-4 w-4" /> Mark declined
            </Button>
          )}
          {convertible && canEdit && (
            <>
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
          {isQuotation && canEdit && doc.status === "declined" && (
            <Button variant="outline" disabled={action.isPending} onClick={() => action.mutate("reopen")}>
              <RotateCcw className="mr-1.5 h-4 w-4" /> Reopen
            </Button>
          )}
          {canManage && cancellable && (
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
              Made from {DOC_TYPE_LABEL[doc.convertedFrom.docType].toLowerCase()}{" "}
              <Link href={`${DOC_TYPE_BASE[doc.convertedFrom.docType]}/${doc.convertedFrom.id}`} className="text-primary underline">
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

      {doc.adjusts && (
        <p className="billing-no-print text-sm text-muted-foreground">
          Against invoice{" "}
          <Link href={`/billing/invoices/${doc.adjusts.id}`} className="text-primary underline">
            {doc.adjusts.number}
          </Link>
        </p>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-12">
        {isChallan && (
          <div className="billing-no-print space-y-4 lg:col-span-4">
            <ChallanFacts doc={doc} />
          </div>
        )}
        {isInvoice && (
        <div className="billing-no-print space-y-4 lg:col-span-5">
          {!draft && <Reconciliation doc={doc} due={due} />}
          <PaymentActivity
            doc={doc}
            canManage={canManage}
            canRecord={canEdit && doc.status === "active" && due > 0}
            pending={deletePayment.isPending}
            onRecord={() => setPayOpen(true)}
            onDelete={(id, amount) =>
              confirmThen(`Delete the ${formatCurrency(amount, doc.currency)} payment?`, () => deletePayment.mutate(id))
            }
          />
          {!draft && <SupplyFacts doc={doc} />}
          {!draft && <NotesSection doc={doc} canCreate={canEdit && doc.status === "active"} />}
        </div>
        )}
        <section className={isInvoice ? "lg:col-span-7" : isChallan ? "lg:col-span-8" : "lg:col-span-12"}>
          <div className="rounded-xl border bg-card p-4">
            <div className="billing-no-print mb-3 flex flex-wrap items-center justify-between gap-3 border-b pb-3">
              <p className="text-sm font-medium">
                {draft ? "Draft preview" : `${DOC_TYPE_LABEL[type]} preview`}
              </p>
              {printsCopies && (
                <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                  <span>Copies</span>
                  <CopyChooser copies={copies} onChange={setCopies} docType={doc.docType} />
                  {isInvoice && doc.status === "active" && canEdit && (
                    <Button variant="outline" size="sm" asChild className="h-7 text-xs text-foreground">
                      <Link href={`/billing/delivery-challans/new?invoice=${doc.id}`}>
                        <Truck className="mr-1.5 h-3.5 w-3.5" /> Delivery challan
                      </Link>
                    </Button>
                  )}
                </div>
              )}
            </div>
            <div className="overflow-x-auto">
              <PrintableDocument doc={doc} copy={printsCopies ? copies[0] : undefined} />
            </div>
          </div>
        </section>
      </div>
      <PrintPortal doc={doc} copies={copies} />

      {isInvoice && (
        <RecordPaymentDialog
          key={`${doc.id}:${doc.amountPaid}`}
          doc={doc}
          open={payOpen}
          onOpenChange={setPayOpen}
        />
      )}

      {isChallan && (
        <ChallanStepDialog
          doc={doc}
          step={challanStep}
          onOpenChange={(open) => !open && setChallanStep(null)}
          pending={action.isPending}
          onSubmit={(input) =>
            action.mutate(input, {
              onSuccess: () => {
                setChallanStep(null);
                toast.success(typeof input !== "string" && input.action === "return" ? "Marked returned" : "Marked delivered");
              },
            })
          }
        />
      )}

      <EditDateDialog
        doc={doc}
        open={dateOpen}
        onOpenChange={setDateOpen}
      />
    </div>
  );
}

function Figure({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="border-l px-3 py-1.5 first:border-l-0">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={`font-semibold tabular-nums ${tone ?? ""}`}>{value}</div>
    </div>
  );
}

function Reconciliation({ doc, due }: { doc: BillingDocument; due: number }) {
  const payable = payablePaise(doc);
  const paid = Math.min(toPaise(doc.amountPaid), payable);
  const pct = payable > 0 ? Math.min(100, Math.round((paid / payable) * 1000) / 10) : 0;
  const currency = normalizeCurrencyCode(doc.currency);
  const foreign = isForeignCurrency(currency);
  return (
    <section className="rounded-xl border bg-card p-4">
      <div className="flex items-center justify-between border-b pb-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Wallet className="h-4 w-4 text-primary" /> Reconciliation summary
        </h3>
        <span className="text-[11px] text-muted-foreground">{currency}</span>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <Mini label="Invoice total" value={formatCurrency(doc.total, currency)} />
        <Mini label="Received" value={formatCurrency(doc.amountPaid, currency)} tone="text-emerald-600 dark:text-emerald-400" />
        <Mini label="Remaining" value={formatCurrency(due, currency)} tone="text-red-600 dark:text-red-400" />
      </div>
      {foreign && (
        <p className="mt-2.5 flex items-center justify-between text-xs text-muted-foreground">
          <span>INR equivalent (1 {currency} = ₹{doc.exchangeRate})</span>
          <span className="font-medium tabular-nums text-foreground">
            {formatCurrency(convertAmountToInr(doc.total, doc.exchangeRate), DEFAULT_CURRENCY)}
          </span>
        </p>
      )}
      <div className="mt-3">
        <div className="mb-1 flex justify-between text-[11px] text-muted-foreground">
          <span>Settlement</span>
          <span className="tabular-nums">{pct}%</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
        </div>
      </div>
    </section>
  );
}

function Mini({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-lg border bg-background p-2">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className={`mt-1 text-sm font-semibold tabular-nums ${tone ?? ""}`}>{value}</div>
    </div>
  );
}

function PaymentActivity({
  doc,
  canManage,
  canRecord,
  pending,
  onRecord,
  onDelete,
}: {
  doc: BillingDocument;
  canManage: boolean;
  canRecord: boolean;
  pending: boolean;
  onRecord: () => void;
  onDelete: (id: string, amount: string) => void;
}) {
  return (
    <section className="rounded-xl border bg-card p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <History className="h-4 w-4 text-primary" /> Payment history
      </h3>
      {doc.payments.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">No payments recorded yet.</p>
      ) : (
        <ol className="mt-4 space-y-3 border-l pl-4">
          {doc.payments.map((p) => (
            <li key={p.id} className="relative rounded-lg border bg-background p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold">
                    Payment received{" "}
                    <span className="text-emerald-600 dark:text-emerald-400">{formatCurrency(p.amount, doc.currency)}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {paymentModeLabel(p.mode)}
                    {p.reference ? ` · ${p.reference}` : ""}
                    {p.notes ? ` · ${p.notes}` : ""}
                  </p>
                </div>
                <span className="whitespace-nowrap text-[11px] text-muted-foreground">{formatDate(p.paidOn)}</span>
              </div>
              {canManage && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-2 h-7 px-2 text-xs text-destructive"
                  disabled={pending}
                  onClick={() => onDelete(p.id, p.amount)}
                >
                  <Trash2 className="mr-1 h-3.5 w-3.5" /> Delete
                </Button>
              )}
            </li>
          ))}
        </ol>
      )}
      {canRecord && (
        <Button variant="outline" className="mt-3 w-full border-dashed" onClick={onRecord}>
          Record another payment
        </Button>
      )}
    </section>
  );
}

function SupplyFacts({ doc }: { doc: BillingDocument }) {
  const payableInr = scaleToInrPaise(payablePaise(doc), doc.exchangeRate);
  const eway = doc.transport?.ewayBillNumber
    ? doc.transport.ewayBillNumber
    : payableInr >= EWAY_BILL_THRESHOLD * 100
      ? "Required above ₹50,000"
      : "Not required under ₹50,000";
  const tax = doc.supplyType === "bill_of_supply" || doc.supplyType === "export_lut"
    ? "No GST charged"
    : doc.isInterstate
      ? "IGST"
      : "CGST + SGST";
  return (
    <section className="rounded-xl border bg-card p-4 text-sm">
      <h3 className="flex items-center gap-2 font-semibold">
        <ShieldCheck className="h-4 w-4 text-emerald-600" /> Supply
      </h3>
      <dl className="mt-3 space-y-2">
        <Fact label="Supply" value={SUPPLY_TYPE_LABELS[doc.supplyType]} />
        <Fact label="Place of supply" value={gstStateLabel(doc.placeOfSupply)} />
        <Fact label="Tax" value={tax} />
        <Fact label="E-way bill" value={eway} />
      </dl>
    </section>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-border/60 py-1 last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}

/** Credit and debit notes raised against an issued invoice. */
function NotesSection({ doc, canCreate }: { doc: BillingDocument; canCreate: boolean }) {
  return (
    <section className="billing-no-print space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Credit and debit notes</h3>
        {canCreate && (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href={`${DOC_TYPE_BASE.credit_note}/new?invoice=${doc.id}`}>
                <FileMinus className="mr-1.5 h-4 w-4" /> Create credit note
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href={`${DOC_TYPE_BASE.debit_note}/new?invoice=${doc.id}`}>
                <FilePlus className="mr-1.5 h-4 w-4" /> Create debit note
              </Link>
            </Button>
          </div>
        )}
      </div>
      {doc.adjustments.length === 0 ? (
        <p className="text-sm text-muted-foreground">No notes raised against this invoice.</p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card text-sm">
          {doc.adjustments.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-2">
              <Link href={`${DOC_TYPE_BASE[a.docType]}/${a.id}`} className="text-primary underline">
                {DOC_TYPE_LABEL[a.docType]} {a.status === "draft" ? "(draft)" : a.number}
              </Link>
              <span className="flex items-center gap-3">
                {a.status === "cancelled" && <span className="text-xs text-muted-foreground">Cancelled</span>}
                <span className="tabular-nums">
                  {a.docType === "credit_note" ? "−" : "+"}
                  {formatCurrency(a.total, doc.currency)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
