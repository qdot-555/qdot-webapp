import { TAX_RATE_VALUES } from "@/lib/tax-rates";
import { parseScaled } from "@/lib/billing/calc";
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
}

let lineCounter = 0;
export const newKey = () => `line-${++lineCounter}`;

export function blankLine(): EditorLine {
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
  };
}

export function lineFromItem(item: BillingItemOption, quantity = "1"): EditorLine {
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
    taxRate: line.taxRate,
  };
}
