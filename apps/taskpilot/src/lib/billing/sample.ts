/**
 * The invoice the template gallery draws each layout with: real arithmetic
 * from `computeForSupply`, the organization's own seller details where it has
 * them, and something in every block so a hidden one visibly disappears.
 */

import type { LineInput } from "./calc";
import { computeForSupply } from "./supply";
import { classicTemplate, type ResolvedTemplate } from "./templates";
import type { BillingDocument, BillingLine, SellerSnapshot } from "./types";

const SAMPLE_LINES: Array<
  LineInput & Pick<BillingLine, "name" | "description" | "hsn" | "unit" | "section" | "period"> & { batch?: string }
> = [
  {
    name: "Cotton shirt",
    description: "Slim fit, full sleeves",
    hsn: "6205",
    unit: "pcs",
    section: "Apparel",
    period: null,
    quantity: "2",
    unitPrice: "750.00",
    priceIncludesTax: false,
    discountPercent: "10",
    taxRate: "5",
    batch: "B-1024",
  },
  {
    name: "Leather wallet",
    description: "Bi-fold, brown",
    hsn: "4202",
    unit: "pcs",
    section: "Accessories",
    period: null,
    quantity: "1",
    unitPrice: "1200.00",
    priceIncludesTax: false,
    discountPercent: "0",
    taxRate: "18",
  },
  {
    name: "Alteration service",
    description: "Sleeve and length",
    hsn: "9988",
    unit: "hrs",
    section: "Services",
    period: "Oct 2026",
    quantity: "1.5",
    unitPrice: "200.00",
    priceIncludesTax: false,
    discountPercent: "0",
    taxRate: "18",
  },
];

export function sampleDocument(
  seller: Partial<SellerSnapshot> = {},
  template: ResolvedTemplate = classicTemplate()
): BillingDocument {
  const computed = computeForSupply(SAMPLE_LINES, { supplyType: "tax_invoice", interstate: false, roundOff: true });
  const lines: BillingLine[] = SAMPLE_LINES.map((l, i) => {
    const a = computed.lines[i];
    return {
      id: `sample-${i + 1}`,
      position: i,
      itemId: null,
      name: l.name,
      description: l.description,
      hsn: l.hsn,
      unit: l.unit,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      priceIncludesTax: l.priceIncludesTax,
      discountPercent: l.discountPercent,
      taxRate: l.taxRate,
      cessRate: "0",
      discountAmount: a.discountAmount,
      taxableValue: a.taxableValue,
      cgst: a.cgst,
      sgst: a.sgst,
      igst: a.igst,
      cess: a.cess,
      total: a.total,
      section: l.section,
      period: l.period,
      customFields: l.batch
        ? [{ id: "cf_sample_batch", label: "Batch number", type: "text", value: l.batch, print: true }]
        : [],
      imageUrl: null,
    };
  });
  const t = computed.totals;
  return {
    id: "sample",
    docType: "invoice",
    status: "active",
    number: "INV/26-27/0001",
    fy: "26-27",
    issueDate: "2026-10-01",
    dueDate: "2026-10-16",
    customerId: null,
    customer: {
      name: "Sharma Traders",
      contactName: "Anil Sharma",
      address: "14 MG Road\nBengaluru, Karnataka 560001",
      phone: "9876543210",
      email: "accounts@sharmatraders.in",
      gstin: "29ABCDE1234F1Z5",
      stateCode: "29",
    },
    total: t.total,
    currency: "INR",
    exchangeRate: "1",
    amountPaid: "0.00",
    netAdjustment: "0.00",
    taxTotal: t.taxTotal,
    sourceDocumentId: null,
    createdAt: "2026-10-01T00:00:00.000Z",
    seller: {
      name: "Your company",
      address: "2nd Floor, Residency Road\nBengaluru, Karnataka 560025",
      phone: "9988776655",
      email: "billing@yourcompany.in",
      gstin: "29AAACY1234K1Z2",
      stateCode: "29",
      tradeName: "Your Brand",
      dispatchAddress: "Warehouse 4, Peenya Industrial Area\nBengaluru, Karnataka 560058",
      bank: {
        accountName: "Your company",
        accountNumber: "123456789012",
        ifsc: "HDFC0001234",
        bankName: "HDFC Bank",
        branch: "Residency Road",
        upiId: "",
      },
      ...Object.fromEntries(Object.entries(seller).filter(([, v]) => v)),
    },
    placeOfSupply: "29",
    isInterstate: false,
    reference: null,
    notes: "Thank you for your business.",
    terms: "Goods once sold will not be taken back.",
    subtotal: t.subtotal,
    discountTotal: t.discountTotal,
    taxableTotal: t.taxableTotal,
    cgstTotal: t.cgstTotal,
    sgstTotal: t.sgstTotal,
    igstTotal: t.igstTotal,
    cessTotal: t.cessTotal,
    roundOff: t.roundOff,
    extraDiscount: t.extraDiscount,
    supplyType: "tax_invoice",
    gstRegistrationId: null,
    lutReference: null,
    shipTo: {
      name: "Sharma Traders — Store 2",
      address: "88 Brigade Road\nBengaluru, Karnataka 560025",
      phone: "9876500000",
      stateCode: "29",
    },
    customFields: [{ id: "cf_sample_po", label: "Buyer's order number", type: "text", value: "PO-7781", print: true }],
    template,
    prefixId: null,
    suffixId: null,
    adjusts: null,
    noteReason: null,
    adjustments: [],
    sourceOrder: null,
    charges: [],
    expenses: [],
    transport: {
      ewayBillNumber: "381001234567",
      ewayBillDate: "2026-10-01",
      vehicleNumber: "KA01AB1234",
      transporterName: "Swift Logistics",
      transporterId: null,
      distanceKm: "12",
    },
    signatureUrl: null,
    lines,
    payments: [],
    convertedTo: null,
    convertedFrom: null,
    delivery: null,
  };
}
