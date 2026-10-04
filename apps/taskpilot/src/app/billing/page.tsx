"use client";

import Link from "next/link";
import { AlertTriangle, FileText, IndianRupee, Plus, ScrollText, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DocumentTable } from "@/components/billing/DocumentTable";
import { useBillingSummary } from "@/components/billing/hooks";
import { formatCurrency } from "@/lib/format-currency";

function Tile({
  label,
  value,
  sub,
  icon: Icon,
  tone,
  href,
}: {
  label: string;
  value: string;
  sub?: string;
  icon: typeof FileText;
  tone: string;
  href?: string;
}) {
  const body = (
    <div className="h-full rounded-xl border bg-card p-4 transition-colors hover:bg-muted/30">
      <div className="flex items-center justify-between">
        <span className="text-sm text-muted-foreground">{label}</span>
        <span className={`grid h-8 w-8 place-items-center rounded-lg ${tone}`}>
          <Icon className="h-4 w-4" aria-hidden />
        </span>
      </div>
      <div className="mt-2 text-2xl font-semibold tabular-nums tracking-tight">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export default function BillingDashboardPage() {
  const { data, isLoading, error } = useBillingSummary();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">
          Overview {data?.fy && <span className="text-muted-foreground">· FY {data.fy}</span>}
        </h2>
        <div className="flex gap-2">
          <Button asChild variant="outline">
            <Link href="/billing/quotations/new">
              <Plus className="mr-1.5 h-4 w-4" /> Quotation
            </Link>
          </Button>
          <Button asChild>
            <Link href="/billing/invoices/new">
              <Plus className="mr-1.5 h-4 w-4" /> Invoice
            </Link>
          </Button>
        </div>
      </div>

      {error && <p className="text-sm text-destructive">{(error as Error).message}</p>}

      {isLoading || !data ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Tile
            label="Sales this year"
            value={formatCurrency(data.summary.salesFy)}
            sub={`${data.summary.invoicesFy} invoice${data.summary.invoicesFy === 1 ? "" : "s"} · ${formatCurrency(data.summary.salesMonth)} this month`}
            icon={FileText}
            tone="bg-blue-100 text-blue-600 dark:bg-blue-950 dark:text-blue-400"
            href="/billing/invoices"
          />
          <Tile
            label="Received this year"
            value={formatCurrency(data.summary.receivedFy)}
            sub={`GST billed ${formatCurrency(data.summary.taxFy)}`}
            icon={Wallet}
            tone="bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400"
            href="/billing/payments"
          />
          <Tile
            label="To collect"
            value={formatCurrency(data.summary.outstanding)}
            sub="Unpaid across all years"
            icon={IndianRupee}
            tone="bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400"
            href="/billing/invoices?status=unpaid&fy="
          />
          <Tile
            label="Overdue"
            value={formatCurrency(data.summary.overdue)}
            sub={`${data.summary.overdueCount} invoice${data.summary.overdueCount === 1 ? "" : "s"} past due`}
            icon={AlertTriangle}
            tone="bg-red-100 text-red-600 dark:bg-red-950 dark:text-red-400"
            href="/billing/invoices?status=overdue&fy="
          />
        </div>
      )}

      {data && data.summary.openQuotations > 0 && (
        <Link
          href="/billing/quotations?status=open"
          className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3 text-sm hover:bg-muted/30"
        >
          <ScrollText className="h-4 w-4 text-muted-foreground" />
          <span>
            {data.summary.openQuotations} open quotation
            {data.summary.openQuotations === 1 ? "" : "s"} worth{" "}
            <strong>{formatCurrency(data.summary.openQuotationValue)}</strong>
          </span>
        </Link>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Recent invoices</h3>
          <Link href="/billing/invoices" className="text-sm text-primary hover:underline">
            View all
          </Link>
        </div>
        {data && data.recent.length === 0 ? (
          <div className="rounded-xl border border-dashed p-10 text-center">
            <p className="font-medium">No invoices yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Create your first GST invoice — tax is worked out for you from the place of supply.
            </p>
            <Button asChild className="mt-4">
              <Link href="/billing/invoices/new">
                <Plus className="mr-1.5 h-4 w-4" /> Create invoice
              </Link>
            </Button>
          </div>
        ) : data ? (
          <DocumentTable documents={data.recent} />
        ) : null}
      </section>
    </div>
  );
}
