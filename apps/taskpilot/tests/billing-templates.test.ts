// @vitest-environment jsdom
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PrintableDocument } from "@/components/billing/PrintableDocument";
import { LAYOUTS } from "@/components/billing/templates/layouts";
import { buildSheetModel } from "@/components/billing/templates/model";
import { pageCss } from "@/components/billing/templates/InvoiceSheet";
import { computeForSupply } from "@/lib/billing/supply";
import { sampleDocument } from "@/lib/billing/sample";
import {
  BASE_TEMPLATES,
  BASE_TEMPLATE_IDS,
  DEFAULT_COLUMN_LABELS,
  defaultTemplateOptions,
  readTemplateOptions,
  type BaseTemplateId,
  type ResolvedTemplate,
  type TemplateOptions,
} from "@/lib/billing/templates";
import type { BillingDocument } from "@/lib/billing/types";

function template(baseId: BaseTemplateId, edit?: (o: TemplateOptions) => void): ResolvedTemplate {
  const options = defaultTemplateOptions(baseId);
  edit?.(options);
  return { id: baseId, baseId, name: baseId, options };
}

function html(doc: BillingDocument, t: ResolvedTemplate) {
  return renderToStaticMarkup(createElement(PrintableDocument, { doc, template: t }));
}

function text(doc: BillingDocument, t: ResolvedTemplate) {
  const el = document.createElement("div");
  el.innerHTML = html(doc, t);
  return el.textContent ?? "";
}

describe("base templates", () => {
  it("has the fifteen layouts, each with its own component", () => {
    expect(BASE_TEMPLATES.map((t) => t.name)).toEqual([
      "Modern",
      "Vintage",
      "MRP + Discount",
      "Elegant",
      "Service template",
      "Landscape template",
      "Evergreen",
      "Elegant with images",
      "Classic",
      "Compact",
      "Bill to / Ship to",
      "Legend",
      "Service template 2",
      "genZ",
      "Professional",
    ]);
    const components = BASE_TEMPLATE_IDS.map((id) => LAYOUTS[id]);
    expect(new Set(components).size).toBe(15);
  });

  it.each(BASE_TEMPLATE_IDS)("%s renders the whole sample bill", (id) => {
    const doc = sampleDocument();
    const out = html(doc, template(id));
    expect(out).toContain(`data-template="${id}"`);
    const t = text(doc, template(id));
    expect(t).toContain("Tax invoice");
    expect(t).toContain("INV/26-27/0001");
    expect(t).toContain("Sharma Traders");
    expect(t).toContain("Cotton shirt");
    expect(t).toContain("Batch number: B-1024");
    expect(t).toContain("Buyer's order number");
    expect(t).toContain(`₹${Number(doc.total).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`);
    expect(t).toContain("Authorised signatory");
  });

  it.each(BASE_TEMPLATE_IDS)("%s hides what the options hide", (id) => {
    // A quotation: a tax invoice keeps the supplier's GSTIN and its HSN codes whatever is hidden.
    const doc: BillingDocument = { ...sampleDocument(), docType: "quotation", status: "open" };
    const hidden = template(id, (o) => {
      o.display.hideHsn = true;
      o.display.showHsnSummary = false;
      o.display.hideQuantity = true;
      o.display.showProductDescription = false;
      o.display.showCompanyDetails = false;
      o.display.showEwayBillNumber = false;
      o.display.showVehicleNumber = false;
      o.display.showDueDate = false;
    });
    const t = text(doc, hidden);
    expect(t).not.toContain("6205");
    expect(t).not.toContain("Slim fit, full sleeves");
    expect(t).not.toContain("29AAACY1234K1Z2");
    expect(t).not.toContain("381001234567");
    expect(t).not.toContain("KA01AB1234");
    expect(t).not.toContain("Due date");
    expect(t).not.toContain(hidden.options.branding.columnLabels.qty);
  });

  it.each(BASE_TEMPLATE_IDS)("%s keeps what a tax invoice must show, whatever is hidden", (id) => {
    const hidden = template(id, (o) => {
      o.display.hideHsn = true;
      o.display.showHsnSummary = false;
      o.display.showCompanyDetails = false;
    });
    const m = buildSheetModel(sampleDocument(), hidden);
    expect(m.seller.show).toBe(true);
    expect(m.columns.some((c) => c.id === "hsn")).toBe(false);
    expect(m.hsnRows.map((r) => r.key.split("|")[0])).toContain("6205");
    const t = text(sampleDocument(), hidden);
    expect(t).toContain("29AAACY1234K1Z2");
    expect(t).toContain("6205");
  });

  it("prints the state of the buyer and of the ship-to address", () => {
    const m = buildSheetModel(sampleDocument(), template("classic"));
    expect(m.billTo.lines).toContain("State: 29-Karnataka");
    expect(m.shipTo?.lines).toContain("State: 29-Karnataka");
  });

  it("prints renamed column headings, the footer and the watermark", () => {
    const doc = sampleDocument();
    const t = text(
      doc,
      template("classic", (o) => {
        o.branding.columnLabels.item = "Product";
        o.branding.footerText = "Visit again";
        o.branding.watermark = "Paid";
      })
    );
    expect(t).toContain("Product");
    expect(t).toContain("Visit again");
    expect(t).toContain("Paid");
  });

  it("gives MRP + Discount its MRP and discount columns even with the discount hidden", () => {
    const m = buildSheetModel(sampleDocument(), template("mrp_discount", (o) => (o.display.hideDiscount = true)));
    expect(m.columns.map((c) => c.label)).toEqual(expect.arrayContaining(["MRP", "Discount"]));
  });

  it("gives Service template 2 a period column", () => {
    const m = buildSheetModel(sampleDocument(), template("service_2"));
    expect(m.columns.some((c) => c.id === "period")).toBe(true);
    expect(m.lines[2].period).toBe("Oct 2026");
  });

  it("opens the Landscape template in landscape", () => {
    expect(pageCss(defaultTemplateOptions("landscape").layout)).toContain("A4 landscape");
    expect(pageCss(defaultTemplateOptions("classic").layout)).toContain("A4 portrait");
  });

  it("uses the default column headings", () => {
    expect(DEFAULT_COLUMN_LABELS).toEqual({
      item: "Item",
      hsn: "HSN/SAC",
      qty: "Qty",
      rate: "Rate",
      discount: "Discount",
      taxable: "Taxable value",
      tax: "Tax",
      amount: "Amount",
    });
  });

  it("reads stored options over the base defaults and ignores bad values", () => {
    const read = readTemplateOptions({ display: { hideHsn: true, priceDecimals: 9 }, layout: { paperSize: "A3" } }, "compact");
    expect(read.display.hideHsn).toBe(true);
    expect(read.display.priceDecimals).toBe(2);
    expect(read.layout.paperSize).toBe("A4");
    expect(read.layout.fontSize).toBe("small");
  });
});

describe("supply types on the print", () => {
  function withSupply(doc: BillingDocument, supplyType: BillingDocument["supplyType"], placeOfSupply = "29") {
    const computed = computeForSupply(doc.lines, { supplyType, interstate: false, roundOff: true });
    return {
      ...doc,
      supplyType,
      placeOfSupply,
      ...computed.totals,
      lines: doc.lines.map((l, i) => ({ ...l, ...computed.lines[i] })),
    } as BillingDocument;
  }

  it("prints a bill of supply without tax columns", () => {
    const sample = sampleDocument();
    const doc = withSupply({ ...sample, seller: { ...sample.seller, gstin: null } }, "bill_of_supply");
    const m = buildSheetModel(doc, template("classic"));
    expect(m.title).toBe("Bill of supply");
    expect(m.columns.some((c) => c.id === "tax")).toBe(false);
    expect(m.hsnRows).toEqual([]);
    expect(m.notice).toBe("The supplier is not registered under GST.");
    expect(doc.taxTotal).toBe("0.00");
  });

  it("prints reverse charge tax but leaves it out of the total", () => {
    const doc = withSupply(sampleDocument(), "reverse_charge");
    const m = buildSheetModel(doc, template("classic"));
    expect(m.title).toBe("Tax invoice");
    const rc = m.totals.find((r) => r.label === "Amount of tax subject to reverse charge");
    expect(rc?.value).toBe(Number(doc.taxTotal).toLocaleString("en-IN", { minimumFractionDigits: 2 }));
    expect(Number(doc.taxTotal)).toBeGreaterThan(0);
    expect(Number(doc.total)).toBe(Number(doc.taxableTotal) + Number(doc.roundOff));
    expect(m.meta).toContainEqual({ label: "Reverse charge", value: "Yes" });
  });

  it("prints an export with IGST and its declaration", () => {
    const doc = withSupply(sampleDocument(), "export_igst", "96");
    const m = buildSheetModel(doc, template("classic"));
    expect(m.title).toBe("Export invoice");
    expect(m.declaration).toBe("Supply meant for export on payment of IGST");
    expect(m.totals.map((r) => r.label)).toContain("IGST");
    expect(m.totals.map((r) => r.label)).not.toContain("CGST");
  });

  it("prints an LUT export with no tax", () => {
    const doc = withSupply(sampleDocument(), "export_lut", "96");
    const m = buildSheetModel(doc, template("classic"));
    expect(m.title).toBe("Export invoice");
    expect(m.showTax).toBe(false);
    expect(doc.taxTotal).toBe("0.00");
  });
});
