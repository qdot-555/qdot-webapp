/**
 * A return period as one ZIP, laid out like an accountant's month folder:
 *
 *   7.October-26.zip
 *   ├─ GST working sheet-Oct-26.xlsx               the offline tool's workbook
 *   ├─ GSTR-3B summary-Oct-26.xlsx                 the 3B figures, table by table
 *   ├─ GST/
 *   │  ├─ 29ABCDE1234F1ZW_GSTR1_OCT-2026_03112026161500.json   the file to upload on the portal
 *   │  ├─ Bill-34.pdf  Bill-35.pdf …              every invoice of the period
 *   │  └─ Credit note-3.pdf  Debit note-1.pdf …
 *   └─ Read me.txt                                 only when a PDF could not be made
 *
 * Bills are named by their running number, as they are filed; when two series
 * share a number, the full document number is used instead. Cancelled
 * documents are not in the return, so their PDFs are left out too. Server only.
 */

import { createZip, type ZipEntry } from "@/lib/zip";
import { renderPdfBatch, unavailableReason } from "../pdf-batch";
import { documentFileName } from "../types";
import type { ExportDocument } from "./common";
import { buildGstr1Excel } from "./excel";
import { gstr1Json, type Gstr1Register } from "./gstr1";
import { buildGstr3b, type Gstr3b } from "./gstr3b";
import { buildGstr3bExcel } from "./gstr3b-excel";
import { gstr1FileBase, periodLabel, periodTag, periodZipName } from "./summary";

/** More PDFs than this would outlast the request; the ZIP says to download the rest from the list. */
export const MAX_ZIP_PDFS = 150;

/** The folder the JSON and the bills go in. */
export const GST_FOLDER = "GST";

/** "OCT-2026" → "Oct-26", as the working sheet is named. */
function shortTag(tag: string): string {
  return tag
    .split("-")
    .map((p) => (/^\d{4}$/.test(p) ? p.slice(2) : p[0] + p.slice(1).toLowerCase()))
    .join("-");
}

/** When the file was made, India time, as the portal stamps its own: "03112026161500". */
export function istStamp(at: Date): string {
  const ist = new Date(at.getTime() + 330 * 60_000);
  const two = (n: number) => String(n).padStart(2, "0");
  return (
    two(ist.getUTCDate()) +
    two(ist.getUTCMonth() + 1) +
    ist.getUTCFullYear() +
    two(ist.getUTCHours()) +
    two(ist.getUTCMinutes()) +
    two(ist.getUTCSeconds())
  );
}

const KIND: Record<string, string> = { invoice: "Bill", credit_note: "Credit note", debit_note: "Debit note" };

/** Each document's PDF name: "Bill-34", or its full number when its running number is not unique. */
export function billFileNames(docs: Array<Pick<ExportDocument, "docType" | "number" | "sequence">>): string[] {
  const key = (d: (typeof docs)[number]) => `${d.docType}|${d.sequence}`;
  const seen = new Map<string, number>();
  for (const d of docs) if (d.sequence != null) seen.set(key(d), (seen.get(key(d)) ?? 0) + 1);
  return docs.map((d) =>
    d.sequence != null && seen.get(key(d)) === 1
      ? `${KIND[d.docType]}-${d.sequence}`
      : `${KIND[d.docType]}-${documentFileName(d.number)}`
  );
}

export interface PeriodZipArgs {
  register: Gstr1Register;
  /** GSTR-3B with the purchases (ITC, 3.1(d), table 5); from the sales only when left out. */
  gstr3b?: Gstr3b;
  /** "2026-10": the month, or the quarter's first month. */
  period: string;
  months: 1 | 3;
  documents: ExportDocument[];
  /** Makes one document's PDF; throws when it cannot. */
  renderPdf: (doc: ExportDocument) => Promise<Uint8Array>;
  /** Thrown by `renderPdf` when no PDF can be made on this server at all. */
  isUnavailable?: (e: unknown) => boolean;
  /** The company files under more than one GSTIN, so the ZIP's name says which. */
  severalGstins?: boolean;
  /** When the JSON is stamped as made; now by default. */
  generatedAt?: Date;
}

export async function buildPeriodZip(a: PeriodZipArgs): Promise<{ fileName: string; zip: Uint8Array }> {
  const tag = periodTag(a.register.fp, a.months);
  const base = gstr1FileBase(a.register.gstin, a.register.fp, a.months);
  const entries: ZipEntry[] = [
    { name: `GST working sheet-${shortTag(tag)}.xlsx`, data: buildGstr1Excel(a.register) },
    {
      name: `GSTR-3B summary-${shortTag(tag)}.xlsx`,
      data: buildGstr3bExcel(a.gstr3b ?? buildGstr3b(a.register), periodLabel(a.period, a.months)),
    },
    {
      name: `${GST_FOLDER}/${base}_${istStamp(a.generatedAt ?? new Date())}.json`,
      data: JSON.stringify(gstr1Json(a.register), null, 2),
    },
  ];

  const bills = a.documents.filter((d) => d.status !== "cancelled" && KIND[d.docType]);
  const notes: string[] = [];
  const included = bills.slice(0, MAX_ZIP_PDFS);
  if (bills.length > included.length) {
    notes.push(
      `Only the first ${MAX_ZIP_PDFS} of ${bills.length} PDFs are here. Download the rest from the Sales list.`
    );
  }
  const names = billFileNames(included);

  // Kept in date order in the archive.
  const { pdfs, failed, unavailable } = await renderPdfBatch(included, a.renderPdf, a.isUnavailable);

  if (unavailable) {
    notes.push(
      `The PDFs could not be made on this server (${unavailableReason(unavailable)}). The GSTR-1 JSON and the working sheet are complete; download the bills from the Sales list.`
    );
  } else {
    included.forEach((_, i) => {
      const pdf = pdfs[i];
      if (pdf) entries.push({ name: `${GST_FOLDER}/${names[i]}.pdf`, data: pdf });
    });
    for (const n of failed) notes.push(`${n}: the PDF could not be made. Download it from the Sales list.`);
  }

  if (notes.length > 0) entries.push({ name: "Read me.txt", data: notes.join("\r\n") + "\r\n" });
  return {
    fileName: periodZipName(a.period, a.months, a.register.gstin, !!a.severalGstins),
    zip: createZip(entries),
  };
}
