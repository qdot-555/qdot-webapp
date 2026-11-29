"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Clock, Download, IndianRupee, Plus, TrendingUp, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/format-currency";
import { formatPaise, scaleToInrPaise, toPaise } from "@/lib/billing/calc";
import { PAYMENT_MODES, paymentModeLabel, todayIst } from "@/lib/billing/types";
import {
  useBillingPayments,
  useBillingSettings,
  useBillingSummary,
  useDownloadPdf,
  useIsDocumentDownloading,
} from "@/components/billing/hooks";
import { formatDate } from "@/components/billing/format";

function monthBounds(today = todayIst()) {
  const [year, month] = today.split("-");
  const last = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();
  return { from: `${year}-${month}-01`, to: `${year}-${month}-${String(last).padStart(2, "0")}` };
}

export default function BillingPaymentsPage() {
  const canEdit = useBillingSettings().data?.canEdit ?? false;
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [mode, setMode] = useState("");
  const month = useMemo(() => monthBounds(), []);
  const summary = useBillingSummary();
  const monthPayments = useBillingPayments(month);
  const { data, isLoading, error } = useBillingPayments({
    from: from || undefined,
    to: to || undefined,
    mode: mode || undefined,
  });

  const monthTotal = formatPaise(
    (monthPayments.data ?? []).reduce((acc, p) => acc + scaleToInrPaise(toPaise(p.amount), p.exchangeRate), 0)
  );
  const listed = formatPaise(
    (data ?? []).reduce((acc, p) => acc + scaleToInrPaise(toPaise(p.amount), p.exchangeRate), 0)
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Payments & receipts</h2>
          <p className="text-sm text-muted-foreground">
            Reconcile customer bank transfers, UPI transactions, and cash.
          </p>
        </div>
        {canEdit && (
          <Button asChild>
            <Link href="/billing/invoices?status=unpaid&fy=">
              <Plus className="mr-1.5 h-4 w-4" /> Record payment
            </Link>
          </Button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Metric
          label="Received this month"
          value={monthPayments.data ? formatCurrency(monthTotal) : "—"}
          sub={`${monthPayments.data?.length ?? 0} payment${monthPayments.data?.length === 1 ? "" : "s"} recorded`}
          icon={Wallet}
          tone="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
        />
        <Metric
          label="Received this year"
          value={summary.data ? formatCurrency(summary.data.summary.receivedFy) : "—"}
          sub={summary.data ? `GST billed ${formatCurrency(summary.data.summary.taxFy)}` : "This financial year"}
          icon={TrendingUp}
          tone="bg-blue-500/10 text-blue-600 dark:text-blue-400"
        />
        <Metric
          label="Pending settlement"
          value={summary.data ? formatCurrency(summary.data.summary.outstanding) : "—"}
          sub="Unpaid across all years"
          icon={Clock}
          tone="bg-amber-500/10 text-amber-600 dark:text-amber-400"
          valueTone="text-amber-600 dark:text-amber-400"
          href="/billing/invoices?status=unpaid&fy="
        />
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
          <div className="flex gap-1.5 overflow-x-auto">
            <ModeChip active={mode === ""} onClick={() => setMode("")}>
              All modes
            </ModeChip>
            {PAYMENT_MODES.map((m) => (
              <ModeChip key={m.value} active={mode === m.value} onClick={() => setMode(m.value)}>
                {m.label}
              </ModeChip>
            ))}
          </div>
          <label className="text-xs text-muted-foreground">
            From
            <Input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className="mt-1 w-36" />
          </label>
          <label className="text-xs text-muted-foreground">
            To
            <Input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="mt-1 w-36" />
          </label>
        </div>

        {error ? (
          <p className="p-4 text-sm text-destructive">{(error as Error).message}</p>
        ) : isLoading ? (
          <Skeleton className="m-4 h-64 rounded-xl" />
        ) : data && data.length > 0 ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/40 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Customer</th>
                    <th className="px-4 py-2.5">Invoice</th>
                    <th className="px-4 py-2.5">Mode</th>
                    <th className="px-4 py-2.5">Reference</th>
                    <th className="px-4 py-2.5 text-right">Amount</th>
                    <th className="px-4 py-2.5 text-center w-20">Invoice PDF</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.map((p) => (
                    <tr key={p.id} className="hover:bg-muted/40">
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums">{formatDate(p.paidOn)}</td>
                      <td className="px-4 py-3 font-medium">{p.customerName}</td>
                      <td className="px-4 py-3">
                        <Link href={`/billing/invoices/${p.documentId}`} className="font-medium text-primary hover:underline">
                          {p.documentNumber}
                        </Link>
                      </td>
                      <td className="px-4 py-3">{paymentModeLabel(p.mode)}</td>
                      <td className="px-4 py-3 text-muted-foreground">{p.reference || "—"}</td>
                      <td className="px-4 py-3 text-right font-medium tabular-nums">{formatCurrency(p.amount, p.currency)}</td>
                      <td className="px-4 py-3 text-center">
                        <PaymentInvoiceDownloadButton
                          documentId={p.documentId}
                          documentNumber={p.documentNumber}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t px-4 py-2.5 text-sm text-muted-foreground">
              {data.length} payment{data.length === 1 ? "" : "s"} in this view ·{" "}
              <strong className="text-foreground tabular-nums">{formatCurrency(listed)}</strong>
            </p>
          </>
        ) : (
          <div className="flex flex-col items-start gap-3 p-8 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium">No receipts in this view</p>
              <p className="mt-1 max-w-xl text-sm text-muted-foreground">
                Record a payment against an unpaid invoice. Bank, UPI, and cash receipts show up here.
              </p>
            </div>
            {canEdit && (
              <Button asChild>
                <Link href="/billing/invoices?status=unpaid&fy=">
                  <IndianRupee className="mr-1.5 h-4 w-4" /> Record a payment
                </Link>
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Metric({
  label,
  value,
  sub,
  icon: Icon,
  tone,
  valueTone,
  href,
}: {
  label: string;
  value: string;
  sub: string;
  icon: typeof Wallet;
  tone: string;
  valueTone?: string;
  href?: string;
}) {
  const body = (
    <div className="h-full rounded-xl border bg-card p-4 transition-colors hover:bg-muted/30">
      <div className="flex items-center justify-between">
        <span className="text-sm text-muted-foreground">{label}</span>
        <span className={cn("grid h-8 w-8 place-items-center rounded-lg", tone)}>
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <div className={cn("mt-3 text-2xl font-bold tabular-nums tracking-tight", valueTone)}>{value}</div>
      <p className="mt-1 text-xs text-muted-foreground">{sub}</p>
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

function ModeChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold",
        active ? "border-border bg-muted text-foreground" : "border-transparent text-muted-foreground hover:bg-muted/60"
      )}
    >
      {children}
    </button>
  );
}

function PaymentInvoiceDownloadButton({
  documentId,
  documentNumber,
}: {
  documentId: string;
  documentNumber: string;
}) {
  const isDownloading = useIsDocumentDownloading(documentId);
  const downloadPdf = useDownloadPdf();

  return (
    <Button
      variant="ghost"
      size="icon"
      className="h-7 w-7"
      title={`Download PDF for ${documentNumber}`}
      aria-label={`Download PDF for ${documentNumber}`}
      disabled={isDownloading}
      onClick={() =>
        downloadPdf.mutate({
          doc: { id: documentId, number: documentNumber },
          copies: ["original"],
        })
      }
    >
      {isDownloading ? (
        <LoadingSpinner size="sm" className="text-primary" />
      ) : (
        <Download className="h-4 w-4 text-muted-foreground" />
      )}
    </Button>
  );
}
