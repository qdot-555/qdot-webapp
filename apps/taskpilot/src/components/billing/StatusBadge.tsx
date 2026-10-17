import { cn } from "@/lib/utils";
import {
  PAYMENT_STATUS_LABEL,
  QUOTATION_STATUS_LABEL,
  paymentStatus,
  type BillingDocumentSummary,
  type PaymentStatus,
  type QuotationStatus,
} from "@/lib/billing/types";

/** A note is issued or not; it is not paid on its own. */
const NOTE_STATUS_LABEL: Record<string, string> = { draft: "Draft", active: "Issued", cancelled: "Cancelled" };

const TONE: Record<PaymentStatus | QuotationStatus, string> = {
  draft: "border border-dashed border-slate-300 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300",
  paid: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
  partial: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  unpaid: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  overdue: "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300",
  cancelled: "bg-muted text-muted-foreground line-through",
  open: "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
  converted: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
  declined: "bg-muted text-muted-foreground",
};

export function StatusBadge({
  doc,
  className,
}: {
  doc: Pick<BillingDocumentSummary, "docType" | "status" | "total" | "amountPaid" | "dueDate"> &
    Partial<Pick<BillingDocumentSummary, "netAdjustment">>;
  className?: string;
}) {
  const note = doc.docType === "credit_note" || doc.docType === "debit_note";
  const key: PaymentStatus | QuotationStatus =
    doc.docType === "quotation"
      ? (doc.status as QuotationStatus)
      : note
        ? doc.status === "active"
          ? "open"
          : (doc.status as PaymentStatus)
        : paymentStatus(doc);
  const label =
    doc.docType === "quotation"
      ? QUOTATION_STATUS_LABEL[key as QuotationStatus] ?? doc.status
      : note
        ? NOTE_STATUS_LABEL[doc.status] ?? doc.status
        : PAYMENT_STATUS_LABEL[key as PaymentStatus];
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        TONE[key] ?? TONE.unpaid,
        className
      )}
    >
      {label}
    </span>
  );
}
