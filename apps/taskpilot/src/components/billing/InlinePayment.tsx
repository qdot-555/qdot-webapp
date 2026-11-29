"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/lib/format-currency";
import { formatPaise, parseScaled, toPaise } from "@/lib/billing/calc";
import { todayIst } from "@/lib/billing/types";
import { PaymentModeChips } from "./PaymentModeChips";

export interface InlinePaymentState {
  on: boolean;
  fullyPaid: boolean;
  amount: string;
  paidOn: string;
  mode: string;
  reference: string;
}

export const inlinePaymentDefaults = (): InlinePaymentState => ({
  on: false,
  fullyPaid: true,
  amount: "",
  paidOn: todayIst(),
  mode: "upi",
  reference: "",
});

/** The payment as the document input takes it, or null when none is added. */
export function inlinePaymentInput(p: InlinePaymentState, total: string) {
  if (!p.on) return null;
  return {
    amount: p.fullyPaid ? total : p.amount.trim(),
    paidOn: p.paidOn,
    mode: p.mode,
    reference: p.reference,
    notes: "",
  };
}

/** Money received as the invoice is raised, the way a counter sale is billed. */
export function InlinePayment({
  value,
  onChange,
  total,
  currency = "INR",
}: {
  value: InlinePaymentState;
  onChange: (next: InlinePaymentState) => void;
  total: string;
  currency?: string;
}) {
  const set = (patch: Partial<InlinePaymentState>) => onChange({ ...value, ...patch });
  const typed = value.amount.trim() || "0";
  const pendingAfter =
    value.on && !value.fullyPaid && parseScaled(typed, 2) !== null
      ? Math.max(0, toPaise(total) - toPaise(typed))
      : null;

  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm font-semibold">
          <Checkbox checked={value.on} onCheckedChange={(v) => set({ on: v === true })} />
          Add payment
          <span className="font-normal text-muted-foreground">(money received now)</span>
        </label>
        {value.on && (
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={value.fullyPaid} onCheckedChange={(v) => set({ fullyPaid: v === true })} />
            Mark as fully paid
          </label>
        )}
      </div>
      {value.on && (
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <label className="block text-sm font-medium">
            Amount received
            <Input
              className="mt-1"
              inputMode="decimal"
              placeholder="0.00"
              disabled={value.fullyPaid}
              value={value.fullyPaid ? total : value.amount}
              onChange={(e) => set({ amount: e.target.value })}
            />
            {pendingAfter !== null && (
              <span className="mt-1 block text-xs font-normal text-muted-foreground">
                Pending after this{" "}
                <span className="text-red-600">{formatCurrency(formatPaise(pendingAfter), currency)}</span>
              </span>
            )}
          </label>
          <label className="block text-sm font-medium">
            Payment date
            <Input type="date" className="mt-1" value={value.paidOn} onChange={(e) => set({ paidOn: e.target.value })} />
          </label>
          <label className="block text-sm font-medium">
            Reference <span className="font-normal text-muted-foreground">(UTR, cheque no.)</span>
            <Input
              className="mt-1"
              value={value.reference}
              onChange={(e) => set({ reference: e.target.value })}
              maxLength={100}
            />
          </label>
          <div className="md:col-span-3">
            <div className="mb-1.5 text-sm font-medium">Payment type</div>
            <PaymentModeChips value={value.mode} onChange={(mode) => set({ mode })} />
          </div>
        </div>
      )}
    </div>
  );
}
