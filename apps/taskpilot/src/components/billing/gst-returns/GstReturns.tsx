"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { FileArchive, FileJson, FileSpreadsheet, FileText, Info } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { apiClient } from "@/lib/api-client";
import { saveBlob } from "@/lib/save-file";
import { API } from "@/lib/api-paths";
import type { B2csRow, DocIssueRow, ExportIssue, HsnRow, NilRow } from "@/lib/billing/gst-export";
import { returnPeriod } from "@/lib/billing/gst-export/gstr1";
import type { Gstr3b } from "@/lib/billing/gst-export/gstr3b";
import {
  gstr1FileBase,
  periodChoices,
  periodLabel,
  periodTag,
  periodZipName,
  type Gstr1Summary,
} from "@/lib/billing/gst-export/summary";
import { longDate } from "@/lib/billing/tds";
import { todayIst } from "@/lib/billing/types";
import { cn } from "@/lib/utils";
import { HsnTable, money, type Gstr1DocumentRow } from "./Gstr1Tables";
import { PeriodPills } from "./Gstr1Sections";
import { Gstr1Panel, type Gstr1View } from "./Gstr1Panel";
import { Gstr3bView } from "./Gstr3bView";
import { Gstr7View } from "./Gstr7View";
import { RETURN_TABS, ReturnsMenu, Stat, isReturnTab, type ReturnTab } from "./ReturnsMenu";

export interface Gstr1Response {
  period: {
    period: string;
    months: 1 | 3;
    fp: string;
    from: string;
    to: string;
  };
  gstin: string;
  gstins: string[];
  summary: Gstr1Summary;
  issues: ExportIssue[];
  documents: Gstr1DocumentRow[];
  hsn: Array<HsnRow & { kind: string }>;
  docIssue: DocIssueRow[];
  b2cs: B2csRow[];
  nil: NilRow[];
  gstr3b: Gstr3b;
}

type Format = "zip" | "json" | "excel" | "excel3b" | "pdf3b";

const FORMAT_LABEL: Record<Format, string> = {
  zip: "GST ZIP (returns and bills)",
  json: "GSTR-1 JSON",
  excel: "GSTR-1 Excel",
  excel3b: "GSTR-3B Excel",
  pdf3b: "GSTR-3B PDF",
};

const DESCRIPTION: Record<ReturnTab, string> = {
  gstr1: "Every invoice, credit note and debit note of the period, table by table, to upload on the portal.",
  gstr3b: "The summary return and the tax on your sales, worked out from GSTR-1, laid out as the form.",
  gstr7: "The GST TDS you deducted from payments to suppliers in the month, to file by the 10th of the next.",
  hsn: "Table 12 of GSTR-1: what you sold by HSN/SAC code, split B2B and B2C as the portal asks.",
};

const selectClass =
  "h-9 rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

/** The financial year a date falls in, by the year it starts: 2026-11-28 → 2026. */
export function fyStartOf(isoDate: string): number {
  const [y, m] = isoDate.split("-").map(Number);
  return m >= 4 ? y : y - 1;
}

/** The return due for filing now: last month, or the last full quarter for QRMP. */
export function defaultPeriod(today: string, months: 1 | 3): string {
  const [y, m] = today.split("-").map(Number);
  const now = y * 12 + (m - 1);
  // Quarters of the financial year start in April, July, October and January.
  const idx = months === 1 ? now - 1 : now - (((((now % 12) - 3) % 3) + 3) % 3) - 3;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
}

async function download(url: string, fileName: string, label: string) {
  const toastId = toast.loading(`Preparing ${label}…`);
  try {
    saveBlob(await apiClient.blob(url, `Could not download ${label}`), fileName);
    toast.success(`Downloaded ${fileName}`, { id: toastId });
  } catch (e) {
    toast.error(e instanceof Error ? e.message : `Could not download ${label}`, { id: toastId });
  }
}

export function GstReturns() {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const tabParam = search.get("tab");
  const tab: ReturnTab = isReturnTab(tabParam) ? tabParam : "gstr1";

  const today = todayIst();
  const [months, setMonths] = useState<1 | 3>(1);
  const [fy, setFy] = useState(() => fyStartOf(defaultPeriod(today, 1) + "-01"));
  const [period, setPeriod] = useState(() => defaultPeriod(today, 1));
  const [gstin, setGstin] = useState<string | undefined>(undefined);
  const [view, setView] = useState<Gstr1View>("summary");
  const [busy, setBusy] = useState<Format | null>(null);

  const currentFy = fyStartOf(today);
  const fys = [currentFy, currentFy - 1, currentFy - 2];
  const choices = periodChoices(fy, today, months);
  const range = period ? returnPeriod(period, months) : null;

  const query = useQuery({
    queryKey: ["billing", "gstr1", period, months, gstin ?? ""],
    queryFn: () =>
      apiClient.get<Gstr1Response & { ok: true }>(API.BILLING_GSTR1({ period, months, gstin }), "Could not prepare GSTR-1"),
    enabled: !!period && tab !== "gstr7",
    staleTime: 30_000,
  });
  const data = query.data;

  const changeMonths = (next: 1 | 3) => {
    setMonths(next);
    const p = defaultPeriod(today, next);
    setFy(fyStartOf(`${p}-01`));
    setPeriod(p);
  };
  const changeFy = (next: number) => {
    setFy(next);
    setPeriod(periodChoices(next, today, months)[0] ?? "");
  };
  const changeTab = (next: ReturnTab) => {
    // GSTR-7 is monthly only.
    if (next === "gstr7" && months === 3) changeMonths(1);
    const q = new URLSearchParams(search.toString());
    q.set("tab", next);
    router.replace(`${pathname}?${q.toString()}`, { scroll: false });
  };

  const save = async (format: Format) => {
    if (!data || busy) return;
    setBusy(format);
    const q = { period, months, gstin: data.gstin };
    const tag = periodTag(data.period.fp, months);
    const [url, name] =
      format === "excel3b"
        ? [API.BILLING_GSTR3B_FILE(q, "excel"), `${data.gstin}_GSTR3B_${tag}.xlsx`]
        : format === "pdf3b"
          ? [API.BILLING_GSTR3B_FILE(q, "pdf"), `${data.gstin}_GSTR3B_${tag}.pdf`]
          : format === "zip"
            ? [API.BILLING_GSTR1({ ...q, format }), periodZipName(period, months, data.gstin, data.gstins.length > 1)]
            : [
                API.BILLING_GSTR1({ ...q, format }),
                `${gstr1FileBase(data.gstin, data.period.fp, months)}.${format === "excel" ? "xlsx" : format}`,
              ];
    await download(url, name, FORMAT_LABEL[format]);
    setBusy(null);
  };

  const label = period ? periodLabel(period, months) : "";
  const g3 = data?.gstr3b;
  const problems = data?.issues.filter((i) => i.level !== "info").length ?? 0;
  const off = !data || busy !== null;
  const icon = (f: Format, Icon: typeof FileJson) =>
    busy === f ? <LoadingSpinner size="sm" className="mr-1.5" /> : <Icon className="mr-1.5 h-4 w-4" />;
  const title = RETURN_TABS.find((t) => t.key === tab)?.label ?? "GSTR-1";

  const actions =
    tab === "gstr7" ? null : tab === "gstr3b" ? (
      <>
        <Button variant="outline" onClick={() => save("excel3b")} disabled={off}>
          {icon("excel3b", FileSpreadsheet)}
          Excel
        </Button>
        <Button variant="outline" onClick={() => save("pdf3b")} disabled={off}>
          {icon("pdf3b", FileText)}
          PDF
        </Button>
      </>
    ) : (
      <>
        <Button
          variant="outline"
          onClick={() => save("excel")}
          disabled={off}
          title="Every GSTR-1 table, HSN summary included, in Excel"
        >
          {icon("excel", FileSpreadsheet)}
          Download report
        </Button>
        {tab === "gstr1" && (
          <>
            <Button variant="outline" onClick={() => save("json")} disabled={off}>
              {icon("json", FileJson)}
              Download JSON
            </Button>
            <Button
              onClick={() => save("zip")}
              disabled={off}
              title="The month's folder: the GST working sheet, the GSTR-3B summary, and the GSTR-1 JSON with every bill's PDF"
            >
              {icon("zip", FileArchive)}
              Download ZIP
            </Button>
          </>
        )}
      </>
    );

  return (
    <div className="grid gap-5 lg:grid-cols-[210px_minmax(0,1fr)] lg:gap-8">
      <ReturnsMenu value={tab} onChange={changeTab} />

      <div className="min-w-0 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">{title}</h2>
            <p className="text-sm text-muted-foreground">{DESCRIPTION[tab]}</p>
          </div>
          <div className="flex flex-wrap gap-2">{actions}</div>
        </div>

        <div className="space-y-3 rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-xs font-medium text-muted-foreground">
              Financial year
              <select className={cn(selectClass, "mt-1 block")} value={fy} onChange={(e) => changeFy(Number(e.target.value))}>
                {fys.map((y) => (
                  <option key={y} value={y}>
                    FY {String(y % 100).padStart(2, "0")}-{String((y + 1) % 100).padStart(2, "0")}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-muted-foreground">
              Filing
              {tab === "gstr7" ? (
                <span className="mt-1 flex h-9 items-center text-sm text-foreground">Monthly</span>
              ) : (
                <select
                  className={cn(selectClass, "mt-1 block")}
                  value={months}
                  onChange={(e) => changeMonths(e.target.value === "3" ? 3 : 1)}
                >
                  <option value={1}>Monthly</option>
                  <option value={3}>Quarterly (QRMP)</option>
                </select>
              )}
            </label>
            {data && tab !== "gstr7" && (
              <label className="text-xs font-medium text-muted-foreground">
                GSTIN
                {data.gstins.length > 1 ? (
                  <select
                    className={cn(selectClass, "mt-1 block font-mono")}
                    value={data.gstin}
                    onChange={(e) => setGstin(e.target.value)}
                  >
                    {data.gstins.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="mt-1 flex h-9 items-center font-mono text-sm text-foreground">{data.gstin}</span>
                )}
              </label>
            )}
          </div>
          {choices.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing to file in this year yet.</p>
          ) : (
            <PeriodPills fy={fy} months={months} today={today} value={period} onChange={setPeriod} />
          )}
          {range && (
            <p className="text-xs text-muted-foreground">
              {longDate(range.from)} – {longDate(range.to)}
            </p>
          )}
        </div>

        {tab === "gstr7" ? (
          period ? (
            <Gstr7View period={period} today={today} />
          ) : null
        ) : query.error ? (
          <p role="alert" className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {(query.error as Error).message}
          </p>
        ) : !data ? (
          <Skeleton className="h-72 rounded-xl" />
        ) : tab === "gstr3b" && g3 ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label={`3.1(a) Taxable value · ${label}`} value={money(g3.outward.taxable.taxable)} sub="Credit notes taken off" />
              <Stat
                label="Tax payable (before ITC)"
                value={money(g3.payable.total)}
                sub={`IGST ${money(g3.payable.igst)} · CGST ${money(g3.payable.cgst)} · SGST ${money(g3.payable.sgst)}`}
              />
              <Stat
                label="3.1(b) Zero rated (exports)"
                value={money(g3.outward.zeroRated.taxable)}
                sub={`IGST ${money(g3.outward.zeroRated.igst)}`}
              />
              <Stat
                label="3.2 Unregistered, other States"
                value={money(g3.interStateUnregistered.reduce((s, p) => s + p.taxable, 0))}
                sub={`${g3.interStateUnregistered.length} place${g3.interStateUnregistered.length === 1 ? "" : "s"} of supply`}
              />
            </div>
            {problems > 0 && (
              <p className="rounded-lg bg-amber-500/10 px-4 py-2.5 text-sm text-amber-700 dark:text-amber-400">
                GSTR-1 has {problems} thing{problems === 1 ? "" : "s"} to check. 3B is filled from GSTR-1, so fix them
                there first.{" "}
                <button
                  type="button"
                  className="font-medium underline"
                  onClick={() => {
                    setView("issues");
                    changeTab("gstr1");
                  }}
                >
                  Show them
                </button>
              </p>
            )}
            <div className="overflow-hidden rounded-xl border bg-card">
              <Gstr3bView r={g3} />
            </div>
            <p className="flex gap-2 text-xs text-muted-foreground">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              File GSTR-1 first: the portal fills 3.1 and 3.2 of GSTR-3B from it. Check these figures against the
              portal&apos;s, add ITC from GSTR-2B, then pay and file.
            </p>
          </>
        ) : tab === "hsn" ? (
          <>
            <div className="overflow-hidden rounded-xl border bg-card">
              <HsnTable rows={data.hsn} />
            </div>
            <p className="flex gap-2 text-xs text-muted-foreground">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Goes into table 12 of GSTR-1 for {label}. Download report gives it as a sheet of the GSTR-1 Excel.
            </p>
          </>
        ) : (
          <Gstr1Panel data={data} label={label} fetching={query.isFetching} view={view} onView={setView} />
        )}
      </div>
    </div>
  );
}
