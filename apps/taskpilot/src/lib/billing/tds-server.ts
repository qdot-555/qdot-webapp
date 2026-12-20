/** GST TDS deductions for GSTR-7: reading rows and working out what to store. Server only. */

import type { billingTdsDeductions } from "@/db/schema";
import { toPaise } from "./calc";
import { loadCompany } from "./company";
import { isInterState, tdsOn, type TdsDeduction, type tdsDeductionSchema } from "./tds";
import type { z } from "zod";

type Row = typeof billingTdsDeductions.$inferSelect;
type Parsed = z.output<typeof tdsDeductionSchema>;

export function toDeduction(r: Row): TdsDeduction {
  return {
    id: r.id,
    gstin: r.gstin,
    deducteeGstin: r.deducteeGstin,
    deducteeName: r.deducteeName,
    paidOn: r.paidOn,
    amountPaid: toPaise(r.amountPaid),
    interState: r.interState,
    igst: toPaise(r.igst),
    cgst: toPaise(r.cgst),
    sgst: toPaise(r.sgst),
    reference: r.reference,
    notes: r.notes,
  };
}

/**
 * The company's GSTINs, upper-cased: the ones a GSTR-7 can be filed under.
 * Its TDS deductor registrations first, then its supply ones (a body may
 * deduct under its normal GSTIN too).
 */
export async function companyGstins(orgId: string): Promise<{ gstins: string[]; company: string }> {
  const c = await loadCompany(orgId);
  const gstins = [
    ...new Set(
      [...(c.deductorGstins ?? []), ...c.registrations.map((r) => r.gstin)]
        .map((g) => g?.trim().toUpperCase())
        .filter((g): g is string => !!g)
    ),
  ];
  return { gstins, company: c.profile?.companyName || c.orgName };
}

const amount = (paise: number) => (paise / 100).toFixed(2);

/** The columns to store for a deduction: the tax is always worked out here, never taken from the request. */
export function deductionValues(p: Parsed) {
  const amountPaise = Math.round(p.amountPaid * 100);
  const interState = p.interState ?? isInterState(p.gstin, p.deducteeGstin);
  const tax = tdsOn(amountPaise, interState);
  return {
    gstin: p.gstin,
    deducteeGstin: p.deducteeGstin,
    deducteeName: p.deducteeName,
    paidOn: p.paidOn,
    amountPaid: amount(amountPaise),
    interState,
    igst: amount(tax.igst),
    cgst: amount(tax.cgst),
    sgst: amount(tax.sgst),
    reference: p.reference,
    notes: p.notes,
  };
}
