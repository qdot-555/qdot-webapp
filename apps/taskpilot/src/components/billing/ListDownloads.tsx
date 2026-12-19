"use client";

import { useState } from "react";
import { ChevronDown, FileArchive, FileSpreadsheet, FileText, ListChecks, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import { reportRanges } from "@/lib/billing/report/ranges";
import { todayIst, type BillingDocType } from "@/lib/billing/types";
import { saveBlob } from "@/lib/save-file";
import { cn } from "@/lib/utils";

/** As many as one ZIP can hold; the server says the same. */
export const MAX_BULK_PDFS = 50;

/** What the list on screen is narrowed by, so a download covers the same documents. */
export interface ListFilters {
  type: BillingDocType;
  status: string;
  q: string;
  fy: string;
  /** The tab's name, for the dialog to say what is included. */
  tabLabel: string;
}

const PLURAL: Record<BillingDocType, string> = {
  invoice: "invoices",
  quotation: "quotations",
  credit_note: "credit notes",
  debit_note: "debit notes",
  delivery_challan: "delivery challans",
};

/** The list's "Actions" menu: a report of the list, or picking documents to download as PDFs. */
export function ListActionsMenu({
  filters,
  selecting,
  onSelect,
}: {
  filters: ListFilters;
  selecting: boolean;
  onSelect: () => void;
}) {
  const [reportOpen, setReportOpen] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline">
            Actions <ChevronDown className="ml-1.5 h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuItem onClick={() => setReportOpen(true)}>
            <FileSpreadsheet className="mr-2 h-4 w-4 text-emerald-600" />
            Download report (Excel or PDF)
          </DropdownMenuItem>
          <DropdownMenuItem disabled={selecting} onClick={onSelect}>
            <ListChecks className="mr-2 h-4 w-4 text-primary" />
            Select {PLURAL[filters.type]} to download PDFs
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {reportOpen && <ReportDialog filters={filters} onClose={() => setReportOpen(false)} />}
    </>
  );
}

function ReportDialog({ filters, onClose }: { filters: ListFilters; onClose: () => void }) {
  const today = todayIst();
  const ranges = reportRanges(today, filters.fy || null);
  // A list narrowed to an earlier year starts on that year; otherwise this month.
  const fyRange = ranges.find((r) => r.key === "fy")!;
  const startKey = filters.fy && !(fyRange.from <= today && today <= fyRange.to) ? "fy" : "month";
  const [key, setKey] = useState(startKey);
  const preset = ranges.find((r) => r.key === key);
  const [from, setFrom] = useState(preset?.from ?? today);
  const [to, setTo] = useState(preset?.to ?? today);
  const [busy, setBusy] = useState<"excel" | "pdf" | null>(null);

  const pick = (k: string) => {
    setKey(k);
    const r = ranges.find((x) => x.key === k);
    if (r) {
      setFrom(r.from);
      setTo(r.to);
    }
  };
  const valid = !!from && !!to && from <= to;
  const narrowed = [filters.status ? `${filters.tabLabel} only` : "", filters.q ? `matching “${filters.q}”` : ""].filter(Boolean);

  const download = async (format: "excel" | "pdf") => {
    if (!valid || busy) return;
    setBusy(format);
    const toastId = toast.loading(`Preparing the ${format === "pdf" ? "PDF" : "Excel"} report…`);
    try {
      const q: Record<string, string> = { type: filters.type, from, to };
      if (filters.status) q.status = filters.status;
      if (filters.q) q.q = filters.q;
      const { blob, fileName } = await apiClient.file(API.BILLING_DOCUMENTS_REPORT(q, format), undefined, "Could not make the report");
      const name = fileName ?? `Report.${format === "pdf" ? "pdf" : "xlsx"}`;
      saveBlob(blob, name);
      toast.success(`Downloaded ${name}`, { id: toastId });
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not make the report", { id: toastId });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Download report</DialogTitle>
          <DialogDescription>
            Every {PLURAL[filters.type].replace(/s$/, "")} dated in the range
            {narrowed.length ? `, ${narrowed.join(", ")}` : ""}. Excel has a bill-wise sheet (tax split, paid, balance,
            payment mode) and an item-wise sheet (HSN, quantity, rate, tax).
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Date range">
          {[...ranges, { key: "custom", label: "Custom", from, to }].map((r) => (
            <button
              key={r.key}
              type="button"
              aria-pressed={key === r.key}
              onClick={() => pick(r.key)}
              className={cn(
                "rounded-full border px-3 py-1 text-sm",
                key === r.key ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
              )}
            >
              {r.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs font-medium text-muted-foreground">
            From
            <Input
              type="date"
              className="mt-1"
              value={from}
              max={to || undefined}
              onChange={(e) => {
                setKey("custom");
                setFrom(e.target.value);
              }}
            />
          </label>
          <label className="text-xs font-medium text-muted-foreground">
            To
            <Input
              type="date"
              className="mt-1"
              value={to}
              min={from || undefined}
              onChange={(e) => {
                setKey("custom");
                setTo(e.target.value);
              }}
            />
          </label>
        </div>
        {!valid && <p className="text-sm text-destructive">Pick a start date on or before the end date.</p>}

        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" onClick={() => download("pdf")} disabled={!valid || busy !== null}>
            {busy === "pdf" ? <LoadingSpinner size="sm" className="mr-1.5" /> : <FileText className="mr-1.5 h-4 w-4" />}
            Download PDF
          </Button>
          <Button onClick={() => download("excel")} disabled={!valid || busy !== null}>
            {busy === "excel" ? (
              <LoadingSpinner size="sm" className="mr-1.5" />
            ) : (
              <FileSpreadsheet className="mr-1.5 h-4 w-4" />
            )}
            Download Excel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const COPIES = [
  ["original", "Original"],
  ["transport", "Duplicate (transporter)"],
  ["supplier", "Triplicate (supplier)"],
] as const;

/** Shown while picking documents: how many, which copies, and the download. */
export function BulkDownloadBar({
  type,
  selectedIds,
  onClear,
  onDone,
}: {
  type: BillingDocType;
  selectedIds: string[];
  onClear: () => void;
  onDone: () => void;
}) {
  // A challan travels in three copies, as its row menu downloads it.
  const [copies, setCopies] = useState<string[]>(() =>
    type === "delivery_challan" ? ["original", "transport", "supplier"] : ["original"]
  );
  const [busy, setBusy] = useState(false);
  const n = selectedIds.length;

  const toggle = (c: string) =>
    setCopies((cur) => (cur.includes(c) ? (cur.length > 1 ? cur.filter((x) => x !== c) : cur) : [...cur, c]));

  const download = async () => {
    if (n === 0 || busy) return;
    setBusy(true);
    const toastId = toast.loading(`Preparing ${n} PDF${n === 1 ? "" : "s"}… this can take a minute.`);
    try {
      const { blob, fileName } = await apiClient.file(
        API.BILLING_DOCUMENTS_BULK_PDF,
        { ids: selectedIds, copies },
        "Could not download the PDFs"
      );
      const name = fileName ?? "Documents.zip";
      saveBlob(blob, name);
      toast.success(`Downloaded ${name}`, { id: toastId });
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not download the PDFs", { id: toastId });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm">
      <span className="font-medium">
        {n} of up to {MAX_BULK_PDFS} {PLURAL[type]} selected
      </span>
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Copies">
        <span className="text-xs text-muted-foreground">Copies:</span>
        {COPIES.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={copies.includes(key)}
            onClick={() => toggle(key)}
            className={cn(
              "rounded-full border px-2.5 py-0.5 text-xs",
              copies.includes(key) ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted"
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="ml-auto flex gap-2">
        <Button variant="ghost" size="sm" onClick={onClear} disabled={busy}>
          <X className="mr-1 h-4 w-4" /> Cancel
        </Button>
        <Button size="sm" onClick={download} disabled={n === 0 || busy}>
          {busy ? <LoadingSpinner size="sm" className="mr-1.5" /> : <FileArchive className="mr-1.5 h-4 w-4" />}
          Download ZIP
        </Button>
      </div>
    </div>
  );
}
