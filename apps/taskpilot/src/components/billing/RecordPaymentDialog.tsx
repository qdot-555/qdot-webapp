"use client";

import { useState } from "react";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { formatCurrency } from "@/lib/format-currency";
import { toPaise, formatPaise } from "@/lib/billing/calc";
import { balanceDue, todayIst, type BillingDocumentSummary } from "@/lib/billing/types";
import { billingPaymentInputSchema } from "@/lib/billing/validation";
import { PaymentModeChips } from "./PaymentModeChips";
import { formatDate } from "./format";
import { useRecordPayment } from "./hooks";

type PayableDoc = Pick<
  BillingDocumentSummary,
  "id" | "number" | "issueDate" | "total" | "amountPaid" | "customer"
> & { currency?: string };

/**
 * A side drawer for money received against one invoice.
 *
 * The form starts from the balance due when it mounts, so the caller keys it on
 * the amount paid: after a payment it comes back with the new balance.
 */
export function RecordPaymentDialog({
  doc,
  open,
  onOpenChange,
}: {
  doc: PayableDoc;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const currency = doc.currency || "INR";
  const due = balanceDue(doc);
  const [amount, setAmount] = useState(due);
  const [paidOn, setPaidOn] = useState(todayIst());
  const [mode, setMode] = useState<string>("upi");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const record = useRecordPayment(doc.id);

  const typed = /^\d{1,12}(\.\d{1,2})?$/.test(amount.trim()) ? toPaise(amount.trim()) : 0;
  const pendingAfter = formatPaise(Math.max(toPaise(due) - typed, 0));

  const submit = async () => {
    setError(null);
    const parsed = billingPaymentInputSchema.safeParse({ amount: amount.trim(), paidOn, mode, reference, notes });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the payment");
      return;
    }
    if (toPaise(parsed.data.amount) > toPaise(due)) {
      setError(`The balance due is ${formatCurrency(due, currency)}.`);
      return;
    }
    try {
      await record.mutateAsync(parsed.data);
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not record the payment");
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 sm:max-w-md">
        <SheetHeader className="border-b">
          <SheetTitle>
            Invoice · {doc.number} · {formatDate(doc.issueDate)}
          </SheetTitle>
          <SheetDescription className="flex items-center justify-between gap-2">
            <span className="truncate">Payment details · {doc.customer?.name}</span>
            <span className="shrink-0 font-semibold text-red-600">Balance {formatCurrency(due, currency)}</span>
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          <label className="block text-sm font-medium">
            Amount to be recorded ({currency})
            <Input
              className="mt-1 text-base"
              inputMode="decimal"
              value={amount}
              autoFocus
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          <div className="grid grid-cols-2 gap-3 rounded-lg bg-muted/40 p-3 text-sm">
            <div>
              <div className="text-xs text-muted-foreground">Total amount</div>
              <div className="font-medium tabular-nums">{formatCurrency(doc.total, currency)}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Pending after this</div>
              <div className="font-medium tabular-nums text-red-600">{formatCurrency(pendingAfter, currency)}</div>
            </div>
          </div>
          <label className="block text-sm font-medium">
            Payment date
            <Input
              type="date"
              className="mt-1"
              value={paidOn}
              min={doc.issueDate}
              max={todayIst()}
              onChange={(e) => setPaidOn(e.target.value)}
            />
          </label>
          <div className="space-y-1.5">
            <div className="text-sm font-medium">Payment type</div>
            <PaymentModeChips value={mode} onChange={setMode} />
          </div>
          <label className="block text-sm font-medium">
            Reference <span className="font-normal text-muted-foreground">(UTR, cheque no.)</span>
            <Input className="mt-1" value={reference} maxLength={100} onChange={(e) => setReference(e.target.value)} />
          </label>
          <label className="block text-sm font-medium">
            Notes
            <Input className="mt-1" value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} />
          </label>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>

        <SheetFooter className="border-t sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={record.isPending}>
            {record.isPending && <LoadingSpinner size="sm" className="mr-1.5" />}
            Record payment
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
