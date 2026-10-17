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
  draft: "border border-slate-400/30 bg-slate-400/10 text-slate-500 dark:text-slate-300",
  paid: "border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  partial: "border border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400",
  unpaid: "border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  overdue: "border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400",
  cancelled: "border border-transparent bg-muted text-muted-foreground line-through",
  open: "border border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400",
  converted: "border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  declined: "border border-transparent bg-muted text-muted-foreground",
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
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap",
        TONE[key] ?? TONE.unpaid,
        className
      )}
    >
      {label}
    </span>
  );
}
