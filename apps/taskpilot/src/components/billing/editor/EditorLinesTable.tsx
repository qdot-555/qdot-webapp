"use client";

import { Fragment, useState } from "react";
import { ChevronDown, ChevronRight, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { formatCurrency } from "@/lib/format-currency";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { TAX_RATE_OPTIONS } from "@/lib/tax-rates";
import type { LineAmounts } from "@/lib/billing/calc";
import { GST_TREATMENT_LABEL, GST_TREATMENTS, untaxedTreatment, type GstTreatment } from "@/lib/billing/types";
import type { CustomFieldDefinition } from "@/lib/billing/custom-fields";
import type { EditorLine } from "../editor-lines";
import { CustomFieldInputs } from "./CustomFieldInputs";

const fieldClass =
  "h-9 w-full rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

/** Whether a line has anything typed in its extra details, so they open by themselves. */
function hasDetails(l: EditorLine) {
  return !!(
    l.section ||
    l.period ||
    l.gstTreatment ||
    (l.cessRate && Number(l.cessRate) > 0) ||
    Object.values(l.customFields).some(Boolean)
  );
}

/** The lines as typed, with the amounts each comes to. */
export function EditorLinesTable({
  lines,
  amounts,
  taxed,
  showRate = false,
  lineFields,
  issued,
  currency = "INR",
  onUpdate,
  onRemove,
}: {
  lines: EditorLine[];
  amounts: LineAmounts[];
  /** False on a bill of supply or an LUT export: no rate or cess to pick. */
  taxed: boolean;
  /** Pick a rate even where none is charged: a challan without GST keeps it for the e-way bill and the invoice. */
  showRate?: boolean;
  lineFields: CustomFieldDefinition[];
  /** An issued document keeps dropdown values whose choice was removed since. */
  issued?: boolean;
  currency?: string;
  onUpdate: (key: string, patch: Partial<EditorLine>) => void;
  onRemove: (key: string) => void;
}) {
  const [open, setOpen] = useState<Set<string>>(() => new Set(lines.filter(hasDetails).map((l) => l.key)));
  const toggle = (key: string) =>
    setOpen((s) => {
      const next = new Set(s);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const rateColumn = taxed || showRate;
  const columns = rateColumn ? 10 : 9;
  // A line field needed before issue stays in view on every line.
  const alwaysOpen = lineFields.some((d) => d.requiredBeforeIssue);

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[60rem] text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
          <tr className="border-b">
            <th className="w-8 px-3 py-2">#</th>
            <th className="px-2 py-2">Item</th>
            <th className="w-24 px-2 py-2">HSN/SAC</th>
            <th className="w-20 px-2 py-2">Qty</th>
            <th className="w-20 px-2 py-2">Unit</th>
            <th className="w-32 px-2 py-2">Price</th>
            <th className="w-20 px-2 py-2">Disc %</th>
            {rateColumn && (
              <th className="w-24 px-2 py-2" title={taxed ? undefined : "Not charged on this document"}>
                {taxed ? "GST" : "GST rate"}
              </th>
            )}
            <th className="w-32 px-2 py-2 text-right">Amount</th>
            <th className="w-10" />
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => {
            const expanded = alwaysOpen || open.has(l.key);
            return (
              <Fragment key={l.key}>
                <tr className={expanded ? "align-top" : "border-b align-top last:border-0"}>
                  <td className="px-3 py-2 pt-4 text-muted-foreground">{i + 1}</td>
                  <td className="px-2 py-2">
                    <input
                      className={fieldClass}
                      value={l.name}
                      aria-label={`Item ${i + 1} name`}
                      placeholder="Item name"
                      maxLength={200}
                      onChange={(e) => onUpdate(l.key, { name: e.target.value })}
                    />
                    <input
                      className={`${fieldClass} mt-1 h-8 text-xs`}
                      value={l.description}
                      aria-label={`Item ${i + 1} description`}
                      placeholder="Description (optional)"
                      maxLength={1000}
                      onChange={(e) => onUpdate(l.key, { description: e.target.value })}
                    />
                    <button
                      type="button"
                      className="mt-1 inline-flex items-center gap-0.5 text-xs text-muted-foreground hover:text-foreground"
                      aria-expanded={expanded}
                      onClick={() => toggle(l.key)}
                    >
                      {expanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                      More details
                    </button>
                  </td>
                  <td className="px-2 py-2">
                    <input
                      className={fieldClass}
                      value={l.hsn}
                      inputMode="numeric"
                      maxLength={8}
                      aria-label={`HSN/SAC, line ${i + 1}`}
                      onChange={(e) => onUpdate(l.key, { hsn: e.target.value.replace(/\D/g, "") })}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      className={fieldClass}
                      value={l.quantity}
                      inputMode="decimal"
                      aria-label={`Quantity, line ${i + 1}`}
                      onChange={(e) => onUpdate(l.key, { quantity: e.target.value })}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      className={fieldClass}
                      value={l.unit}
                      placeholder="Nos"
                      maxLength={20}
                      aria-label={`Unit, line ${i + 1}`}
                      onChange={(e) => onUpdate(l.key, { unit: e.target.value })}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      className={fieldClass}
                      value={l.unitPrice}
                      inputMode="decimal"
                      placeholder="0.00"
                      aria-label={`Price, line ${i + 1}`}
                      onChange={(e) => onUpdate(l.key, { unitPrice: e.target.value })}
                    />
                    {taxed && (
                      <label className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Checkbox
                          checked={l.priceIncludesTax}
                          onCheckedChange={(v) => onUpdate(l.key, { priceIncludesTax: v === true })}
                        />
                        Incl. tax
                      </label>
                    )}
                  </td>
                  <td className="px-2 py-2">
                    <input
                      className={fieldClass}
                      value={l.discountPercent}
                      inputMode="decimal"
                      aria-label={`Discount percent, line ${i + 1}`}
                      onChange={(e) => onUpdate(l.key, { discountPercent: e.target.value })}
                    />
                  </td>
                  {rateColumn && (
                    <td className="px-2 py-2">
                      <SearchableSelect
                        className={fieldClass}
                        value={l.taxRate}
                        aria-label={`GST rate, line ${i + 1}`}
                        onValueChange={(taxRate) =>
                          // A rate above 0% makes the line taxed again.
                          onUpdate(
                            l.key,
                            Number(taxRate) > 0 && untaxedTreatment(l.gstTreatment || null)
                              ? { taxRate, gstTreatment: "" }
                              : { taxRate }
                          )
                        }
                        options={TAX_RATE_OPTIONS}
                        searchPlaceholder="Rate…"
                      />
                      {untaxedTreatment(l.gstTreatment || null) && (
                        <div className="mt-1 text-xs text-muted-foreground">
                          {GST_TREATMENT_LABEL[l.gstTreatment as GstTreatment]}
                        </div>
                      )}
                    </td>
                  )}
                  <td className="px-2 py-2 pt-4 text-right tabular-nums">
                    {formatCurrency(amounts[i]?.total ?? "0", currency)}
                    {taxed && (
                      <div className="text-xs text-muted-foreground">
                        Taxable {formatCurrency(amounts[i]?.taxableValue ?? "0", currency)}
                      </div>
                    )}
                  </td>
                  <td className="px-2 py-2 pt-3">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove line ${i + 1}`}
                      disabled={lines.length === 1}
                      onClick={() => onRemove(l.key)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </td>
                </tr>
                {expanded && (
                  <tr className="border-b last:border-0">
                    <td />
                    <td colSpan={columns - 1} className="px-2 pb-3">
                      <div className="grid gap-3 rounded-lg bg-muted/30 p-3 sm:grid-cols-3">
                        <label className="block text-xs font-medium">
                          Section
                          <input
                            className={`${fieldClass} mt-1 h-8 text-xs`}
                            maxLength={60}
                            placeholder="e.g. Labour"
                            value={l.section}
                            onChange={(e) => onUpdate(l.key, { section: e.target.value })}
                          />
                        </label>
                        <label className="block text-xs font-medium">
                          Period
                          <input
                            className={`${fieldClass} mt-1 h-8 text-xs`}
                            maxLength={40}
                            placeholder="e.g. Oct 2026"
                            value={l.period}
                            onChange={(e) => onUpdate(l.key, { period: e.target.value })}
                          />
                        </label>
                        <label className="block text-xs font-medium">
                          GST treatment
                          <select
                            className={`${fieldClass} mt-1 h-8 text-xs`}
                            value={l.gstTreatment}
                            onChange={(e) => {
                              const gstTreatment = e.target.value as GstTreatment | "";
                              // Nil-rated, exempt and non-GST carry no GST: the rate goes to 0.
                              onUpdate(
                                l.key,
                                untaxedTreatment(gstTreatment || null)
                                  ? { gstTreatment, taxRate: "0", cessRate: "0" }
                                  : { gstTreatment }
                              );
                            }}
                          >
                            <option value="">Automatic (from the rate)</option>
                            {/* Above 0% a line is taxable anyway; at 0% "taxable" means nothing. */}
                            {GST_TREATMENTS.filter((t) => t !== "taxable").map((t) => (
                              <option key={t} value={t}>
                                {GST_TREATMENT_LABEL[t]}
                              </option>
                            ))}
                          </select>
                          <span className="mt-1 block font-normal text-muted-foreground">
                            For GSTR-1 table 8 and GSTR-3B 3.1(c)/(e). Non-GST: petrol, alcohol for drinking.
                          </span>
                        </label>
                        {taxed && !untaxedTreatment(l.gstTreatment || null) && (
                          <label className="block text-xs font-medium">
                            Cess %
                            <input
                              className={`${fieldClass} mt-1 h-8 text-xs`}
                              inputMode="decimal"
                              placeholder="0"
                              value={l.cessRate}
                              onChange={(e) => onUpdate(l.key, { cessRate: e.target.value })}
                            />
                          </label>
                        )}
                        <CustomFieldInputs
                          className="sm:col-span-3 sm:grid-cols-3"
                          compact
                          defs={lineFields}
                          keepValues={issued}
                          values={l.customFields}
                          onChange={(customFields) => onUpdate(l.key, { customFields })}
                        />
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
