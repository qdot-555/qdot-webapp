"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FileCheck2, Plus, Search, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/format-currency";
import { currentIndianFyKey } from "@/lib/fy/indian";
import { todayIst } from "@/lib/billing/types";
import { ITC_LABEL, PURCHASE_KIND_LABEL, purchaseBalance, type PurchaseBillSummary } from "@/lib/purchases/types";
import { cn } from "@/lib/utils";
import { formatDate } from "@/components/billing/format";
import { usePurchases } from "./hooks";

const TABS = [
  { value: "", label: "All", count: "all" },
  { value: "unpaid", label: "To pay", count: "unpaid" },
  { value: "overdue", label: "Overdue", count: null },
  { value: "paid", label: "Paid", count: "paid" },
  { value: "draft", label: "Drafts", count: "draft" },
  { value: "cancelled", label: "Cancelled", count: "cancelled" },
] as const;

function StatusPill({ b, today }: { b: PurchaseBillSummary; today: string }) {
  if (b.status === "draft") return <Pill tone="muted">Draft</Pill>;
  if (b.status === "cancelled") return <Pill tone="muted">Cancelled</Pill>;
  if (b.kind !== "bill") return <Pill tone="info">{b.kind === "credit_note" ? "Credit note" : "Debit note"}</Pill>;
  // Credit from our ISD: nothing to pay.
  if (b.supplyType === "isd") return <Pill tone="info">ISD credit</Pill>;
  const due = purchaseBalance(b);
  if (due <= 0) return <Pill tone="good">Paid</Pill>;
  if (b.dueDate && b.dueDate < today) return <Pill tone="bad">Overdue</Pill>;
  return Number(b.amountPaid) > 0 ? <Pill tone="warn">Part paid</Pill> : <Pill tone="warn">To pay</Pill>;
}

function Pill({ tone, children }: { tone: "good" | "bad" | "warn" | "info" | "muted"; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2 py-0.5 text-xs font-medium",
        tone === "good" && "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
        tone === "bad" && "bg-red-500/10 text-red-700 dark:text-red-400",
        tone === "warn" && "bg-amber-500/10 text-amber-700 dark:text-amber-400",
        tone === "info" && "bg-sky-500/10 text-sky-700 dark:text-sky-400",
        tone === "muted" && "bg-muted text-muted-foreground"
      )}
    >
      {children}
    </span>
  );
}

/** Purchase bills and supplier notes, with what is left to pay and the ITC they bring. */
export function PurchaseList() {
  const router = useRouter();
  const params = useSearchParams();
  const status = params.get("status") ?? "";
  const fy = params.get("fy") ?? currentIndianFyKey();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [debouncedQ, setDebouncedQ] = useState(q);
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  const filters: Record<string, string> = { kind: "all" };
  if (status) filters.status = status;
  if (fy) filters.fy = fy;
  if (debouncedQ) filters.q = debouncedQ;
  const { data, isLoading, error } = usePurchases(filters);
  const today = todayIst();

  const setStatus = (value: string) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set("status", value);
    else next.delete("status");
    router.replace(`/billing/purchases${next.size ? `?${next.toString()}` : ""}`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Purchases</h2>
          <p className="text-sm text-muted-foreground">
            Bills from your suppliers: what you owe them, and the input tax credit they bring to GSTR-3B.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link href="/billing/purchases/gstr2b">
              <FileCheck2 className="mr-1.5 h-4 w-4" /> Match GSTR-2B
            </Link>
          </Button>
          {data?.canEdit !== false && (
            <Button asChild>
              <Link href="/billing/purchases/new">
                <Plus className="mr-1.5 h-4 w-4" /> Record purchase
              </Link>
            </Button>
          )}
        </div>
      </div>

      {data && (
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label={`Purchases in FY ${fy || "all years"}`} value={formatCurrency(data.totals.total)} />
          <Stat label="Left to pay suppliers" value={formatCurrency(data.totals.due)} tone={Number(data.totals.due) > 0 ? "warn" : undefined} />
          <Stat label="Input tax credit (eligible)" value={formatCurrency(data.totals.itc)} tone="good" />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1 overflow-x-auto rounded-lg border bg-muted/30 p-1" role="tablist" aria-label="Status">
          {TABS.map((t) => (
            <button
              key={t.value}
              role="tab"
              aria-selected={status === t.value}
              onClick={() => setStatus(t.value)}
              className={cn(
                "whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                status === t.value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t.label}
              {t.count && data ? <span className="ml-1.5 text-xs text-muted-foreground">{data.counts[t.count]}</span> : null}
            </button>
          ))}
        </div>
        <div className="relative ml-auto w-full sm:w-72">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Bill number, supplier or GSTIN"
            className="pl-8"
            aria-label="Search purchases"
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        {isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-10" />
            ))}
          </div>
        ) : error ? (
          <p className="p-6 text-sm text-destructive">{error instanceof Error ? error.message : "Could not load purchases."}</p>
        ) : !data || data.bills.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
              <ShoppingCart className="h-6 w-6 text-primary" />
            </span>
            <div>
              <p className="font-medium">{status || debouncedQ ? "Nothing matches" : "No purchases yet"}</p>
              <p className="text-sm text-muted-foreground">
                {status || debouncedQ
                  ? "Try another tab or search."
                  : "Record the bills your suppliers send, to track what you owe and claim input tax credit."}
              </p>
            </div>
            {!status && !debouncedQ && data?.canEdit !== false && (
              <Button asChild variant="outline">
                <Link href="/billing/purchases/new">Record your first purchase</Link>
              </Button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Date</th>
                  <th className="px-4 py-2.5 font-semibold">Bill no.</th>
                  <th className="px-4 py-2.5 font-semibold">Supplier</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Tax (ITC)</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Total</th>
                  <th className="px-4 py-2.5 text-right font-semibold">To pay</th>
                  <th className="px-4 py-2.5 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.bills.map((b) => {
                  const tax = Number(b.igstTotal) + Number(b.cgstTotal) + Number(b.sgstTotal) + Number(b.cessTotal);
                  return (
                    <tr
                      key={b.id}
                      className="cursor-pointer hover:bg-muted/30"
                      onClick={() => router.push(`/billing/purchases/${b.id}`)}
                    >
                      <td className="whitespace-nowrap px-4 py-3">{formatDate(b.billDate)}</td>
                      <td className="px-4 py-3">
                        <Link href={`/billing/purchases/${b.id}`} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
                          {b.billNumber}
                        </Link>
                        {b.kind !== "bill" && <div className="text-xs text-muted-foreground">{PURCHASE_KIND_LABEL[b.kind]}</div>}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium">{b.vendor.name}</div>
                        {b.vendor.gstin && <div className="font-mono text-xs text-muted-foreground">{b.vendor.gstin}</div>}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {formatCurrency(String(tax))}
                        {b.itc !== "eligible" && <div className="text-xs text-muted-foreground">{ITC_LABEL[b.itc]}</div>}
                        {b.reverseCharge && <div className="text-xs text-muted-foreground">Reverse charge</div>}
                      </td>
                      <td className="px-4 py-3 text-right font-medium tabular-nums">{formatCurrency(b.total)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {b.kind === "bill" && b.status === "active" ? formatCurrency(String(purchaseBalance(b))) : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <StatusPill b={b} today={today} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "good" | "warn" }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div
        className={cn(
          "mt-1 text-xl font-semibold tabular-nums",
          tone === "good" && "text-emerald-700 dark:text-emerald-400",
          tone === "warn" && "text-amber-700 dark:text-amber-400"
        )}
      >
        {value}
      </div>
    </div>
  );
}
