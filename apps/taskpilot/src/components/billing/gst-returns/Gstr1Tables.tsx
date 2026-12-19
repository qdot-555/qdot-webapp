"use client";

import { AlertTriangle, Info } from "lucide-react";
import { formatCurrency } from "@/lib/format-currency";
import { formatPaise } from "@/lib/billing/calc";
import type { ExportIssue, HsnRow, DocIssueRow } from "@/lib/billing/gst-export";
import { DOC_NATURE_LABEL } from "@/lib/billing/gst-export/gstr1";
import type { Gstr1SummaryRow } from "@/lib/billing/gst-export/summary";
import type { BillingDocType } from "@/lib/billing/types";
import { cn } from "@/lib/utils";

export interface Gstr1DocumentRow {
  id: string;
  docType: BillingDocType;
  number: string;
  issueDate: string;
  status: string;
  customer: string;
  gstin: string | null;
  /** The table it is in; for a cancelled one, the table it would have been in. */
  section: string | null;
  pos: string | null;
  taxable: string;
  tax: string;
  total: string;
}

/** Paise as rupees on screen. */
export const money = (paise: number) => formatCurrency(formatPaise(Math.round(paise)));

const th = "px-3 py-2.5 font-semibold";
const td = "px-3 py-2.5";
const head =
  "border-b bg-muted/40 text-left text-[11px] uppercase tracking-wider text-muted-foreground [&_th]:whitespace-nowrap";

export function SummaryTable({ rows, interstateOnly }: { rows: Gstr1SummaryRow[]; interstateOnly?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className={head}>
          <tr>
            <th className={th}>Table</th>
            <th className={th}>Section</th>
            <th className={cn(th, "text-right")}>Count</th>
            <th className={cn(th, "text-right")}>Taxable value</th>
            <th className={cn(th, "text-right")}>IGST</th>
            {!interstateOnly && <th className={cn(th, "text-right")}>CGST</th>}
            {!interstateOnly && <th className={cn(th, "text-right")}>SGST</th>}
            <th className={cn(th, "text-right")}>Cess</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((r) => {
            const empty = r.count === 0;
            return (
              <tr key={r.key} className={cn(empty && "text-muted-foreground")}>
                <td className={cn(td, "whitespace-nowrap tabular-nums")}>{r.table}</td>
                <td className={cn(td, "font-medium")}>{r.label}</td>
                <td className={cn(td, "text-right tabular-nums")}>{r.count}</td>
                {r.key === "docs" ? (
                  <td className={cn(td, "text-right text-xs text-muted-foreground")} colSpan={interstateOnly ? 3 : 5}>
                    Numbers issued, cancelled ones included
                  </td>
                ) : (
                  <>
                    <td className={cn(td, "text-right tabular-nums")}>{money(r.taxable)}</td>
                    <td className={cn(td, "text-right tabular-nums")}>{money(r.igst)}</td>
                    {!interstateOnly && <td className={cn(td, "text-right tabular-nums")}>{money(r.cgst)}</td>}
                    {!interstateOnly && <td className={cn(td, "text-right tabular-nums")}>{money(r.sgst)}</td>}
                    <td className={cn(td, "text-right tabular-nums")}>{money(r.cess)}</td>
                  </>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function HsnTable({ rows }: { rows: Array<HsnRow & { kind: string }> }) {
  return rows.length === 0 ? (
    <p className="p-6 text-sm text-muted-foreground">No HSN rows in this period.</p>
  ) : (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className={head}>
          <tr>
            <th className={th}>HSN/SAC</th>
            <th className={th}>Description</th>
            <th className={th}>Type</th>
            <th className={th}>UQC</th>
            <th className={cn(th, "text-right")}>Qty</th>
            <th className={cn(th, "text-right")}>Rate</th>
            <th className={cn(th, "text-right")}>Taxable</th>
            <th className={cn(th, "text-right")}>Tax</th>
            <th className={cn(th, "text-right")}>Total value</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((r) => (
            <tr key={`${r.kind}|${r.hsn}|${r.uqc}|${r.rate}`}>
              <td className={cn(td, "font-mono text-xs")}>{r.hsn || "—"}</td>
              <td className={td}>{r.desc}</td>
              <td className={td}>{r.kind}</td>
              <td className={td}>{r.uqc}</td>
              <td className={cn(td, "text-right tabular-nums")}>{r.uqc === "NA" ? "—" : r.qty}</td>
              <td className={cn(td, "text-right tabular-nums")}>{r.rate}%</td>
              <td className={cn(td, "text-right tabular-nums")}>{money(r.taxable)}</td>
              <td className={cn(td, "text-right tabular-nums")}>{money(r.igst + r.cgst + r.sgst + r.cess)}</td>
              <td className={cn(td, "text-right tabular-nums")}>{money(r.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DocIssueTable({ docIssue }: { docIssue: DocIssueRow[] }) {
  return docIssue.length === 0 ? (
    <p className="p-6 text-sm text-muted-foreground">No invoices or notes were numbered in this period.</p>
  ) : (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className={head}>
          <tr>
            <th className={th}>Documents issued (table 13)</th>
            <th className={th}>From</th>
            <th className={th}>To</th>
            <th className={cn(th, "text-right")}>Total</th>
            <th className={cn(th, "text-right")}>Cancelled</th>
            <th className={cn(th, "text-right")}>Net issued</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {docIssue.map((d) => (
            <tr key={`${d.nature}|${d.from}`}>
              <td className={td}>{DOC_NATURE_LABEL[d.nature]}</td>
              <td className={cn(td, "font-mono text-xs")}>{d.from}</td>
              <td className={cn(td, "font-mono text-xs")}>{d.to}</td>
              <td className={cn(td, "text-right tabular-nums")}>{d.total}</td>
              <td className={cn(td, "text-right tabular-nums")}>{d.cancelled}</td>
              <td className={cn(td, "text-right tabular-nums")}>{d.total - d.cancelled}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function IssuesList({ issues }: { issues: ExportIssue[] }) {
  if (issues.length === 0) {
    return <p className="p-6 text-sm text-muted-foreground">Nothing to fix. The return is ready to download.</p>;
  }
  const order = { error: 0, warning: 1, info: 2 } as const;
  return (
    <ul className="divide-y">
      {[...issues]
        .sort((a, b) => order[a.level] - order[b.level])
        .map((i, n) => (
          <li key={`${n}-${i.document ?? ""}-${i.message}`} className="flex gap-2.5 px-4 py-2.5 text-sm">
            {i.level === "info" ? (
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-label="Note" />
            ) : (
              <AlertTriangle
                className={cn("mt-0.5 h-4 w-4 shrink-0", i.level === "error" ? "text-destructive" : "text-amber-600")}
                aria-label={i.level === "error" ? "Error" : "Warning"}
              />
            )}
            <span>
              {i.document && <strong className="mr-1.5 font-mono text-xs">{i.document}</strong>}
              {i.message}
            </span>
          </li>
        ))}
    </ul>
  );
}
