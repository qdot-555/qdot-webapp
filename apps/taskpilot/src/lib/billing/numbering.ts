/**
 * Document numbers: the next in each series, taken inside a transaction, and
 * numbers typed by hand, checked before they are used.
 *
 * A series belongs to the organization, not the workspace: GST wants invoice
 * numbers unique per GSTIN, and one org can bill from several workspaces. Each
 * prefix of each GSTIN is its own series with its own counter.
 */

import { and, eq, ne, sql } from "drizzle-orm";
import { db } from "@/data/store";
import { billingDocuments, billingOrgSequences, billingSequences } from "@/db/schema";
import { toIndianFy } from "@/lib/fy/indian";
import {
  MAX_DOCUMENT_NUMBER_LENGTH,
  seriesTypeWithArticle,
  formatDocumentNumber,
  parseSeriesNumber,
  prefixForRegistration,
  sequenceInSeries,
  suffixFor,
  type BillingSettings,
} from "./settings";
import type { BillingDocType } from "./types";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** A problem with what was sent, shown to the user as a 400. */
export class BillingInputError extends Error {}

/** Something the caller's role may not do, shown to the user as a 403. */
export class BillingPermissionError extends Error {}

/** Where a number is being issued: the org owns the series, the workspace the document. */
export interface NumberScope {
  orgId: string;
  workspaceId: string;
}

/** How many taken numbers `takeNumber` skips before giving up. */
export const MAX_SKIPS = 1000;

export function fyOf(isoDate: string) {
  // Noon IST, so the date cannot slide across midnight into the next day.
  return toIndianFy(new Date(`${isoDate}T12:00:00+05:30`)).key;
}

/**
 * One number series: which document type, the counter it keeps, and the
 * prefix and suffix its numbers print with. The suffix is printed after the
 * number and shares the prefix's counter.
 */
export interface Series {
  docType: BillingDocType;
  /** "<registration>|<prefix>", the counter's key. */
  key: string;
  prefix: string;
  suffix: string;
  prefixId: string | null;
  suffixId: string | null;
  /** The series that numbered before prefix lists, whose old counter is still kept up. */
  legacy: boolean;
}

/** The GST registration a document is supplied under. */
export interface RegistrationRef {
  /** Null for the primary registration. */
  id: string | null;
  /** How the user knows it, for messages: the GSTIN, or the state. */
  label: string;
}

export const PRIMARY_REGISTRATION: RegistrationRef = { id: null, label: "" };

export function registrationKey(reg: Pick<RegistrationRef, "id">) {
  return reg.id ?? "primary";
}

/**
 * The series a document numbers from: quotations from their one prefix,
 * invoices and notes from the registration's prefix list, with the prefix and
 * suffix asked for or the defaults.
 */
export function seriesFor(
  docType: BillingDocType,
  settings: BillingSettings,
  reg: RegistrationRef = PRIMARY_REGISTRATION,
  choice: { prefixId?: string | null; suffixId?: string | null } = {}
): Series {
  if (docType === "quotation") {
    return {
      docType,
      key: `primary|${settings.quotationPrefix}`,
      prefix: settings.quotationPrefix,
      suffix: "",
      prefixId: null,
      suffixId: null,
      legacy: true,
    };
  }
  const entry = prefixForRegistration(settings, docType, reg.id, choice.prefixId);
  if (!entry) {
    throw new BillingInputError(
      `Add ${seriesTypeWithArticle(docType)} prefix for ${reg.label || "this GSTIN"} under Prefixes in invoice settings.`
    );
  }
  const suffix = suffixFor(settings, docType, choice.suffixId);
  return {
    docType,
    key: `${registrationKey(reg)}|${entry.value}`,
    prefix: entry.value,
    suffix: suffix?.value ?? "",
    prefixId: entry.id,
    suffixId: suffix?.id ?? null,
    legacy: reg.id === null && docType === "invoice" && entry.value === settings.invoicePrefix,
  };
}

/**
 * The automatic number for a place in the series, or an error when it would be
 * longer than GST allows: a prefix saved when longer ones were allowed, or a
 * year past its 9,999th document.
 */
export function seriesNumber(prefixValue: string, fy: string, sequence: number, suffix = "") {
  const number = formatDocumentNumber(prefixValue, fy, sequence) + suffix;
  if (number.length > MAX_DOCUMENT_NUMBER_LENGTH) {
    throw new BillingInputError(
      `The next number, ${number}, is longer than the ${MAX_DOCUMENT_NUMBER_LENGTH} characters GST allows. ` +
        "Shorten the prefix or the suffix in invoice settings, or type a number for this document."
    );
  }
  return number;
}

/**
 * Hold the (org, type) series until the transaction ends, so two saves checking
 * and claiming numbers at once — even from different workspaces — take turns,
 * whether or not the unique index is there to catch them.
 */
export async function lockSeries(tx: Tx, orgId: string, docType: BillingDocType) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`${orgId}:${docType}`}::text))`);
}

async function isTaken(
  tx: Tx,
  orgId: string,
  docType: BillingDocType,
  number: string,
  exceptId: string | null = null
) {
  const [taken] = await tx
    .select({ id: billingDocuments.id })
    .from(billingDocuments)
    .where(
      and(
        eq(billingDocuments.orgId, orgId),
        eq(billingDocuments.docType, docType),
        eq(billingDocuments.number, number),
        exceptId ? ne(billingDocuments.id, exceptId) : undefined
      )
    )
    .limit(1);
  return !!taken;
}

/**
 * Keep the old per-workspace counter at least as far on, so code that still
 * reads it on the same database cannot hand out a number already used.
 */
async function bumpLegacySequence(
  tx: Tx,
  workspaceId: string,
  docType: BillingDocType,
  fy: string,
  sequence: number
) {
  await tx
    .insert(billingSequences)
    .values({ workspaceId, docType, fy, lastValue: sequence })
    .onConflictDoUpdate({
      target: [billingSequences.workspaceId, billingSequences.docType, billingSequences.fy],
      set: { lastValue: sql`GREATEST(${billingSequences.lastValue}, ${sequence})` },
    });
}

const SEQUENCE_TARGET = [
  billingOrgSequences.orgId,
  billingOrgSequences.docType,
  billingOrgSequences.seriesKey,
  billingOrgSequences.fy,
];

/**
 * The next free number in the series for this year, taken inside the caller's
 * transaction. A number typed by hand does not move the series, so the series
 * can reach one; those places are skipped, and stay used, rather than failing
 * every save from then on.
 */
async function takeNumber(tx: Tx, scope: NumberScope, series: Series, fy: string) {
  const { orgId } = scope;
  const { docType, key: seriesKey } = series;
  // Before touching the counter, so a prefix that can never fit costs nothing.
  seriesNumber(series.prefix, fy, 1, series.suffix);
  await lockSeries(tx, orgId, docType);
  for (let tries = 0; tries < MAX_SKIPS; tries++) {
    const [row] = await tx
      .insert(billingOrgSequences)
      .values({ orgId, docType, seriesKey, fy, lastValue: 1 })
      .onConflictDoUpdate({
        target: SEQUENCE_TARGET,
        set: { lastValue: sql`${billingOrgSequences.lastValue} + 1` },
      })
      .returning({ lastValue: billingOrgSequences.lastValue });

    // Throwing rolls the counter back with the rest of the transaction.
    const number = seriesNumber(series.prefix, fy, row.lastValue, series.suffix);
    if (!(await isTaken(tx, orgId, docType, number))) {
      if (series.legacy) await bumpLegacySequence(tx, scope.workspaceId, docType, fy, row.lastValue);
      return { sequence: row.lastValue, number };
    }
  }
  throw new BillingInputError(
    "Could not find a free number in this series. Type a number for this document instead."
  );
}

/** The number the next document in this series and year would get, and its place. Read only. */
export async function peekNumber(orgId: string, series: Series, fy: string) {
  const [row] = await db
    .select({ lastValue: billingOrgSequences.lastValue })
    .from(billingOrgSequences)
    .where(
      and(
        eq(billingOrgSequences.orgId, orgId),
        eq(billingOrgSequences.docType, series.docType),
        eq(billingOrgSequences.seriesKey, series.key),
        eq(billingOrgSequences.fy, fy)
      )
    )
    .limit(1);
  const sequence = (row?.lastValue ?? 0) + 1;
  return { number: formatDocumentNumber(series.prefix, fy, sequence) + series.suffix, sequence };
}

/** Batch-peek multiple series for an organization and fiscal year in a single database query. */
export async function peekNumbersBatch(orgId: string, seriesList: Series[], fy: string) {
  const rows = await db
    .select({
      docType: billingOrgSequences.docType,
      seriesKey: billingOrgSequences.seriesKey,
      lastValue: billingOrgSequences.lastValue,
    })
    .from(billingOrgSequences)
    .where(and(eq(billingOrgSequences.orgId, orgId), eq(billingOrgSequences.fy, fy)));

  const map = new Map<string, number>();
  for (const r of rows) {
    map.set(`${r.docType}:${r.seriesKey}`, r.lastValue);
  }

  return seriesList.map((s) => {
    const sequence = (map.get(`${s.docType}:${s.key}`) ?? 0) + 1;
    return { number: formatDocumentNumber(s.prefix, fy, sequence) + s.suffix, sequence };
  });
}

/** The highest place in this series already printed on a document this year. */
async function highestIssued(tx: Tx, orgId: string, series: Series, fy: string) {
  const rows = await tx
    .select({ number: billingDocuments.number })
    .from(billingDocuments)
    .where(
      and(
        eq(billingDocuments.orgId, orgId),
        eq(billingDocuments.docType, series.docType),
        sql`upper(${billingDocuments.number}) LIKE ${`${series.prefix.toUpperCase()}/%`}`
      )
    );
  return rows.reduce((max, r) => Math.max(max, sequenceInSeries(series.prefix, fy, r.number)), 0);
}

/**
 * Set where the series carries on from, for an organization moving off
 * another tool. It may not land on or before a number already issued in this
 * series and year, so no number can be given out twice.
 */
export async function setNextNumber(tx: Tx, orgId: string, series: Series, fy: string, next: number) {
  if (!Number.isInteger(next) || next < 1) throw new BillingInputError("The next number must be 1 or more.");
  seriesNumber(series.prefix, fy, next, series.suffix);
  await lockSeries(tx, orgId, series.docType);
  const highest = await highestIssued(tx, orgId, series, fy);
  if (next <= highest) {
    throw new BillingInputError(
      `${formatDocumentNumber(series.prefix, fy, highest)} is already issued. The next number must be ${highest + 1} or more.`
    );
  }
  await tx
    .insert(billingOrgSequences)
    .values({ orgId, docType: series.docType, seriesKey: series.key, fy, lastValue: next - 1 })
    .onConflictDoUpdate({ target: SEQUENCE_TARGET, set: { lastValue: next - 1 } });
  return formatDocumentNumber(series.prefix, fy, next) + series.suffix;
}

/**
 * The place in the series a typed number stands for: its sequence when it is
 * written the way the series writes this year's numbers (INV/26-27/0042 → 42),
 * otherwise 0, like any number outside the series. Only for ordering the
 * lists; the series itself is never moved by a typed number, so one typo
 * (…/1000 for …/0100) cannot push every later number past it.
 */
export function typedSequence(prefixValue: string, fy: string, number: string, suffix = "") {
  const bare = suffix && number.endsWith(suffix) ? number.slice(0, -suffix.length) : number;
  const place = parseSeriesNumber(prefixValue, bare);
  return place && place.fy === fy ? place.sequence : 0;
}

/** A number typed by hand. It must not be taken already anywhere in the org. */
export async function claimCustomNumber(
  tx: Tx,
  scope: NumberScope,
  series: Series,
  fy: string,
  number: string,
  exceptId: string | null = null
) {
  await lockSeries(tx, scope.orgId, series.docType);
  if (await isTaken(tx, scope.orgId, series.docType, number, exceptId)) {
    throw new BillingInputError(`${number} is already used. Pick another number.`);
  }
  return { number, sequence: typedSequence(series.prefix, fy, number, series.suffix) };
}

/** The number a document is issued under: the one typed, or the next in the series. */
export function numberFor(
  tx: Tx,
  scope: NumberScope,
  series: Series,
  fy: string,
  customNumber: string | null | undefined,
  exceptId: string | null = null
) {
  return customNumber
    ? claimCustomNumber(tx, scope, series, fy, customNumber, exceptId)
    : takeNumber(tx, scope, series, fy);
}
