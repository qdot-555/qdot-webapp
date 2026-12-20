"use client";

import Link from "next/link";
import { formatCurrency } from "@/lib/format-currency";
import type { B2csRow, NilRow } from "@/lib/billing/gst-export";
import { gstStateLabel } from "@/lib/billing/gst-states";
import { periodLabel } from "@/lib/billing/gst-export/summary";
import { DOC_TYPE_BASE, DOC_TYPE_LABEL } from "@/lib/billing/types";
import { cn } from "@/lib/utils";
import { formatDate } from "../format";
import { money, type Gstr1DocumentRow } from "./Gstr1Tables";

/** The GSTR-1 tables that list documents, in the portal's order. */
export const SECTIONS = [
  ["b2b", "B2B", "4A, 4B · Registered buyers"],
  ["b2cl", "B2CL", "5 · Unregistered, other State, over ₹1 lakh"],
  ["b2cs", "B2CS", "7 · Other sales to unregistered buyers"],
  ["cdnr", "CDNR", "9B · Credit and debit notes, registered"],
  ["cdnur", "CDNUR", "9B · Credit and debit notes, unregistered"],
  ["exp", "Export", "6A · Exports"],
  ["nil", "Nil / exempt", "8 · Nil rated, exempted and non-GST"],
] as const;

export type SectionKey = (typeof SECTIONS)[number][0];

const th = "px-3 py-2.5 font-semibold";
const td = "px-3 py-2.5";
const head =
  "border-b bg-muted/40 text-left text-[11px] uppercase tracking-wider text-muted-foreground [&_th]:whitespace-nowrap";

/** Month buttons for a financial year, April to March; quarters for QRMP. Months still to come are off. */
export function PeriodPills({
  fy,
  months,
  today,
  value,
  onChange,
}: {
  fy: number;
  months: 1 | 3;
  today: string;
  value: string;
  onChange: (period: string) => void;
}) {
  const periods: string[] = [];
  for (let i = 0; i < 12; i += months) {
    const idx = fy * 12 + 3 + i;
    periods.push(`${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`);
  }
  const current = today.slice(0, 7);
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label={months === 1 ? "Month" : "Quarter"}>
      {periods.map((p, i) => {
        const future = `${p}-01` > today;
        const label = months === 1 ? periodLabel(p, 1).split(" ")[0] : `Q${i + 1} ${periodLabel(p, 3).split(" ")[0]}`;
        const holdsToday = p <= current && current < (periods[i + 1] ?? "9999-99");
        return (
          <button
            key={p}
            type="button"
            disabled={future}
            aria-pressed={value === p}
            title={periodLabel(p, months)}
            onClick={() => onChange(p)}
            className={cn(
              "rounded-full px-3 py-1 text-sm tabular-nums",
              value === p
                ? "bg-primary font-semibold text-primary-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
              future && "cursor-not-allowed opacity-40 hover:bg-transparent",
            )}
          >
            {holdsToday && value !== p && <span className="mr-1 text-primary">•</span>}
            {label}
          </button>
        );
      })}
    </div>
  );
}

/** One GSTR-1 table's documents, with the columns the portal shows for it. */
export function SectionDocuments({
  section,
  documents,
  includeCancelled,
  emptyNote,
}: {
  section: SectionKey;
  documents: Gstr1DocumentRow[];
  includeCancelled: boolean;
  /** Said instead of "Nothing in this table" when the table has amounts but no document of its own. */
  emptyNote?: string;
}) {
  const rows = documents.filter((d) => d.section === section && (includeCancelled || d.status !== "cancelled"));
  const hidden = includeCancelled
    ? 0
    : documents.filter((d) => d.section === section && d.status === "cancelled").length;
  const registered = section === "b2b" || section === "cdnr";
  const isNote = section === "cdnr" || section === "cdnur";

  if (rows.length === 0) {
    return (
      <p className="p-6 text-sm text-muted-foreground">
        {emptyNote ?? "Nothing in this table for the period."}
        {hidden > 0 && ` ${hidden} cancelled document${hidden === 1 ? " is" : "s are"} hidden.`}
      </p>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className={head}>
          <tr>
            {registered && <th className={th}>GSTIN/UIN of recipient</th>}
            <th className={th}>Receiver name</th>
            <th className={th}>{isNote ? "Note number" : "Invoice number"}</th>
            <th className={th}>{isNote ? "Note date" : "Invoice date"}</th>
            {isNote && <th className={th}>Type</th>}
            <th className={th}>Place of supply</th>
            <th className={cn(th, "text-right")}>Taxable</th>
            <th className={cn(th, "text-right")}>Tax</th>
            <th className={cn(th, "text-right")}>{isNote ? "Note value" : "Invoice value"}</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((d) => {
            const cancelled = d.status === "cancelled";
            const strike = cancelled && "line-through";
            return (
              <tr key={d.id} className={cn("hover:bg-muted/40", cancelled && "text-muted-foreground")}>
                {registered && <td className={cn(td, "font-mono text-xs")}>{d.gstin || "—"}</td>}
                <td className={td}>{d.customer}</td>
                <td className={cn(td, "whitespace-nowrap")}>
                  <Link
                    href={`${DOC_TYPE_BASE[d.docType]}/${d.id}`}
                    className="font-medium text-primary hover:underline"
                  >
                    {d.number}
                  </Link>
                  {cancelled && (
                    <span className="ml-2 rounded-md bg-destructive/10 px-1.5 py-0.5 text-xs text-destructive">
                      Cancelled
                    </span>
                  )}
                </td>
                <td className={cn(td, "whitespace-nowrap tabular-nums")}>{formatDate(d.issueDate)}</td>
                {isNote && <td className={cn(td, "whitespace-nowrap")}>{DOC_TYPE_LABEL[d.docType]}</td>}
                <td className={cn(td, "whitespace-nowrap")}>{d.pos ? gstStateLabel(d.pos) : "—"}</td>
                <td className={cn(td, "text-right tabular-nums", strike)}>{formatCurrency(d.taxable)}</td>
                <td className={cn(td, "text-right tabular-nums", strike)}>{formatCurrency(d.tax)}</td>
                <td className={cn(td, "text-right tabular-nums", strike)}>{formatCurrency(d.total)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {hidden > 0 && (
        <p className="border-t px-4 py-2 text-xs text-muted-foreground">
          {hidden} cancelled document{hidden === 1 ? " is" : "s are"} hidden. Turn on “Include cancelled documents” to
          see {hidden === 1 ? "it" : "them"}.
        </p>
      )}
    </div>
  );
}

/** Table 7 as it is filed: one row per place of supply and rate. */
export function B2csRows({ rows }: { rows: B2csRow[] }) {
  if (rows.length === 0) return null;
  return (
    <div className="overflow-x-auto border-t">
      <p className="px-4 pb-1 pt-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        As filed: one row per place of supply and rate
      </p>
      <table className="w-full text-sm">
        <thead className={head}>
          <tr>
            <th className={th}>Type</th>
            <th className={th}>Place of supply</th>
            <th className={cn(th, "text-right")}>Rate</th>
            <th className={cn(th, "text-right")}>Taxable</th>
            <th className={cn(th, "text-right")}>IGST</th>
            <th className={cn(th, "text-right")}>CGST</th>
            <th className={cn(th, "text-right")}>SGST</th>
            <th className={cn(th, "text-right")}>Cess</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((r) => (
            <tr key={`${r.splyTy}|${r.pos}|${r.rate}`}>
              <td className={td}>{r.splyTy === "INTER" ? "Inter-State" : "Intra-State"}</td>
              <td className={cn(td, "whitespace-nowrap")}>{gstStateLabel(r.pos)}</td>
              <td className={cn(td, "text-right tabular-nums")}>{r.rate}%</td>
              <td className={cn(td, "text-right tabular-nums")}>{money(r.taxable)}</td>
              <td className={cn(td, "text-right tabular-nums")}>{money(r.igst)}</td>
              <td className={cn(td, "text-right tabular-nums")}>{money(r.cgst)}</td>
              <td className={cn(td, "text-right tabular-nums")}>{money(r.sgst)}</td>
              <td className={cn(td, "text-right tabular-nums")}>{money(r.cess)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const NIL_LABEL: Record<NilRow["splyTy"], string> = {
  INTRB2B: "Inter-State, to registered buyers",
  INTRAB2B: "Intra-State, to registered buyers",
  INTRB2C: "Inter-State, to unregistered buyers",
  INTRAB2C: "Intra-State, to unregistered buyers",
};

/** Table 8 as it is filed: nil rated, exempted and non-GST, by kind of supply. */
export function NilRows({ rows }: { rows: NilRow[] }) {
  if (rows.length === 0) return null;
  return (
    <div className="overflow-x-auto border-t">
      <p className="px-4 pb-1 pt-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">As filed</p>
      <table className="w-full text-sm">
        <thead className={head}>
          <tr>
            <th className={th}>Supply</th>
            <th className={cn(th, "text-right")}>Nil rated</th>
            <th className={cn(th, "text-right")}>Exempted</th>
            <th className={cn(th, "text-right")}>Non-GST</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((r) => (
            <tr key={r.splyTy}>
              <td className={td}>{NIL_LABEL[r.splyTy]}</td>
              <td className={cn(td, "text-right tabular-nums")}>{money(r.nil)}</td>
              <td className={cn(td, "text-right tabular-nums")}>{money(r.exempt)}</td>
              <td className={cn(td, "text-right tabular-nums")}>{money(r.nonGst)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
