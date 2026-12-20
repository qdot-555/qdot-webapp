import { z } from "zod";
import { TAX_RATE_VALUES } from "@/lib/tax-rates";
import { CHALLAN_TYPES, TRANSPORT_MODES, type TransportMode } from "./challan";
import { DEFAULT_CURRENCY, isSupportedCurrency, normalizeCurrencyCode } from "./currencies";
import { customFieldValuesInputSchema } from "./custom-fields";
import { isGstStateCode } from "./gst-states";
import { MAX_DOCUMENT_NUMBER_LENGTH } from "./settings";
import { SUPPLY_TYPES } from "./supply";
import { GST_TREATMENTS, PAYMENT_MODES, untaxedTreatment } from "./types";

/** Compensation cess runs past 100% on a few goods, such as tobacco. */
export const MAX_CESS_PERCENT = 300;

/**
 * A real calendar date as YYYY-MM-DD. The shape alone would let "2026-02-30"
 * through to Postgres, which refuses it with a 500; reading it back through a
 * Date and comparing catches every day or month that does not exist.
 */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  // Invoice numbers carry the financial year in two digits ("25-26"), which
  // only reads one way inside one century: 1925 would share 2025's numbers.
  const year = Number(value.slice(0, 4));
  if (year < 2000 || year > 2099) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date")
  .refine(isIsoDate, "That date does not exist. Check the day and month.");

const optionalText = (max: number) =>
  z
    .string()
    .max(max, `Use ${max} characters or less`)
    .optional()
    .nullable()
    .transform((v) => (v?.trim() ? v.trim() : null));

const billingLineFields = z.object({
  itemId: z.string().max(100).optional().nullable(),
  name: z.string().trim().min(1, "Every line needs an item name").max(200),
  description: optionalText(1000),
  hsn: z
    .string()
    .trim()
    .max(8)
    .optional()
    .nullable()
    .refine((v) => !v || /^[0-9]{4,8}$/.test(v), "HSN/SAC must be 4–8 digits"),
  unit: optionalText(20),
  quantity: z
    .string()
    .regex(/^\d{1,7}(\.\d{1,3})?$/, "Quantity can have up to 3 decimals")
    .refine((v) => Number(v) > 0, "Quantity must be more than zero"),
  unitPrice: z.string().regex(/^\d{1,10}(\.\d{1,2})?$/, "Enter a valid price"),
  priceIncludesTax: z.boolean(),
  discountPercent: z
    .string()
    .regex(/^\d{1,3}(\.\d{1,2})?$/, "Enter a valid discount")
    .refine((v) => Number(v) <= 100, "Discount cannot be more than 100%"),
  taxRate: z.string().refine((v) => TAX_RATE_VALUES.includes(v), "Pick a tax rate"),
  cessRate: z
    .string()
    .regex(/^\d{1,3}(\.\d{1,2})?$/, "Enter cess as a percent, like 12")
    .refine((v) => Number(v) <= MAX_CESS_PERCENT, `Cess cannot be more than ${MAX_CESS_PERCENT}%`)
    .optional()
    .default("0"),
  section: optionalText(60),
  period: optionalText(40),
  /**
   * The position of the saved line this one was edited from; null for a line
   * added since. Left out, the line's own position is used.
   */
  stored: z.number().int().min(0).max(199).nullable().optional(),
  customFields: customFieldValuesInputSchema,
  gstTreatment: z.enum(GST_TREATMENTS).nullable().optional().default(null),
});

/**
 * A nil-rated, exempt or non-GST line carries no GST: its rates are 0. A
 * "taxable" line at 0% is not taxable: it is left to the rate, as nil-rated.
 */
export const billingLineSchema = billingLineFields.transform((l) => {
  if (untaxedTreatment(l.gstTreatment)) return { ...l, taxRate: "0", cessRate: "0" };
  if (l.gstTreatment === "taxable" && Number(l.taxRate) === 0) return { ...l, gstTreatment: null };
  return l;
});

export const billingPaymentInputSchema = z.object({
  amount: z
    .string()
    .regex(/^\d{1,12}(\.\d{1,2})?$/, "Enter a valid amount")
    .refine((v) => Number(v) > 0, "Amount must be more than zero"),
  paidOn: isoDate,
  mode: z.enum(PAYMENT_MODES.map((m) => m.value) as [string, ...string[]]),
  reference: optionalText(100),
  notes: optionalText(500),
});

export type BillingPaymentInput = z.infer<typeof billingPaymentInputSchema>;

const amount = z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, "Enter a valid amount");

export const billingChargeSchema = z.object({
  name: z.string().trim().min(1, "Name the charge, like Shipping").max(60),
  amount: amount.refine((v) => Number(v) > 0, "A charge must be more than zero"),
  taxRate: z.string().refine((v) => TAX_RATE_VALUES.includes(v), "Pick a tax rate"),
});

export const billingExpenseSchema = z.object({
  name: z.string().trim().min(1, "Name the expense, like Govt. filing fee").max(60),
  amount: amount.refine((v) => Number(v) > 0, "An expense must be more than zero"),
});

const optionalCode = (max: number, pattern: RegExp, message: string) =>
  optionalText(max).refine((v) => !v || pattern.test(v), message);

export const transportSchema = z.object({
  ewayBillNumber: optionalCode(12, /^\d{12}$/, "An e-way bill number is 12 digits"),
  ewayBillDate: isoDate.optional().nullable().or(z.literal("")).transform((v) => v || null),
  vehicleNumber: optionalText(15).transform((v) => (v ? v.toUpperCase().replace(/\s+/g, "") : null)),
  transporterName: optionalText(100),
  transporterId: optionalCode(15, /^[0-9A-Za-z]{15}$/, "A transporter ID is 15 characters, like a GSTIN"),
  distanceKm: optionalCode(4, /^\d{1,4}$/, "Distance is in whole kilometres"),
  mode: z
    .enum(TRANSPORT_MODES.map((m) => m.value) as [TransportMode, ...TransportMode[]])
    .nullable()
    .or(z.literal(""))
    .transform((v) => v || null)
    .optional(),
  /** The e-way bill takes up to 15 letters, digits, "/" and "-". */
  transportDocNumber: optionalCode(15, /^[A-Za-z0-9/-]+$/, "Use up to 15 letters, numbers, - or / for the LR/RR/AWB number").optional(),
  transportDocDate: isoDate.nullable().or(z.literal("")).transform((v) => v || null).optional(),
});

/** What GST Rule 46(b) lets an invoice number contain, besides its 16-character cap. */
export const DOCUMENT_NUMBER_CHARS = /^[A-Za-z0-9/-]+$/;

/**
 * A number typed by hand instead of the next one in the series. GST Rule 46(b):
 * up to 16 characters, only letters, digits, "-" and "/". The editor sends one
 * only when it is being set or changed, so an older document's number that
 * predates these rules can still be saved unchanged.
 */
export const customNumberSchema = z
  .string()
  .trim()
  .max(MAX_DOCUMENT_NUMBER_LENGTH, `Use ${MAX_DOCUMENT_NUMBER_LENGTH} characters or less`)
  .regex(DOCUMENT_NUMBER_CHARS, "Use only letters, numbers, - and /")
  .regex(/^[A-Za-z0-9]/, "Start the number with a letter or a number")
  .refine((v) => !v.toUpperCase().startsWith("DRAFT-"), "That prefix is kept for drafts");

export const shipToSchema = z.object({
  name: z.string().trim().min(1, "Enter who the goods go to").max(120),
  address: optionalText(500),
  phone: optionalText(20),
  stateCode: z
    .string()
    .optional()
    .nullable()
    .refine((v) => !v || isGstStateCode(v), "Pick a state"),
});

const optionalId = z.string().max(40).optional().nullable();

export const billingDocumentInputSchema = z
  .object({
    /** Empty only on a draft opened from a shop order, which carries the buyer instead. */
    customerId: z.string().uuid("Pick a customer").optional().nullable().or(z.literal("")).transform((v) => v || null),
    supplyType: z.enum(SUPPLY_TYPES).optional().default("tax_invoice"),
    /** The GST registration supplying; empty for the primary one. */
    gstRegistrationId: z.string().uuid().optional().nullable().or(z.literal("")).transform((v) => v || null),
    /** The prefix entry to number with; empty for the registration's default. */
    prefixId: optionalId,
    /** The suffix entry; empty for the default, "none" for no suffix. */
    suffixId: optionalId,
    lutReference: optionalText(60),
    shipTo: shipToSchema.optional().nullable(),
    customFields: customFieldValuesInputSchema,
    /** On a credit or debit note: the issued invoice it adjusts. */
    adjustsDocumentId: z.string().uuid().optional().nullable(),
    noteReason: optionalText(200),
    /** On a delivery challan: why the goods move. Ignored on every other type. */
    challanType: z.enum(CHALLAN_TYPES).optional().nullable(),
    /** On a delivery challan: the goods are expected back, by the due date when one is set. */
    returnable: z.boolean().optional(),
    issueDate: isoDate,
    dueDate: isoDate.optional().nullable(),
    placeOfSupply: z.string().refine(isGstStateCode, "Pick the place of supply"),
    currency: z
      .string()
      .optional()
      .default(DEFAULT_CURRENCY)
      .transform((v) => normalizeCurrencyCode(v))
      .refine(isSupportedCurrency, "Pick a valid currency"),
    exchangeRate: z
      .string()
      .trim()
      .optional()
      .default("1")
      .transform((v) => (v ? v : "1"))
      .refine((v) => /^\d{1,8}(\.\d{1,6})?$/.test(v), "Exchange rate can have up to 6 decimals")
      .refine((v) => Number(v) > 0, "Exchange rate must be more than zero"),
    reference: optionalText(100),
    notes: optionalText(1000),
    terms: optionalText(2000),
    lines: z.array(billingLineSchema).min(1, "Add at least one item").max(200),
    charges: z.array(billingChargeSchema).max(10, "Up to 10 additional charges").optional().default([]),
    /** Non-GST expenses / fees paid on behalf of the customer (invoices only). */
    expenses: z.array(billingExpenseSchema).max(20, "Up to 20 expenses").optional().default([]),
    /** An amount off the whole bill, taken off the taxable value before tax. */
    extraDiscount: amount.optional().default("0"),
    transport: transportSchema.optional().nullable(),
    /** Leave empty to take the next number in the series. */
    customNumber: customNumberSchema.optional().nullable().or(z.literal("")).transform((v) => v || null),
    /** Save without taking a number; it is numbered when issued. */
    draft: z.boolean().optional(),
    /** Money received as the invoice is created. New invoices only. */
    payment: billingPaymentInputSchema.optional().nullable(),
  })
  .refine((d) => !d.dueDate || d.dueDate >= d.issueDate, {
    message: "The due date cannot be before the document date",
    path: ["dueDate"],
  })
  .refine((d) => !d.payment || d.payment.paidOn >= d.issueDate, {
    message: "The payment date cannot be before the invoice date",
    path: ["payment", "paidOn"],
  })
  .refine((d) => !(d.payment && d.draft), {
    message: "A draft cannot take a payment. Save the invoice first.",
    path: ["payment"],
  });

export type BillingDocumentInput = z.infer<typeof billingDocumentInputSchema>;
