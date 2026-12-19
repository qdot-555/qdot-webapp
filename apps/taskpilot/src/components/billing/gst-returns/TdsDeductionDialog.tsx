"use client";

import { useEffect, useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import { TDS_THRESHOLD_PAISE, isInterState, tdsDeductionSchema, tdsOn, type TdsDeduction } from "@/lib/billing/tds";
import { cn } from "@/lib/utils";
import { money } from "./Gstr1Tables";

interface Vendor {
  id: string;
  name: string;
  gstin: string | null;
}

const field = "text-xs font-medium text-muted-foreground";

/**
 * Record (or correct) TDS deducted on a payment to a supplier. The tax is shown
 * as the server will work it out: 2% of the amount paid without GST, IGST
 * across States, else CGST + SGST.
 */
export function TdsDeductionDialog({
  gstin,
  defaultDate,
  maxDate,
  editing,
  pending,
  error,
  onSave,
  onClose,
}: {
  gstin: string;
  defaultDate: string;
  maxDate: string;
  editing: TdsDeduction | null;
  pending: boolean;
  error: string | null;
  onSave: (body: Record<string, unknown>) => void;
  onClose: () => void;
}) {
  const ids = useId();
  const [name, setName] = useState(editing?.deducteeName ?? "");
  const [deductee, setDeductee] = useState(editing?.deducteeGstin ?? "");
  const [paidOn, setPaidOn] = useState(editing?.paidOn ?? defaultDate);
  const [amount, setAmount] = useState(editing ? (editing.amountPaid / 100).toFixed(2) : "");
  const [override, setOverride] = useState<boolean | null>(editing ? editing.interState : null);
  const [reference, setReference] = useState(editing?.reference ?? "");
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [shown, setShown] = useState<string | null>(null);

  // Suppliers saved under Vendors, to fill the name and GSTIN from.
  const [search, setSearch] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setSearch(name.trim()), 250);
    return () => clearTimeout(t);
  }, [name]);
  const vendors = useQuery({
    queryKey: ["vendors", "tds", search],
    queryFn: () => apiClient.get<{ vendors: Vendor[] }>(API.VENDORS(search), "Could not load suppliers"),
    enabled: search.length >= 2,
    staleTime: 60_000,
  });
  const matches = (vendors.data?.vendors ?? []).filter((v) => v.gstin).slice(0, 8);
  const pickVendor = (value: string) => {
    const v = matches.find((m) => m.name === value);
    if (v?.gstin) setDeductee(v.gstin.toUpperCase());
  };

  const upper = deductee.trim().toUpperCase();
  const auto = upper.length >= 2 ? isInterState(gstin, upper) : false;
  const interState = override ?? auto;
  const paise = Math.round(Number(amount.replace(/[,\s₹]/g, "")) * 100);
  const tax = Number.isFinite(paise) && paise > 0 ? tdsOn(paise, interState) : null;

  const body = {
    gstin,
    deducteeGstin: upper,
    deducteeName: name,
    paidOn,
    amountPaid: amount,
    interState,
    reference,
    notes,
  };
  const check = tdsDeductionSchema.safeParse(body);
  const problem = !check.success ? check.error.issues[0]?.message : paidOn > maxDate ? "The date of payment cannot be in the future." : null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (problem) {
      setShown(problem);
      return;
    }
    setShown(null);
    onSave(body);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit TDS deduction" : "Record TDS deducted"}</DialogTitle>
            <DialogDescription>
              On a payment to a supplier, under GSTIN <span className="font-mono">{gstin}</span>. It goes into GSTR-7 for
              the month of the payment.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className={cn(field, "sm:col-span-2")}>
              Supplier (deductee)
              <Input
                className="mt-1"
                list={`${ids}-vendors`}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  pickVendor(e.target.value);
                }}
                placeholder="Name, or pick a saved supplier"
                autoFocus
              />
              <datalist id={`${ids}-vendors`}>
                {matches.map((v) => (
                  <option key={v.id} value={v.name}>
                    {v.gstin}
                  </option>
                ))}
              </datalist>
            </label>
            <label className={field}>
              Supplier&apos;s GSTIN
              <Input
                className="mt-1 font-mono uppercase"
                value={deductee}
                onChange={(e) => setDeductee(e.target.value)}
                maxLength={15}
                placeholder="29AABCU9603R1ZJ"
              />
            </label>
            <label className={field}>
              Date of payment
              <Input className="mt-1" type="date" value={paidOn} max={maxDate} onChange={(e) => setPaidOn(e.target.value)} />
            </label>
            <label className={field}>
              Amount paid, without GST (₹)
              <Input
                className="mt-1 tabular-nums"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="300000"
              />
            </label>
            <div className={field}>
              Supply
              <div className="mt-1 inline-flex rounded-md border p-0.5" role="group" aria-label="Supply">
                {([false, true] as const).map((v) => (
                  <button
                    key={String(v)}
                    type="button"
                    aria-pressed={interState === v}
                    onClick={() => setOverride(v === auto ? null : v)}
                    className={cn(
                      "rounded px-2.5 py-1 text-sm",
                      interState === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {v ? "Inter-State" : "Within State"}
                  </button>
                ))}
              </div>
            </div>
            <label className={field}>
              Reference
              <Input
                className="mt-1"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="Supplier's invoice or contract no."
                maxLength={100}
              />
            </label>
            <label className={field}>
              Notes
              <Input className="mt-1" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
            </label>
          </div>

          <div className="rounded-lg border bg-muted/30 px-3 py-2.5 text-sm">
            <div className="flex flex-wrap justify-between gap-2">
              <span className="text-muted-foreground">
                TDS at 2%{" "}
                {interState ? "(IGST, the supply is inter-State)" : "(1% CGST + 1% SGST, within the State)"}
                {override !== null && override !== auto && " · changed from what the GSTINs say"}
              </span>
              <span className="font-semibold tabular-nums">
                {tax ? money(tax.igst + tax.cgst + tax.sgst) : "—"}
              </span>
            </div>
            {tax && (
              <div className="mt-1 text-xs text-muted-foreground tabular-nums">
                IGST {money(tax.igst)} · CGST {money(tax.cgst)} · SGST {money(tax.sgst)}
              </div>
            )}
          </div>

          {tax && paise <= TDS_THRESHOLD_PAISE && (
            <p className="flex gap-2 text-xs text-amber-700 dark:text-amber-400">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              TDS applies only when the contract is worth more than ₹2,50,000 without GST. Record this only if the
              payment is part of such a contract.
            </p>
          )}
          {(shown || error) && (
            <p role="alert" className="text-sm text-destructive">
              {shown ?? error}
            </p>
          )}

          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <LoadingSpinner size="sm" className="mr-1.5" />}
              {editing ? "Save changes" : "Record deduction"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
