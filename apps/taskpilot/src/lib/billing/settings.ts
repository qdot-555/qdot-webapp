/**
 * Billing settings: numbering, defaults printed on every document, and where
 * the money goes.
 *
 * Stored under one key of `organizations.settings`, the same way catalogue
 * access is, so the rest of that blob is left alone on every write. Client-safe.
 */

import { z } from "zod";
import { isValidFyKey } from "@/lib/fy/indian";
import { FOREIGN_COUNTRY, isGstStateCode } from "./gst-states";
import { customFieldDefinitionSchema, customFieldListSchema, type CustomFieldDefinition } from "./custom-fields";
import {
  BASE_TEMPLATE_IDS,
  DEFAULT_TEMPLATE_ID,
  MAX_SAVED_TEMPLATES,
  baseTemplate,
  defaultTemplateOptions,
  isBaseTemplateId,
  readTemplateOptions,
  savedTemplateSchema,
  templateOptionsSchema,
  type BaseTemplateId,
  type ResolvedTemplate,
  type TemplateOptions,
} from "./templates";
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

/** The document types that number from a list of prefixes, one series per prefix. */
export const SERIES_DOC_TYPES = ["invoice", "credit_note", "debit_note", "delivery_challan"] as const;
export type SeriesDocType = (typeof SERIES_DOC_TYPES)[number];

export const SERIES_DOC_TYPE_LABELS: Record<SeriesDocType, string> = {
  invoice: "Invoice",
  credit_note: "Credit note",
  debit_note: "Debit note",
  delivery_challan: "Delivery challan",
};

/** "an invoice", "a credit note": the type in lower case, after its article. */
export function seriesTypeWithArticle(docType: SeriesDocType) {
  const label = SERIES_DOC_TYPE_LABELS[docType].toLowerCase();
  return `${/^[aeiou]/.test(label) ? "an" : "a"} ${label}`;
}

/** The characters in "PREFIX/YY-YY/NNNN" besides the prefix. */
const SERIES_BODY_LENGTH = 11;

export const MAX_SUFFIX_LENGTH = MAX_DOCUMENT_NUMBER_LENGTH - SERIES_BODY_LENGTH - 1;
export const MAX_SERIES_ENTRIES = 10;

export const prefixEntrySchema = z.object({
  id: z.string().regex(/^px_[a-z0-9_]{2,32}$/),
  value: prefix,
  /** The GST registration this series numbers for; null is the primary one. */
  registrationId: z.string().uuid().nullable(),
  isDefault: z.boolean(),
});

export const suffixEntrySchema = z.object({
  id: z.string().regex(/^sx_[a-z0-9_]{2,32}$/),
  value: z
    .string()
    .trim()
    .min(1, "Enter a suffix")
    .max(MAX_SUFFIX_LENGTH, `Use ${MAX_SUFFIX_LENGTH} characters or less`)
    .regex(/^[A-Za-z0-9/-]+$/, "Letters, numbers, - and / only"),
  isDefault: z.boolean(),
});

export type PrefixEntry = z.infer<typeof prefixEntrySchema>;
export type SuffixEntry = z.infer<typeof suffixEntrySchema>;

function seriesListsOf<T extends z.ZodTypeAny>(entry: T) {
  const list = z.array(entry).max(MAX_SERIES_ENTRIES, `Up to ${MAX_SERIES_ENTRIES} entries.`);
  return z.object({ invoice: list, credit_note: list, debit_note: list, delivery_challan: list });
}

const templateOptionsByBase = z
  .record(z.string(), templateOptionsSchema)
  .refine((rec) => Object.keys(rec).every(isBaseTemplateId), "Unknown template.");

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
  stateCode: z.union([
    z.literal(""),
    z.string().refine((c) => isGstStateCode(c) && c !== FOREIGN_COUNTRY, "Pick a state"),
  ]),
  defaultDueDays: z.number().int().min(0).max(365),
  quotationValidDays: z.number().int().min(0).max(365),
  roundOff: z.boolean(),
  terms: z.string().max(2000, "Use 2000 characters or less"),
  notes: z.string().max(1000, "Use 1000 characters or less"),
  /**
   * The logo printed at the top of invoices, as a small PNG, JPEG or WebP data
   * URL. Empty means the organization profile's logo URL is used instead.
   */
  logoUrl: z.union([
    z.literal(""),
    z
      .string()
      .max(200_000, "Use a smaller logo image")
      .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, SIGNATURE_TYPE_MESSAGE),
  ]),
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
  prefixes: seriesListsOf(prefixEntrySchema),
  suffixes: seriesListsOf(suffixEntrySchema),
  /** The template new invoices print with: a base id or a saved template's id. */
  invoiceTemplate: z.string().min(1).max(40),
  /** Each base template as this organization customised it. */
  templateOptions: templateOptionsByBase,
  savedTemplates: z.array(savedTemplateSchema).max(MAX_SAVED_TEMPLATES, `Up to ${MAX_SAVED_TEMPLATES} saved templates.`),
  customFields: customFieldListSchema,
});

export type BillingSettings = Omit<z.infer<typeof billingSettingsSchema>, "templateOptions"> & {
  templateOptions: Partial<Record<BaseTemplateId, TemplateOptions>>;
};

const DEFAULT_PREFIXES: Record<SeriesDocType, string> = { invoice: "INV", credit_note: "CN", debit_note: "DN", delivery_challan: "DC" };

function defaultPrefixEntry(docType: SeriesDocType, value = DEFAULT_PREFIXES[docType]): PrefixEntry {
  return { id: `px_${docType}`, value, registrationId: null, isDefault: true };
}

/**
 * The rules a whole settings blob must meet beyond each field's own: one
 * default prefix per GSTIN, no prefix twice in a document type, every number
 * the lists can make inside 16 characters, and a selected template that exists.
 */
export function settingsProblems(s: BillingSettings): Array<[Array<string | number>, string]> {
  const problems: Array<[Array<string | number>, string]> = [];
  for (const docType of SERIES_DOC_TYPES) {
    const label = SERIES_DOC_TYPE_LABELS[docType].toLowerCase();
    const prefixes = s.prefixes[docType];
    const suffixes = s.suffixes[docType];
    if (!prefixes.some((p) => p.registrationId === null)) {
      problems.push([["prefixes", docType], `Add ${seriesTypeWithArticle(docType)} prefix for your primary GSTIN.`]);
    }
    const seen = new Set<string>();
    prefixes.forEach((p, i) => {
      const key = p.value.toUpperCase();
      if (seen.has(key)) problems.push([["prefixes", docType, i, "value"], `${p.value} is listed twice.`]);
      seen.add(key);
      for (const sfx of suffixes.map((x) => x.value)) {
        const sample = formatDocumentNumber(p.value, "2026-27", 1) + sfx;
        if (sample.length > MAX_DOCUMENT_NUMBER_LENGTH) {
          problems.push([
            ["suffixes", docType],
            `${p.value} with ${sfx} makes ${sample}, ${sample.length} characters. GST allows ${MAX_DOCUMENT_NUMBER_LENGTH}.`,
          ]);
        }
      }
    });
    const registrations = new Set(prefixes.map((p) => p.registrationId ?? ""));
    for (const reg of registrations) {
      const defaults = prefixes.filter((p) => (p.registrationId ?? "") === reg && p.isDefault).length;
      if (defaults !== 1) {
        problems.push([["prefixes", docType], `Choose one default ${label} prefix for each GSTIN.`]);
      }
    }
    if (suffixes.filter((x) => x.isDefault).length > 1) {
      problems.push([["suffixes", docType], `Choose at most one default ${label} suffix.`]);
    }
  }
  const templateIds = new Set<string>([...BASE_TEMPLATE_IDS, ...s.savedTemplates.map((t) => t.id)]);
  if (!templateIds.has(s.invoiceTemplate)) {
    problems.push([["invoiceTemplate"], "Pick a template."]);
  }
  const names = new Set<string>();
  s.savedTemplates.forEach((t, i) => {
    const key = t.name.trim().toLowerCase();
    if (names.has(key)) problems.push([["savedTemplates", i, "name"], `A template named ${t.name} already exists.`]);
    names.add(key);
  });
  return problems;
}

/** The settings schema with the cross-field rules, for a save. */
export const billingSettingsInputSchema = billingSettingsSchema.superRefine((s, ctx) => {
  for (const [path, message] of settingsProblems(s as BillingSettings)) {
    ctx.addIssue({ code: "custom", path, message });
  }
});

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
  logoUrl: "",
  signatureUrl: "",
  bank: EMPTY_BANK,
  prefixes: {
    invoice: [defaultPrefixEntry("invoice")],
    credit_note: [defaultPrefixEntry("credit_note")],
    debit_note: [defaultPrefixEntry("debit_note")],
    delivery_challan: [defaultPrefixEntry("delivery_challan")],
  },
  suffixes: { invoice: [], credit_note: [], debit_note: [], delivery_challan: [] },
  invoiceTemplate: DEFAULT_TEMPLATE_ID,
  templateOptions: {},
  savedTemplates: [],
  customFields: [],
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
  const d = DEFAULT_BILLING_SETTINGS;
  const flat = readFields({ ...shape, invoicePrefix: storedPrefix, quotationPrefix: storedPrefix }, raw, {
    invoicePrefix: d.invoicePrefix,
    quotationPrefix: d.quotationPrefix,
    stateCode: d.stateCode,
    defaultDueDays: d.defaultDueDays,
    quotationValidDays: d.quotationValidDays,
    roundOff: d.roundOff,
    terms: d.terms,
    notes: d.notes,
    logoUrl: d.logoUrl,
    signatureUrl: d.signatureUrl,
  });
  const savedTemplates = readList(raw.savedTemplates, savedTemplateSchema).slice(0, MAX_SAVED_TEMPLATES);
  const invoiceTemplate =
    typeof raw.invoiceTemplate === "string" &&
    (isBaseTemplateId(raw.invoiceTemplate) || savedTemplates.some((t) => t.id === raw.invoiceTemplate))
      ? raw.invoiceTemplate
      : DEFAULT_TEMPLATE_ID;
  const templateOptions: Partial<Record<BaseTemplateId, TemplateOptions>> = {};
  for (const [id, value] of Object.entries(asRecord(raw.templateOptions))) {
    if (isBaseTemplateId(id)) templateOptions[id] = readTemplateOptions(value, id);
  }
  return {
    ...flat,
    bank: readFields(shape.bank.shape, asRecord(raw.bank), d.bank),
    prefixes: readSeries(raw.prefixes, prefixEntrySchema, (docType, list) =>
      list.length > 0
        ? list
        : // Before prefix lists, the one invoice prefix was the series; it stays the default.
          [defaultPrefixEntry(docType, docType === "invoice" ? flat.invoicePrefix : DEFAULT_PREFIXES[docType])]
    ),
    suffixes: readSeries(raw.suffixes, suffixEntrySchema, (_docType, list) => list),
    invoiceTemplate,
    templateOptions,
    savedTemplates,
    customFields: readList(raw.customFields, customFieldDefinitionSchema) as CustomFieldDefinition[],
  };
}

/** The entries of a stored list that still pass their rule. */
function readList<T extends z.ZodTypeAny>(value: unknown, entry: T): z.infer<T>[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((v) => {
    const parsed = entry.safeParse(v);
    return parsed.success ? [parsed.data] : [];
  });
}

function readSeries<T extends z.ZodTypeAny>(
  value: unknown,
  entry: T,
  fill: (docType: SeriesDocType, list: z.infer<T>[]) => z.infer<T>[]
): Record<SeriesDocType, z.infer<T>[]> {
  const bag = asRecord(value);
  const one = (t: SeriesDocType) => fill(t, readList(bag[t], entry).slice(0, MAX_SERIES_ENTRIES));
  return {
    invoice: one("invoice"),
    credit_note: one("credit_note"),
    debit_note: one("debit_note"),
    delivery_challan: one("delivery_challan"),
  };
}

/** A template by id, with the options it prints with in these settings. */
export function resolveTemplate(settings: BillingSettings, id: string): ResolvedTemplate {
  const saved = settings.savedTemplates.find((t) => t.id === id);
  if (saved) return { id: saved.id, baseId: saved.baseId, name: saved.name, options: saved.options };
  const baseId = isBaseTemplateId(id) ? id : DEFAULT_TEMPLATE_ID;
  return {
    id: baseId,
    baseId,
    name: baseTemplate(baseId).name,
    options: settings.templateOptions[baseId] ?? defaultTemplateOptions(baseId),
  };
}

/** The template new invoices print with. */
export function resolveInvoiceTemplate(settings: BillingSettings): ResolvedTemplate {
  return resolveTemplate(settings, settings.invoiceTemplate);
}

/** The prefix a document numbers with: the one asked for, else the GSTIN's default. */
export function prefixForRegistration(
  settings: BillingSettings,
  docType: SeriesDocType,
  registrationId: string | null,
  prefixId?: string | null
): PrefixEntry | null {
  const list = settings.prefixes[docType].filter((p) => (p.registrationId ?? null) === registrationId);
  return (prefixId ? list.find((p) => p.id === prefixId) : null) ?? list.find((p) => p.isDefault) ?? list[0] ?? null;
}

/** The suffix choice that means "no suffix on this one", against the default. */
export const SUFFIX_NONE = "none";

/** The suffix a document gets: the one asked for, none for `SUFFIX_NONE`, else the default. */
export function suffixFor(
  settings: BillingSettings,
  docType: SeriesDocType,
  suffixId?: string | null
): SuffixEntry | null {
  if (suffixId === SUFFIX_NONE) return null;
  const list = settings.suffixes[docType];
  return (suffixId ? list.find((x) => x.id === suffixId) : null) ?? list.find((x) => x.isDefault) ?? null;
}

/**
 * The place in a prefix's series of a number it printed in that year, with or
 * without a suffix ("INV/26-27/0042-A" → 42), or 0. For checking a new next
 * number against what is already issued.
 */
export function sequenceInSeries(prefixValue: string, fyKey: string, number: string): number {
  const shortFy = `${fyKey.slice(2, 4)}-${fyKey.slice(5, 7)}`;
  const head = `${prefixValue}/${shortFy}/`.toUpperCase();
  if (!number.toUpperCase().startsWith(head)) return 0;
  const match = /^(\d{4,9})/.exec(number.slice(head.length));
  return match ? Number(match[1]) : 0;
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
