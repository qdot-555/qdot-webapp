"use client";

import { useState } from "react";
import Link from "next/link";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/format-currency";
import { formatPaise, toPaise } from "@/lib/billing/calc";
import { PAYMENT_MODES, paymentModeLabel } from "@/lib/billing/types";
import { useBillingPayments } from "@/components/billing/hooks";
import { formatDate } from "@/components/billing/format";

export default function BillingPaymentsPage() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [mode, setMode] = useState("");
  const { data, isLoading, error } = useBillingPayments({
    from: from || undefined,
    to: to || undefined,
    mode: mode || undefined,
  });

  const total = formatPaise((data ?? []).reduce((acc, p) => acc + toPaise(p.amount), 0));

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Payments received</h2>

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-muted-foreground">
          From
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 w-40" />
        </label>
        <label className="text-xs text-muted-foreground">
          To
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 w-40" />
        </label>
        <label className="text-xs text-muted-foreground">
          Mode
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value)}
            className="mt-1 block h-9 w-40 rounded-md border bg-background px-2 text-sm text-foreground"
          >
            <option value="">All modes</option>
            {PAYMENT_MODES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {data && data.length > 0 && (
        <p className="text-sm text-muted-foreground">
          {data.length} payment{data.length === 1 ? "" : "s"} · Total{" "}
          <strong className="text-foreground">{formatCurrency(total)}</strong>
        </p>
      )}

      {error ? (
        <p className="text-sm text-destructive">{(error as Error).message}</p>
      ) : isLoading ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : data && data.length > 0 ? (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-2">Date</th>
                <th className="px-4 py-2">Invoice</th>
                <th className="px-4 py-2">Customer</th>
                <th className="px-4 py-2">Mode</th>
                <th className="px-4 py-2">Reference</th>
                <th className="px-4 py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {data.map((p) => (
                <tr key={p.id} className="hover:bg-muted/30">
                  <td className="px-4 py-2">{formatDate(p.paidOn)}</td>
                  <td className="px-4 py-2">
                    <Link href={`/billing/invoices/${p.documentId}`} className="font-medium text-primary hover:underline">
                      {p.documentNumber}
                    </Link>
                  </td>
                  <td className="px-4 py-2">{p.customerName}</td>
                  <td className="px-4 py-2">{paymentModeLabel(p.mode)}</td>
                  <td className="px-4 py-2 text-muted-foreground">{p.reference || "—"}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{formatCurrency(p.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed p-10 text-center">
          <p className="font-medium">No payments here</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Record a payment from an invoice and it shows up here.
          </p>
        </div>
      )}
    </div>
  );
}
