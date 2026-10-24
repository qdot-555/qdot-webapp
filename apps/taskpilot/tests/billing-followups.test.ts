import { describe, expect, it } from "vitest";
import { checkCreditCap } from "@/lib/billing/notes-server";
import {
  CustomFieldError,
  snapshotCustomFields,
  valueProblem,
  type CustomFieldDefinition,
  type CustomFieldValue,
} from "@/lib/billing/custom-fields";
import { isPublicHttps } from "@/lib/billing/pdf";
import type { Tx } from "@/lib/billing/numbering";
import type { DocumentRow } from "@/lib/billing/read";

/** A transaction whose only query is the list of issued notes on the invoice. */
function txWith(notes: Array<{ docType: string; total: string }>) {
  return { select: () => ({ from: () => ({ where: async () => notes }) }) } as unknown as Tx;
}
const invoice = { id: "inv-1", number: "INV/26-27/0001", total: "1000.00" } as DocumentRow;

describe("the credit cap on notes", () => {
  it("refuses a credit note bigger than what is left", async () => {
    const tx = txWith([{ docType: "credit_note", total: "600.00" }]);
    await expect(checkCreditCap(tx, invoice, { docType: "credit_note", total: "500.00" }, null)).rejects.toThrow(
      "more than the ₹400.00 left"
    );
    await expect(checkCreditCap(tx, invoice, { docType: "credit_note", total: "400.00" }, null)).resolves.toBeUndefined();
  });

  it("refuses a debit note edited down below the credit it made room for", async () => {
    // Invoice 1000, this debit note was 500, a credit note of 1400 used that room.
    const tx = txWith([{ docType: "credit_note", total: "1400.00" }]);
    await expect(checkCreditCap(tx, invoice, { docType: "debit_note", total: "10.00" }, "debit-1")).rejects.toThrow(
      "Cancel a credit note first"
    );
    await expect(checkCreditCap(tx, invoice, { docType: "debit_note", total: "400.00" }, "debit-1")).resolves.toBeUndefined();
  });
});

describe("custom fields an issued document carries", () => {
  const def = (over: Partial<CustomFieldDefinition>): CustomFieldDefinition => ({
    id: "cf_po",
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
  const kept: CustomFieldValue[] = [{ id: "cf_po", label: "PO number", type: "text", value: "PO-1", print: true }];

  it("stay when the definition is switched off, moved or stops printing", () => {
    for (const changed of [def({ enabled: false }), def({ placement: "line" }), def({ printOnInvoice: false })]) {
      expect(snapshotCustomFields([changed], "document", { cf_po: "PO-1" }, { issuing: true, kept })).toEqual(kept);
    }
  });

  it("keep a dropdown value whose choice was removed since", () => {
    const keptMode: CustomFieldValue[] = [{ id: "cf_mode", label: "Mode", type: "dropdown", value: "Air", print: true }];
    const now = def({ id: "cf_mode", label: "Mode", type: "dropdown", options: ["Road", "Rail"] });
    expect(snapshotCustomFields([now], "document", { cf_mode: "Air" }, { issuing: true, kept: keptMode })).toEqual(keptMode);
  });

  it("still need a required field filled in", () => {
    expect(() =>
      snapshotCustomFields([def({ requiredBeforeIssue: true })], "document", { cf_po: "" }, { issuing: true, kept })
    ).toThrow(CustomFieldError);
  });

  it("refuse a date that does not exist", () => {
    expect(valueProblem({ type: "date", options: [] }, "2026-02-30")).toBe("enter a date.");
    expect(valueProblem({ type: "date", options: [] }, "2026-02-28")).toBeNull();
  });
});

describe("what the PDF browser may fetch besides the app", () => {
  it("allows https on a named public host only", () => {
    expect(isPublicHttps(new URL("https://cdn.example.com/logo.png"))).toBe(true);
    for (const url of [
      "http://cdn.example.com/logo.png",
      "https://169.254.169.254/latest/meta-data",
      "https://10.0.0.5/x.png",
      "https://[::1]/x.png",
      "https://localhost/x.png",
      "https://db.internal/x.png",
      "https://intranet/x.png",
    ]) {
      expect(isPublicHttps(new URL(url)), url).toBe(false);
    }
  });
});
