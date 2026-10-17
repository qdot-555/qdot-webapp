import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { creditRoom, issuedNotesExcept } from "@/lib/billing/notes";
import {
  CustomFieldError,
  snapshotCustomFields,
  type CustomFieldDefinition,
  type CustomFieldValue,
} from "@/lib/billing/custom-fields";
import { OrderInvoiceError, orderDraftInput, type CatalogueRate } from "@/lib/billing/marketplace";
import {
  DEFAULT_BILLING_SETTINGS,
  billingSettingsInputSchema,
  resolveTemplate,
  seriesTypeWithArticle,
  settingsProblems,
  type BillingSettings,
} from "@/lib/billing/settings";
import { DEFAULT_COLUMN_LABELS, defaultTemplateOptions } from "@/lib/billing/templates";
import {
  isNameTaken,
  removeSavedTemplate,
  saveAsTemplate,
  withTemplateOptions,
} from "@/lib/billing/template-settings";
import {
  BRANDING_LABELS,
  DISPLAY_SWITCH_LABELS,
  FONT_SIZE_OPTIONS,
  LAYOUT_LABELS,
  ORIENTATION_OPTIONS,
  PAPER_SIZE_OPTIONS,
  PRICE_DECIMALS_LABEL,
  TEMPLATE_ACTION_LABELS,
} from "@/lib/billing/template-labels";
import { computeForSupply } from "@/lib/billing/supply";
import { billingRegistrations } from "@/lib/billing/registrations";

const settings = DEFAULT_BILLING_SETTINGS;

describe("credit notes", () => {
  it("leave what the invoice came to, plus debit notes, less credit notes already issued", () => {
    expect(creditRoom("1180.00", [])).toBe(118000);
    expect(
      creditRoom("1180.00", [
        { docType: "credit_note", total: "180.00" },
        { docType: "debit_note", total: "100.50" },
      ])
    ).toBe(110050);
  });

  it("count only issued notes, and not the one being edited", () => {
    const notes = [
      { id: "a", status: "active", docType: "credit_note", total: "100.00" },
      { id: "b", status: "draft", docType: "credit_note", total: "500.00" },
      { id: "c", status: "cancelled", docType: "credit_note", total: "500.00" },
      { id: "d", status: "active", docType: "credit_note", total: "200.00" },
    ];
    expect(issuedNotesExcept(notes, "d").map((n) => n.id)).toEqual(["a"]);
    expect(creditRoom("1000.00", issuedNotesExcept(notes, "d"))).toBe(90000);
  });

  it("can take an invoice to nothing but never below it", () => {
    const room = creditRoom("1000.00", [{ docType: "credit_note", total: "999.99" }]);
    expect(room).toBe(1);
    expect(100 > room).toBe(true);
  });
});

describe("custom fields", () => {
  const def = (over: Partial<CustomFieldDefinition>): CustomFieldDefinition => ({
    id: "cf_po_number",
    label: "PO number",
    type: "text",
    placement: "document",
    options: [],
    printOnInvoice: true,
    requiredBeforeIssue: false,
    defaultValue: "",
    enabled: true,
    ...over,
  });

  it("block issue while a required field is empty, and let a draft save", () => {
    const defs = [def({ requiredBeforeIssue: true })];
    expect(() => snapshotCustomFields(defs, "document", {}, { issuing: true })).toThrow(
      new CustomFieldError("Fill in PO number before issuing.")
    );
    expect(snapshotCustomFields(defs, "document", {}, { issuing: false })).toEqual([]);
  });

  it("name the line a required line field is missing on", () => {
    const defs = [def({ id: "cf_batch", label: "Batch", placement: "line", requiredBeforeIssue: true })];
    expect(() => snapshotCustomFields(defs, "line", {}, { issuing: true, where: "line 2" })).toThrow(
      "Fill in Batch on line 2 before issuing."
    );
  });

  it("keep the label an issued invoice printed after the field is renamed", () => {
    const kept: CustomFieldValue[] = [{ id: "cf_po_number", label: "PO number", type: "text", value: "PO-1", print: true }];
    const renamed = [def({ label: "Purchase order" })];
    expect(snapshotCustomFields(renamed, "document", { cf_po_number: "PO-2" }, { issuing: true, kept })).toEqual([
      { id: "cf_po_number", label: "PO number", type: "text", value: "PO-2", print: true },
    ]);
    expect(snapshotCustomFields(renamed, "document", { cf_po_number: "PO-2" }, { issuing: true })[0].label).toBe(
      "Purchase order"
    );
  });

  it("skip fields switched off or placed elsewhere, and check each value against its type", () => {
    const defs = [
      def({ id: "cf_off", label: "Off", enabled: false }),
      def({ id: "cf_line", label: "Line", placement: "line" }),
      def({ id: "cf_qty", label: "Boxes", type: "number" }),
      def({ id: "cf_mode", label: "Mode", type: "dropdown", options: ["Road", "Rail"] }),
    ];
    expect(
      snapshotCustomFields(defs, "document", { cf_off: "x", cf_line: "y", cf_qty: "4", cf_mode: "Rail" }, { issuing: true })
    ).toEqual([
      { id: "cf_qty", label: "Boxes", type: "number", value: "4", print: true },
      { id: "cf_mode", label: "Mode", type: "dropdown", value: "Rail", print: true },
    ]);
    expect(() => snapshotCustomFields(defs, "document", { cf_qty: "four" }, { issuing: false })).toThrow(
      "Boxes: enter a number."
    );
    expect(() => snapshotCustomFields(defs, "document", { cf_mode: "Air" }, { issuing: false })).toThrow(
      "Mode: pick one of the choices."
    );
  });

  it("keep a value whose field was deleted from settings since", () => {
    const kept: CustomFieldValue[] = [{ id: "cf_gone", label: "Gone", type: "text", value: "old", print: true }];
    expect(snapshotCustomFields([], "document", { cf_gone: "old" }, { issuing: true, kept })).toEqual(kept);
  });
});

describe("a shop order's draft invoice", () => {
  const address = {
    name: "Asha Rao",
    phone: "9876543210",
    pincode: "560001",
    line1: "12 MG Road",
    line2: "Ashok Nagar",
    landmark: "",
    city: "Bengaluru",
    state: "Karnataka",
  };
  const lines = [
    { itemId: "i1", item: "Steel bottle", quantity: 2, unitCode: "PCS", unitTotal: 590, taxable: 1000, tax: 180 },
    { itemId: "gone", item: "Old mug", quantity: 1, unitCode: "", unitTotal: 112, taxable: 100, tax: 12 },
  ];
  const catalogue = new Map<string, CatalogueRate>([
    [
      "i1",
      { id: "i1", name: "Steel bottle 1L", hsn: "7323", unit: "PCS", taxRate: "18.00", sellingPrice: "550", priceIncludesTax: false },
    ],
  ]);
  const draft = (gstStatus: "registered" | "unregistered" | "unknown" = "registered") =>
    orderDraftInput({ orderId: "TP-20261017-AB12", lines, address, catalogue, settings, gstStatus, today: "2026-10-17" });

  it("prices lines from the catalogue, and an item gone since at what the buyer agreed, tax included", () => {
    const { input } = draft();
    expect(input.lines[0]).toMatchObject({
      name: "Steel bottle 1L",
      hsn: "7323",
      quantity: "2",
      unitPrice: "550.00",
      priceIncludesTax: false,
      taxRate: "18",
    });
    expect(input.lines[1]).toMatchObject({ name: "Old mug", unitPrice: "112.00", priceIncludesTax: true, taxRate: "12" });
  });

  it("works the totals out again from those lines, to the paisa", () => {
    const { input } = draft();
    const c = computeForSupply(input.lines, { supplyType: "tax_invoice", interstate: false, roundOff: false });
    // 2 × 550 + 18% = 1298.00; 112 incl. 12% = 100.00 + 12.00.
    expect(c.totals).toMatchObject({
      taxableTotal: "1200.00",
      cgstTotal: "105.00",
      sgstTotal: "105.00",
      igstTotal: "0.00",
      taxTotal: "210.00",
      total: "1410.00",
    });
  });

  it("bills and ships to the delivery address, with the order id as the reference, as a draft", () => {
    const { input, buyer } = draft();
    expect(buyer).toEqual({
      name: "Asha Rao",
      address: "12 MG Road\nAshok Nagar\nBengaluru, Karnataka 560001",
      phone: "9876543210",
      stateCode: "29",
    });
    expect(input).toMatchObject({
      placeOfSupply: "29",
      reference: "TP-20261017-AB12",
      draft: true,
      supplyType: "tax_invoice",
      shipTo: { name: "Asha Rao", stateCode: "29" },
    });
  });

  it("is a bill of supply for a seller without a GSTIN", () => {
    expect(draft("unregistered").input.supplyType).toBe("bill_of_supply");
  });

  it("refuses a delivery state that is not a GST state", () => {
    expect(() =>
      orderDraftInput({
        orderId: "TP-20261017-AB12",
        lines,
        address: { ...address, state: "Atlantis" },
        catalogue,
        settings,
        gstStatus: "registered",
        today: "2026-10-17",
      })
    ).toThrow(new OrderInvoiceError("The delivery state, Atlantis, is not a GST state. Edit the order address."));
  });
});

describe("saved templates", () => {
  it("keep their base and a copy of its options that changes on its own", () => {
    const customised = withTemplateOptions(settings, "modern", {
      ...defaultTemplateOptions("modern"),
      branding: { ...defaultTemplateOptions("modern").branding, accentColor: "#ff0000" },
    });
    const { settings: saved, id } = saveAsTemplate(customised, "modern", "  Shop bills  ");
    expect(resolveTemplate(saved, id)).toMatchObject({ baseId: "modern", name: "Shop bills" });
    expect(resolveTemplate(saved, id).options.branding.accentColor).toBe("#ff0000");

    const edited = withTemplateOptions(saved, id, {
      ...resolveTemplate(saved, id).options,
      display: { ...resolveTemplate(saved, id).options.display, hideQuantity: true },
    });
    expect(resolveTemplate(edited, id).options.display.hideQuantity).toBe(true);
    expect(resolveTemplate(edited, "modern").options.display.hideQuantity).toBe(false);

    const baseEdited = withTemplateOptions(edited, "modern", {
      ...resolveTemplate(edited, "modern").options,
      branding: { ...resolveTemplate(edited, "modern").options.branding, accentColor: "#00ff00" },
    });
    expect(resolveTemplate(baseEdited, id).options.branding.accentColor).toBe("#ff0000");
  });

  it("can be saved from a saved template, keeping its base", () => {
    const first = saveAsTemplate(settings, "legend", "First");
    const second = saveAsTemplate(first.settings, first.id, "Second");
    expect(resolveTemplate(second.settings, second.id).baseId).toBe("legend");
  });

  it("send invoices that used a removed template back to Classic", () => {
    const { settings: saved, id } = saveAsTemplate(settings, "genz", "Gen Z mine");
    const using = { ...saved, invoiceTemplate: id };
    expect(removeSavedTemplate(using, id)).toMatchObject({ invoiceTemplate: "classic", savedTemplates: [] });
  });

  it("refuse a name already used, whatever its case or spacing", () => {
    const { settings: saved, id } = saveAsTemplate(settings, "classic", "Shop bills");
    expect(isNameTaken(saved, " shop BILLS ")).toBe(true);
    expect(isNameTaken(saved, "Shop bills", id)).toBe(false);
    expect(settingsProblems({ ...saved, savedTemplates: [...saved.savedTemplates, { ...saved.savedTemplates[0], id: "tpl_other1" }] }))
      .toContainEqual([["savedTemplates", 1, "name"], "A template named Shop bills already exists."]);
  });
});

describe("settings checks", () => {
  const withSuffix = (value: string): BillingSettings => ({
    ...settings,
    suffixes: { ...settings.suffixes, invoice: [{ id: "sx_1", value, isDefault: true }] },
  });

  it("refuse a suffix that makes a number longer than 16 characters", () => {
    expect(settingsProblems(withSuffix("-A"))).toEqual([]);
    expect(settingsProblems(withSuffix("-AB"))).toContainEqual([
      ["suffixes", "invoice"],
      "INV with -AB makes INV/26-27/0001-AB, 17 characters. GST allows 16.",
    ]);
  });

  it("ask for one default prefix on each GSTIN and a primary prefix for each type", () => {
    const twoDefaults: BillingSettings = {
      ...settings,
      prefixes: {
        ...settings.prefixes,
        invoice: [
          { id: "px_a", value: "INV", registrationId: null, isDefault: true },
          { id: "px_b", value: "SHOP", registrationId: null, isDefault: true },
        ],
        credit_note: [],
      },
    };
    const problems = settingsProblems(twoDefaults).map(([, m]) => m);
    expect(problems).toContain("Choose one default invoice prefix for each GSTIN.");
    expect(problems).toContain("Add a credit note prefix for your primary GSTIN.");
  });

  it("refuse a prefix listed twice in one type", () => {
    const twice: BillingSettings = {
      ...settings,
      prefixes: {
        ...settings.prefixes,
        invoice: [
          { id: "px_a", value: "INV", registrationId: null, isDefault: true },
          { id: "px_b", value: "inv", registrationId: "reg-ka", isDefault: true },
        ],
      },
    };
    expect(settingsProblems(twice)).toContainEqual([["prefixes", "invoice", 1, "value"], "inv is listed twice."]);
  });

  it("pass the defaults", () => {
    expect(billingSettingsInputSchema.safeParse(settings).success).toBe(true);
  });

  it("put the right article before each type", () => {
    expect(seriesTypeWithArticle("invoice")).toBe("an invoice");
    expect(seriesTypeWithArticle("credit_note")).toBe("a credit note");
    expect(seriesTypeWithArticle("debit_note")).toBe("a debit note");
  });
});

describe("labels, as agreed", () => {
  it("name every display option exactly", () => {
    expect(Object.values(DISPLAY_SWITCH_LABELS)).toEqual([
      "Show product images",
      "Show product description",
      "Show due date",
      "Show payments",
      "Show round off",
      "Show amount due",
      "Show dispatch address",
      "Show receiver's signature",
      "Hide quantity",
      "Show quantity with 3 decimals",
      "Hide discount",
      "Show discount in its own column",
      "Hide HSN/SAC",
      "Show HSN/SAC summary",
      "Show company details",
      "Show brand name",
      "Show e-way bill number",
      "Show e-way bill date",
      "Show vehicle number",
      "Show transporter",
      "Show distance",
    ]);
    expect(PRICE_DECIMALS_LABEL).toBe("Decimal places for prices");
  });

  it("name every layout and branding option exactly", () => {
    expect(LAYOUT_LABELS).toEqual({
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
    });
    expect(FONT_SIZE_OPTIONS.map((o) => o.label)).toEqual(["Small", "Normal", "Large"]);
    expect(PAPER_SIZE_OPTIONS.map((o) => o.label)).toEqual(["A4", "A5"]);
    expect(ORIENTATION_OPTIONS.map((o) => o.label)).toEqual(["Portrait", "Landscape"]);
    expect([BRANDING_LABELS.accentColor, BRANDING_LABELS.footerText, BRANDING_LABELS.watermark]).toEqual([
      "Accent color",
      "Footer text",
      "Watermark",
    ]);
    expect(Object.values(DEFAULT_COLUMN_LABELS)).toEqual([
      "Item",
      "HSN/SAC",
      "Qty",
      "Rate",
      "Discount",
      "Taxable value",
      "Tax",
      "Amount",
    ]);
  });

  it("name the template actions exactly", () => {
    expect(TEMPLATE_ACTION_LABELS).toEqual({
      use: "Use this template",
      saveAs: "Save as my template",
      name: "Template name",
      galleryIntro: "Start from a base template and save your own.",
    });
  });

  it("name the numbering, notes and terms fields exactly", () => {
    const src = (file: string) => readFileSync(join(__dirname, "../src/components/billing", file), "utf8").replace(/\r\n/g, "\n");
    const numbering = src("settings/NumberingTab.tsx");
    for (const label of [">Prefixes<", ">Suffixes<", "Add prefix\n", "Add suffix\n"]) {
      expect(numbering).toContain(label);
    }
    expect(numbering).toMatch(/\n\s+Next number\n/);
    for (const file of ["BillingSettingsForm.tsx", "DocumentEditor.tsx"]) {
      expect(src(file)).toMatch(/\n\s+Notes\n/);
    }
    expect(src("BillingSettingsForm.tsx")).toMatch(/\n\s+Terms\n/);
  });
});

describe("registration labels", () => {
  it("name the state the GSTIN was registered in, which is the state tax is worked out from", () => {
    const [primary, other] = billingRegistrations({
      profileGstin: "29AANCB3744N1Z0",
      enableGst: "true",
      reverseChargeApplicable: null,
      registrations: [
        { id: "r1", gstin: "29AANCB3744N1Z0", state: "Assam", isPrimary: "true", registrationStatus: "Active", eInvoiceApplicable: "true" },
        { id: "r2", gstin: "27AANCB3744N1Z1", state: "", isPrimary: null, registrationStatus: "Active", eInvoiceApplicable: null },
      ],
    });
    expect(primary).toMatchObject({ stateCode: "29", label: "29AANCB3744N1Z0 (Karnataka)", eInvoiceApplicable: true });
    expect(other).toMatchObject({ stateCode: "27", label: "27AANCB3744N1Z1 (Maharashtra)" });
  });
});
