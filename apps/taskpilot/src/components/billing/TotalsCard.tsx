"use client";

import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { formatCurrency } from "@/lib/format-currency";
import { amountInWords, toPaise, type ChargeAmounts, type DocumentTotals } from "@/lib/billing/calc";
import { REVERSE_CHARGE_LINE, chargesNoTax, type SupplyType } from "@/lib/billing/supply";
import { ExtraDiscountField, type EditorCharge, type ExtraDiscountState } from "./DocumentExtras";

/** The running totals beside the editor, with the extra discount typed in place. */
export function TotalsCard({
  totals: t,
  charges,
  chargeAmounts,
  interstate,
  extra,
  onExtraChange,
  supplyType = "tax_invoice",
}: {
  totals: DocumentTotals;
  charges: EditorCharge[];
  chargeAmounts: ChargeAmounts[];
  interstate: boolean;
  extra: ExtraDiscountState;
  onExtraChange: (next: ExtraDiscountState) => void;
  supplyType?: SupplyType;
}) {
  const taxed = !chargesNoTax(supplyType);
  return (
    <div className="space-y-1.5 rounded-xl border bg-card p-4 text-sm">
      <div className="pb-1">
        <p className="text-sm font-semibold">Invoice calculation</p>
        <p className="text-xs text-muted-foreground">Indian GST summary</p>
      </div>
      <Row label="Subtotal" value={t.subtotal} />
      {Number(t.discountTotal) > 0 && <Row label="Discount" value={`-${t.discountTotal}`} />}
      {charges.map((c, i) =>
        Number(chargeAmounts[i]?.amount) > 0 ? (
          <Row key={c.key} label={c.name || "Charge"} value={chargeAmounts[i].amount} />
        ) : null
      )}
      {/* Before tax: the taxable amount below is after it. */}
      <ExtraDiscountField value={extra} onChange={onExtraChange} amount={t.extraDiscount} />
      {(taxed || supplyType === "export_lut") && <Row label="Taxable amount" value={t.taxableTotal} />}
      {taxed &&
        (interstate ? (
          <Row label="IGST" value={t.igstTotal} />
        ) : (
          <>
            <Row label="CGST" value={t.cgstTotal} />
            <Row label="SGST" value={t.sgstTotal} />
          </>
        ))}
      {taxed && toPaise(t.cessTotal) !== 0 && <Row label="Cess" value={t.cessTotal} />}
      {supplyType === "reverse_charge" && (
        <>
          <Row label={REVERSE_CHARGE_LINE} value={t.taxTotal} />
          <p className="text-xs text-muted-foreground">The buyer pays this tax to the government; it is not in the total.</p>
        </>
      )}
      {Number(t.roundOff) !== 0 && <Row label="Round off" value={t.roundOff} />}
      <div className="border-t pt-2">
        <p className="text-xs text-muted-foreground">{amountInWords(t.total)}</p>
        <div className="mt-1 flex items-center justify-between text-base font-semibold">
          <span>Total invoice amount</span>
          <span className="tabular-nums">{formatCurrency(t.total)}</span>
        </div>
      </div>
    </div>
  );
}

export type EditorSaveMode = "draft" | "save" | "print";

/** The bar that stays at the foot of the editor, with the total and the save buttons. */
export function EditorActionBar({
  total,
  label,
  isDraft,
  canDraft,
  pending,
  saving,
  onCancel,
  onSubmit,
}: {
  total: string;
  label: string;
  isDraft: boolean;
  canDraft: boolean;
  pending: boolean;
  saving: EditorSaveMode | null;
  onCancel: () => void;
  onSubmit: (mode: EditorSaveMode) => void;
}) {
  return (
    <div className="billing-no-print sticky bottom-0 z-30 -mx-4 border-t bg-background/95 backdrop-blur sm:-mx-6">
      {/* Right padding keeps the buttons clear of the chat and assistant bubbles (56px, 20px from the edge). */}
      <div className="flex flex-wrap items-center justify-between gap-3 py-3 pl-4 pr-20 sm:pl-6 sm:pr-24">
        <div className="text-sm">
          <span className="text-muted-foreground">TOTAL </span>
          <strong className="text-lg tabular-nums">{formatCurrency(total)}</strong>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" onClick={onCancel} disabled={pending}>
            Cancel
          </Button>
          {canDraft && (
            <Button variant="outline" onClick={() => onSubmit("draft")} disabled={pending}>
              {saving === "draft" && <LoadingSpinner size="sm" className="mr-1.5" />}
              {isDraft ? "Save draft" : "Save as draft"}
            </Button>
          )}
          <Button variant="outline" onClick={() => onSubmit("print")} disabled={pending}>
            {saving === "print" && <LoadingSpinner size="sm" className="mr-1.5" />}
            {isDraft ? "Issue & print" : "Save and print"}
          </Button>
          <Button onClick={() => onSubmit("save")} disabled={pending}>
            {saving === "save" && <LoadingSpinner size="sm" className="mr-1.5" />}
            {isDraft ? `Issue ${label.toLowerCase()}` : "Save"}
          </Button>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between text-muted-foreground">
      <span>{label}</span>
      <span className="tabular-nums text-foreground">{formatCurrency(value)}</span>
    </div>
  );
}
