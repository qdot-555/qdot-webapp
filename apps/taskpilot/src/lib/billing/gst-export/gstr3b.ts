/**
 * GSTR-3B: the monthly (or quarterly, under QRMP) summary return, worked out
 * from the same GSTR-1 register the GSTR-1 file is drawn from, so the two
 * returns never disagree. The GST portal fills 3B's outward tables from GSTR-1
 * the same way:
 *
 *  - 3.1(a) taxable outward supplies: GSTR-1 tables 4A, 4B (reverse charge), 5,
 *           7, and the notes (9B) on them. On a reverse-charge supply the tax is
 *           the buyer's to pay, so only its taxable value is counted here.
 *  - 3.1(b) zero-rated: exports (6A) and the notes on them.
 *  - 3.1(c) nil-rated and exempt: table 8.
 *  - 3.1(d) inward supplies on reverse charge: from purchases (lib/purchases/itc).
 *  - 3.1(e) non-GST outward: table 8, non-GST column.
 *  - 3.2    inter-State supplies to unregistered buyers, by place of supply:
 *           GSTR-1 tables 5, 7B (inter-State) and their notes. Since November
 *           2025 the portal fills this from GSTR-1 and it cannot be edited.
 *  - 4      ITC: from purchases, with its set-off against 6.1 (lib/purchases/itc).
 *  - 6.1    tax payable: 3.1(a) and 3.1(b), before ITC.
 *
 * Credit notes are netted in, so a figure can be negative, as the portal allows.
 * Client-safe; every amount is in paise.
 */

import type { RateBucket } from "./common";
import type { Gstr1Entry, Gstr1Register } from "./gstr1";
import { setOffItc, type Gstr3bInward, type SetOff } from "@/lib/purchases/itc";

export interface TaxCells {
  taxable: number;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
}

export interface Gstr3bPosRow {
  pos: string;
  taxable: number;
  igst: number;
}

export interface Gstr3b {
  gstin: string;
  fp: string;
  outward: {
    /** 3.1(a) */
    taxable: TaxCells;
    /** 3.1(b) */
    zeroRated: TaxCells;
    /** 3.1(c): taxable value only */
    nilExempt: number;
    /** 3.1(d): from purchases */
    inwardReverseCharge: TaxCells;
    /** 3.1(e): taxable value only */
    nonGst: number;
  };
  /** 3.2, unregistered persons, by place of supply. */
  interStateUnregistered: Gstr3bPosRow[];
  /** 6.1: tax on outward supplies, before ITC. */
  payable: Omit<TaxCells, "taxable"> & { total: number };
  /** Taxable value of reverse-charge supplies in 3.1(a), whose tax the buyer pays. */
  reverseChargeTaxable: number;
  /** From purchases: 3.1(d) and table 4. Null when purchases were not read. */
  inward: Gstr3bInward | null;
  /** The net ITC set off against 6.1, and the cash left to pay (with 3.1(d)'s tax). */
  setOff: SetOff | null;
}

const zero = (): TaxCells => ({ taxable: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 });

function add(into: TaxCells, buckets: RateBucket[], sign: number, withTax = true) {
  for (const b of buckets) {
    into.taxable += b.taxable * sign;
    if (!withTax) continue;
    into.igst += b.igst * sign;
    into.cgst += b.cgst * sign;
    into.sgst += b.sgst * sign;
    into.cess += b.cess * sign;
  }
}

const signOf = (e: Gstr1Entry) => (e.noteType === "C" ? -1 : 1);

/** Whether a note in CDNUR is on an export rather than a B2C (large) invoice. */
const onExport = (e: Gstr1Entry) => e.subType === "EXPWP" || e.subType === "EXPWOP";

export function buildGstr3b(register: Gstr1Register, inward: Gstr3bInward | null = null): Gstr3b {
  const taxable = zero();
  const zeroRated = zero();
  const byPos = new Map<string, Gstr3bPosRow>();
  let reverseChargeTaxable = 0;

  const toPos = (pos: string, buckets: RateBucket[], sign: number) => {
    const row = byPos.get(pos) ?? { pos, taxable: 0, igst: 0 };
    for (const b of buckets) {
      row.taxable += b.taxable * sign;
      row.igst += b.igst * sign;
    }
    byPos.set(pos, row);
  };

  for (const e of register.entries) {
    const sign = signOf(e);
    if (e.section === "exp" || (e.section === "cdnur" && onExport(e))) {
      add(zeroRated, e.buckets, sign);
      continue;
    }
    // b2b, b2cl, cdnr, and cdnur on a B2C (large) invoice.
    add(taxable, e.buckets, sign, !e.reverseCharge);
    if (e.reverseCharge) reverseChargeTaxable += e.buckets.reduce((s, b) => s + b.taxable, 0) * sign;
    // B2C (large) and the notes on it are inter-State sales to unregistered buyers.
    if (e.section === "b2cl" || e.section === "cdnur") toPos(e.pos, e.buckets, sign);
  }

  for (const r of register.b2cs) {
    // Already signed: credit notes on B2C (small) invoices are netted in.
    add(taxable, [r], 1);
    if (r.splyTy === "INTER") toPos(r.pos, [r], 1);
  }

  const nilExempt = register.nil.reduce((s, n) => s + n.nil + n.exempt, 0);
  const nonGst = register.nil.reduce((s, n) => s + n.nonGst, 0);

  const payable = {
    igst: taxable.igst + zeroRated.igst,
    cgst: taxable.cgst + zeroRated.cgst,
    sgst: taxable.sgst + zeroRated.sgst,
    cess: taxable.cess + zeroRated.cess,
  };

  return {
    gstin: register.gstin,
    fp: register.fp,
    outward: { taxable, zeroRated, nilExempt, inwardReverseCharge: inward?.inwardReverseCharge ?? zero(), nonGst },
    interStateUnregistered: [...byPos.values()]
      .filter((r) => r.taxable !== 0 || r.igst !== 0)
      .sort((a, b) => a.pos.localeCompare(b.pos)),
    payable: { ...payable, total: payable.igst + payable.cgst + payable.sgst + payable.cess },
    reverseChargeTaxable,
    inward,
    setOff: inward ? setOffItc(payable, inward.itc.net, inward.inwardReverseCharge) : null,
  };
}
