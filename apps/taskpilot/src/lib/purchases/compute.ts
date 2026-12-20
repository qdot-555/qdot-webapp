/**
 * Works out a purchase bill's lines and totals with the same calculation as
 * Billing's documents, so a bill typed in from paper adds up as the supplier's
 * did. Client-safe.
 */

import { computeDocument, formatPaise, toPaise } from "@/lib/billing/calc";
import type { PurchaseInput } from "./validation";
import type { PurchaseLine, PurchaseSupplyType, VendorSnapshot } from "./types";

/** The supplier's State: as picked, or from its GSTIN. */
export function supplierState(vendor: Pick<VendorSnapshot, "gstin" | "stateCode">): string | null {
  return vendor.stateCode || vendor.gstin?.slice(0, 2) || null;
}

/**
 * Integrated tax (IGST) or central and State tax: imports and SEZ supplies are
 * always inter-State; otherwise it is inter-State when the supplier is in
 * another State than the place of supply.
 */
export function isInterstatePurchase(
  supplyType: PurchaseSupplyType,
  vendor: Pick<VendorSnapshot, "gstin" | "stateCode">,
  placeOfSupply: string
): boolean {
  if (supplyType === "isd") return false; // decided by the tax distributed: see computeIsd
  if (supplyType !== "regular") return true;
  const from = supplierState(vendor);
  return !!from && from !== placeOfSupply;
}

export interface ComputedPurchase {
  isInterstate: boolean;
  lines: PurchaseLine[];
  totals: {
    taxableTotal: string;
    cgstTotal: string;
    sgstTotal: string;
    igstTotal: string;
    cessTotal: string;
    roundOff: string;
    total: string;
  };
}

type ComputeInput = Pick<PurchaseInput, "supplyType" | "vendor" | "placeOfSupply" | "reverseCharge" | "roundOff" | "lines">;

/**
 * ISD credit: the tax as the distributor's document states it, line by line.
 * No taxable value, and nothing is owed to anyone: the total is 0.
 */
function computeIsd(input: ComputeInput): ComputedPurchase {
  const amt = (v: string | null | undefined) => toPaise(v || "0");
  const sum = { igst: 0, cgst: 0, sgst: 0, cess: 0 };
  const lines: PurchaseLine[] = input.lines.map((l) => {
    const t = { igst: amt(l.igst), cgst: amt(l.cgst), sgst: amt(l.sgst), cess: amt(l.cess) };
    sum.igst += t.igst;
    sum.cgst += t.cgst;
    sum.sgst += t.sgst;
    sum.cess += t.cess;
    return {
      name: l.name,
      hsn: l.hsn,
      unit: l.unit,
      quantity: "1",
      unitPrice: "0",
      priceIncludesTax: false,
      discountPercent: "0",
      discountAmount: "0.00",
      taxableValue: "0.00",
      taxRate: "0",
      cessRate: "0",
      cgst: formatPaise(t.cgst),
      sgst: formatPaise(t.sgst),
      igst: formatPaise(t.igst),
      cess: formatPaise(t.cess),
      total: "0.00",
    };
  });
  return {
    // IGST only: from another State. A document with CGST/SGST too is local.
    isInterstate: sum.igst > 0 && sum.cgst === 0 && sum.sgst === 0,
    lines,
    totals: {
      taxableTotal: "0.00",
      cgstTotal: formatPaise(sum.cgst),
      sgstTotal: formatPaise(sum.sgst),
      igstTotal: formatPaise(sum.igst),
      cessTotal: formatPaise(sum.cess),
      roundOff: "0.00",
      total: "0.00",
    },
  };
}

export function computePurchase(input: ComputeInput): ComputedPurchase {
  if (input.supplyType === "isd") return computeIsd(input);
  const isInterstate = isInterstatePurchase(input.supplyType, input.vendor, input.placeOfSupply);
  const computed = computeDocument(
    input.lines.map((l) => ({
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      priceIncludesTax: l.priceIncludesTax,
      discountPercent: l.discountPercent,
      taxRate: l.taxRate,
      cessRate: l.cessRate,
    })),
    // Under reverse charge the supplier's bill is without tax: we pay the tax
    // to the government ourselves, and take it back as credit. Imports too:
    // IGST on goods goes to customs, on services we pay it under reverse
    // charge; neither is owed to the supplier abroad.
    {
      interstate: isInterstate,
      roundOff: input.roundOff,
      reverseCharge: input.reverseCharge || input.supplyType === "import_goods" || input.supplyType === "import_services",
    }
  );
  return {
    isInterstate,
    lines: input.lines.map((l, i) => {
      const a = computed.lines[i];
      return {
        name: l.name,
        hsn: l.hsn,
        unit: l.unit,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        priceIncludesTax: l.priceIncludesTax,
        discountPercent: l.discountPercent,
        discountAmount: a.discountAmount,
        taxableValue: a.taxableValue,
        taxRate: l.taxRate,
        cessRate: l.cessRate,
        cgst: a.cgst,
        sgst: a.sgst,
        igst: a.igst,
        cess: a.cess,
        total: a.total,
        gstTreatment: l.gstTreatment ?? null,
      };
    }),
    totals: {
      taxableTotal: computed.totals.taxableTotal,
      cgstTotal: computed.totals.cgstTotal,
      sgstTotal: computed.totals.sgstTotal,
      igstTotal: computed.totals.igstTotal,
      cessTotal: computed.totals.cessTotal,
      roundOff: computed.totals.roundOff,
      total: computed.totals.total,
    },
  };
}
