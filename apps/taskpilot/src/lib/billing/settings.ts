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

const prefix = z
  .string()
  .trim()
  .min(1, "Enter a prefix")
  .max(12, "Use 12 characters or less")
  .regex(/^[A-Za-z0-9-]+$/, "Letters, numbers and dashes only");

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
  /** A small PNG/JPEG as a data URL, printed above "Authorised signatory". */
  signatureUrl: z.union([
    z.literal(""),
    z
      .string()
      .max(200_000, "Use a smaller signature image")
      .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, "Upload a PNG or JPEG image"),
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

/**
 * The settings as stored, with defaults filled in for anything missing or bad.
 * A settings blob outlives the code that wrote it, so a stale value must read as
 * the default rather than break every invoice page.
 */
export function readBillingSettings(orgSettings: unknown): BillingSettings {
  const raw =
    orgSettings && typeof orgSettings === "object"
      ? (orgSettings as Record<string, unknown>)[BILLING_SETTINGS_KEY]
      : null;
  if (!raw || typeof raw !== "object") return DEFAULT_BILLING_SETTINGS;

  const merged = {
    ...DEFAULT_BILLING_SETTINGS,
    ...(raw as Record<string, unknown>),
    bank: {
      ...EMPTY_BANK,
      ...(((raw as Record<string, unknown>).bank as object | undefined) ?? {}),
    },
  };
  const parsed = billingSettingsSchema.safeParse(merged);
  return parsed.success ? parsed.data : DEFAULT_BILLING_SETTINGS;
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

/** "INV/25-26/0007" — prefix, short financial year, then the running number. */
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
