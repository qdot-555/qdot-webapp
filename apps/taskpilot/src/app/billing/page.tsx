"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, FileText, IndianRupee, Plus, ScrollText, Truck, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DocumentPreviewDialog } from "@/components/billing/DocumentPreviewDialog";
import { DocumentTable } from "@/components/billing/DocumentTable";
import { RecordPaymentDialog } from "@/components/billing/RecordPaymentDialog";
import { useBillingSettings, useBillingSummary } from "@/components/billing/hooks";
import { formatCurrency } from "@/lib/format-currency";
import type { BillingDocumentSummary } from "@/lib/billing/types";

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
  const canEdit = useBillingSettings().data?.canEdit ?? false;
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [paying, setPaying] = useState<BillingDocumentSummary | null>(null);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">
          Overview {data?.fy && <span className="text-muted-foreground">· FY {data.fy}</span>}
        </h2>
        {canEdit && <div className="flex gap-2">
          <Button asChild variant="outline">
            <Link href="/billing/delivery-challans/new">
              <Plus className="mr-1.5 h-4 w-4" /> Delivery challan
            </Link>
          </Button>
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
        </div>}
      </div>

      {error && <p className="text-sm text-destructive">{(error as Error).message}</p>}

      {error && !data ? null : isLoading || !data ? (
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

      {data && (data.summary.challansToReturn > 0 || data.summary.challansToInvoice > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-4 py-2.5 text-sm">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {data.summary.challansToReturn > 0 && (
              <span
                className={`inline-flex items-center gap-1.5 font-medium ${
                  data.summary.challansReturnOverdue > 0 ? "text-red-600 dark:text-red-400" : "text-violet-600 dark:text-violet-400"
                }`}
              >
                <Truck className="h-4 w-4" />
                {data.summary.challansToReturn} challan{data.summary.challansToReturn === 1 ? "" : "s"} with goods to come back
                {data.summary.challansReturnOverdue > 0 ? ` (${data.summary.challansReturnOverdue} overdue)` : ""}
              </span>
            )}
            {data.summary.challansToReturn > 0 && data.summary.challansToInvoice > 0 && (
              <span className="text-muted-foreground">·</span>
            )}
            {data.summary.challansToInvoice > 0 && (
              <span className="inline-flex items-center gap-1.5 font-medium text-amber-600 dark:text-amber-400">
                <FileText className="h-4 w-4" />
                {data.summary.challansToInvoice} delivered challan{data.summary.challansToInvoice === 1 ? "" : "s"} to invoice
              </span>
            )}
          </div>
          <Link
            href={
              data.summary.challansToReturn > 0
                ? "/billing/delivery-challans?status=to_return&fy="
                : "/billing/delivery-challans?status=delivered&fy="
            }
            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            View challans
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {data && (data.summary.overdueCount > 0 || data.summary.openQuotations > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-4 py-2.5 text-sm">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {data.summary.overdueCount > 0 && (
              <span className="inline-flex items-center gap-1.5 font-medium text-red-600 dark:text-red-400">
                <AlertTriangle className="h-4 w-4" />
                {data.summary.overdueCount} overdue invoice{data.summary.overdueCount === 1 ? "" : "s"} (
                {formatCurrency(data.summary.overdue)})
              </span>
            )}
            {data.summary.overdueCount > 0 && data.summary.openQuotations > 0 && (
              <span className="text-muted-foreground">·</span>
            )}
            {data.summary.openQuotations > 0 && (
              <span className="inline-flex items-center gap-1.5 font-medium text-amber-600 dark:text-amber-400">
                <ScrollText className="h-4 w-4" />
                {data.summary.openQuotations} open quotation{data.summary.openQuotations === 1 ? "" : "s"} worth{" "}
                {formatCurrency(data.summary.openQuotationValue)}
              </span>
            )}
          </div>
          <Link
            href={
              data.summary.overdueCount > 0
                ? "/billing/invoices?status=overdue&fy="
                : "/billing/quotations?status=open"
            }
            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            Take action
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h3 className="text-sm font-semibold">Recent invoices</h3>
          <Link href="/billing/invoices" className="text-sm font-medium text-primary hover:underline">
            View all
          </Link>
        </div>
        {data && data.recent.length === 0 ? (
          <div className="p-10 text-center">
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
          <DocumentTable
            documents={data.recent}
            canRecord={canEdit}
            onRecord={setPaying}
            onPreview={(doc) => setPreviewId(doc.id)}
          />
        ) : null}
      </section>

      <DocumentPreviewDialog
        id={previewId}
        open={!!previewId}
        onOpenChange={(open) => !open && setPreviewId(null)}
        canEdit={canEdit}
      />
      {paying && (
        <RecordPaymentDialog
          key={`${paying.id}:${paying.amountPaid}`}
          doc={paying}
          open
          onOpenChange={(open) => !open && setPaying(null)}
        />
      )}
    </div>
  );
}
