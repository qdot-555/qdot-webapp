import type { ResolvedTemplate } from "@/lib/billing/templates";
import type { BillingDocument } from "@/lib/billing/types";
import { pageCss } from "./templates/InvoiceSheet";
import { LAYOUTS } from "./templates/layouts";
import { buildSheetModel, printsCopies, type CopyKind } from "./templates/model";

export { COPY_LABELS, copyLabelFor, parseCopies, printsCopies, upiLink, type CopyKind } from "./templates/model";

/**
 * Printing a document prints only the document: its sheets sit in
 * #billing-print-root, and in print everything else under <body> is taken out
 * of the layout, so the sheets flow across pages. A template's @page rule,
 * added after this one, wins.
 */
export const PRINT_CSS = `
#billing-print-root { display: none; }
@page { size: A4; margin: 12mm; }
@media print {
  body > *:not(#billing-print-root) { display: none !important; }
  /* Paper is light: a dark theme's color-scheme would paint the page margins dark. */
  html { color-scheme: light !important; }
  html, body { background: white !important; height: auto !important; overflow: visible !important; }
  #billing-print-root { display: block !important; }
  /* Browsers drop backgrounds in print unless told to keep them: header bands, table heads, stripes. */
  #billing-print-root, #billing-print-root * {
    -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important;
  }
  #billing-print-root .billing-sheet {
    max-width: none !important; box-shadow: none !important; border: none !important;
    border-radius: 0 !important; padding: 0 !important; overflow: visible !important;
    background: white !important; color: black !important;
  }
  #billing-print-root tr { break-inside: avoid; }
  #billing-print-root .billing-sheet + .billing-sheet { break-before: page; }
  .billing-no-print { display: none !important; }
}
`;

/** Every copy that prints, each starting a new page. */
export function PrintSheets({ doc, copies }: { doc: BillingDocument; copies: CopyKind[] }) {
  // A draft prints once, unlabelled: the copies are for an issued invoice or challan.
  const list = printsCopies(doc) && copies.length > 0 ? copies : [undefined];
  return (
    <div id="billing-print-root">
      <style>{pageCss(doc.template.options.layout)}</style>
      {list.map((copy, i) => (
        <PrintableDocument key={copy ?? i} doc={doc} copy={copy} />
      ))}
    </div>
  );
}

/**
 * The document as it prints, in its template's layout: the one kept at issue,
 * or the current selection for a draft. `template` previews another one.
 * Rendered in light colours regardless of theme, since that is what paper and
 * PDFs are.
 */
export function PrintableDocument({
  doc,
  copy,
  template = doc.template,
}: {
  doc: BillingDocument;
  copy?: CopyKind;
  template?: ResolvedTemplate;
}) {
  const Layout = LAYOUTS[template.baseId];
  return <Layout m={buildSheetModel(doc, template, copy)} />;
}
