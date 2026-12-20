/**
 * What purchases put in GSTR-3B. Client-safe; every amount is in paise.
 *
 *  - 3.1(d) inward supplies liable to reverse charge: bills under reverse
 *           charge and imports of services, by bill date. Their tax is owed in
 *           cash; credit cannot pay it.
 *  - 4(A)   ITC available, by the month it is claimed in (`itcPeriod`):
 *           (1) import of goods, (2) import of services, (3) inward reverse
 *           charge, (4) credit distributed by our ISD, (5) all other ITC.
 *  - 4(B)(1) ITC reversed: what is blocked under section 17(5) is reported in
 *           4(A) and taken back out here, as the portal expects since 2022.
 *  - 4(C)   net ITC: 4(A) − 4(B).
 *  - 5      exempt, nil-rated and non-GST inward supplies, by bill date, split
 *           inter-State and intra-State. Bills from India only: not imports
 *           (their tax goes elsewhere) or ISD credit (tax, no supply).
 *
 * A credit note from a supplier takes credit off; a debit note adds it. Bills
 * marked "not claimed" are left out of table 4.
 */

import { toPaise } from "@/lib/billing/calc";
import type { ItcChoice, PurchaseKind, PurchaseSupplyType } from "./types";

export interface TaxHeads {
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
}

export interface TaxCellsWithValue extends TaxHeads {
  taxable: number;
}

export interface PurchaseForReturn {
  kind: PurchaseKind;
  status: string;
  gstin: string | null;
  billDate: string;
  itcPeriod: string;
  reverseCharge: boolean;
  supplyType: PurchaseSupplyType;
  itc: ItcChoice;
  taxableTotal: string;
  igstTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  cessTotal: string;
  /** For table 5; left out, nothing is counted there. */
  isInterstate?: boolean;
  nilExemptValue?: string;
  nonGstValue?: string;
}

/** Table 5: values only, inter-State and intra-State. */
export interface ExemptInward {
  /** Supplies from a composition dealer, exempt and nil-rated. */
  nilExempt: { inter: number; intra: number };
  nonGst: { inter: number; intra: number };
}

export interface Gstr3bInward {
  /** 3.1(d) */
  inwardReverseCharge: TaxCellsWithValue;
  itc: {
    /** 4(A)(1) */
    importGoods: TaxHeads;
    /** 4(A)(2) */
    importServices: TaxHeads;
    /** 4(A)(3) */
    reverseCharge: TaxHeads;
    /** 4(A)(4) */
    isd: TaxHeads;
    /** 4(A)(5) */
    others: TaxHeads;
    /** 4(A) total */
    available: TaxHeads;
    /** 4(B)(1): blocked under section 17(5) */
    reversed: TaxHeads;
    /** 4(C) */
    net: TaxHeads;
  };
  /** 5 */
  exemptInward: ExemptInward;
  /** How many bills went into the figures. */
  counted: number;
}

const heads = (): TaxHeads => ({ igst: 0, cgst: 0, sgst: 0, cess: 0 });

function addHeads(into: TaxHeads, from: TaxHeads, sign = 1) {
  into.igst += from.igst * sign;
  into.cgst += from.cgst * sign;
  into.sgst += from.sgst * sign;
  into.cess += from.cess * sign;
}

function taxOf(b: PurchaseForReturn): TaxCellsWithValue {
  return {
    taxable: toPaise(b.taxableTotal),
    igst: toPaise(b.igstTotal),
    cgst: toPaise(b.cgstTotal),
    sgst: toPaise(b.sgstTotal),
    cess: toPaise(b.cessTotal),
  };
}

export interface InwardScope {
  /** Our GSTIN the return is for; bills issued to another are left out. */
  gstin: string;
  /** The period's first and last day, for 3.1(d). */
  from: string;
  to: string;
  /** The period's months as MMYYYY, for table 4. */
  months: string[];
}

export function buildGstr3bInward(bills: PurchaseForReturn[], scope: InwardScope): Gstr3bInward {
  const inwardReverseCharge: TaxCellsWithValue = { taxable: 0, ...heads() };
  const importGoods = heads();
  const importServices = heads();
  const reverseCharge = heads();
  const isd = heads();
  const others = heads();
  const reversed = heads();
  const exemptInward: ExemptInward = { nilExempt: { inter: 0, intra: 0 }, nonGst: { inter: 0, intra: 0 } };
  const months = new Set(scope.months);
  const counted = new Set<PurchaseForReturn>();
  const ours = scope.gstin.trim().toUpperCase();

  for (const b of bills) {
    if (b.status !== "active") continue;
    if ((b.gstin ?? "").trim().toUpperCase() !== ours) continue;
    const sign = b.kind === "credit_note" ? -1 : 1;
    const t = taxOf(b);
    const rcm = b.reverseCharge || b.supplyType === "import_services";

    const inPeriod = b.billDate >= scope.from && b.billDate <= scope.to;
    if (inPeriod && (b.supplyType === "regular" || b.supplyType === "sez")) {
      const side = b.isInterstate ? "inter" : "intra";
      const nilExempt = toPaise(b.nilExemptValue ?? "0") * sign;
      const nonGst = toPaise(b.nonGstValue ?? "0") * sign;
      exemptInward.nilExempt[side] += nilExempt;
      exemptInward.nonGst[side] += nonGst;
      if (nilExempt !== 0 || nonGst !== 0) counted.add(b);
    }
    if (rcm && inPeriod) {
      inwardReverseCharge.taxable += t.taxable * sign;
      addHeads(inwardReverseCharge, t, sign);
      counted.add(b);
    }

    if (b.itc === "not_claimed" || !months.has(b.itcPeriod)) continue;
    const bucket =
      b.supplyType === "import_goods"
        ? importGoods
        : b.supplyType === "import_services"
          ? importServices
          : b.supplyType === "isd"
            ? isd
            : b.reverseCharge
              ? reverseCharge
              : others;
    addHeads(bucket, t, sign);
    if (b.itc === "blocked") addHeads(reversed, t, sign);
    counted.add(b);
  }

  const available = heads();
  for (const h of [importGoods, importServices, reverseCharge, isd, others]) addHeads(available, h);
  const net = heads();
  addHeads(net, available);
  addHeads(net, reversed, -1);

  return {
    inwardReverseCharge,
    itc: { importGoods, importServices, reverseCharge, isd, others, available, reversed, net },
    exemptInward,
    counted: counted.size,
  };
}

export interface SetOff {
  /** Credit used against each head of tax: `from` credit → `to` liability. */
  used: Array<{ from: keyof TaxHeads; to: keyof TaxHeads; amount: number }>;
  /** What is left to pay in cash, per head: the outward tax after credit, and the reverse-charge tax. */
  cash: TaxHeads & { total: number };
  /** Credit left over, carried to the next return. */
  carryForward: TaxHeads;
}

/**
 * Set the net credit off against the tax on outward supplies, in the order
 * section 49 and rule 88A require: integrated tax credit first, on integrated
 * tax, then on central and State tax (where their own credit falls short);
 * central tax credit on central, then integrated tax; State tax credit on
 * State, then integrated tax. Central and State credit never pay each other.
 * Cess credit pays only cess. Reverse-charge tax (3.1(d)) is paid in cash.
 *
 * An indication for planning the payment; the portal's own set-off decides.
 */
export function setOffItc(outward: TaxHeads, credit: TaxHeads, reverseChargeTax: TaxHeads = heads()): SetOff {
  const owe = {
    igst: Math.max(0, outward.igst),
    cgst: Math.max(0, outward.cgst),
    sgst: Math.max(0, outward.sgst),
    cess: Math.max(0, outward.cess),
  };
  const left = {
    igst: Math.max(0, credit.igst),
    cgst: Math.max(0, credit.cgst),
    sgst: Math.max(0, credit.sgst),
    cess: Math.max(0, credit.cess),
  };
  const used: SetOff["used"] = [];
  const apply = (from: keyof TaxHeads, to: keyof TaxHeads, cap = Infinity) => {
    const amount = Math.min(left[from], owe[to], cap);
    if (amount <= 0) return;
    left[from] -= amount;
    owe[to] -= amount;
    used.push({ from, to, amount });
  };

  apply("igst", "igst");
  // Integrated credit goes where central or State credit cannot reach first.
  apply("igst", "cgst", Math.max(0, owe.cgst - left.cgst));
  apply("igst", "sgst", Math.max(0, owe.sgst - left.sgst));
  apply("igst", "cgst");
  apply("igst", "sgst");
  apply("cgst", "cgst");
  apply("cgst", "igst");
  apply("sgst", "sgst");
  apply("sgst", "igst");
  apply("cess", "cess");

  const cash = {
    igst: owe.igst + Math.max(0, reverseChargeTax.igst),
    cgst: owe.cgst + Math.max(0, reverseChargeTax.cgst),
    sgst: owe.sgst + Math.max(0, reverseChargeTax.sgst),
    cess: owe.cess + Math.max(0, reverseChargeTax.cess),
  };
  return {
    used,
    cash: { ...cash, total: cash.igst + cash.cgst + cash.sgst + cash.cess },
    carryForward: left,
  };
}

/** The months of a period as MMYYYY, from its first day: "2026-10-01", 3 → ["102026", "112026", "122026"]. */
export function periodMonths(from: string, months: number): string[] {
  const y = Number(from.slice(0, 4));
  const m = Number(from.slice(5, 7)) - 1;
  return Array.from({ length: months }, (_, i) => {
    const d = new Date(Date.UTC(y, m + i, 1));
    return `${String(d.getUTCMonth() + 1).padStart(2, "0")}${d.getUTCFullYear()}`;
  });
}
