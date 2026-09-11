/** CSV download and upload for the items table, behind the Actions menu. */

import { deriveAmounts, TAX_RATE_VALUES } from "@/lib/tax-rates";
import {
  goodsServiceFormDefaults,
  type GoodsServiceFormValues,
  type GoodsServiceRecord,
} from "@/lib/validations/goods-service";

const COLUMNS = [
  "Sl. No",
  "Item",
  "Type",
  "HSN",
  "Barcode",
  "Category",
  "Primary Unit",
  "Selling Price",
  "Tax %",
  "Taxable Value",
  "Invoice Value",
  "Tax",
  "Total",
];

/** Quote a field so commas, quotes and newlines survive the round trip. */
function cell(value: string | undefined) {
  const text = value ?? "";
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function itemsToCsv(records: GoodsServiceRecord[]) {
  const rows = records.map((r, i) =>
    [
      String(i + 1),
      r.item,
      r.type ?? "product",
      r.hsn,
      r.barcode,
      r.category,
      r.primaryUnit,
      r.sellingPrice,
      r.taxRate,
      r.taxableValue,
      r.invoiceValue,
      r.tax,
      r.total,
    ]
      .map(cell)
      .join(",")
  );
  return [COLUMNS.join(","), ...rows].join("\r\n");
}

/**
 * The same table as tab-separated text, which is what Google Sheets expects on
 * the clipboard: paste and every column lands in its own cell.
 */
export function itemsToTsv(records: GoodsServiceRecord[]) {
  const rows = records.map((r, i) =>
    [
      String(i + 1),
      r.item,
      r.type ?? "product",
      r.hsn,
      r.barcode,
      r.category,
      r.primaryUnit,
      r.sellingPrice,
      r.taxRate,
      r.taxableValue,
      r.invoiceValue,
      r.tax,
      r.total,
    ]
      // Tabs and newlines would break the cell boundaries.
      .map((value) => (value ?? "").replace(/[\t\r\n]+/g, " "))
      .join("\t")
  );
  return [COLUMNS.join("\t"), ...rows].join("\n");
}

/** Hand a CSV string to the browser as a download. */
export function downloadCsv(filename: string, csv: string) {
  // The BOM keeps Excel from mangling the ₹-adjacent columns.
  const blob = new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------------------
// Upload
// ---------------------------------------------------------------------------

/** Split one CSV line, honouring quoted fields and escaped quotes. */
function splitLine(line: string): string[] {
  const out: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (quoted) {
      if (char === '"') {
        // A doubled quote is a literal quote, a single one ends the field.
        if (line[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      out.push(field);
      field = "";
    } else {
      field += char;
    }
  }
  out.push(field);
  return out;
}

export interface ParsedItems {
  /** Rows that can be added as they are, minus their id and timestamp. */
  items: GoodsServiceFormValues[];
  /** One message per rejected row, quoting the line number. */
  errors: string[];
}

const HSN_PATTERN = /^[0-9]{4,8}$/;

/** Keep only amounts the schema accepts, so a stray "₹1,200" cannot slip in. */
function amount(value: string) {
  const cleaned = value.replace(/[₹,\s]/g, "");
  return /^[0-9]+(\.[0-9]{1,2})?$/.test(cleaned) ? cleaned : "";
}

/**
 * Read a CSV produced by {@link itemsToCsv} — or written by hand with the same
 * header — into item values. Columns are matched by header name, so their order
 * does not matter and extra columns are ignored.
 */
export function parseItemsCsv(text: string): ParsedItems {
  const lines = text
    .replace(/^﻿/, "")
    .split(/\r\n|\n|\r/)
    .filter((l) => l.trim() !== "");

  if (lines.length === 0) return { items: [], errors: ["The file is empty."] };

  const header = splitLine(lines[0]).map((h) => h.trim().toLowerCase());
  const at = (name: string) => header.indexOf(name.toLowerCase());
  const itemAt = at("Item");

  if (itemAt === -1) {
    return {
      items: [],
      errors: [`No “Item” column found. Expected the header: ${COLUMNS.join(", ")}`],
    };
  }

  const items: GoodsServiceFormValues[] = [];
  const errors: string[] = [];

  lines.slice(1).forEach((line, i) => {
    const row = splitLine(line);
    const value = (name: string) => {
      const index = at(name);
      return index === -1 ? "" : (row[index] ?? "").trim();
    };
    // Header is line 1, so the first data row is line 2.
    const lineNo = i + 2;

    const item = value("Item");
    if (!item) {
      errors.push(`Line ${lineNo}: item name is missing.`);
      return;
    }

    const hsn = value("HSN");
    if (!HSN_PATTERN.test(hsn)) {
      errors.push(`Line ${lineNo}: “${item}” needs a 4–8 digit HSN, got “${hsn}”.`);
      return;
    }

    const rate = value("Tax %");
    const taxRate = TAX_RATE_VALUES.includes(rate)
      ? rate
      : goodsServiceFormDefaults.taxRate;
    if (rate && !TAX_RATE_VALUES.includes(rate)) {
      errors.push(
        `Line ${lineNo}: “${item}” had tax ${rate}%, which is not a GST rate — saved at ${taxRate}%.`
      );
    }

    const sellingPrice = amount(value("Selling Price"));
    const type = value("Type").toLowerCase() === "service" ? "service" : "product";

    // Recomputed rather than trusted, so the columns always agree with the price.
    const amounts = deriveAmounts(sellingPrice, "without", taxRate) ?? {
      taxableValue: amount(value("Taxable Value")),
      tax: amount(value("Tax")),
      invoiceValue: amount(value("Invoice Value")),
      total: amount(value("Total")),
    };

    items.push({
      ...goodsServiceFormDefaults,
      type,
      item: item.slice(0, 200),
      hsn,
      barcode: value("Barcode").slice(0, 40),
      category: value("Category").slice(0, 60),
      // "PCS (Pieces)" in the download; the code is the part we store.
      primaryUnit:
        value("Primary Unit").split(/\s+/)[0].slice(0, 20).toUpperCase() ||
        goodsServiceFormDefaults.primaryUnit,
      sellingPrice,
      taxRate,
      ...amounts,
    });
  });

  return { items, errors };
}
