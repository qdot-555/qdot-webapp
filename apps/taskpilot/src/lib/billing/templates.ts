/**
 * Invoice templates: the fifteen base layouts, the options every one of them
 * honours, and the templates an organization saves from them.
 *
 * Options never change an amount. They decide what prints and how; the money
 * is `computeDocument`'s alone.
 */

import { z } from "zod";

export const BASE_TEMPLATES = [
  {
    id: "modern",
    name: "Modern",
    description: "Full-width header band, company on the left, invoice number and dates on the right, lines below.",
  },
  { id: "vintage", name: "Vintage", description: "Centered title and a fully ruled table." },
  {
    id: "mrp_discount",
    name: "MRP + Discount",
    description: "The line table always has an MRP column and a discount column.",
  },
  { id: "elegant", name: "Elegant", description: "Company name as the title, thin rules, totals in a column on the right." },
  {
    id: "service",
    name: "Service template",
    description: "Description is the wide column. Quantity is secondary. Built for services.",
  },
  {
    id: "landscape",
    name: "Landscape template",
    description: "The page opens in landscape. The line table uses the wide page.",
  },
  { id: "evergreen", name: "Evergreen", description: "A header bar, then the seller and the buyer in two columns." },
  {
    id: "elegant_images",
    name: "Elegant with images",
    description: "The Elegant arrangement, plus a product-image column.",
  },
  {
    id: "classic",
    name: "Classic",
    description: "Seller block, bill to, line table, tax, totals, bank, and signature.",
  },
  { id: "compact", name: "Compact", description: "The Classic blocks, with less padding and smaller type, for a short bill." },
  { id: "bill_ship", name: "Bill to / Ship to", description: "Bill to and ship to side by side." },
  { id: "legend", name: "Legend", description: "Tax and totals sit in a boxed summary under the lines." },
  { id: "service_2", name: "Service template 2", description: "Service lines with a period column and a wide description." },
  {
    id: "genz",
    name: "genZ",
    description: "A large invoice title, totals stacked under the lines, accent color on the title.",
  },
  {
    id: "professional",
    name: "Professional",
    description: "A letterhead block, then the parties, the lines, and a footer row for bank and signature.",
  },
] as const;

export type BaseTemplateId = (typeof BASE_TEMPLATES)[number]["id"];

export const BASE_TEMPLATE_IDS = BASE_TEMPLATES.map((t) => t.id) as [BaseTemplateId, ...BaseTemplateId[]];

export const DEFAULT_TEMPLATE_ID: BaseTemplateId = "classic";

export function baseTemplate(id: BaseTemplateId) {
  return BASE_TEMPLATES.find((t) => t.id === id) ?? BASE_TEMPLATES.find((t) => t.id === DEFAULT_TEMPLATE_ID)!;
}

export function isBaseTemplateId(id: string): id is BaseTemplateId {
  return (BASE_TEMPLATE_IDS as readonly string[]).includes(id);
}

// --- Options ------------------------------------------------------------------

export const COLUMN_KEYS = ["item", "hsn", "qty", "rate", "discount", "taxable", "tax", "amount"] as const;
export type ColumnKey = (typeof COLUMN_KEYS)[number];

export const DEFAULT_COLUMN_LABELS: Record<ColumnKey, string> = {
  item: "Item",
  hsn: "HSN/SAC",
  qty: "Qty",
  rate: "Rate",
  discount: "Discount",
  taxable: "Taxable value",
  tax: "Tax",
  amount: "Amount",
};

const hexColor = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Pick a color as #RRGGBB.");
const margin = z.number().int().min(0, "Margins cannot be negative.").max(40, "Margins are at most 40 mm.");

export const displayOptionsSchema = z.object({
  showProductImages: z.boolean(),
  showProductDescription: z.boolean(),
  showDueDate: z.boolean(),
  showPayments: z.boolean(),
  showRoundOff: z.boolean(),
  showAmountDue: z.boolean(),
  showDispatchAddress: z.boolean(),
  showReceiverSignature: z.boolean(),
  hideQuantity: z.boolean(),
  quantityThreeDecimals: z.boolean(),
  hideDiscount: z.boolean(),
  discountColumn: z.boolean(),
  priceDecimals: z.number().int().min(2).max(6),
  hideHsn: z.boolean(),
  showHsnSummary: z.boolean(),
  showCompanyDetails: z.boolean(),
  showBrandName: z.boolean(),
  showEwayBillNumber: z.boolean(),
  showEwayBillDate: z.boolean(),
  showVehicleNumber: z.boolean(),
  showTransporter: z.boolean(),
  showDistance: z.boolean(),
});

export const layoutOptionsSchema = z.object({
  fontSize: z.enum(["small", "normal", "large"]),
  paperSize: z.enum(["A4", "A5"]),
  orientation: z.enum(["portrait", "landscape"]),
  repeatHeader: z.boolean(),
  stripedRows: z.boolean(),
  marginTop: margin,
  marginBottom: margin,
  marginLeft: margin,
  marginRight: margin,
  sectionTitles: z.boolean(),
});

export const brandingOptionsSchema = z.object({
  accentColor: hexColor,
  footerText: z.string().trim().max(200, "Footer text is at most 200 characters."),
  watermark: z.string().trim().max(40, "The watermark is at most 40 characters."),
  columnLabels: z.object(
    Object.fromEntries(
      COLUMN_KEYS.map((k) => [k, z.string().trim().min(1, "A column heading cannot be empty.").max(24, "A column heading is at most 24 characters.")])
    ) as Record<ColumnKey, z.ZodString>
  ),
});

export const templateOptionsSchema = z.object({
  display: displayOptionsSchema,
  layout: layoutOptionsSchema,
  branding: brandingOptionsSchema,
});

export type DisplayOptions = z.infer<typeof displayOptionsSchema>;
export type LayoutOptions = z.infer<typeof layoutOptionsSchema>;
export type BrandingOptions = z.infer<typeof brandingOptionsSchema>;
export type TemplateOptions = z.infer<typeof templateOptionsSchema>;

const DEFAULT_OPTIONS: TemplateOptions = {
  display: {
    showProductImages: false,
    showProductDescription: true,
    showDueDate: true,
    showPayments: true,
    showRoundOff: true,
    showAmountDue: true,
    showDispatchAddress: false,
    showReceiverSignature: false,
    hideQuantity: false,
    quantityThreeDecimals: false,
    hideDiscount: false,
    discountColumn: true,
    priceDecimals: 2,
    hideHsn: false,
    showHsnSummary: true,
    showCompanyDetails: true,
    showBrandName: false,
    showEwayBillNumber: true,
    showEwayBillDate: true,
    showVehicleNumber: true,
    showTransporter: true,
    showDistance: true,
  },
  layout: {
    fontSize: "normal",
    paperSize: "A4",
    orientation: "portrait",
    repeatHeader: false,
    stripedRows: false,
    marginTop: 12,
    marginBottom: 12,
    marginLeft: 12,
    marginRight: 12,
    sectionTitles: true,
  },
  branding: {
    accentColor: "#1f2937",
    footerText: "",
    watermark: "",
    columnLabels: { ...DEFAULT_COLUMN_LABELS },
  },
};

/** What each base starts with, where it differs from the shared defaults. */
const BASE_OVERRIDES: Partial<
  Record<BaseTemplateId, { display?: Partial<DisplayOptions>; layout?: Partial<LayoutOptions>; branding?: Partial<BrandingOptions> }>
> = {
  modern: { branding: { accentColor: "#2563eb" } },
  vintage: { branding: { accentColor: "#78350f" } },
  mrp_discount: { branding: { accentColor: "#0f766e", columnLabels: { ...DEFAULT_COLUMN_LABELS, rate: "MRP" } } },
  elegant: { branding: { accentColor: "#374151" } },
  service: { display: { showHsnSummary: false }, branding: { accentColor: "#4338ca", columnLabels: { ...DEFAULT_COLUMN_LABELS, item: "Description", qty: "Hours" } } },
  landscape: { layout: { orientation: "landscape" }, branding: { accentColor: "#0e7490" } },
  evergreen: { branding: { accentColor: "#15803d" } },
  elegant_images: { display: { showProductImages: true }, branding: { accentColor: "#374151" } },
  compact: { layout: { fontSize: "small", marginTop: 8, marginBottom: 8, marginLeft: 8, marginRight: 8 } },
  bill_ship: { branding: { accentColor: "#9333ea" } },
  legend: { branding: { accentColor: "#b45309" } },
  service_2: { display: { showHsnSummary: false }, branding: { accentColor: "#be185d", columnLabels: { ...DEFAULT_COLUMN_LABELS, item: "Description" } } },
  genz: { branding: { accentColor: "#e11d48" } },
  professional: { branding: { accentColor: "#0f172a" } },
};

export function defaultTemplateOptions(base: BaseTemplateId): TemplateOptions {
  const o = BASE_OVERRIDES[base] ?? {};
  return {
    display: { ...DEFAULT_OPTIONS.display, ...o.display },
    layout: { ...DEFAULT_OPTIONS.layout, ...o.layout },
    branding: {
      ...DEFAULT_OPTIONS.branding,
      ...o.branding,
      columnLabels: { ...DEFAULT_OPTIONS.branding.columnLabels, ...o.branding?.columnLabels },
    },
  };
}

/**
 * Stored options read back over the base's defaults, so a key added later, or
 * one written wrong, reads as its default instead of breaking a page.
 */
export function readTemplateOptions(raw: unknown, base: BaseTemplateId): TemplateOptions {
  const defaults = defaultTemplateOptions(base);
  if (!raw || typeof raw !== "object") return defaults;
  const bag = raw as Record<string, unknown>;
  const pick = <T extends z.ZodRawShape>(schema: z.ZodObject<T>, value: unknown, fallback: z.infer<z.ZodObject<T>>) => {
    const src = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
    const out: Record<string, unknown> = { ...fallback };
    for (const key of Object.keys(schema.shape)) {
      const parsed = (schema.shape[key] as z.ZodTypeAny).safeParse(src[key]);
      if (parsed.success) out[key] = parsed.data;
    }
    return out as z.infer<z.ZodObject<T>>;
  };
  const branding = bag.branding && typeof bag.branding === "object" ? (bag.branding as Record<string, unknown>) : {};
  const labels = pick(brandingOptionsSchema.shape.columnLabels, branding.columnLabels, defaults.branding.columnLabels);
  return {
    display: pick(displayOptionsSchema, bag.display, defaults.display),
    layout: pick(layoutOptionsSchema, bag.layout, defaults.layout),
    branding: { ...pick(brandingOptionsSchema.omit({ columnLabels: true }), branding, defaults.branding), columnLabels: labels },
  };
}

// --- Saved templates -------------------------------------------------------------

export const MAX_SAVED_TEMPLATES = 20;

export const savedTemplateSchema = z.object({
  id: z.string().regex(/^tpl_[a-z0-9]{6,24}$/),
  name: z
    .string()
    .trim()
    .min(1, "Give the template a name.")
    .max(40, "A template name is at most 40 characters."),
  baseId: z.enum(BASE_TEMPLATE_IDS),
  options: templateOptionsSchema,
});

export type SavedTemplate = z.infer<typeof savedTemplateSchema>;

/** The template a document prints with: which layout, under what name, with which options. */
export interface ResolvedTemplate {
  /** A base id, or a saved template's id. */
  id: string;
  baseId: BaseTemplateId;
  name: string;
  options: TemplateOptions;
}

export function newSavedTemplateId(): string {
  return `tpl_${Math.random().toString(36).slice(2, 12).padEnd(6, "0")}`;
}

/** A stored snapshot read back, or null when it is missing or unreadable. */
export function readResolvedTemplate(raw: unknown): ResolvedTemplate | null {
  if (!raw || typeof raw !== "object") return null;
  const bag = raw as Record<string, unknown>;
  const baseId = typeof bag.baseId === "string" && isBaseTemplateId(bag.baseId) ? bag.baseId : null;
  if (!baseId) return null;
  return {
    id: typeof bag.id === "string" ? bag.id : baseId,
    baseId,
    name: typeof bag.name === "string" && bag.name ? bag.name : baseTemplate(baseId).name,
    options: readTemplateOptions(bag.options, baseId),
  };
}

export function classicTemplate(): ResolvedTemplate {
  return { id: DEFAULT_TEMPLATE_ID, baseId: DEFAULT_TEMPLATE_ID, name: baseTemplate(DEFAULT_TEMPLATE_ID).name, options: defaultTemplateOptions(DEFAULT_TEMPLATE_ID) };
}
