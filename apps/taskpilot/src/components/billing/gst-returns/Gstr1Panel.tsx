"use client";

import { useState } from "react";
import { Info } from "lucide-react";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { cn } from "@/lib/utils";
import type { Gstr1Response } from "./GstReturns";
import { DocIssueTable, HsnTable, IssuesList, SummaryTable, money } from "./Gstr1Tables";
import { B2csRows, NilRows, SECTIONS, SectionDocuments, type SectionKey } from "./Gstr1Sections";
import { Stat } from "./ReturnsMenu";

export type Gstr1View = "summary" | SectionKey | "hsn" | "docs" | "issues";

/** GSTR-1 for the period: what it comes to, each table with its documents, and what to fix. */
export function Gstr1Panel({
  data,
  label,
  fetching,
  view,
  onView,
}: {
  data: Gstr1Response;
  label: string;
  fetching: boolean;
  view: Gstr1View;
  onView: (v: Gstr1View) => void;
}) {
  const [showCancelled, setShowCancelled] = useState(false);
  const t = data.summary.liability;
  const problems = data.issues.filter((i) => i.level !== "info").length;
  const tabs = [
    ["summary", "Summary", "Every table and what it comes to"],
    ...SECTIONS.map(([key, text, hint]) => {
      const n = data.documents.filter((d) => d.section === key && (showCancelled || d.status !== "cancelled")).length;
      return [key, n ? `${text} (${n})` : text, hint] as const;
    }),
    ["hsn", "HSN", "12 · HSN-wise summary"],
    ["docs", "Doc issue", "13 · Documents issued"],
    ["issues", `Checks (${data.issues.length})`, "Things to fix before you upload"],
  ] as const;

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={`Taxable value · ${label}`} value={money(t.taxable)} sub="Credit notes taken off" />
        <Stat
          label="Tax on outward supplies"
          value={money(t.total)}
          sub={`IGST ${money(t.igst)} · CGST ${money(t.cgst)} · SGST ${money(t.sgst)}`}
        />
        <Stat
          label="Documents issued"
          value={String(data.summary.documents.issued)}
          sub={`${data.summary.documents.cancelled} cancelled`}
        />
        <Stat
          label="To check"
          value={String(problems)}
          sub={problems ? "Fix these before you upload" : "Ready to upload"}
          tone={problems ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"}
        />
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="flex gap-1 overflow-x-auto border-b px-2" role="tablist" aria-label="GSTR-1 tables">
          {tabs.map(([key, text, hint]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={view === key}
              title={hint}
              onClick={() => onView(key)}
              className={cn(
                "whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium",
                view === key
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              {text}
            </button>
          ))}
          {fetching && <LoadingSpinner size="sm" className="ml-auto self-center" />}
        </div>
        {SECTIONS.some(([key]) => key === view) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/20 px-4 py-2 text-xs text-muted-foreground">
            <span>Table {SECTIONS.find(([key]) => key === view)?.[2]}</span>
            <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                className="h-4 w-4 accent-primary"
                checked={showCancelled}
                onChange={(e) => setShowCancelled(e.target.checked)}
              />
              Include cancelled documents
            </label>
          </div>
        )}
        {view === "summary" && <SummaryTable rows={data.summary.rows} />}
        {SECTIONS.map(([key]) =>
          view === key ? (
            <SectionDocuments
              key={key}
              section={key}
              documents={data.documents}
              includeCancelled={showCancelled}
              emptyNote={
                key === "nil" && data.nil.length > 0
                  ? "No invoice is only nil-rated, exempt or non-GST. Such items on invoices that also have taxed items are listed under B2B or B2C, and their amounts are below."
                  : undefined
              }
            />
          ) : null
        )}
        {view === "b2cs" && <B2csRows rows={data.b2cs} />}
        {view === "nil" && <NilRows rows={data.nil} />}
        {view === "hsn" && <HsnTable rows={data.hsn} />}
        {view === "docs" && <DocIssueTable docIssue={data.docIssue} />}
        {view === "issues" && <IssuesList issues={data.issues} />}
      </div>

      <p className="flex gap-2 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        The ZIP is the month&apos;s folder: the GST working sheet and GSTR-3B summary, and a GST folder with the GSTR-1
        JSON and the PDF of every bill and note. To file: on gst.gov.in open Returns Dashboard →{" "}
        {data.period.fp.slice(0, 2)}/{data.period.fp.slice(2)} → GSTR-1 → Prepare offline → Upload, and choose the JSON.
        Add port codes and shipping bill details for exports there.
      </p>
    </>
  );
}
