/**
 * A Billing list as a register: one row per bill with its tax split and what
 * was paid, and one row per item line. The Excel download and the PDF print
 * page are both built from this, so the two always agree.
 */

import * as XLSX from "xlsx";
import { paymentModeLabel, paymentStatus, type BillingDocType } from "../types";

/** Amounts are in paise. */
export interface RegisterLine {
  name: string;
  hsn: string;
  quantity: number;
  unit: string;
  rate: number;
  discount: number;
  taxable: number;
  taxRate: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  total: number;
  /** A charge on the bill (shipping, packing), not an item. */
  charge?: boolean;
}

export interface RegisterRow {
  id: string;
  docType: BillingDocType;
  number: string;
  status: string;
  issueDate: string;
  dueDate: string | null;
  customer: { name: string; gstin: string | null; phone: string | null };
  placeOfSupply: string | null;
  /** On a credit or debit note: the invoice it adjusts. */
  against: string | null;
  reference: string | null;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  roundOff: number;
  total: number;
  /** Total plus credit and debit notes against it: what can be paid. */
  payable: number;
  paid: number;
  /** Payment modes used, oldest first. */
  modes: string[];
  /** Non-GST expenses paid for the customer (Rule 33); already inside the total. */
  expenses: number;
  lines: RegisterLine[];
}

export interface RegisterMeta {
  type: BillingDocType;
  company: string;
  gstin: string | null;
  /** "2026-11-01"; null when the list was not narrowed by date. */
  from: string | null;
  to: string | null;
  /** The tab and search the list was narrowed by, in words. */
  filters: string[];
  /** When it was made: "29-11-2026 01:14". */
  generatedAt: string;
}

export const REGISTER_TITLE: Record<BillingDocType, string> = {
  invoice: "Sales register",
  quotation: "Quotations register",
  credit_note: "Credit notes register",
  debit_note: "Debit notes register",
  delivery_challan: "Delivery challans register",
};

/** "2026-11-05" → "05-11-2026". */
export function dmy(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}-${m}-${y}`;
}

export function periodText(meta: Pick<RegisterMeta, "from" | "to">): string {
  if (meta.from && meta.to) return `${dmy(meta.from)} to ${dmy(meta.to)}`;
  if (meta.from) return `From ${dmy(meta.from)}`;
  if (meta.to) return `Up to ${dmy(meta.to)}`;
  return "All dates";
}

/** What the register's file is called: "Sales register 01-11-2026 to 30-11-2026". */
export function registerFileBase(meta: Pick<RegisterMeta, "type" | "from" | "to">): string {
  return `${REGISTER_TITLE[meta.type]} ${periodText(meta)}`;
}

const STATUS_WORD: Record<string, string> = {
  paid: "Paid",
  partial: "Partly paid",
  unpaid: "Unpaid",
  overdue: "Overdue",
  cancelled: "Cancelled",
  draft: "Draft",
  active: "Issued",
  open: "Open",
  converted: "Converted",
  declined: "Declined",
  delivered: "Delivered",
  returned: "Returned",
};

export function statusWord(r: Pick<RegisterRow, "docType" | "status" | "dueDate" | "payable" | "paid">, today: string) {
  if (r.docType !== "invoice") return STATUS_WORD[r.status] ?? r.status;
  const doc = {
    status: r.status,
    dueDate: r.dueDate,
    total: (r.payable / 100).toFixed(2),
    amountPaid: (r.paid / 100).toFixed(2),
  } as Parameters<typeof paymentStatus>[0];
  const s = paymentStatus(doc, today);
  return STATUS_WORD[s] ?? s;
}

/** Bills that count in the totals: not cancelled, not drafts. */
export const counts = (r: Pick<RegisterRow, "status">) => r.status !== "cancelled" && r.status !== "draft";

export function balance(r: Pick<RegisterRow, "payable" | "paid" | "status">): number {
  return counts(r) ? Math.max(r.payable - r.paid, 0) : 0;
}

export interface RegisterTotals {
  bills: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  total: number;
  paid: number;
  balance: number;
  expenses: number;
  roundOff: number;
}

export function registerTotals(rows: RegisterRow[]): RegisterTotals {
  const t: RegisterTotals = {
    bills: 0,
    taxable: 0,
    cgst: 0,
    sgst: 0,
    igst: 0,
    cess: 0,
    total: 0,
    paid: 0,
    balance: 0,
    expenses: 0,
    roundOff: 0,
  };
  for (const r of rows) {
    if (!counts(r)) continue;
    t.bills += 1;
    t.taxable += r.taxable;
    t.cgst += r.cgst;
    t.sgst += r.sgst;
    t.igst += r.igst;
    t.cess += r.cess;
    t.total += r.total;
    t.paid += Math.min(r.paid, r.payable);
    t.balance += balance(r);
    t.expenses += r.expenses;
    t.roundOff += r.roundOff;
  }
  return t;
}

const rs = (paise: number) => Math.round(paise) / 100;

/** Number columns that are not money. */
const PLAIN_NUMBERS = new Set(["Qty", "GST %"]);

const EXCEL_EPOCH = Date.UTC(1899, 11, 30);

/**
 * A real date cell, so the sheet sorts and filters by date. Written as Excel's
 * whole day number: a JavaScript Date would pick up the server's time zone and
 * land at 05:30 on the day, which an equal-to filter or lookup then misses.
 */
function dateCell(iso: string | null): XLSX.CellObject | "" {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return { t: "n", v: Math.round((Date.UTC(y, m - 1, d) - EXCEL_EPOCH) / 86_400_000), z: "dd-mm-yyyy" };
}

function sheetOf(head: string[][], header: string[], body: unknown[][], foot: unknown[][], widths: number[]) {
  const aoa = [...head, [], header, ...body, ...foot];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const top = head.length + 1;
  ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: top, c: 0 }, e: { r: top + body.length, c: header.length - 1 } }) };
  ws["!cols"] = widths.map((wch) => ({ wch }));
  // Money columns in rupees with two decimals.
  const range = XLSX.utils.decode_range(ws["!ref"] ?? "A1");
  for (let r = top + 1; r <= range.e.r; r++) {
    for (let c = 0; c <= range.e.c; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
      if (cell?.t === "n" && !cell.z && !PLAIN_NUMBERS.has(header[c])) cell.z = "#,##0.00";
    }
  }
  return ws;
}

/** The register as a workbook: a sheet of bills and a sheet of their items. */
export function buildRegisterExcel(rows: RegisterRow[], meta: RegisterMeta, today: string): Uint8Array {
  const isInvoice = meta.type === "invoice";
  const isNote = meta.type === "credit_note" || meta.type === "debit_note";
  const head = [
    [REGISTER_TITLE[meta.type]],
    [meta.company + (meta.gstin ? ` · GSTIN ${meta.gstin}` : "")],
    [`Period: ${periodText(meta)}${meta.filters.length ? ` · ${meta.filters.join(" · ")}` : ""}`],
    [`Made on ${meta.generatedAt}. Cancelled and draft bills are listed but not counted in the totals.`],
  ];

  const billHeader = [
    "Date",
    "Number",
    "Status",
    "Customer",
    "GSTIN",
    "Phone",
    "Place of supply",
    ...(isNote ? ["Against invoice"] : []),
    "Taxable value",
    "CGST",
    "SGST",
    "IGST",
    "Cess",
    "Round off",
    "Total",
    ...(isInvoice ? ["Paid", "Balance", "Due date", "Payment mode", "Expenses (non-GST, in total)"] : []),
    "Reference",
  ];
  const bills = rows.map((r) => [
    dateCell(r.issueDate),
    r.number,
    statusWord(r, today),
    r.customer.name,
    r.customer.gstin ?? "",
    r.customer.phone ?? "",
    r.placeOfSupply ?? "",
    ...(isNote ? [r.against ?? ""] : []),
    rs(r.taxable),
    rs(r.cgst),
    rs(r.sgst),
    rs(r.igst),
    rs(r.cess),
    rs(r.roundOff),
    rs(r.total),
    ...(isInvoice
      ? [rs(Math.min(r.paid, r.payable)), rs(balance(r)), dateCell(r.dueDate), r.modes.map(paymentModeLabel).join(", "), rs(r.expenses)]
      : []),
    r.reference ?? "",
  ]);
  const t = registerTotals(rows);
  const billFoot = [
    `Total (${t.bills} bill${t.bills === 1 ? "" : "s"})`,
    "",
    "",
    "",
    "",
    "",
    "",
    ...(isNote ? [""] : []),
    rs(t.taxable),
    rs(t.cgst),
    rs(t.sgst),
    rs(t.igst),
    rs(t.cess),
    rs(t.roundOff),
    rs(t.total),
    ...(isInvoice ? [rs(t.paid), rs(t.balance), "", "", rs(t.expenses)] : []),
    "",
  ];
  const billWidths = [12, 18, 12, 30, 18, 14, 16, ...(isNote ? [18] : []), 14, 12, 12, 12, 10, 10, 14, ...(isInvoice ? [14, 14, 12, 18, 16] : []), 16];

  const itemHeader = ["Date", "Number", "Customer", "GSTIN", "Item", "HSN/SAC", "Qty", "Unit", "Rate", "Discount", "Taxable value", "GST %", "CGST", "SGST", "IGST", "Cess", "Amount"];
  const items: unknown[][] = [];
  for (const r of rows) {
    if (!counts(r)) continue;
    for (const l of r.lines) {
      items.push([
        dateCell(r.issueDate),
        r.number,
        r.customer.name,
        r.customer.gstin ?? "",
        l.charge && !/charge/i.test(l.name) ? `${l.name} (charge)` : l.name,
        l.hsn,
        l.quantity,
        l.unit,
        rs(l.rate),
        rs(l.discount),
        rs(l.taxable),
        l.taxRate,
        rs(l.cgst),
        rs(l.sgst),
        rs(l.igst),
        rs(l.cess),
        rs(l.total),
      ]);
    }
  }
  const sum = (k: keyof RegisterLine) => rs(rows.filter(counts).flatMap((r) => r.lines).reduce((s, l) => s + (l[k] as number), 0));
  const itemFoot = ["Total", "", "", "", "", "", "", "", "", sum("discount"), sum("taxable"), "", sum("cgst"), sum("sgst"), sum("igst"), sum("cess"), sum("total")];
  // With the bills' non-GST expenses and round off, the item rows come to the bill-wise total.
  const itemTail =
    t.roundOff || t.expenses
      ? [
          ...(t.expenses ? [["Expenses (non-GST)", ...Array(15).fill(""), rs(t.expenses)]] : []),
          ...(t.roundOff ? [["Round off on bills", ...Array(15).fill(""), rs(t.roundOff)]] : []),
          ["Total of bills", ...Array(15).fill(""), rs(t.total)],
        ]
      : [];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheetOf(head, billHeader, bills, rows.length ? [billFoot] : [], billWidths), "Bill-wise");
  XLSX.utils.book_append_sheet(
    wb,
    sheetOf(
      [...head.slice(0, 3), ["One row per item of the bills counted, and one per charge such as shipping or packing."]],
      itemHeader,
      items,
      items.length ? [itemFoot, ...itemTail] : [],
      [12, 18, 30, 18, 30, 10, 8, 8, 12, 12, 14, 8, 12, 12, 12, 10, 14]
    ),
    "Item-wise"
  );
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as Uint8Array;
}
