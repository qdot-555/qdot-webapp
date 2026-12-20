import { GST_TREATMENTS, untaxedTreatment } from "@/lib/billing/types";
import { z } from "zod";
import { GSTIN_CHECKSUM_MESSAGE, gstinChecksumOk } from "@/lib/gstin";
import { isIsoDate } from "@/lib/billing/validation";
import { ITC_CHOICES, PURCHASE_KINDS, PURCHASE_SUPPLY_TYPES } from "./types";

const GSTIN_RE = /^[0-9]{2}[A-Z0-9]{10}[0-9A-Z][ZD][0-9A-Z]$/;

/** A supplier's GSTIN, typed in: its shape and check character are checked. */
const optionalGstin = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .refine((v) => v === "" || GSTIN_RE.test(v), "Enter a 15-character GSTIN, like 29AABCU9603R1ZJ.")
  .refine((v) => v === "" || gstinChecksumOk(v), GSTIN_CHECKSUM_MESSAGE)
  .transform((v) => v || null)
  .nullable()
  .optional()
  .transform((v) => v ?? null);

/** One of our own GSTINs, picked from the company's: the server checks it is one of them. */
const ownGstin = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase() || null)
  .nullable()
  .optional()
  .transform((v) => v ?? null);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => v || null);

const isoDate = z.string().refine(isIsoDate, "Pick a date.");

/** A decimal typed by hand: "1,200.50", "₹ 500". */
const decimal = (label: string, { min = 0, places = 2 }: { min?: number; places?: number } = {}) =>
  z
    .union([z.string(), z.number()])
    .transform((v) => (typeof v === "number" ? String(v) : v.replace(/[,\s₹]/g, "")))
    // Digits and a point only: "1e3" or ".5" would be read one way by the
    // tax maths and another by the database.
    .refine((v) => /^\d{1,12}(\.\d+)?$/.test(v), `Enter the ${label} as a number, like 1200.50.`)
    .refine((v) => Number(v) >= min, `The ${label} cannot be below ${min}.`)
    .refine((v) => Number(v) < 1e12, `The ${label} is too large.`)
    .refine((v) => (v.split(".")[1]?.length ?? 0) <= places, `Use at most ${places} decimals in the ${label}.`);

const purchaseLineFields = z.object({
  name: z.string().trim().min(1, "Name each item.").max(300),
  hsn: optionalText(12),
  unit: optionalText(20),
  quantity: decimal("quantity", { places: 3 }).refine((v) => Number(v) > 0, "The quantity must be more than zero."),
  unitPrice: decimal("price"),
  priceIncludesTax: z.boolean().default(false),
  discountPercent: decimal("discount").default("0").refine((v) => Number(v) <= 100, "A discount is at most 100%."),
  taxRate: decimal("GST rate").refine((v) => Number(v) <= 100, "Pick a GST rate."),
  cessRate: decimal("cess rate").default("0").refine((v) => Number(v) <= 400, "The cess rate is too large."),
  /**
   * ISD credit only: the tax distributed, as the ISD's document states it. An
   * ISD document carries tax amounts, no taxable value or rate to work from.
   */
  igst: decimal("IGST").nullable().optional().transform((v) => v ?? null),
  cgst: decimal("CGST").nullable().optional().transform((v) => v ?? null),
  sgst: decimal("SGST").nullable().optional().transform((v) => v ?? null),
  cess: decimal("cess").nullable().optional().transform((v) => v ?? null),
  gstTreatment: z.enum(GST_TREATMENTS).nullable().optional().transform((v) => v ?? null),
});

/** A nil-rated, exempt or non-GST line carries no GST; "taxable" at 0% is left to the rate. */
export const purchaseLineSchema = purchaseLineFields.transform((l) => {
  if (untaxedTreatment(l.gstTreatment)) return { ...l, taxRate: "0", cessRate: "0" };
  if (l.gstTreatment === "taxable" && Number(l.taxRate) === 0) return { ...l, gstTreatment: null };
  return l;
});

export const purchaseInputSchema = z
  .object({
    kind: z.enum(PURCHASE_KINDS).default("bill"),
    status: z.enum(["draft", "active"]).default("active"),
    vendorId: z.string().uuid().nullable().optional().transform((v) => v ?? null),
    vendor: z.object({
      name: z.string().trim().min(1, "Pick or type the supplier.").max(200),
      gstin: optionalGstin,
      stateCode: z
        .string()
        .trim()
        .regex(/^\d{2}$/, "Pick the supplier's State.")
        .nullable()
        .optional()
        .transform((v) => v ?? null),
      address: optionalText(500),
      phone: optionalText(30),
    }),
    billNumber: z.string().trim().min(1, "Enter the supplier's bill number.").max(40, "The bill number is too long."),
    billDate: isoDate,
    dueDate: isoDate.nullable().optional().transform((v) => v ?? null),
    gstin: ownGstin,
    placeOfSupply: z.string().trim().regex(/^\d{2}$/, "Pick the place of supply."),
    reverseCharge: z.boolean().default(false),
    supplyType: z.enum(PURCHASE_SUPPLY_TYPES).default("regular"),
    itc: z.enum(ITC_CHOICES).default("eligible"),
    /** MMYYYY; the bill's month when not given. */
    itcPeriod: z
      .string()
      .regex(/^(0[1-9]|1[0-2])\d{4}$/, "Pick the month the credit is claimed in.")
      .nullable()
      .optional()
      .transform((v) => v ?? null),
    adjustsBillId: z.string().uuid().nullable().optional().transform((v) => v ?? null),
    roundOff: z.boolean().default(true),
    notes: optionalText(2000),
    lines: z.array(purchaseLineSchema).min(1, "Add at least one item.").max(200, "At most 200 items on a bill."),
  })
  .superRefine((v, ctx) => {
    if (v.dueDate && v.dueDate < v.billDate) {
      ctx.addIssue({ code: "custom", path: ["dueDate"], message: "The due date cannot be before the bill date." });
    }
    // A note names its bill when it is typed in; one read from GSTR-2B may not
    // (the portal does not link a note to its invoice), so it is optional.
    if (v.supplyType === "isd") {
      if (v.reverseCharge) {
        ctx.addIssue({ code: "custom", path: ["reverseCharge"], message: "ISD credit is never under reverse charge." });
      }
      v.lines.forEach((l, i) => {
        const tax = [l.igst, l.cgst, l.sgst, l.cess].reduce((s, x) => s + Number(x ?? 0), 0);
        if (!(tax > 0)) {
          ctx.addIssue({ code: "custom", path: ["lines", i, "igst"], message: "Enter the tax the ISD distributed." });
        }
        if (Number(l.igst ?? 0) > 0 && Number(l.cgst ?? 0) + Number(l.sgst ?? 0) > 0) {
          ctx.addIssue({ code: "custom", path: ["lines", i, "igst"], message: "A line is either IGST, or CGST and SGST." });
        }
      });
    }
    if (v.supplyType === "regular" && !v.vendor.stateCode && !v.vendor.gstin) {
      ctx.addIssue({ code: "custom", path: ["vendor", "stateCode"], message: "Pick the supplier's State." });
    }
    if (v.vendor.gstin && v.vendor.stateCode && v.vendor.gstin.slice(0, 2) !== v.vendor.stateCode) {
      ctx.addIssue({
        code: "custom",
        path: ["vendor", "stateCode"],
        message: "The supplier's State does not match the first two digits of its GSTIN.",
      });
    }
    if (v.itcPeriod) {
      // A credit cannot be claimed before the bill exists.
      const claim = Number(v.itcPeriod.slice(2)) * 12 + Number(v.itcPeriod.slice(0, 2));
      const bill = Number(v.billDate.slice(0, 4)) * 12 + Number(v.billDate.slice(5, 7));
      if (claim < bill) {
        ctx.addIssue({ code: "custom", path: ["itcPeriod"], message: "The credit cannot be claimed before the bill's month." });
      }
    }
  });

export type PurchaseInput = z.output<typeof purchaseInputSchema>;
export type PurchaseInputRaw = z.input<typeof purchaseInputSchema>;

export const purchasePaymentSchema = z.object({
  amount: decimal("amount").refine((v) => Number(v) > 0, "Enter the amount paid, more than zero."),
  paidOn: isoDate,
  mode: z.string().trim().min(1).max(30),
  reference: optionalText(100),
  notes: optionalText(500),
});

export type PurchasePaymentInput = z.output<typeof purchasePaymentSchema>;
