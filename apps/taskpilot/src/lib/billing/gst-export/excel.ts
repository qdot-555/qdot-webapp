/**
 * GSTR-1 Excel export: generates workbooks compatible with the official
 * GST Returns Offline Tool (Phase 3 & current GST portal templates).
 *
 * Sheets generated:
 *  - b2b: Table 4 (Taxable supplies to registered persons)
 *  - b2cl: Table 5 (Large inter-State supplies to unregistered persons)
 *  - b2cs: Table 7 (Small intra/inter-State supplies to unregistered persons)
 *  - exp: Table 6A (Exports with/without payment of tax)
 *  - cdnr: Table 9B (Credit/Debit notes to registered persons)
 *  - cdnur: Table 9B (Credit/Debit notes to unregistered persons)
 *  - nil: Table 8 (Nil rated, exempt and non-GST outward supplies)
 *  - hsn: Table 12 (HSN-wise summary of outward supplies)
 *  - docs: Table 13 (Documents issued during the tax period)
 */

import * as XLSX from "xlsx";
import { gstr1ExcelDate, rupees, templateStateLabel, uqcTemplateLabel } from "./common";
import {
  DOC_NATURE_LABEL,
  type Gstr1Entry,
  type Gstr1Register,
  type HsnRow,
  type NilSupplyType,
} from "./gstr1";

/**
 * Creates an official GSTR-1 offline tool compatible Excel workbook Buffer.
 */
export function buildGstr1Excel(register: Gstr1Register): Uint8Array {
  const wb = XLSX.utils.book_new();

  // 1. b2b Sheet (Table 4)
  const b2bEntries = register.entries.filter((e) => e.section === "b2b");
  const b2bRows: Array<Record<string, unknown>> = [];
  for (const e of b2bEntries) {
    for (const b of e.buckets) {
      b2bRows.push({
        "GSTIN/UIN of Recipient": e.ctin ?? "",
        "Receiver Name": e.receiverName,
        "Invoice Number": e.number,
        "Invoice date": gstr1ExcelDate(e.issueDate),
        "Invoice Value": rupees(e.value),
        "Place Of Supply": templateStateLabel(e.pos),
        "Reverse Charge": e.reverseCharge ? "Y" : "N",
        "Applicable % of Tax Rate": "",
        "Invoice Type": "Regular",
        "E-Commerce GSTIN": "",
        "Rate": b.rate,
        "Taxable Value": rupees(b.taxable),
        "Cess Amount": rupees(b.cess),
      });
    }
  }
  const wsB2b = b2bRows.length > 0 ? XLSX.utils.json_to_sheet(b2bRows) : XLSX.utils.aoa_to_sheet([
    [
      "GSTIN/UIN of Recipient",
      "Receiver Name",
      "Invoice Number",
      "Invoice date",
      "Invoice Value",
      "Place Of Supply",
      "Reverse Charge",
      "Applicable % of Tax Rate",
      "Invoice Type",
      "E-Commerce GSTIN",
      "Rate",
      "Taxable Value",
      "Cess Amount",
    ],
  ]);
  XLSX.utils.book_append_sheet(wb, wsB2b, "b2b");

  // 2. b2cl Sheet (Table 5)
  const b2clEntries = register.entries.filter((e) => e.section === "b2cl");
  const b2clRows: Array<Record<string, unknown>> = [];
  for (const e of b2clEntries) {
    for (const b of e.buckets) {
      b2clRows.push({
        "Invoice Number": e.number,
        "Invoice date": gstr1ExcelDate(e.issueDate),
        "Invoice Value": rupees(e.value),
        "Place Of Supply": templateStateLabel(e.pos),
        "Applicable % of Tax Rate": "",
        "Rate": b.rate,
        "Taxable Value": rupees(b.taxable),
        "Cess Amount": rupees(b.cess),
        "E-Commerce GSTIN": "",
      });
    }
  }
  const wsB2cl = b2clRows.length > 0 ? XLSX.utils.json_to_sheet(b2clRows) : XLSX.utils.aoa_to_sheet([
    [
      "Invoice Number",
      "Invoice date",
      "Invoice Value",
      "Place Of Supply",
      "Applicable % of Tax Rate",
      "Rate",
      "Taxable Value",
      "Cess Amount",
      "E-Commerce GSTIN",
    ],
  ]);
  XLSX.utils.book_append_sheet(wb, wsB2cl, "b2cl");

  // 3. b2cs Sheet (Table 7)
  const b2csRows: Array<Record<string, unknown>> = register.b2cs.map((r) => ({
    "Type": "OE",
    "Place Of Supply": templateStateLabel(r.pos),
    "Applicable % of Tax Rate": "",
    "Rate": r.rate,
    "Taxable Value": rupees(r.taxable),
    "Cess Amount": rupees(r.cess),
    "E-Commerce GSTIN": "",
  }));
  const wsB2cs = b2csRows.length > 0 ? XLSX.utils.json_to_sheet(b2csRows) : XLSX.utils.aoa_to_sheet([
    [
      "Type",
      "Place Of Supply",
      "Applicable % of Tax Rate",
      "Rate",
      "Taxable Value",
      "Cess Amount",
      "E-Commerce GSTIN",
    ],
  ]);
  XLSX.utils.book_append_sheet(wb, wsB2cs, "b2cs");

  // 4. exp Sheet (Table 6A)
  const expEntries = register.entries.filter((e) => e.section === "exp");
  const expRows: Array<Record<string, unknown>> = [];
  for (const e of expEntries) {
    for (const b of e.buckets) {
      expRows.push({
        "Export Type": e.subType === "WPAY" ? "WPAY" : "WOPAY",
        "Invoice Number": e.number,
        "Invoice date": gstr1ExcelDate(e.issueDate),
        "Invoice Value": rupees(e.value),
        "Port Code": "",
        "Shipping Bill Number": "",
        "Shipping Bill Date": "",
        "Rate": b.rate,
        "Taxable Value": rupees(b.taxable),
        "Cess Amount": rupees(b.cess),
      });
    }
  }
  const wsExp = expRows.length > 0 ? XLSX.utils.json_to_sheet(expRows) : XLSX.utils.aoa_to_sheet([
    [
      "Export Type",
      "Invoice Number",
      "Invoice date",
      "Invoice Value",
      "Port Code",
      "Shipping Bill Number",
      "Shipping Bill Date",
      "Rate",
      "Taxable Value",
      "Cess Amount",
    ],
  ]);
  XLSX.utils.book_append_sheet(wb, wsExp, "exp");

  // 5. cdnr Sheet (Table 9B Registered)
  const cdnrEntries = register.entries.filter((e) => e.section === "cdnr");
  const cdnrRows: Array<Record<string, unknown>> = [];
  for (const e of cdnrEntries) {
    for (const b of e.buckets) {
      cdnrRows.push({
        "GSTIN/UIN of Recipient": e.ctin ?? "",
        "Receiver Name": e.receiverName,
        "Note/Refund Voucher Number": e.number,
        "Note/Refund Voucher date": gstr1ExcelDate(e.issueDate),
        "Document Type": e.noteType === "C" ? "C" : "D",
        "Reason For Issuing document": "01-Sales Return",
        "Place Of Supply": templateStateLabel(e.pos),
        "Note/Refund Voucher Value": rupees(e.value),
        "Applicable % of Tax Rate": "",
        "Rate": b.rate,
        "Taxable Value": rupees(b.taxable),
        "Cess Amount": rupees(b.cess),
        "Pre GST": "N",
      });
    }
  }
  const wsCdnr = cdnrRows.length > 0 ? XLSX.utils.json_to_sheet(cdnrRows) : XLSX.utils.aoa_to_sheet([
    [
      "GSTIN/UIN of Recipient",
      "Receiver Name",
      "Note/Refund Voucher Number",
      "Note/Refund Voucher date",
      "Document Type",
      "Reason For Issuing document",
      "Place Of Supply",
      "Note/Refund Voucher Value",
      "Applicable % of Tax Rate",
      "Rate",
      "Taxable Value",
      "Cess Amount",
      "Pre GST",
    ],
  ]);
  XLSX.utils.book_append_sheet(wb, wsCdnr, "cdnr");

  // 6. cdnur Sheet (Table 9B Unregistered)
  const cdnurEntries = register.entries.filter((e) => e.section === "cdnur");
  const cdnurRows: Array<Record<string, unknown>> = [];
  for (const e of cdnurEntries) {
    const isExpNote = e.subType === "EXPWP" || e.subType === "EXPWOP";
    for (const b of e.buckets) {
      cdnurRows.push({
        "UR Type": e.subType ?? "B2CL",
        "Note/Refund Voucher Number": e.number,
        "Note/Refund Voucher date": gstr1ExcelDate(e.issueDate),
        "Document Type": e.noteType === "C" ? "C" : "D",
        "Place Of Supply": isExpNote ? "" : templateStateLabel(e.pos),
        "Note/Refund Voucher Value": rupees(e.value),
        "Applicable % of Tax Rate": "",
        "Rate": b.rate,
        "Taxable Value": rupees(b.taxable),
        "Cess Amount": rupees(b.cess),
        "Pre GST": "N",
      });
    }
  }
  const wsCdnur = cdnurRows.length > 0 ? XLSX.utils.json_to_sheet(cdnurRows) : XLSX.utils.aoa_to_sheet([
    [
      "UR Type",
      "Note/Refund Voucher Number",
      "Note/Refund Voucher date",
      "Document Type",
      "Place Of Supply",
      "Note/Refund Voucher Value",
      "Applicable % of Tax Rate",
      "Rate",
      "Taxable Value",
      "Cess Amount",
      "Pre GST",
    ],
  ]);
  XLSX.utils.book_append_sheet(wb, wsCdnur, "cdnur");

  // 7. nil Sheet (Table 8 Nil, Exempt and Non-GST supplies)
  const nilList = Array.isArray(register.nil) ? register.nil : [];
  const findNil = (splyTy: string) =>
    nilList.find((n) => n.splyTy === splyTy) ?? { nil: 0, exempt: 0, nonGst: 0 };
  const interB2B = findNil("INTRB2B");
  const intraB2B = findNil("INTRAB2B");
  const interB2C = findNil("INTRB2C");
  const intraB2C = findNil("INTRAB2C");

  const nilRows = [
    {
      "Description": "Inter-State supplies to registered persons",
      "Nil Rated Supplies": rupees(interB2B.nil),
      "Exempted (other than nil rated/non GST supply )": rupees(interB2B.exempt),
      "Non-GST supplies": rupees(interB2B.nonGst),
    },
    {
      "Description": "Intra-State supplies to registered persons",
      "Nil Rated Supplies": rupees(intraB2B.nil),
      "Exempted (other than nil rated/non GST supply )": rupees(intraB2B.exempt),
      "Non-GST supplies": rupees(intraB2B.nonGst),
    },
    {
      "Description": "Inter-State supplies to unregistered persons",
      "Nil Rated Supplies": rupees(interB2C.nil),
      "Exempted (other than nil rated/non GST supply )": rupees(interB2C.exempt),
      "Non-GST supplies": rupees(interB2C.nonGst),
    },
    {
      "Description": "Intra-State supplies to unregistered persons",
      "Nil Rated Supplies": rupees(intraB2C.nil),
      "Exempted (other than nil rated/non GST supply )": rupees(intraB2C.exempt),
      "Non-GST supplies": rupees(intraB2C.nonGst),
    },
  ];
  const wsNil = XLSX.utils.json_to_sheet(nilRows);
  XLSX.utils.book_append_sheet(wb, wsNil, "nil");

  // 8. hsn Sheet (Table 12: Aggregate hsnB2b and hsnB2c to avoid duplicate (HSN, UQC, Rate) keys)
  const allHsn: HsnRow[] = [...register.hsnB2b, ...register.hsnB2c];
  const hsnMap = new Map<string, HsnRow>();
  for (const h of allHsn) {
    const key = `${h.hsn}|${h.uqc}|${h.rate}`;
    const existing = hsnMap.get(key);
    if (existing) {
      existing.qty += h.qty;
      existing.value += h.value;
      existing.taxable += h.taxable;
      existing.igst += h.igst;
      existing.cgst += h.cgst;
      existing.sgst += h.sgst;
      existing.cess += h.cess;
    } else {
      hsnMap.set(key, { ...h });
    }
  }
  const aggregatedHsn = Array.from(hsnMap.values());

  const hsnRows: Array<Record<string, unknown>> = aggregatedHsn.map((h) => ({
    "HSN": h.hsn,
    "Description": h.desc,
    "UQC": uqcTemplateLabel(h.uqc),
    "Total Quantity": h.qty,
    "Total Value": rupees(h.value),
    "Rate": h.rate,
    "Taxable Value": rupees(h.taxable),
    "Integrated Tax Amount": rupees(h.igst),
    "Central Tax Amount": rupees(h.cgst),
    "State/UT Tax Amount": rupees(h.sgst),
    "Cess Amount": rupees(h.cess),
  }));
  const wsHsn = hsnRows.length > 0 ? XLSX.utils.json_to_sheet(hsnRows) : XLSX.utils.aoa_to_sheet([
    [
      "HSN",
      "Description",
      "UQC",
      "Total Quantity",
      "Total Value",
      "Rate",
      "Taxable Value",
      "Integrated Tax Amount",
      "Central Tax Amount",
      "State/UT Tax Amount",
      "Cess Amount",
    ],
  ]);
  XLSX.utils.book_append_sheet(wb, wsHsn, "hsn");

  // 9. docs Sheet (Table 13)
  const docsRows: Array<Record<string, unknown>> = register.docIssue.map((d) => ({
    "Nature of Document": DOC_NATURE_LABEL[d.nature],
    "Sr. No. From": d.from,
    "Sr. No. To": d.to,
    "Total Number": d.total,
    "Cancelled": d.cancelled,
    "Net Issued": d.total - d.cancelled,
  }));
  const wsDocs = docsRows.length > 0 ? XLSX.utils.json_to_sheet(docsRows) : XLSX.utils.aoa_to_sheet([
    [
      "Nature of Document",
      "Sr. No. From",
      "Sr. No. To",
      "Total Number",
      "Cancelled",
      "Net Issued",
    ],
  ]);
  XLSX.utils.book_append_sheet(wb, wsDocs, "docs");

  // Generate output buffer
  const out = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  return new Uint8Array(out);
}
