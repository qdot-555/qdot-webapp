import { cn } from "@/lib/utils";
import { CHALLAN_STATUS_LABEL, isReturnOverdue, type ChallanStatus } from "@/lib/billing/challan";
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

const CHALLAN_TONE: Record<ChallanStatus, string> = {
  draft: TONE.draft,
  open: TONE.open,
  delivered: "border border-violet-500/30 bg-violet-500/10 text-violet-600 dark:text-violet-400",
  returned: "border border-slate-400/30 bg-slate-400/10 text-slate-600 dark:text-slate-300",
  converted: TONE.converted,
  cancelled: TONE.cancelled,
};

export function StatusBadge({
  doc,
  className,
}: {
  doc: Pick<BillingDocumentSummary, "docType" | "status" | "total" | "amountPaid" | "dueDate"> &
    Partial<Pick<BillingDocumentSummary, "netAdjustment" | "returnable">>;
  className?: string;
}) {
  if (doc.docType === "delivery_challan") {
    const status = doc.status as ChallanStatus;
    const overdue = isReturnOverdue(doc);
    return (
      <span
        className={cn(
          "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap",
          overdue ? TONE.overdue : CHALLAN_TONE[status] ?? TONE.open,
          className
        )}
      >
        {overdue ? "Return overdue" : CHALLAN_STATUS_LABEL[status] ?? doc.status}
      </span>
    );
  }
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
