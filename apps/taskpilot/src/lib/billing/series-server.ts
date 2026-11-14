/**
 * Every number series an organization has, with the number each would give
 * next, for the settings screen and the editor's placeholder.
 */

import { peekNumber, peekNumbersBatch, seriesFor } from "./numbering";
import type { BillingRegistration } from "./registrations";
import { SERIES_DOC_TYPES, type BillingSettings } from "./settings";
import type { BillingDocType } from "./types";

export interface SeriesSummary {
  docType: BillingDocType;
  /** Null on the quotation series, which has one prefix. */
  prefixId: string | null;
  registrationId: string | null;
  prefix: string;
  isDefault: boolean;
  /** The next number, with the default suffix. */
  number: string;
  /** Its place in the series, the "Next number" a user can move. */
  sequence: number;
}

export async function seriesSummaries(
  orgId: string,
  settings: BillingSettings,
  registrations: BillingRegistration[],
  fy: string
): Promise<SeriesSummary[]> {
  const labelOf = (id: string | null) => registrations.find((r) => r.id === id)?.label ?? "";
  const entries = SERIES_DOC_TYPES.flatMap((docType) =>
    settings.prefixes[docType].map((p) => ({ docType, p }))
  );
  const quotation = seriesFor("quotation", settings);
  const seriesList = [
    ...entries.map(({ docType, p }) =>
      seriesFor(docType, settings, { id: p.registrationId, label: labelOf(p.registrationId) }, { prefixId: p.id })
    ),
    quotation,
  ];

  const nextNumbers = await peekNumbersBatch(orgId, seriesList, fy);

  const summaries = entries.map(({ docType, p }, i) => {
    const next = nextNumbers[i];
    return {
      docType,
      prefixId: p.id,
      registrationId: p.registrationId,
      prefix: p.value,
      isDefault: p.isDefault,
      ...next,
    } satisfies SeriesSummary;
  });

  const nextQuote = nextNumbers[nextNumbers.length - 1];
  return [
    ...summaries,
    { docType: "quotation", prefixId: null, registrationId: null, prefix: quotation.prefix, isDefault: true, ...nextQuote },
  ];
}
