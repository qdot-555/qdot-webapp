/**
 * Document numbers: the next in each series, taken inside a transaction, and
 * numbers typed by hand, checked before they are used.
 *
 * A series belongs to the organization, not the workspace: GST wants invoice
 * numbers unique per GSTIN, and one org can bill from several workspaces.
 */

import { and, eq, ne, sql } from "drizzle-orm";
import { db } from "@/data/store";
import { billingDocuments, billingOrgSequences, billingSequences } from "@/db/schema";
import { toIndianFy } from "@/lib/fy/indian";
import {
  MAX_DOCUMENT_NUMBER_LENGTH,
  formatDocumentNumber,
  parseSeriesNumber,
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

function prefixFor(docType: BillingDocType, settings: BillingSettings) {
  return docType === "invoice" ? settings.invoicePrefix : settings.quotationPrefix;
}

/**
 * The automatic number for a place in the series, or an error when it would be
 * longer than GST allows: a prefix saved when longer ones were allowed, or a
 * year past its 9,999th document.
 */
export function seriesNumber(prefixValue: string, fy: string, sequence: number) {
  const number = formatDocumentNumber(prefixValue, fy, sequence);
  if (number.length > MAX_DOCUMENT_NUMBER_LENGTH) {
    throw new BillingInputError(
      `The next number, ${number}, is longer than the ${MAX_DOCUMENT_NUMBER_LENGTH} characters GST allows. ` +
        "Shorten the prefix in billing settings, or type a number for this document."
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

/**
 * The next free number for this type and year, taken inside the caller's
 * transaction. A number typed by hand does not move the series, so the series
 * can reach one; those places are skipped, and stay used, rather than failing
 * every save from then on.
 */
async function takeNumber(
  tx: Tx,
  scope: NumberScope,
  docType: BillingDocType,
  fy: string,
  settings: BillingSettings
) {
  const { orgId } = scope;
  const prefixValue = prefixFor(docType, settings);
  // Before touching the counter, so a prefix that can never fit costs nothing.
  seriesNumber(prefixValue, fy, 1);
  await lockSeries(tx, orgId, docType);
  for (let tries = 0; tries < MAX_SKIPS; tries++) {
    const [row] = await tx
      .insert(billingOrgSequences)
      .values({ orgId, docType, fy, lastValue: 1 })
      .onConflictDoUpdate({
        target: [billingOrgSequences.orgId, billingOrgSequences.docType, billingOrgSequences.fy],
        set: { lastValue: sql`${billingOrgSequences.lastValue} + 1` },
      })
      .returning({ lastValue: billingOrgSequences.lastValue });

    // Throwing rolls the counter back with the rest of the transaction.
    const number = seriesNumber(prefixValue, fy, row.lastValue);
    if (!(await isTaken(tx, orgId, docType, number))) {
      await bumpLegacySequence(tx, scope.workspaceId, docType, fy, row.lastValue);
      return { sequence: row.lastValue, number };
    }
  }
  throw new BillingInputError(
    "Could not find a free number in this series. Type a number for this document instead."
  );
}

/** The number the next document of this type and year would get. Read only. */
export async function peekNumber(
  orgId: string,
  docType: BillingDocType,
  fy: string,
  settings: BillingSettings
) {
  const [row] = await db
    .select({ lastValue: billingOrgSequences.lastValue })
    .from(billingOrgSequences)
    .where(
      and(
        eq(billingOrgSequences.orgId, orgId),
        eq(billingOrgSequences.docType, docType),
        eq(billingOrgSequences.fy, fy)
      )
    )
    .limit(1);
  return formatDocumentNumber(prefixFor(docType, settings), fy, (row?.lastValue ?? 0) + 1);
}

/**
 * The place in the series a typed number stands for: its sequence when it is
 * written the way the series writes this year's numbers (INV/26-27/0042 → 42),
 * otherwise 0, like any number outside the series. Only for ordering the
 * lists; the series itself is never moved by a typed number, so one typo
 * (…/1000 for …/0100) cannot push every later number past it.
 */
export function typedSequence(prefixValue: string, fy: string, number: string) {
  const place = parseSeriesNumber(prefixValue, number);
  return place && place.fy === fy ? place.sequence : 0;
}

/** A number typed by hand. It must not be taken already anywhere in the org. */
export async function claimCustomNumber(
  tx: Tx,
  scope: NumberScope,
  docType: BillingDocType,
  fy: string,
  settings: BillingSettings,
  number: string,
  exceptId: string | null = null
) {
  await lockSeries(tx, scope.orgId, docType);
  if (await isTaken(tx, scope.orgId, docType, number, exceptId)) {
    throw new BillingInputError(`${number} is already used. Pick another number.`);
  }
  return { number, sequence: typedSequence(prefixFor(docType, settings), fy, number) };
}

/** The number a document is issued under: the one typed, or the next in the series. */
export function numberFor(
  tx: Tx,
  scope: NumberScope,
  docType: BillingDocType,
  fy: string,
  settings: BillingSettings,
  customNumber: string | null | undefined,
  exceptId: string | null = null
) {
  return customNumber
    ? claimCustomNumber(tx, scope, docType, fy, settings, customNumber, exceptId)
    : takeNumber(tx, scope, docType, fy, settings);
}
