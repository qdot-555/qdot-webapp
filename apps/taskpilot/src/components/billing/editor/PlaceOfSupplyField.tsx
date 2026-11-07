"use client";

import { SearchableSelect } from "@/components/ui/searchable-select";
import { gstStateOptions } from "@/lib/billing/gst-states";
import { chargesNoTax, isExport, type SupplyType } from "@/lib/billing/supply";

// The empty choice lets a draft go back to no place of supply.
const STATE_OPTIONS = [{ value: "", label: "Select a state" }, ...gstStateOptions()];

const fieldClass =
  "h-9 w-full rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

/** The line under the place of supply: which tax applies, or why it cannot change. */
function hintFor(a: { issued: boolean; note: boolean; label: string; supplyType: SupplyType; placeOfSupply: string; interstate: boolean }) {
  if (a.issued) return `Kept as issued. To change it, cancel this ${a.label.toLowerCase()} and issue a new one.`;
  if (a.note) return "Follows the invoice.";
  const exported = isExport(a.supplyType);
  if (chargesNoTax(a.supplyType)) return exported ? "Zero-rated export: no GST is charged." : "No GST on a bill of supply.";
  if (exported) return "Export: IGST applies.";
  if (!a.placeOfSupply) return "";
  return a.interstate ? "Interstate supply: IGST applies." : "Within the state: CGST + SGST apply.";
}

export function PlaceOfSupplyField({
  value,
  onChange,
  issued,
  note,
  label,
  supplyType,
  interstate,
}: {
  value: string;
  onChange: (code: string) => void;
  issued: boolean;
  note: boolean;
  label: string;
  supplyType: SupplyType;
  interstate: boolean;
}) {
  return (
    <label className="col-span-2 block text-sm font-medium">
      Place of supply
      <SearchableSelect
        className={`${fieldClass} mt-1`}
        value={value}
        onValueChange={onChange}
        disabled={issued || note || isExport(supplyType)}
        options={STATE_OPTIONS}
        placeholder="Select a state"
        searchPlaceholder="Type a state or GST code…"
      />
      <span className="mt-1 block text-xs font-normal text-muted-foreground">
        {hintFor({ issued, note, label, supplyType, placeOfSupply: value, interstate })}
      </span>
    </label>
  );
}
