/**
 * GSTR-3B as a worksheet laid out like the return on the portal: the figures to
 * enter (or check against the portal's auto-filled ones), table by table.
 */

import * as XLSX from "xlsx";
import { rupees, templateStateLabel } from "./common";
import type { Gstr3b, TaxCells } from "./gstr3b";
import type { TaxHeads } from "@/lib/purchases/itc";

const HEAD = ["Nature of supplies", "Total taxable value", "Integrated tax", "Central tax", "State/UT tax", "Cess"];

function cells(label: string, t: TaxCells, only: Array<keyof TaxCells> = ["taxable", "igst", "cgst", "sgst", "cess"]) {
  const v = (k: keyof TaxCells) => (only.includes(k) ? rupees(t[k]) : "");
  return [label, v("taxable"), v("igst"), v("cgst"), v("sgst"), v("cess")];
}

const valueOnly = (label: string, taxable: number) => [label, rupees(taxable), "", "", "", ""];

const heads = (label: string, t: TaxHeads) => [label, "", rupees(t.igst), rupees(t.cgst), rupees(t.sgst), rupees(t.cess)];

function itcRows(r: Gstr3b): Array<Array<string | number>> {
  if (!r.inward) return [["No purchases were read: take the ITC from GSTR-2B on the portal."]];
  const i = r.inward.itc;
  return [
    ["(A) ITC available (whether in full or part)"],
    heads("(1) Import of goods", i.importGoods),
    heads("(2) Import of services", i.importServices),
    heads("(3) Inward supplies liable to reverse charge (other than 1 & 2)", i.reverseCharge),
    heads("(4) Inward supplies from ISD", i.isd),
    heads("(5) All other ITC", i.others),
    ["(B) ITC reversed"],
    heads("(1) As per rules 38, 42 & 43 of CGST Rules and section 17(5)", i.reversed),
    heads("(2) Others", { igst: 0, cgst: 0, sgst: 0, cess: 0 }),
    heads("(C) Net ITC available (A) - (B)", i.net),
  ];
}

export function buildGstr3bExcel(r: Gstr3b, periodLabel: string): Uint8Array {
  const o = r.outward;
  const rows: Array<Array<string | number>> = [
    ["GSTR-3B summary", "", "", "", "", ""],
    ["GSTIN", r.gstin],
    ["Return period", periodLabel],
    ["Worked out from the sales and purchases in Billing. Check table 4 against GSTR-2B on the portal before filing."],
    [],
    ["3.1 Details of outward supplies and inward supplies liable to reverse charge"],
    HEAD,
    cells("(a) Outward taxable supplies (other than zero rated, nil rated and exempted)", o.taxable),
    cells("(b) Outward taxable supplies (zero rated)", o.zeroRated, ["taxable", "igst", "cess"]),
    valueOnly("(c) Other outward supplies (nil rated, exempted)", o.nilExempt),
    cells("(d) Inward supplies (liable to reverse charge)", o.inwardReverseCharge),
    valueOnly("(e) Non-GST outward supplies", o.nonGst),
  ];
  if (r.reverseChargeTaxable !== 0) {
    rows.push([
      `Includes ₹${rupees(r.reverseChargeTaxable)} of supplies on reverse charge, whose tax the recipient pays; no tax is counted for them.`,
    ]);
  }
  rows.push(
    [],
    ["3.2 Inter-State supplies made to unregistered persons (place of supply wise)"],
    ["Place of supply (State/UT)", "Total taxable value", "Amount of integrated tax"]
  );
  if (r.interStateUnregistered.length === 0) rows.push(["None this period", 0, 0]);
  for (const p of r.interStateUnregistered) rows.push([templateStateLabel(p.pos), rupees(p.taxable), rupees(p.igst)]);
  rows.push(
    [],
    ["4 Eligible ITC"],
    ["Details", "", "Integrated tax", "Central tax", "State/UT tax", "Cess"],
    ...itcRows(r),
    [],
    ["5 Values of exempt, nil-rated and non-GST inward supplies"],
    ["Nature of supplies", "", "Inter-State supplies", "Intra-State supplies"],
    [
      "From a supplier under composition scheme, exempt and nil rated supply",
      "",
      rupees(r.inward?.exemptInward.nilExempt.inter ?? 0),
      rupees(r.inward?.exemptInward.nilExempt.intra ?? 0),
    ],
    ["Non-GST supply", "", rupees(r.inward?.exemptInward.nonGst.inter ?? 0), rupees(r.inward?.exemptInward.nonGst.intra ?? 0)],
    [],
    ["6.1 Tax on outward supplies (before ITC)"],
    ["Description", "", "Integrated tax", "Central tax", "State/UT tax", "Cess"],
    ["Tax payable", "", rupees(r.payable.igst), rupees(r.payable.cgst), rupees(r.payable.sgst), rupees(r.payable.cess)],
    ["Total", rupees(r.payable.total)]
  );
  if (r.setOff) {
    const c = r.setOff.cash;
    rows.push(
      ["Cash to pay after ITC (with reverse-charge tax)", "", rupees(c.igst), rupees(c.cgst), rupees(c.sgst), rupees(c.cess)],
      ["Total cash", rupees(c.total)],
      ["An indication; the portal's own set-off decides."]
    );
  }

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 70 }, { wch: 20 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 12 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "GSTR-3B");
  return new Uint8Array(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
}
