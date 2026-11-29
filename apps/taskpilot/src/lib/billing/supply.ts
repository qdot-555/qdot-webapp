/**
 * What kind of supply a document records, and what that does to the tax on it.
 *
 * The arithmetic itself is `computeDocument`; this decides what it is asked:
 * whether tax is charged at all, whether it is IGST, and whether the buyer or
 * the seller pays it. The server and the editor both go through here, so the
 * total the editor shows is the total that is saved.
 */

import { computeDocument, type ChargeInput, type ExpenseInput, type LineInput } from "./calc";
import { FOREIGN_COUNTRY } from "./gst-states";

export const SUPPLY_TYPES = [
  "tax_invoice",
  "bill_of_supply",
  "reverse_charge",
  "export_igst",
  "export_lut",
] as const;

export type SupplyType = (typeof SUPPLY_TYPES)[number];

export const SUPPLY_TYPE_LABELS: Record<SupplyType, string> = {
  tax_invoice: "Tax invoice",
  bill_of_supply: "Bill of supply",
  reverse_charge: "Tax invoice (reverse charge)",
  export_igst: "Export with IGST",
  export_lut: "Export under LUT or bond",
};

/** What a registered seller may choose from, before the company settings narrow it. */
export const REGISTERED_SUPPLY_TYPES: readonly SupplyType[] = SUPPLY_TYPES;

export function isExport(type: SupplyType): boolean {
  return type === "export_igst" || type === "export_lut";
}

/** No GST is charged: a seller without a GSTIN, or a zero-rated export. */
export function chargesNoTax(type: SupplyType): boolean {
  return type === "bill_of_supply" || type === "export_lut";
}

/** The title printed at the top of an invoice. */
export function invoiceTitle(type: SupplyType): string {
  if (type === "bill_of_supply") return "Bill of supply";
  if (isExport(type)) return "Export invoice";
  return "Tax invoice";
}

/** The line an export invoice must carry under its title. */
export function exportDeclaration(type: SupplyType): string | null {
  if (type === "export_igst") return "Supply meant for export on payment of IGST";
  if (type === "export_lut") return "Supply meant for export under bond or letter of undertaking without payment of IGST";
  return null;
}

export const REVERSE_CHARGE_LINE = "Amount of tax subject to reverse charge";

/**
 * The supply rules a document must meet before it is saved. Returns the
 * message to show, or null when the choice is allowed.
 */
export function supplyTypeProblem(
  type: SupplyType,
  facts: {
    sellerRegistered: boolean;
    placeOfSupply: string | null;
    reverseChargeAllowed: boolean;
  }
): string | null {
  const foreign = facts.placeOfSupply === FOREIGN_COUNTRY;
  if (!facts.sellerRegistered && type !== "bill_of_supply") {
    return "Without a GSTIN, a sale is billed on a bill of supply, without GST.";
  }
  if (type === "reverse_charge" && !facts.reverseChargeAllowed) {
    return "Reverse charge is not turned on for your company. Turn it on under GST rate details in company settings.";
  }
  if (isExport(type) && !foreign) {
    return "An export invoice needs Foreign Country as the place of supply.";
  }
  if (foreign && !isExport(type) && type !== "bill_of_supply") {
    return "The place of supply is outside India. Choose Export with IGST or Export under LUT or bond.";
  }
  return null;
}

/** The lines with the tax a supply type charges: none on a bill of supply or an LUT export. */
function taxedAs<T extends { taxRate: string; cessRate?: string }>(rows: T[], type: SupplyType): T[] {
  return chargesNoTax(type) ? rows.map((r) => ({ ...r, taxRate: "0", cessRate: "0" })) : rows;
}

/** `computeDocument`, asked the way the supply type says. */
export function computeForSupply(
  lines: LineInput[],
  options: {
    supplyType: SupplyType;
    interstate: boolean;
    roundOff: boolean;
    charges?: ChargeInput[];
    expenses?: ExpenseInput[];
    extraDiscount?: string;
  }
) {
  const { supplyType } = options;
  return computeDocument(taxedAs(lines, supplyType), {
    // An export is an inter-State supply (IGST Act s.7(5)).
    interstate: isExport(supplyType) || options.interstate,
    roundOff: options.roundOff,
    charges: options.charges ? taxedAs(options.charges, supplyType) : undefined,
    expenses: options.expenses,
    extraDiscount: options.extraDiscount,
    reverseCharge: supplyType === "reverse_charge",
  });
}
