import { z } from "zod";

import { DEFAULT_TAX_RATE, TAX_RATE_VALUES } from "@/lib/tax-rates";

const hsnRegex = /^[0-9]{4,8}$/;
const decimalRegex = /^[0-9]+(\.[0-9]{1,2})?$/;

/** An optional rupee amount — blank is allowed, junk is not. */
const optionalAmount = z.union([
  z.literal(""),
  z.string().regex(decimalRegex, "Enter a valid amount (up to 2 decimals)"),
]);

/** One uploaded image or video, held as a data URL. */
export const mediaItemSchema = z.object({
  id: z.string(),
  kind: z.enum(["image", "video"]),
  name: z.string(),
  dataUrl: z.string(),
});

export type MediaItem = z.infer<typeof mediaItemSchema>;

export const goodsServiceSchema = z.object({
  // --- Details -------------------------------------------------------------
  type: z.enum(["product", "service"]),
  item: z
    .string()
    .min(1, "Item name is required")
    .max(200, "Item name must be 200 characters or less"),
  sellingPrice: optionalAmount,
  /** Whether `sellingPrice` already includes tax. */
  sellingPriceTaxMode: z.enum(["without", "with"]),
  taxRate: z.string().refine((v) => TAX_RATE_VALUES.includes(v), "Pick a tax rate"),
  /**
   * What a 0% item is for GST returns: nil-rated, exempt or non-GST. Copied
   * onto invoice lines; "" when the rate is above 0% or never chosen.
   */
  gstTreatment: z.enum(["", "nil", "exempt", "non_gst"]),
  primaryUnit: z.string().max(20, "Use 20 characters or less"),

  // --- Additional information ---------------------------------------------
  hsn: z
    .string()
    .min(1, "HSN code is required")
    .regex(hsnRegex, "HSN must be 4–8 digits"),
  purchasePrice: optionalAmount,
  purchasePriceTaxMode: z.enum(["without", "with"]),
  barcode: z.string().max(40, "Use 40 characters or less"),
  category: z.string().max(60, "Use 60 characters or less"),
  /** Rich text, stored as HTML by the shared editor. */
  description: z.string().max(5000, "Description is too long"),
  media: z.array(mediaItemSchema),

  // --- Service details -----------------------------------------------------
  // Only asked of a service, because a product answers all of it by sitting on a
  // shelf: a service has to say how long it takes, where it happens and what the
  // price covers. Every one of them is optional — a seller who fills in none
  // still has a listing, just a barer one.
  /** How long one appointment takes, in minutes. */
  serviceDuration: z.union([
    z.literal(""),
    z.string().regex(/^[0-9]{1,4}$/, "Enter the minutes as a whole number"),
  ]),
  /** Where the work happens, or "" when the seller has not said. */
  serviceLocation: z.union([
    z.literal(""),
    z.enum(["at-customer", "at-provider", "remote"]),
  ]),
  /** What the price covers, one line per item. */
  serviceIncludes: z.string().max(1000, "Use 1000 characters or less"),
  /** Where the seller will travel to — areas, cities or pin codes. */
  serviceArea: z.string().max(200, "Use 200 characters or less"),
  /** The days and hours bookings are taken for. */
  serviceAvailability: z.string().max(120, "Use 120 characters or less"),
  /** What happens if the customer calls it off. */
  serviceCancellation: z.string().max(500, "Use 500 characters or less"),

  // --- Invoice values ------------------------------------------------------
  // Derived from the selling price, tax mode and rate when the form is saved,
  // not typed in, so nothing here is required of the user.
  taxableValue: optionalAmount,
  tax: optionalAmount,
  invoiceValue: optionalAmount,
  total: optionalAmount,

  // --- More details --------------------------------------------------------
  discount: optionalAmount,
  /** Whether `discount` is a percentage or a flat rupee amount. */
  discountMode: z.enum(["percentage", "amount"]),
  lowStockAlert: z.union([
    z.literal(""),
    z.string().regex(/^[0-9]+$/, "Enter a whole number"),
  ]),
  showInOnlineStore: z.boolean(),
  notForSale: z.boolean(),
});

export type GoodsServiceFormValues = z.infer<typeof goodsServiceSchema>;

/**
 * Fields added after the first release. Records already in localStorage do not
 * carry them, so reads must fall back to `goodsServiceFormDefaults`.
 */
type AddedLater =
  | "type"
  | "sellingPrice"
  | "sellingPriceTaxMode"
  | "taxRate"
  | "gstTreatment"
  | "primaryUnit"
  | "purchasePrice"
  | "purchasePriceTaxMode"
  | "barcode"
  | "category"
  | "description"
  | "discount"
  | "discountMode"
  | "lowStockAlert"
  | "showInOnlineStore"
  | "notForSale"
  | "serviceDuration"
  | "serviceLocation"
  | "serviceIncludes"
  | "serviceArea"
  | "serviceAvailability"
  | "serviceCancellation";

export type GoodsServiceRecord = Omit<GoodsServiceFormValues, AddedLater> &
  Partial<Pick<GoodsServiceFormValues, AddedLater>> & {
    id: string;
    createdAt: string;
    /**
     * Single image held by records saved before multi-media support. Read via
     * `mediaOf()`, which folds it into the `media` list.
     */
    imageDataUrl?: string | null;
    /**
     * When the item was moved to the Deleted tab. Absent on everything still in
     * the catalogue, which is what `useItems()` filters on.
     */
    deletedAt?: string;
  };

export const goodsServiceFormDefaults: GoodsServiceFormValues = {
  type: "product",
  item: "",
  sellingPrice: "",
  sellingPriceTaxMode: "without",
  taxRate: DEFAULT_TAX_RATE,
  gstTreatment: "",
  primaryUnit: "",
  hsn: "",
  purchasePrice: "",
  purchasePriceTaxMode: "with",
  barcode: "",
  category: "",
  description: "",
  media: [],
  serviceDuration: "",
  // Unanswered rather than guessed at. Plenty of services happen nowhere in
  // particular — a warranty, a delivery — and the shop should not tell a buyer
  // someone is coming to their house because a default said so.
  serviceLocation: "",
  serviceIncludes: "",
  serviceArea: "",
  serviceAvailability: "",
  serviceCancellation: "",
  taxableValue: "",
  tax: "",
  invoiceValue: "",
  total: "",
  discount: "0",
  discountMode: "percentage",
  lowStockAlert: "0",
  // Off, so a new item lands in the catalogue and nowhere else. Promote puts it
  // in the shop once the seller is happy with it.
  showInOnlineStore: false,
  notForSale: false,
};
