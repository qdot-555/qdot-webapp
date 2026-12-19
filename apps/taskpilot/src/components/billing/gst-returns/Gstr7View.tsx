"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAppMutation } from "@/lib/hooks/useAppMutation";
import { FileSpreadsheet, Info, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import { periodTag } from "@/lib/billing/gst-export/summary";
import { gstr7Table3, type Gstr7Totals, type TdsDeduction } from "@/lib/billing/tds";
import { saveBlob } from "@/lib/save-file";
import { cn } from "@/lib/utils";
import { money } from "./Gstr1Tables";
import { Stat } from "./ReturnsMenu";
import { TdsDeductionDialog } from "./TdsDeductionDialog";

interface Gstr7Response {
  ok: true;
  period: { period: string; fp: string; from: string; to: string };
  gstin: string;
  gstins: string[];
  dueBy: string;
  rows: TdsDeduction[];
  totals: Gstr7Totals;
  canEdit: boolean;
  canManage: boolean;
}

const th = "whitespace-nowrap px-3 py-2.5 font-semibold";
const td = "px-3 py-2.5";
const num = cn(td, "text-right tabular-nums");
const head = "border-b bg-muted/40 text-left text-[11px] uppercase tracking-wider text-muted-foreground";
const dmy = (iso: string) => iso.split("-").reverse().join("-");

type Tab = "table3" | "payments";

/**
 * GSTR-7 for a month, as Swipe and the portal lay it out: the TDS deducted on
 * payments to suppliers, table 3 by deductee, each payment behind it, and the
 * tax to pay. Deductions are recorded here.
 */
export function Gstr7View({ period, today }: { period: string; today: string }) {
  const qc = useQueryClient();
  const [gstin, setGstin] = useState<string | undefined>(undefined);
  const [tab, setTab] = useState<Tab>("payments");
  const [dialog, setDialog] = useState<{ editing: TdsDeduction | null } | null>(null);
  const [busy, setBusy] = useState(false);

  const query = useQuery({
    queryKey: ["billing", "gstr7", period, gstin ?? ""],
    queryFn: () => apiClient.get<Gstr7Response>(API.BILLING_TDS({ period, gstin }), "Could not prepare GSTR-7"),
    enabled: !!period,
    staleTime: 30_000,
  });
  const data = query.data;
  const refresh = () => qc.invalidateQueries({ queryKey: ["billing", "gstr7"] });

  const save = useAppMutation({
    mutationFn: (v: { id: string | null; body: Record<string, unknown> }) =>
      v.id
        ? apiClient.patch(API.BILLING_TDS_ITEM(v.id), v.body, "Could not save the deduction")
        : apiClient.post(API.BILLING_TDS(), v.body, "Could not record the deduction"),
    onSuccess: (_r, v) => {
      refresh();
      setDialog(null);
      toast.success(v.id ? "Deduction updated" : "Deduction recorded");
    },
  });
  const remove = useAppMutation({
    mutationFn: (id: string) => apiClient.delete(API.BILLING_TDS_ITEM(id), "Could not delete the deduction"),
    onSuccess: () => {
      refresh();
      toast.success("Deduction deleted");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not delete the deduction"),
  });

  const download = async () => {
    if (!data || busy) return;
    setBusy(true);
    const name = `${data.gstin}_GSTR7_${periodTag(data.period.fp, 1)}.xlsx`;
    const toastId = toast.loading("Preparing GSTR-7 Excel…");
    try {
      saveBlob(await apiClient.blob(API.BILLING_TDS({ period, gstin: data.gstin, format: "excel" }), "Could not download GSTR-7"), name);
      toast.success(`Downloaded ${name}`, { id: toastId });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not download GSTR-7", { id: toastId });
    } finally {
      setBusy(false);
    }
  };

  if (query.error) {
    return (
      <p role="alert" className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">
        {(query.error as Error).message}
      </p>
    );
  }
  if (!data) return <Skeleton className="h-72 rounded-xl" />;

  const t = data.totals;
  const table3 = gstr7Table3(data.rows);
  // A new deduction is dated today when the month is this one, else on its last day.
  const defaultDate = today >= data.period.from && today <= data.period.to ? today : data.period.to < today ? data.period.to : today;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Filing under</span>
          {data.gstins.length > 1 ? (
            <select
              className="h-9 rounded-md border bg-background px-2 font-mono text-sm"
              value={data.gstin}
              onChange={(e) => setGstin(e.target.value)}
              aria-label="GSTIN"
            >
              {data.gstins.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          ) : (
            <span className="font-mono">{data.gstin}</span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={download} disabled={busy}>
            {busy ? <LoadingSpinner size="sm" className="mr-1.5" /> : <FileSpreadsheet className="mr-1.5 h-4 w-4" />}
            Download Excel
          </Button>
          {data.canEdit && (
            <Button
              onClick={() => {
                save.reset();
                setDialog({ editing: null });
              }}
            >
              <Plus className="mr-1.5 h-4 w-4" />
              Record TDS deducted
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Payments with TDS" value={String(t.deductions)} sub={`${table3.length} supplier${table3.length === 1 ? "" : "s"}`} />
        <Stat label="Amount paid (without GST)" value={money(t.amountPaid)} sub="What the TDS is worked out on" />
        <Stat
          label="TDS to pay"
          value={money(t.total)}
          sub={`IGST ${money(t.igst)} · CGST ${money(t.cgst)} · SGST ${money(t.sgst)}`}
        />
        <Stat label="Due by" value={data.dueBy} sub="The 10th of the next month" />
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="flex gap-1 overflow-x-auto border-b px-2" role="tablist" aria-label="GSTR-7 tables">
          {(
            [
              ["payments", `Payments (${data.rows.length})`],
              ["table3", "Table 3 · TDS details"],
            ] as const
          ).map(([key, text]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={cn(
                "whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium",
                tab === key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              {text}
            </button>
          ))}
          {query.isFetching && <LoadingSpinner size="sm" className="ml-auto self-center" />}
        </div>

        <div className="overflow-x-auto">
          {tab === "table3" ? (
            <table className="w-full text-sm">
              <thead className={head}>
                <tr>
                  <th className={th}>GSTIN of deductee</th>
                  <th className={th}>Trade name / legal name</th>
                  <th className={cn(th, "text-right")}>Amount paid on which tax is deducted</th>
                  <th className={cn(th, "text-right")}>IGST</th>
                  <th className={cn(th, "text-right")}>CGST</th>
                  <th className={cn(th, "text-right")}>SGST/UTGST</th>
                  <th className={cn(th, "text-right")}>Rate of TDS</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {table3.map((r) => (
                  <tr key={`${r.deducteeGstin}-${r.interState}`}>
                    <td className={cn(td, "font-mono")}>{r.deducteeGstin}</td>
                    <td className={td}>{r.deducteeName}</td>
                    <td className={num}>{money(r.amountPaid)}</td>
                    <td className={num}>{money(r.igst)}</td>
                    <td className={num}>{money(r.cgst)}</td>
                    <td className={num}>{money(r.sgst)}</td>
                    <td className={num}>{r.interState ? "2% IGST" : "1% + 1%"}</td>
                  </tr>
                ))}
                {table3.length === 0 && <Empty cols={7} canEdit={data.canEdit} />}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-sm">
              <thead className={head}>
                <tr>
                  <th className={th}>Date</th>
                  <th className={th}>Supplier</th>
                  <th className={th}>Reference</th>
                  <th className={cn(th, "text-right")}>Amount paid</th>
                  <th className={cn(th, "text-right")}>TDS</th>
                  <th className={th}>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.rows.map((r) => (
                  <tr key={r.id}>
                    <td className={cn(td, "whitespace-nowrap")}>{dmy(r.paidOn)}</td>
                    <td className={td}>
                      <div className="font-medium">{r.deducteeName}</div>
                      <div className="font-mono text-xs text-muted-foreground">{r.deducteeGstin}</div>
                    </td>
                    <td className={cn(td, "text-muted-foreground")}>{r.reference ?? "—"}</td>
                    <td className={num}>{money(r.amountPaid)}</td>
                    <td className={num}>
                      {money(r.igst + r.cgst + r.sgst)}
                      <div className="text-xs text-muted-foreground">{r.interState ? "IGST" : "CGST + SGST"}</div>
                    </td>
                    <td className={cn(td, "whitespace-nowrap text-right")}>
                      {data.canEdit && (
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Edit the payment to ${r.deducteeName}`}
                          onClick={() => {
                            save.reset();
                            setDialog({ editing: r });
                          }}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                      )}
                      {data.canManage && (
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Delete the payment to ${r.deducteeName}`}
                          disabled={remove.isPending}
                          onClick={() => {
                            if (window.confirm(`Delete the TDS of ${money(r.igst + r.cgst + r.sgst)} on the payment to ${r.deducteeName}?`)) {
                              remove.mutate(r.id);
                            }
                          }}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
                {data.rows.length === 0 && <Empty cols={6} canEdit={data.canEdit} />}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <p className="flex gap-2 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        GSTR-7 is monthly, filed by whoever deducts GST TDS (section 51): government departments, local authorities,
        government agencies and notified bodies, at 2% on contracts worth more than ₹2,50,000 without GST. On the portal
        enter table 3 from the Excel (or this page), pay table 5 from the cash ledger, and file. If a customer deducts TDS
        from what it pays you, that is its GSTR-7; the credit reaches you on the portal, not here.
      </p>

      {dialog && (
        <TdsDeductionDialog
          gstin={data.gstin}
          defaultDate={defaultDate}
          maxDate={today}
          editing={dialog.editing}
          pending={save.isPending}
          error={save.error instanceof Error ? save.error.message : null}
          onSave={(body) => save.mutate({ id: dialog.editing?.id ?? null, body })}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}

function Empty({ cols, canEdit }: { cols: number; canEdit: boolean }) {
  return (
    <tr>
      <td colSpan={cols} className="px-4 py-10 text-center text-sm text-muted-foreground">
        No TDS deducted is recorded for this month.
        {canEdit && " Use Record TDS deducted when you pay a supplier and keep back GST TDS."}
      </td>
    </tr>
  );
}
