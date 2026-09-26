/**
 * Billing settings: numbering, defaults printed on every document, and where
 * the money goes.
 *
 * Stored under one key of `organizations.settings`, the same way catalogue
 * access is, so the rest of that blob is left alone on every write. Client-safe.
 */

import { z } from "zod";
import { isValidFyKey } from "@/lib/fy/indian";
import type { BankDetails } from "./types";

export const BILLING_SETTINGS_KEY = "billing";

/** The signature image types settings accept, and what to say about any other. */
export const SIGNATURE_TYPES = /^image\/(png|jpeg|webp)$/;
export const SIGNATURE_TYPE_MESSAGE = "Upload a PNG, JPEG or WebP image";

/**
 * GST Rule 46(b) caps an invoice number at 16 characters. An automatic number
 * is PREFIX/YY-YY/NNNN, the prefix plus 11, so the prefix gets 5.
 */
export const MAX_PREFIX_LENGTH = 5;

/** The longest document number GST allows (Rule 46(b)). */
export const MAX_DOCUMENT_NUMBER_LENGTH = 16;

const prefixOf = (max: number) =>
  z
    .string()
    .trim()
    .min(1, "Enter a prefix")
    .max(max, `Use ${max} characters or less`)
    .regex(/^[A-Za-z0-9-]+$/, "Letters, numbers and dashes only");

const prefix = prefixOf(MAX_PREFIX_LENGTH);

/**
 * Prefixes as the rules once allowed them (up to 12). Kept when reading, so a
 * prefix saved back then is not quietly swapped for the default; numbering
 * refuses one that makes too long a number and says to shorten it.
 */
const storedPrefix = prefixOf(12);

export const billingSettingsSchema = z.object({
  invoicePrefix: prefix,
  quotationPrefix: prefix,
  /** Seller's GST state. Blank means "read it off the company GSTIN". */
  stateCode: z.union([z.literal(""), z.string().regex(/^\d{2}$/, "Pick a state")]),
  defaultDueDays: z.number().int().min(0).max(365),
  quotationValidDays: z.number().int().min(0).max(365),
  roundOff: z.boolean(),
  terms: z.string().max(2000, "Use 2000 characters or less"),
  notes: z.string().max(1000, "Use 1000 characters or less"),
  /** A small PNG, JPEG or WebP as a data URL, printed above "Authorised signatory". */
  signatureUrl: z.union([
    z.literal(""),
    z
      .string()
      .max(200_000, "Use a smaller signature image")
      .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, SIGNATURE_TYPE_MESSAGE),
  ]),
  bank: z.object({
    accountName: z.string().max(120),
    accountNumber: z.string().max(34),
    ifsc: z.union([
      z.literal(""),
      z.string().regex(/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/, "Enter a valid IFSC"),
    ]),
    bankName: z.string().max(120),
    branch: z.string().max(120),
    upiId: z.union([
      z.literal(""),
      z.string().regex(/^[\w.-]{2,}@[\w.-]{2,}$/, "Enter a valid UPI ID, like name@bank"),
    ]),
  }),
});

export type BillingSettings = z.infer<typeof billingSettingsSchema>;

export const EMPTY_BANK: BankDetails = {
  accountName: "",
  accountNumber: "",
  ifsc: "",
  bankName: "",
  branch: "",
  upiId: "",
};

export const DEFAULT_BILLING_SETTINGS: BillingSettings = {
  invoicePrefix: "INV",
  quotationPrefix: "QT",
  stateCode: "",
  defaultDueDays: 15,
  quotationValidDays: 30,
  roundOff: true,
  terms: "",
  notes: "Thank you for your business.",
  signatureUrl: "",
  bank: EMPTY_BANK,
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** Each field read on its own: kept when it passes its rule, its default when not. */
function readFields<T extends object>(
  shape: Record<string, z.ZodType>,
  raw: Record<string, unknown>,
  defaults: T
): T {
  const out: Record<string, unknown> = {};
  for (const [key, fallback] of Object.entries(defaults)) {
    const parsed = shape[key].safeParse(raw[key]);
    out[key] = parsed.success ? parsed.data : fallback;
  }
  return out as T;
}

/**
 * The settings as stored, with defaults filled in for anything missing or bad.
 * A settings blob outlives the code that wrote it, so a stale value must read as
 * the default rather than break every invoice page — that value alone, so one
 * bad field does not wipe out the prefixes and bank details beside it.
 */
export function readBillingSettings(orgSettings: unknown): BillingSettings {
  const raw = asRecord(asRecord(orgSettings)[BILLING_SETTINGS_KEY]);
  const shape = billingSettingsSchema.shape;
  const { bank: defaultBank, ...defaults } = DEFAULT_BILLING_SETTINGS;
  return {
    ...readFields({ ...shape, invoicePrefix: storedPrefix, quotationPrefix: storedPrefix }, raw, defaults),
    bank: readFields(shape.bank.shape, asRecord(raw.bank), defaultBank),
  };
}

export function writeBillingSettings(
  orgSettings: unknown,
  billing: BillingSettings
): Record<string, unknown> {
  const base =
    orgSettings && typeof orgSettings === "object"
      ? { ...(orgSettings as Record<string, unknown>) }
      : {};
  return { ...base, [BILLING_SETTINGS_KEY]: billing };
}

/**
 * "INV/25-26/0007" — prefix, short financial year, then the running number.
 * Nothing here checks the length; `numbering` refuses one longer than GST allows.
 */
export function formatDocumentNumber(prefixValue: string, fyKey: string, sequence: number) {
  const shortFy = `${fyKey.slice(2, 4)}-${fyKey.slice(5, 7)}`;
  return `${prefixValue}/${shortFy}/${String(sequence).padStart(4, "0")}`;
}

/**
 * The year and place of a number written the way the series writes them
 * ("INV/25-26/0042" → 2025-26, 42), or null for anything else. Any valid year
 * counts, not just the document's own, since that year's series can still
 * reach the number later.
 */
export function parseSeriesNumber(prefixValue: string, number: string) {
  if (!number.startsWith(`${prefixValue}/`)) return null;
  const match = /^(\d{2})-(\d{2})\/(\d{1,9})$/.exec(number.slice(prefixValue.length + 1));
  if (!match) return null;
  const fy = `20${match[1]}-${match[2]}`;
  const sequence = Number(match[3]);
  if (!isValidFyKey(fy) || sequence < 1) return null;
  // Only a number the series itself would print: "INV/25-26/42" is not "…/0042".
  if (formatDocumentNumber(prefixValue, fy, sequence) !== number) return null;
  return { fy, sequence };
}
