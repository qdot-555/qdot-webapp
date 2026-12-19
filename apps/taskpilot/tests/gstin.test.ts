import { describe, expect, it } from "vitest";
import { GSTIN_CHECKSUM_MESSAGE, gstinCheckChar, gstinChecksumOk, gstinChecksumOkOrEmpty } from "@/lib/gstin";
import { GSTIN_PATTERN } from "@/lib/billing/gst-states";
import { buildGstr1Register, type ExportDocument } from "@/lib/billing/gst-export";
import { customerSchema } from "@/lib/validations/customer";
import { createVendorSchema } from "@/lib/validations/vendor";
import { gstRegistrationSchema } from "@/lib/validations/company-statutory";
import { isValidGstin } from "@/lib/identity/setu-gst";

// Real, published GSTINs whose check characters are known.
const VALID = ["27AAPFU0939F1ZV", "29AABCU9603R1ZJ"];

describe("GSTIN check character", () => {
  it("accepts real GSTINs", () => {
    for (const g of VALID) expect(gstinChecksumOk(g)).toBe(true);
    expect(gstinChecksumOk(" 27aapfu0939f1zv ")).toBe(true);
  });

  it("catches a mistyped character or a swap", () => {
    expect(gstinChecksumOk("27AAPFU0939F1ZW")).toBe(false); // last character
    expect(gstinChecksumOk("27AAPFU0938F1ZV")).toBe(false); // a digit in the PAN
    expect(gstinChecksumOk("72AAPFU0939F1ZV")).toBe(false); // state code swapped
    expect(gstinChecksumOk("29AABCU9603R1ZM")).toBe(false);
  });

  it("works out the character a GSTIN should end in", () => {
    expect(gstinCheckChar("29AABCU9603R1Z")).toBe("J");
    expect(gstinCheckChar("27AAPFU0939F1Z")).toBe("V");
    expect(gstinCheckChar("27AAPFU0939F1")).toBeNull();
    expect(gstinCheckChar("27AAPFU0939F1-")).toBeNull();
  });

  it("leaves blanks and badly shaped GSTINs to the format check", () => {
    expect(gstinChecksumOkOrEmpty("", GSTIN_PATTERN)).toBe(true);
    expect(gstinChecksumOkOrEmpty(null, GSTIN_PATTERN)).toBe(true);
    expect(gstinChecksumOkOrEmpty("NOT-A-GSTIN", GSTIN_PATTERN)).toBe(true);
    expect(gstinChecksumOkOrEmpty("29AABCU9603R1ZM", GSTIN_PATTERN)).toBe(false);
  });
});

describe("where a GSTIN is typed in", () => {
  const messages = (r: { success: boolean; error?: { issues: Array<{ message: string }> } }) =>
    r.success ? [] : r.error!.issues.map((i) => i.message);

  it("a customer with a mistyped GSTIN is refused with a clear message", () => {
    const base = { customerName: "Ravi", phoneNumber: "9000000001", email: "ravi@example.com" };
    expect(customerSchema.safeParse({ ...base, gstin: "27AAPFU0939F1ZV" }).success).toBe(true);
    expect(messages(customerSchema.safeParse({ ...base, gstin: "27AAPFU0939F1ZW" }))).toEqual([GSTIN_CHECKSUM_MESSAGE]);
    // A wrong shape gets the format message only, not both.
    expect(messages(customerSchema.safeParse({ ...base, gstin: "27AAPFU0939" }))).not.toContain(GSTIN_CHECKSUM_MESSAGE);
    expect(customerSchema.safeParse({ ...base, gstin: "" }).success).toBe(true);
  });

  it("vendors and GST registrations check it too", () => {
    expect(messages(createVendorSchema.safeParse({ name: "V", gstin: "29AABCU9603R1ZM" }))).toContain(GSTIN_CHECKSUM_MESSAGE);
    expect(createVendorSchema.safeParse({ name: "V", gstin: "29AABCU9603R1ZJ" }).success).toBe(true);
    const reg = gstRegistrationSchema.safeParse({
      state: "Karnataka",
      registrationType: "Regular",
      gstin: "29AABCU9603R1ZM",
    });
    expect(messages(reg)).toContain(GSTIN_CHECKSUM_MESSAGE);
  });

  it("identity verification does not spend a lookup on a mistyped GSTIN", () => {
    expect(isValidGstin("29AABCU9603R1ZJ")).toBe(true);
    expect(isValidGstin("29AABCU9603R1ZM")).toBe(false);
  });
});

describe("GST returns", () => {
  const doc = (customerGstin: string, sellerGstin = "29AABCU9603R1ZJ"): ExportDocument =>
    ({
      id: "00000000-0000-4000-8000-000000000001",
      docType: "invoice",
      status: "active",
      number: "INV/26-27/0001",
      fy: "2026-27",
      sequence: 1,
      prefixId: "INV",
      suffixId: null,
      issueDate: "2026-10-11",
      customer: { name: "Buyer", gstin: customerGstin, stateCode: "27" },
      seller: { name: "Seller", gstin: sellerGstin, stateCode: "29" },
      placeOfSupply: "27",
      isInterstate: true,
      supplyType: "tax_invoice",
      reverseCharge: false,
      total: "1180.00",
      taxableTotal: "1000.00",
      cgstTotal: "0.00",
      sgstTotal: "0.00",
      igstTotal: "180.00",
      cessTotal: "0.00",
      roundOff: "0.00",
      lines: [
        {
          name: "Item",
          hsn: "940130",
          unit: "PCS",
          quantity: "1",
          unitPrice: "1000.00",
          taxRate: "18",
          taxableValue: "1000.00",
          cgst: "0.00",
          sgst: "0.00",
          igst: "180.00",
          cess: "0.00",
          total: "1180.00",
        },
      ],
      charges: [],
      adjustedInvoice: null,
    }) as unknown as ExportDocument;

  it("keeps a sale with a mistyped buyer GSTIN in B2B but warns that the portal will reject it", () => {
    const { register, issues } = buildGstr1Register([doc("27AAPFU0939F1ZW")], { gstin: "29AABCU9603R1ZJ", fp: "102026" });
    expect(register.entries.filter((e) => e.section === "b2b")).toHaveLength(1);
    const warning = issues.find((i) => i.message.includes("fails the GSTIN check"));
    expect(warning?.message).toContain("would be V");
    expect(warning?.level).toBe("warning");
  });

  it("warns when the seller's own GSTIN fails the check", () => {
    const { issues } = buildGstr1Register([doc("27AAPFU0939F1ZV", "29AABCU9603R1ZM")], {
      gstin: "29AABCU9603R1ZM",
      fp: "102026",
    });
    expect(issues.some((i) => i.message.startsWith("Your GSTIN 29AABCU9603R1ZM fails the GSTIN check"))).toBe(true);
  });

  it("says nothing for correct GSTINs", () => {
    const { issues } = buildGstr1Register([doc("27AAPFU0939F1ZV")], { gstin: "29AABCU9603R1ZJ", fp: "102026" });
    expect(issues.filter((i) => i.message.includes("GSTIN check"))).toEqual([]);
  });
});
