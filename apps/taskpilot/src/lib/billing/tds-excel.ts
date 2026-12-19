/**
 * GSTR-7 as a workbook: table 3 as the portal asks for it (one row per
 * deductee), each payment behind it, and table 5, the tax to pay.
 */

import * as XLSX from "xlsx";
import { gstr7Table3, gstr7Totals, type TdsDeduction } from "./tds";

const rs = (paise: number) => Math.round(paise) / 100;
const MONEY = "#,##0.00";

function sheet(rows: unknown[][], widths: number[], moneyFrom: number, headerRow: number) {
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = widths.map((wch) => ({ wch }));
  const range = XLSX.utils.decode_range(ws["!ref"] ?? "A1");
  for (let r = headerRow + 1; r <= range.e.r; r++) {
    for (let c = moneyFrom; c <= range.e.c; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
      if (cell?.t === "n") cell.z = MONEY;
    }
  }
  return ws;
}

export function buildGstr7Excel(
  rows: TdsDeduction[],
  meta: { gstin: string; company: string; periodLabel: string; dueBy: string }
): Uint8Array {
  const head = [
    ["GSTR-7: TDS deducted under GST"],
    [`${meta.company} · GSTIN ${meta.gstin}`],
    [`Return period: ${meta.periodLabel} · Due by ${meta.dueBy}`],
  ];

  const table3 = gstr7Table3(rows);
  const t3 = [
    ...head,
    [],
    [
      "GSTIN of deductee",
      "Name of deductee",
      "Amount paid to deductee on which tax is deducted",
      "Integrated tax",
      "Central tax",
      "State/UT tax",
    ],
    ...table3.map((r) => [r.deducteeGstin, r.deducteeName, rs(r.amountPaid), rs(r.igst), rs(r.cgst), rs(r.sgst)]),
  ];

  const tot = gstr7Totals(rows);
  const t5 = [
    ...head,
    [],
    ["5. Tax deducted and to be paid", "", "Integrated tax", "Central tax", "State/UT tax", "Total"],
    ["Tax deducted", "", rs(tot.igst), rs(tot.cgst), rs(tot.sgst), rs(tot.total)],
    [],
    [`${tot.deductions} payment${tot.deductions === 1 ? "" : "s"}, ${rs(tot.amountPaid).toFixed(2)} paid in all.`],
    ["Pay it from the electronic cash ledger when you file; interest and late fee are worked out by the portal."],
  ];

  const payments = [
    ...head,
    [],
    ["Date of payment", "GSTIN of deductee", "Name of deductee", "Reference", "Amount paid", "IGST", "CGST", "SGST", "Notes"],
    ...rows.map((r) => [
      r.paidOn.split("-").reverse().join("-"),
      r.deducteeGstin,
      r.deducteeName,
      r.reference ?? "",
      rs(r.amountPaid),
      rs(r.igst),
      rs(r.cgst),
      rs(r.sgst),
      r.notes ?? "",
    ]),
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet(t3, [18, 32, 22, 16, 16, 16], 2, 4), "Table 3 TDS");
  XLSX.utils.book_append_sheet(wb, sheet(t5, [32, 4, 16, 16, 16, 16], 2, 4), "Table 5 Tax");
  XLSX.utils.book_append_sheet(wb, sheet(payments, [14, 18, 32, 18, 16, 12, 12, 12, 30], 4, 4), "Payments");
  return new Uint8Array(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
}
