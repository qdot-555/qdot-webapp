/**
 * A shop order turned into a draft invoice.
 *
 * The buyer saw totals the cart worked out; the invoice does not copy them.
 * It takes each item's price, tax rate and tax-inclusive flag from the
 * catalogue, the quantity from the order and the place of supply from the
 * delivery state, and the server's calculator works the totals out again.
 * Pure: the route reads the rows and hands them here.
 */

import { z } from "zod";
import { TAX_RATE_VALUES } from "@/lib/tax-rates";
import { formatPaise, toPaise } from "./calc";
import { stateCodeFromName } from "./gst-states";
import type { GstStatus } from "./registrations";
import type { BillingSettings } from "./settings";
import { addDays, type PartySnapshot } from "./types";
import type { BillingDocumentInput } from "./validation";

const orderLineSchema = z.object({
  itemId: z.string().min(1).max(100),
  item: z.string().min(1).max(200),
  quantity: z.number().positive().max(9_999_999),
  unitCode: z.string().max(40).optional().default(""),
  unitTotal: z.number().nonnegative(),
  taxable: z.number().nonnegative().optional().default(0),
  tax: z.number().nonnegative().optional().default(0),
});

const deliveryAddressSchema = z.object({
  name: z.string().trim().min(1).max(120),
  phone: z.string().max(20).optional().default(""),
  pincode: z.string().max(10).optional().default(""),
  line1: z.string().max(200).optional().default(""),
  line2: z.string().max(200).optional().default(""),
  landmark: z.string().max(200).optional().default(""),
  city: z.string().max(100).optional().default(""),
  state: z.string().max(100),
});

export type OrderLineData = z.infer<typeof orderLineSchema>;
export type DeliveryAddressData = z.infer<typeof deliveryAddressSchema>;

/** What the draft needs of a catalogue row. */
export interface CatalogueRate {
  id: string;
  name: string;
  hsn: string | null;
  unit: string | null;
  taxRate: string;
  sellingPrice: string | null;
  priceIncludesTax: boolean;
}

export class OrderInvoiceError extends Error {}

export function parseOrderLines(raw: unknown): OrderLineData[] {
  const parsed = z.array(orderLineSchema).min(1).safeParse(raw);
  if (!parsed.success) throw new OrderInvoiceError("This order has no lines an invoice can be made from.");
  return parsed.data;
}

export function parseDeliveryAddress(raw: unknown): DeliveryAddressData {
  const parsed = deliveryAddressSchema.safeParse(raw);
  if (!parsed.success) throw new OrderInvoiceError("This order has no delivery address to bill to.");
  return parsed.data;
}

/** The address as one block, the way it prints under Bill to. */
export function addressBlock(a: DeliveryAddressData): string {
  return [
    a.line1.trim(),
    a.line2.trim(),
    a.landmark.trim() ? `Near ${a.landmark.trim()}` : "",
    [a.city.trim(), `${a.state.trim()} ${a.pincode.trim()}`.trim()].filter(Boolean).join(", "),
  ]
    .filter(Boolean)
    .join("\n");
}

/** A rate the picker knows: "18.00" → "18". Anything else counts as 0. */
function knownRate(value: string | number): string {
  const r = String(Number(value));
  return TAX_RATE_VALUES.includes(r) ? r : "0";
}

/** The rate an order line was taxed at, for an item no longer in the catalogue. */
function rateOf(line: OrderLineData): string {
  if (line.taxable <= 0) return "0";
  const actual = (line.tax / line.taxable) * 100;
  return TAX_RATE_VALUES.reduce((best, r) => (Math.abs(Number(r) - actual) < Math.abs(Number(best) - actual) ? r : best), "0");
}

/** A quantity the invoice accepts: up to three decimals. */
function quantityOf(q: number): string {
  const fixed = q.toFixed(3).replace(/\.?0+$/, "");
  return fixed === "" ? "0" : fixed;
}

function hsnOf(value: string | null): string | null {
  const v = value?.trim() ?? "";
  return /^[0-9]{4,8}$/.test(v) ? v : null;
}

export function orderLineInput(line: OrderLineData, entry: CatalogueRate | undefined): BillingDocumentInput["lines"][number] {
  const base = {
    itemId: line.itemId,
    description: null,
    quantity: quantityOf(line.quantity),
    discountPercent: "0",
    cessRate: "0",
    gstTreatment: null,
    section: null,
    period: null,
    customFields: {},
  };
  if (entry && entry.sellingPrice !== null && entry.sellingPrice !== "") {
    return {
      ...base,
      name: entry.name || line.item,
      hsn: hsnOf(entry.hsn),
      unit: entry.unit?.trim().slice(0, 20) || line.unitCode.slice(0, 20) || null,
      unitPrice: formatPaise(toPaise(entry.sellingPrice)),
      priceIncludesTax: entry.priceIncludesTax,
      taxRate: knownRate(entry.taxRate),
    };
  }
  // Gone from the catalogue since: the price the buyer agreed, tax included.
  return {
    ...base,
    name: line.item,
    hsn: null,
    unit: line.unitCode.slice(0, 20) || null,
    unitPrice: formatPaise(Math.round(line.unitTotal * 100)),
    priceIncludesTax: true,
    taxRate: rateOf(line),
  };
}

/**
 * The draft invoice for an order: lines priced from the catalogue, billed and
 * shipped to the delivery address, dated today.
 */
export function orderDraftInput(args: {
  orderId: string;
  lines: OrderLineData[];
  address: DeliveryAddressData;
  catalogue: Map<string, CatalogueRate>;
  settings: BillingSettings;
  gstStatus: GstStatus;
  today: string;
  /** An existing customer with this buyer's phone and a GSTIN, to bill to instead. */
  customerId?: string | null;
}): { input: BillingDocumentInput; buyer: PartySnapshot } {
  const { address, settings } = args;
  const placeOfSupply = stateCodeFromName(address.state);
  if (!placeOfSupply) {
    throw new OrderInvoiceError(`The delivery state, ${address.state}, is not a GST state. Edit the order address.`);
  }
  const block = addressBlock(address);
  const phone = address.phone.trim() || null;
  const buyer: PartySnapshot = { name: address.name.trim(), address: block, phone, stateCode: placeOfSupply };
  return {
    buyer,
    input: {
      customerId: args.customerId ?? null,
      supplyType: args.gstStatus === "unregistered" ? "bill_of_supply" : "tax_invoice",
      gstRegistrationId: null,
      prefixId: null,
      suffixId: null,
      lutReference: null,
      shipTo: { name: buyer.name, address: block, phone, stateCode: placeOfSupply },
      customFields: {},
      adjustsDocumentId: null,
      noteReason: null,
      issueDate: args.today,
      dueDate: addDays(args.today, settings.defaultDueDays),
      placeOfSupply,
      currency: "INR",
      exchangeRate: "1",
      reference: args.orderId.slice(0, 100),
      notes: settings.notes || null,
      terms: settings.terms || null,
      lines: args.lines.map((l) => orderLineInput(l, args.catalogue.get(l.itemId))),
      charges: [],
      expenses: [],
      extraDiscount: "0",
      transport: null,
      customNumber: null,
      draft: true,
      payment: null,
    },
  };
}
