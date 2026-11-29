"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Eye, FileCode, FileSpreadsheet, FileText, IndianRupee, MoreHorizontal, Plus, Search, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/format-currency";
import { toPaise, formatPaise, scaleToInrPaise } from "@/lib/billing/calc";
import { DEFAULT_CURRENCY, normalizeCurrencyCode } from "@/lib/billing/currencies";
import { currentIndianFyKey } from "@/lib/fy/indian";
import { challanInfo } from "@/lib/billing/challan";
import {
  DOC_TYPE_BASE,
  DOC_TYPE_LABEL,
  balanceDue,
  paymentModeLabel,
  paymentStatus,
  type BillingDocType,
  type BillingDocumentSummary,
} from "@/lib/billing/types";
import { DocumentPreviewDialog } from "./DocumentPreviewDialog";
import { RecordPaymentDialog } from "./RecordPaymentDialog";
import { EditDateDialog } from "./EditDateDialog";
import { StatusBadge } from "./StatusBadge";
import { formatDate } from "./format";
import { toast } from "sonner";
import {
  useBillingDocuments,
  useBillingSettings,
  useDownloadPdf,
  useDuplicateDocument,
  useExportDocument,
  useIsDocumentDownloading,
  type DocumentCounts,
} from "./hooks";

type Tab = { value: string; label: string; count: keyof DocumentCounts };

const NOTE_TABS: Tab[] = [
  { value: "", label: "All", count: "all" },
  { value: "active", label: "Issued", count: "active" },
  { value: "cancelled", label: "Cancelled", count: "cancelled" },
  { value: "draft", label: "Drafts", count: "draft" },
];

const LIST_TITLE: Record<BillingDocType, string> = {
  invoice: "Sales",
  quotation: "Quotations",
  credit_note: "Credit notes",
  debit_note: "Debit notes",
  delivery_challan: "Delivery challans",
};

const NUMBER_HEADING: Record<BillingDocType, string> = {
  invoice: "Bill #",
  quotation: "Quote #",
  credit_note: "Note #",
  debit_note: "Note #",
  delivery_challan: "Challan #",
};

const TABS: Record<BillingDocType, Tab[]> = {
  invoice: [
    { value: "", label: "All", count: "all" },
    { value: "unpaid", label: "Pending", count: "unpaid" },
    { value: "partial", label: "Partially paid", count: "partial" },
    { value: "overdue", label: "Overdue", count: "overdue" },
    { value: "paid", label: "Paid", count: "paid" },
    { value: "cancelled", label: "Cancelled", count: "cancelled" },
    { value: "draft", label: "Drafts", count: "draft" },
  ],
  quotation: [
    { value: "", label: "All", count: "all" },
    { value: "open", label: "Open", count: "open" },
    { value: "converted", label: "Converted", count: "converted" },
    { value: "declined", label: "Declined", count: "declined" },
    { value: "cancelled", label: "Cancelled", count: "cancelled" },
    { value: "draft", label: "Drafts", count: "draft" },
  ],
  credit_note: NOTE_TABS,
  debit_note: NOTE_TABS,
  delivery_challan: [
    { value: "", label: "All", count: "all" },
    { value: "open", label: "Open", count: "open" },
    { value: "delivered", label: "Delivered", count: "delivered" },
    { value: "to_return", label: "To come back", count: "toReturn" },
    { value: "returned", label: "Returned", count: "returned" },
    { value: "converted", label: "Invoiced", count: "converted" },
    { value: "cancelled", label: "Cancelled", count: "cancelled" },
    { value: "draft", label: "Drafts", count: "draft" },
  ],
};

const PAGE_SIZE = 25;

/** The most rows the documents API returns for one list. */
const ROW_LIMIT = 500;

/** The current year and the three before it, newest first. */
function fyOptions() {
  const start = Number(currentIndianFyKey().slice(0, 4));
  return [0, 1, 2, 3].map((back) => {
    const y = start - back;
    return `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
  });
}

function timeAgo(iso: string) {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "";
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} month${months === 1 ? "" : "s"} ago`;
  const years = Math.floor(days / 365);
  return `${years} year${years === 1 ? "" : "s"} ago`;
}

export function DocumentList({ type }: { type: BillingDocType }) {
  const router = useRouter();
  const params = useSearchParams();
  const status = params.get("status") ?? "";
  const [q, setQ] = useState(params.get("q") ?? "");
  const [debouncedQ, setDebouncedQ] = useState(q);
  // From the URL, so a reload or a link keeps it. `?fy=` (empty) is all years:
  // the dashboard's "To collect" and "Overdue" count unpaid invoices from every year.
  const fy = params.get("fy") ?? currentIndianFyKey();
  const [pageWanted, setPage] = useState(0);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [paying, setPaying] = useState<BillingDocumentSummary | null>(null);
  const [editingDateDoc, setEditingDateDoc] = useState<BillingDocumentSummary | null>(null);
  const duplicate = useDuplicateDocument();
  const downloadPdf = useDownloadPdf();
  const exportDoc = useExportDocument();

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  // A new filter starts from the first page.
  const filterKey = `${status}|${debouncedQ}|${fy}`;
  const [pageFor, setPageFor] = useState(filterKey);
  if (pageFor !== filterKey) {
    setPageFor(filterKey);
    setPage(0);
  }

  const { data, isLoading, error } = useBillingDocuments(type, {
    status: status || undefined,
    q: debouncedQ || undefined,
    fy: fy || undefined,
  });
  const canEdit = useBillingSettings().data?.canEdit ?? false;

  const base = DOC_TYPE_BASE[type];
  const label = DOC_TYPE_LABEL[type];
  /** Change one filter in the URL and keep the others. */
  const setFilter = (key: "status" | "fy", value: string) => {
    const next = new URLSearchParams(params.toString());
    if (key === "status" && !value) next.delete("status");
    else next.set(key, value);
    if (debouncedQ) next.set("q", debouncedQ);
    else next.delete("q");
    const query = next.toString();
    router.replace(query ? `${base}?${query}` : base);
  };
  const isInvoice = type === "invoice";
  const isChallanList = type === "delivery_challan";
  const documents = data?.documents ?? [];
  const counts = data?.counts ?? {};

  const live = documents.filter((d) => d.status !== "cancelled" && d.status !== "draft");
  const liveCurrencies = new Set(live.map((d) => normalizeCurrencyCode(d.currency)));
  const summaryCurrency = liveCurrencies.size === 1 ? [...liveCurrencies][0] : DEFAULT_CURRENCY;
  const convert = liveCurrencies.size === 1 ? (p: number) => p : scaleToInrPaise;
  const totalP = live.reduce((acc, d) => acc + convert(toPaise(d.total), d.exchangeRate), 0);
  const paidP = live.reduce(
    (acc, d) => acc + convert(Math.min(toPaise(d.amountPaid), toPaise(d.total)), d.exchangeRate),
    0
  );
  const pendingP = live.reduce((acc, d) => acc + convert(toPaise(balanceDue(d)), d.exchangeRate), 0);

  const pages = Math.max(1, Math.ceil(documents.length / PAGE_SIZE));
  // Rows can leave the list under a page (paid off, cancelled): stay on the
  // last page there is rather than an empty one past the end.
  const page = Math.min(pageWanted, pages - 1);
  const shown = documents.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);

  // The API returns the latest ROW_LIMIT; the tab count is over all of them.
  const tabCount = counts[TABS[type].find((t) => t.value === status)?.count ?? "all"];
  const truncated = documents.length >= ROW_LIMIT && tabCount !== undefined && tabCount > documents.length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{LIST_TITLE[type]}</h2>
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <Link href="/billing/settings">Document settings</Link>
          </Button>
          {canEdit && (
            <Button asChild>
              <Link href={`${base}/new`}>
                <Plus className="mr-1.5 h-4 w-4" /> Create {label.toLowerCase()}
              </Link>
            </Button>
          )}
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {TABS[type].map((tab) => {
          const n = counts[tab.count];
          const active = status === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              onClick={() => setFilter("status", tab.value)}
              className={cn(
                "inline-flex items-center whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                active
                  ? "border-border bg-muted text-foreground"
                  : "border-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground"
              )}
            >
              {tab.label}
              {n !== undefined && (
                <span className="ml-1.5 rounded-full bg-background px-1.5 py-0.5 text-[10px] tabular-nums text-primary">
                  {n}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[14rem] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by transaction, customer, phone, GSTIN…"
            className="pl-8"
            aria-label="Search"
          />
        </div>
        <SearchableSelect
          aria-label="Financial year"
          className="w-36"
          value={fy}
          onValueChange={(v) => setFilter("fy", v)}
          options={[
            ...fyOptions().map((k) => ({ value: k, label: `FY ${k.slice(2)}`, keywords: [k] })),
            { value: "", label: "All years" },
          ]}
          searchPlaceholder="Year…"
        />
      </div>

      {error ? (
        <p className="text-sm text-destructive">{(error as Error).message}</p>
      ) : isLoading ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : documents.length > 0 ? (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 text-right font-medium">Amount</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                {isInvoice && <th className="px-4 py-2.5 font-medium">Mode</th>}
                {isChallanList && <th className="px-4 py-2.5 font-medium">Purpose</th>}
                <th className="px-4 py-2.5 font-medium">{NUMBER_HEADING[type]}</th>
                <th className="px-4 py-2.5 font-medium">Customer</th>
                <th className="px-4 py-2.5 font-medium">Date</th>
                <th className="px-4 py-2.5 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {shown.map((d) => {
                const due = balanceDue(d);
                const payable = isInvoice && canEdit && d.status === "active" && Number(due) > 0;
                const draft = d.status === "draft";
                return (
                  <tr key={d.id} className="hover:bg-muted/30">
                    <td className="whitespace-nowrap px-4 py-2.5 text-right">
                      <div className="font-medium tabular-nums">{formatCurrency(d.total, d.currency)}</div>
                      {isInvoice && d.status === "active" && Number(due) > 0 && (
                        <div className="text-xs tabular-nums text-red-600 dark:text-red-400">
                          {formatCurrency(due, d.currency)} {paymentStatus(d) === "overdue" ? "overdue" : "pending"}
                        </div>
                      )}
                      {draft && <div className="text-xs text-muted-foreground">Unposted draft</div>}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge doc={d} />
                    </td>
                    {isInvoice && (
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {d.lastPaymentMode ? paymentModeLabel(d.lastPaymentMode) : "—"}
                      </td>
                    )}
                    {isChallanList && (
                      <td className="max-w-[12rem] px-4 py-2.5 text-muted-foreground">
                        <div className="truncate">{challanInfo(d.challanType).label}</div>
                        {d.returnable && (
                          <div className="text-xs">{d.dueDate ? `Back by ${formatDate(d.dueDate)}` : "Returnable"}</div>
                        )}
                      </td>
                    )}
                    <td className="whitespace-nowrap px-4 py-2.5 font-medium">
                      <Link href={`${base}/${d.id}`} className="text-primary hover:underline">
                        {draft ? "Draft" : d.number}
                      </Link>
                    </td>
                    <td className="max-w-[16rem] px-4 py-2.5">
                      <div className="truncate">{d.customer?.name}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {d.customer?.phone || d.customer?.gstin || ""}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <div>{formatDate(d.issueDate)}</div>
                      <div className="text-xs text-muted-foreground">{timeAgo(d.createdAt)}</div>
                    </td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-right">
                      {payable && (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Record payment for ${d.number}`}
                          title="Record payment"
                          onClick={() => setPaying(d)}
                        >
                          <IndianRupee className="h-4 w-4 text-emerald-600" />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`View ${draft ? "draft" : d.number}`}
                        title="View"
                        onClick={() => setPreviewId(d.id)}
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                      {!draft && (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Send ${draft ? "draft" : d.number}`}
                          title="Send by email or WhatsApp"
                          onClick={() => setPreviewId(d.id)}
                        >
                          <Send className="h-4 w-4" />
                        </Button>
                      )}
                      <DocumentRowActions
                        d={d}
                        base={base}
                        label={label}
                        type={type}
                        canEdit={canEdit}
                        duplicate={duplicate}
                        router={router}
                        setEditingDateDoc={setEditingDateDoc}
                        downloadPdf={downloadPdf}
                        exportDoc={exportDoc}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm">
            <div className="flex flex-wrap gap-6">
              <LedgerStat label="Total" value={formatCurrency(formatPaise(totalP), summaryCurrency)} />
              {isInvoice && (
                <>
                  <LedgerStat
                    label="Paid"
                    value={formatCurrency(formatPaise(paidP), summaryCurrency)}
                    tone="text-emerald-700 dark:text-emerald-400"
                  />
                  <LedgerStat
                    label="Pending"
                    value={formatCurrency(formatPaise(pendingP), summaryCurrency)}
                    tone="text-red-600 dark:text-red-400"
                  />
                </>
              )}
            </div>
            {pages > 1 && (
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Previous page"
                  disabled={page === 0}
                  onClick={() => setPage(page - 1)}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="tabular-nums">
                  {page + 1}/{pages}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Next page"
                  disabled={page >= pages - 1}
                  onClick={() => setPage(page + 1)}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            )}
          </div>
          {truncated && (
            <p className="border-t px-4 py-2 text-xs text-muted-foreground">
              Showing the latest {documents.length} of {tabCount}; the totals are for these. Narrow by year or
              search to see older ones.
            </p>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed p-10 text-center">
          <p className="font-medium">No {label.toLowerCase()}s here</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {status || debouncedQ
              ? "Try another filter."
              : fy
                ? `Nothing in FY ${fy} yet. Pick another year, or create one.`
                : `Create your first ${label.toLowerCase()} to see it here.`}
          </p>
        </div>
      )}

      <DocumentPreviewDialog
        id={previewId}
        open={!!previewId}
        onOpenChange={(o) => !o && setPreviewId(null)}
        canEdit={canEdit}
      />
      {paying && (
        <RecordPaymentDialog
          key={`${paying.id}:${paying.amountPaid}`}
          doc={paying}
          open
          onOpenChange={(o) => !o && setPaying(null)}
        />
      )}
      {editingDateDoc && (
        <EditDateDialog
          doc={editingDateDoc}
          open={!!editingDateDoc}
          onOpenChange={(o) => !o && setEditingDateDoc(null)}
        />
      )}
    </div>
  );
}

function LedgerStat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div>
      <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={cn("font-semibold tabular-nums", tone)}>{value}</div>
    </div>
  );
}

function DocumentRowActions({
  d,
  base,
  label,
  type,
  canEdit,
  duplicate,
  router,
  setEditingDateDoc,
  downloadPdf,
  exportDoc,
}: {
  d: BillingDocumentSummary;
  base: string;
  label: string;
  type: BillingDocType;
  canEdit: boolean;
  duplicate: ReturnType<typeof useDuplicateDocument>;
  router: ReturnType<typeof useRouter>;
  setEditingDateDoc: (doc: BillingDocumentSummary) => void;
  downloadPdf: ReturnType<typeof useDownloadPdf>;
  exportDoc: ReturnType<typeof useExportDocument>;
}) {
  const isDownloading = useIsDocumentDownloading(d.id);
  const draft = d.status === "draft";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="More actions"
          aria-busy={isDownloading}
          className="relative"
        >
          {isDownloading ? (
            <LoadingSpinner size="sm" className="text-primary" />
          ) : (
            <MoreHorizontal className="h-4 w-4" />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem asChild>
          <Link href={`${base}/${d.id}`}>Open</Link>
        </DropdownMenuItem>
        {canEdit && (draft || ["active", "open", "declined", "delivered"].includes(d.status)) && (
          <DropdownMenuItem asChild>
            <Link href={`${base}/${d.id}/edit`}>Edit</Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          disabled={isDownloading}
          onClick={() =>
            downloadPdf.mutate({
              doc: d,
              copies: type === "delivery_challan" && !draft ? ["original", "transport", "supplier"] : ["original"],
            })
          }
        >
          <FileText className="mr-2 h-4 w-4 text-muted-foreground" />
          Download PDF
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={`${base}/${d.id}?print=1`}>Print preview</Link>
        </DropdownMenuItem>
        {type !== "quotation" && type !== "delivery_challan" && d.status !== "draft" && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-[11px] font-normal text-muted-foreground">
              GST Compliance & Exports
            </DropdownMenuLabel>
            <DropdownMenuItem
              disabled={isDownloading}
              onClick={() => exportDoc.mutate({ doc: d, format: "excel" })}
            >
              <FileSpreadsheet className="mr-2 h-4 w-4 text-emerald-600" />
              Download GST Excel (.xlsx)
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={isDownloading}
              onClick={() => exportDoc.mutate({ doc: d, format: "json", kind: "einvoice" })}
            >
              <FileCode className="mr-2 h-4 w-4 text-blue-600" />
              Download e-Invoice JSON
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={isDownloading}
              onClick={() => exportDoc.mutate({ doc: d, format: "json", kind: "gstr1" })}
            >
              <FileCode className="mr-2 h-4 w-4 text-amber-600" />
              Download GSTR-1 JSON
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={isDownloading}
              onClick={() => exportDoc.mutate({ doc: d, format: "xml" })}
            >
              <FileCode className="mr-2 h-4 w-4 text-purple-600" />
              Download GST XML
            </DropdownMenuItem>
          </>
        )}
        {(canEdit && (type === "invoice" || type === "quotation" || type === "delivery_challan")) ||
        (canEdit && d.status !== "cancelled") ? (
          <DropdownMenuSeparator />
        ) : null}
        {canEdit && (type === "invoice" || type === "quotation" || type === "delivery_challan") && (
          <DropdownMenuItem
            disabled={duplicate.isPending}
            onClick={() =>
              duplicate.mutate(d.id, {
                onSuccess: (res) => {
                  toast.success(
                    res.number
                      ? `${label} duplicated as ${res.number}`
                      : `${label} duplicated`
                  );
                  router.push(`${base}/${res.id}`);
                },
              })
            }
          >
            Duplicate
          </DropdownMenuItem>
        )}
        {canEdit && d.status !== "cancelled" && (
          <DropdownMenuItem onClick={() => setEditingDateDoc(d)}>
            Edit date
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
