import { TAX_RATE_VALUES } from "@/lib/tax-rates";
import { parseScaled } from "@/lib/billing/calc";
import { valuesById, type CustomFieldDefinition } from "@/lib/billing/custom-fields";
import { untaxedTreatment, type BillingLine, type GstTreatment } from "@/lib/billing/types";
import type { BillingItemOption } from "./hooks";

/** One row of the document editor, as typed. */
export interface EditorLine {
  key: string;
  itemId: string | null;
  name: string;
  description: string;
  hsn: string;
  unit: string;
  quantity: string;
  unitPrice: string;
  priceIncludesTax: boolean;
  discountPercent: string;
  taxRate: string;
  cessRate: string;
  /** "" when never chosen: worked out from the rate and the document. */
  gstTreatment: GstTreatment | "";
  section: string;
  period: string;
  /** Line custom field values by field id. */
  customFields: Record<string, string>;
  /** Where this line sat on the saved document, so it keeps its own issued fields after a line above is removed. */
  stored?: number;
}

let lineCounter = 0;
export const newKey = () => `line-${++lineCounter}`;

/** The default value of each line custom field that is switched on. */
export function lineFieldDefaults(defs: CustomFieldDefinition[] | undefined): Record<string, string> {
  return Object.fromEntries(
    (defs ?? []).filter((d) => d.enabled && d.placement === "line" && d.defaultValue).map((d) => [d.id, d.defaultValue])
  );
}

export function blankLine(fields: Record<string, string> = {}): EditorLine {
  return {
    key: newKey(),
    itemId: null,
    name: "",
    description: "",
    hsn: "",
    unit: "",
    quantity: "1",
    unitPrice: "",
    priceIncludesTax: false,
    discountPercent: "0",
    taxRate: "18",
    cessRate: "0",
    gstTreatment: "",
    section: "",
    period: "",
    customFields: { ...fields },
  };
}

export function lineFromItem(item: BillingItemOption, quantity = "1", fields: Record<string, string> = {}): EditorLine {
  return {
    key: newKey(),
    itemId: item.id,
    name: item.name,
    description: "",
    hsn: item.hsn ?? "",
    unit: item.unit ?? "",
    quantity,
    unitPrice: item.sellingPrice ?? "",
    priceIncludesTax: item.priceIncludesTax,
    discountPercent: "0",
    taxRate: TAX_RATE_VALUES.includes(item.taxRate) ? item.taxRate : "0",
    cessRate: "0",
    gstTreatment: item.gstTreatment ?? "",
    section: "",
    period: "",
    customFields: { ...fields },
  };
}

/** A saved line as the editor types it. */
export function lineFromDocument(l: BillingLine, position: number): EditorLine {
  return {
    key: newKey(),
    itemId: l.itemId,
    name: l.name,
    description: l.description ?? "",
    hsn: l.hsn ?? "",
    unit: l.unit ?? "",
    quantity: trimNumber(l.quantity),
    unitPrice: l.unitPrice,
    priceIncludesTax: l.priceIncludesTax,
    discountPercent: trimNumber(l.discountPercent),
    taxRate: l.taxRate,
    cessRate: trimNumber(l.cessRate ?? "0"),
    gstTreatment: l.gstTreatment ?? "",
    section: l.section ?? "",
    period: l.period ?? "",
    customFields: valuesById(l.customFields ?? []),
    stored: position,
  };
}

/** Trailing zeros off a stored numeric, so "2.000" edits as "2". */
export function trimNumber(v: string) {
  return v.includes(".") ? v.replace(/\.?0+$/, "") : v;
}

/** What the arithmetic can use, while a field is half-typed. */
export function calcSafe(line: EditorLine) {
  const ok = (v: string, places: number) => (parseScaled(v || "0", places) === null ? "0" : v || "0");
  return {
    quantity: ok(line.quantity, 3),
    unitPrice: ok(line.unitPrice, 2),
    priceIncludesTax: line.priceIncludesTax,
    discountPercent: ok(line.discountPercent, 2),
    // Nil-rated, exempt and non-GST lines carry no GST, whatever rate was picked.
    taxRate: untaxedTreatment(line.gstTreatment || null) ? "0" : line.taxRate,
    cessRate: untaxedTreatment(line.gstTreatment || null) ? "0" : ok(line.cessRate, 2),
  };
}

/** The lines as the save sends them; no cess where no tax is charged. */
export function linesInput(lines: EditorLine[], taxed: boolean) {
  return lines.map((l) => ({
    itemId: l.itemId,
    name: l.name,
    description: l.description,
    hsn: l.hsn,
    unit: l.unit,
    quantity: l.quantity.trim(),
    unitPrice: l.unitPrice.trim() || "0",
    priceIncludesTax: l.priceIncludesTax,
    discountPercent: l.discountPercent.trim() || "0",
    taxRate: l.taxRate,
    cessRate: taxed ? l.cessRate.trim() || "0" : "0",
    gstTreatment: l.gstTreatment || null,
    section: l.section,
    period: l.period,
    customFields: l.customFields,
    // A line added in the editor came from no saved line.
    stored: l.stored ?? null,
  }));
}
