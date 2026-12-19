"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, CheckCircle2, Download, FileUp, Import, Info, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import { formatPaise } from "@/lib/billing/calc";
import { formatCurrency } from "@/lib/format-currency";
import type { MatchRow, MatchStatus, Reconciliation } from "@/lib/purchases/gstr2b";
import { saveBlob } from "@/lib/save-file";
import { cn } from "@/lib/utils";
import { formatDate } from "@/components/billing/format";
import { purchaseKeys } from "./hooks";

interface MatchResponse extends Reconciliation {
  kind: "2B" | "2A";
  gstin: string;
  period: string;
  generatedOn: string | null;
  notes: string[];
  entries: number;
  canEdit: boolean;
}

const STATUS: Record<MatchStatus, { label: string; hint: string; tone: string; icon: typeof CheckCircle2 }> = {
  matched: {
    label: "Matched",
    hint: "In your books and filed by the supplier, the same.",
    tone: "text-emerald-700 dark:text-emerald-400",
    icon: CheckCircle2,
  },
  mismatch: {
    label: "Different",
    hint: "Filed by the supplier, but the amounts or date differ from your books.",
    tone: "text-amber-700 dark:text-amber-400",
    icon: AlertTriangle,
  },
  only_2b: {
    label: "Only in 2B",
    hint: "Filed by the supplier, not in your books yet. Import them to claim the credit.",
    tone: "text-sky-700 dark:text-sky-400",
    icon: Import,
  },
  only_books: {
    label: "Only in your books",
    hint: "Claimed this month, but the supplier has not filed it. Credit may not be allowed: ask the supplier to file.",
    tone: "text-red-700 dark:text-red-400",
    icon: XCircle,
  },
};
const ORDER: MatchStatus[] = ["only_2b", "only_books", "mismatch", "matched"];

const money = (paise: number) => formatCurrency(formatPaise(paise));
const fpText = (fp: string) =>
  new Date(Date.UTC(Number(fp.slice(2)), Number(fp.slice(0, 2)) - 1, 1)).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

/** Upload GSTR-2B (or 2A) from the portal and see it against the purchase books. */
export function Gstr2bMatch() {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<MatchResponse | null>(null);
  const [fileName, setFileName] = useState("");
  const [reading, setReading] = useState(false);
  const [tab, setTab] = useState<MatchStatus>("only_2b");
  const [picked, setPicked] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const read = async (file: File) => {
    setError(null);
    if (!/\.json$/i.test(file.name)) {
      setError(file.name.toLowerCase().endsWith(".zip") ? "Unzip the download first, then pick the .json file inside." : "Pick the .json file downloaded from the GST portal.");
      return;
    }
    setReading(true);
    setFileName(file.name);
    try {
      const text = await file.text();
      const res = await fetch(API.BILLING_GSTR2B, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: text,
      });
      const body = (await res.json().catch(() => null)) as (MatchResponse & { ok: boolean; error?: string }) | null;
      if (!res.ok || !body?.ok) throw new Error(body?.error ?? "Could not read the file.");
      setResult(body);
      setPicked([]);
      const first = ORDER.find((s) => body.summary[s].count > 0) ?? "matched";
      setTab(first);
    } catch (e) {
      setResult(null);
      setError(e instanceof Error ? e.message : "Could not read the file.");
    } finally {
      setReading(false);
    }
  };

  const rows = result?.rows.filter((r) => r.status === tab) ?? [];
  const importable = (result?.rows ?? []).filter((r) => r.status === "only_2b" && r.entry);

  const doImport = async () => {
    if (!result) return;
    const entries = importable.filter((r) => picked.includes(r.entry!.key)).map((r) => r.entry!);
    if (entries.length === 0) return;
    setImporting(true);
    try {
      const res = await apiClient.post<{ saved: number; results: Array<{ key: string; ok: boolean; error?: string; number: string }> }>(
        API.BILLING_GSTR2B_IMPORT,
        { gstin: result.gstin, period: result.period, entries },
        "Could not import the bills"
      );
      const failed = res.results.filter((r) => !r.ok);
      if (res.saved) toast.success(`${res.saved} bill${res.saved === 1 ? "" : "s"} added to your purchases`);
      if (failed.length) toast.error(`${failed.length} not added: ${failed.slice(0, 3).map((f) => `${f.number} (${f.error})`).join("; ")}`);
      await qc.invalidateQueries({ queryKey: purchaseKeys.all });
      // Saved ones are now in the books: show them as matched.
      const savedKeys = new Set(res.results.filter((r) => r.ok).map((r) => r.key));
      setResult({
        ...result,
        rows: result.rows.map((r) => (r.entry && savedKeys.has(r.entry.key) ? { ...r, status: "matched" } : r)),
        summary: recount(result.rows.map((r) => (r.entry && savedKeys.has(r.entry.key) ? { ...r, status: "matched" as const } : r))),
      });
      setPicked([]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not import the bills");
    } finally {
      setImporting(false);
    }
  };

  const downloadExcel = async () => {
    if (!result) return;
    const XLSX = await import("xlsx");
    const head = ["Status", "Supplier GSTIN", "Supplier", "Number", "Date (2B)", "Date (books)", "Taxable (2B)", "Tax (2B)", "Taxable (books)", "Tax (books)", "Differences"];
    const r2 = (p: number | undefined) => (p === undefined ? "" : Math.round(p) / 100);
    const data = result.rows.map((r) => [
      STATUS[r.status].label,
      r.entry?.supplierGstin ?? r.bill?.vendorGstin ?? "",
      r.entry?.supplierName ?? r.bill?.vendorName ?? "",
      r.entry?.number ?? r.bill?.billNumber ?? "",
      r.entry?.date ?? "",
      r.bill?.billDate ?? "",
      r2(r.entry?.taxable),
      r.entry ? r2(r.entry.igst + r.entry.cgst + r.entry.sgst + r.entry.cess) : "",
      r2(r.bill?.taxable),
      r.bill ? r2(r.bill.igst + r.bill.cgst + r.bill.sgst + r.bill.cess) : "",
      r.differences.join("; "),
    ]);
    const ws = XLSX.utils.aoa_to_sheet([[`GSTR-${result.kind} vs purchase books`, result.gstin, fpText(result.period)], [], head, ...data]);
    ws["!cols"] = [{ wch: 18 }, { wch: 17 }, { wch: 30 }, { wch: 18 }, { wch: 12 }, { wch: 12 }, { wch: 14 }, { wch: 12 }, { wch: 14 }, { wch: 12 }, { wch: 60 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Reconciliation");
    const out = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    saveBlob(new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${result.gstin}_GSTR${result.kind}_reconciliation_${result.period}.xlsx`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" asChild aria-label="Back to purchases">
            <Link href="/billing/purchases">
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <div>
            <h2 className="text-lg font-semibold">Match GSTR-2B</h2>
            <p className="text-sm text-muted-foreground">
              See which of your purchase bills your suppliers have filed, before you claim the credit in GSTR-3B.
            </p>
          </div>
        </div>
        {result && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={downloadExcel}>
              <Download className="mr-1.5 h-4 w-4" /> Download Excel
            </Button>
            <Button variant="outline" onClick={() => input.current?.click()}>
              <FileUp className="mr-1.5 h-4 w-4" /> Another file
            </Button>
          </div>
        )}
      </div>

      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void read(f);
          e.target.value = "";
        }}
      />

      {!result && (
        <button
          type="button"
          onClick={() => input.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f) void read(f);
          }}
          className={cn(
            "flex w-full flex-col items-center gap-3 rounded-xl border-2 border-dashed bg-card px-6 py-14 text-center transition-colors",
            dragging ? "border-primary bg-primary/5" : "hover:border-primary/50"
          )}
        >
          {reading ? <LoadingSpinner size="lg" /> : <FileUp className="h-10 w-10 text-primary" />}
          <div>
            <p className="font-medium">{reading ? `Reading ${fileName}…` : "Drop the GSTR-2B JSON file here, or click to pick it"}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              On gst.gov.in: Returns → Returns Dashboard → pick the month → GSTR-2B → Download → JSON. GSTR-2A JSON works too.
            </p>
          </div>
        </button>
      )}

      {error && (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      {result && (
        <>
          <div className="rounded-xl border bg-card px-4 py-3 text-sm">
            <span className="font-medium">GSTR-{result.kind}</span> for <span className="font-mono">{result.gstin}</span> ·{" "}
            {fpText(result.period)} · {result.entries} entries
            {result.generatedOn && <> · made on {formatDate(result.generatedOn)}</>}
            {result.notes.map((n) => (
              <p key={n} className="mt-1 flex gap-1.5 text-xs text-muted-foreground">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {n}
              </p>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" role="tablist" aria-label="Match status">
            {ORDER.map((s) => {
              const Icon = STATUS[s].icon;
              return (
                <button
                  key={s}
                  role="tab"
                  aria-selected={tab === s}
                  onClick={() => setTab(s)}
                  className={cn(
                    "rounded-xl border bg-card p-4 text-left transition-colors hover:border-primary/40",
                    tab === s && "border-primary ring-2 ring-primary/20"
                  )}
                >
                  <div className={cn("flex items-center gap-2 text-sm font-medium", STATUS[s].tone)}>
                    <Icon className="h-4 w-4" /> {STATUS[s].label}
                  </div>
                  <div className="mt-1 text-2xl font-semibold tabular-nums">{result.summary[s].count}</div>
                  <div className="text-xs text-muted-foreground">Tax {money(result.summary[s].tax)}</div>
                </button>
              );
            })}
          </div>

          <p className="text-sm text-muted-foreground">{STATUS[tab].hint}</p>

          {tab === "only_2b" && importable.length > 0 && result.canEdit && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={picked.length === importable.length}
                  onChange={(e) => setPicked(e.target.checked ? importable.map((r) => r.entry!.key) : [])}
                />
                Pick all {importable.length}
              </label>
              <span className="text-muted-foreground">{picked.length} picked</span>
              <Button size="sm" className="ml-auto" onClick={doImport} disabled={importing || picked.length === 0}>
                {importing && <LoadingSpinner size="sm" className="mr-2" />}
                Add to purchases
              </Button>
            </div>
          )}

          <div className="overflow-hidden rounded-xl border bg-card">
            {rows.length === 0 ? (
              <p className="px-6 py-10 text-center text-sm text-muted-foreground">Nothing here.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b bg-muted/40 text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                    <tr>
                      {tab === "only_2b" && result.canEdit && <th className="w-8 px-3 py-2.5" />}
                      <th className="px-4 py-2.5">Supplier</th>
                      <th className="px-4 py-2.5">Number</th>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5 text-right">Taxable</th>
                      <th className="px-4 py-2.5 text-right">Tax</th>
                      <th className="px-4 py-2.5">{tab === "mismatch" ? "What differs" : "Notes"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {rows.map((r, i) => (
                      <MatchLine
                        key={r.entry?.key ?? r.bill?.id ?? i}
                        r={r}
                        pickable={tab === "only_2b" && result.canEdit}
                        picked={!!r.entry && picked.includes(r.entry.key)}
                        onPick={(on) =>
                          setPicked((cur) => (on ? [...cur, r.entry!.key] : cur.filter((k) => k !== r.entry!.key)))
                        }
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function MatchLine({ r, pickable, picked, onPick }: { r: MatchRow; pickable: boolean; picked: boolean; onPick: (on: boolean) => void }) {
  const src = r.entry ?? null;
  const bill = r.bill;
  const tax = (t: { igst: number; cgst: number; sgst: number; cess: number }) => t.igst + t.cgst + t.sgst + t.cess;
  const sign = (src?.kind ?? bill?.kind) === "credit_note" ? "Credit note " : (src?.kind ?? bill?.kind) === "debit_note" ? "Debit note " : "";
  return (
    <tr className="align-top">
      {pickable && (
        <td className="px-3 py-3">
          <input type="checkbox" checked={picked} onChange={(e) => onPick(e.target.checked)} aria-label={`Pick ${src?.number}`} />
        </td>
      )}
      <td className="px-4 py-3">
        <div className="font-medium">{src?.supplierName ?? bill?.vendorName}</div>
        <div className="font-mono text-xs text-muted-foreground">{src?.supplierGstin ?? bill?.vendorGstin ?? "—"}</div>
      </td>
      <td className="px-4 py-3">
        {bill ? (
          <Link href={`/billing/purchases/${bill.id}`} className="font-medium hover:underline">
            {sign}
            {src?.number ?? bill.billNumber}
          </Link>
        ) : (
          <span className="font-medium">
            {sign}
            {src?.number}
          </span>
        )}
        {src?.reverseCharge && <div className="text-xs text-muted-foreground">Reverse charge</div>}
      </td>
      <td className="whitespace-nowrap px-4 py-3">{formatDate(src?.date ?? bill?.billDate)}</td>
      <td className="px-4 py-3 text-right tabular-nums">{money((src ?? bill)!.taxable)}</td>
      <td className="px-4 py-3 text-right tabular-nums">{money(tax((src ?? bill)!))}</td>
      <td className="px-4 py-3 text-xs text-muted-foreground">
        {r.differences.length > 0 ? (
          <ul className="space-y-0.5 text-amber-800 dark:text-amber-300">
            {r.differences.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        ) : src && !src.itcAvailable ? (
          <span className="text-red-700 dark:text-red-400">ITC not available{src.reason ? `: ${src.reason}` : ""}</span>
        ) : src?.supplierFiledOn ? (
          <>Filed {formatDate(src.supplierFiledOn)}</>
        ) : null}
      </td>
    </tr>
  );
}

function recount(rows: MatchRow[]): Reconciliation["summary"] {
  const s: Reconciliation["summary"] = {
    matched: { count: 0, tax: 0 },
    mismatch: { count: 0, tax: 0 },
    only_2b: { count: 0, tax: 0 },
    only_books: { count: 0, tax: 0 },
  };
  for (const r of rows) {
    const t = r.entry ?? r.bill!;
    const sign = t.kind === "credit_note" ? -1 : 1;
    s[r.status].count += 1;
    s[r.status].tax += (t.igst + t.cgst + t.sgst + t.cess) * sign;
  }
  return s;
}
