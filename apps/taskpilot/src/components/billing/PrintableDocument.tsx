import type { ResolvedTemplate } from "@/lib/billing/templates";
import type { BillingDocument } from "@/lib/billing/types";
import { LAYOUTS } from "./templates/layouts";
import { buildSheetModel, type CopyKind } from "./templates/model";

export { COPY_LABELS, upiLink, type CopyKind } from "./templates/model";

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
