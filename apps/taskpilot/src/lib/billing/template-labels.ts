/**
 * The words the template settings show, with this spelling. Kept apart from
 * the form so a test can hold them to the agreed list.
 */

import type { BrandingOptions, ColumnKey, DisplayOptions, LayoutOptions } from "./templates";

type BooleanKeys<T> = { [K in keyof T]: T[K] extends boolean ? K : never }[keyof T];

export const DISPLAY_SWITCH_LABELS: Record<BooleanKeys<DisplayOptions>, string> = {
  showProductImages: "Show product images",
  showProductDescription: "Show product description",
  showDueDate: "Show due date",
  showPayments: "Show payments",
  showRoundOff: "Show round off",
  showAmountDue: "Show amount due",
  showDispatchAddress: "Show dispatch address",
  showReceiverSignature: "Show receiver's signature",
  hideQuantity: "Hide quantity",
  quantityThreeDecimals: "Show quantity with 3 decimals",
  hideDiscount: "Hide discount",
  discountColumn: "Show discount in its own column",
  hideHsn: "Hide HSN/SAC",
  showHsnSummary: "Show HSN/SAC summary",
  showCompanyDetails: "Show company details",
  showBrandName: "Show brand name",
  showEwayBillNumber: "Show e-way bill number",
  showEwayBillDate: "Show e-way bill date",
  showVehicleNumber: "Show vehicle number",
  showTransporter: "Show transporter",
  showDistance: "Show distance",
};

export const PRICE_DECIMALS_LABEL = "Decimal places for prices";

export const LAYOUT_LABELS = {
  fontSize: "Font size",
  paperSize: "Paper size",
  orientation: "Orientation",
  repeatHeader: "Repeat header on each page",
  stripedRows: "Striped rows",
  marginTop: "Top margin",
  marginBottom: "Bottom margin",
  marginLeft: "Left margin",
  marginRight: "Right margin",
  sectionTitles: "Section title",
} as const satisfies Record<keyof LayoutOptions, string>;

export const FONT_SIZE_OPTIONS: ReadonlyArray<{ value: LayoutOptions["fontSize"]; label: string }> = [
  { value: "small", label: "Small" },
  { value: "normal", label: "Normal" },
  { value: "large", label: "Large" },
];

export const PAPER_SIZE_OPTIONS: ReadonlyArray<{ value: LayoutOptions["paperSize"]; label: string }> = [
  { value: "A4", label: "A4" },
  { value: "A5", label: "A5" },
];

export const ORIENTATION_OPTIONS: ReadonlyArray<{ value: LayoutOptions["orientation"]; label: string }> = [
  { value: "portrait", label: "Portrait" },
  { value: "landscape", label: "Landscape" },
];

export const BRANDING_LABELS = {
  accentColor: "Accent color",
  footerText: "Footer text",
  watermark: "Watermark",
  columnLabels: "Column headings",
} as const satisfies Record<keyof BrandingOptions, string>;

/** What each renameable column is, beside the box its heading is typed in. */
export const COLUMN_DESCRIPTIONS: Record<ColumnKey, string> = {
  item: "Item column",
  hsn: "HSN/SAC column",
  qty: "Quantity column",
  rate: "Rate column",
  discount: "Discount column",
  taxable: "Taxable value column",
  tax: "Tax column",
  amount: "Amount column",
};

export const TEMPLATE_ACTION_LABELS = {
  use: "Use this template",
  saveAs: "Save as my template",
  name: "Template name",
  galleryIntro: "Start from a base template and save your own.",
} as const;
