import { describe, expect, it } from "vitest";
import { checkCreditCap } from "@/lib/billing/notes-server";
import {
  CustomFieldError,
  snapshotCustomFields,
  valueProblem,
  type CustomFieldDefinition,
  type CustomFieldValue,
} from "@/lib/billing/custom-fields";
import { isPrivateAddress, isPublicWebUrl, renderSlot } from "@/lib/billing/pdf";
import type { Tx } from "@/lib/billing/numbering";
import { keptLineFields, type Kept } from "@/lib/billing/prepare";
import { blankLine, lineFromDocument, linesInput } from "@/components/billing/editor-lines";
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

  it("stay with their own line when a line above is removed", () => {
    const grade = def({ id: "cf_grade", label: "Grade", type: "dropdown", placement: "line", options: ["New"] });
    const keptLines: Kept = {
      isInterstate: false,
      supplyType: "tax_invoice",
      customFields: [],
      lineFields: [[], [{ id: "cf_grade", label: "Grade", type: "dropdown", value: "Old", print: true }]],
    };
    // The first line was removed: the old second line is now first, and says where it came from.
    const own = keptLineFields(keptLines, 1, 0);
    expect(snapshotCustomFields([grade], "line", { cf_grade: "Old" }, { issuing: true, kept: own })).toEqual(own);
    // A line added since keeps nothing, so a removed choice is refused.
    expect(keptLineFields(keptLines, null, 1)).toBeUndefined();
    // A caller that does not say falls back to the line's own position.
    expect(keptLineFields(keptLines, undefined, 1)).toBe(keptLines.lineFields[1]);
  });

  it("are sent from the editor with the saved line each came from", () => {
    const saved = lineFromDocument({ name: "Cement", quantity: "1", unitPrice: "10", taxRate: "18", discountPercent: "0" } as never, 3);
    const [first, second] = linesInput([saved, blankLine()], true);
    expect(first.stored).toBe(3);
    expect(second.stored).toBeNull();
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
  it("allows http and https on a named public host only", () => {
    expect(isPublicWebUrl(new URL("https://cdn.example.com/logo.png"))).toBe(true);
    // Shown on screen, so it prints too.
    expect(isPublicWebUrl(new URL("http://cdn.example.com/logo.png"))).toBe(true);
    for (const url of [
      "ftp://cdn.example.com/logo.png",
      "https://localhost./x.png",
      "https://app.localhost/x.png",
      "https://169.254.169.254/latest/meta-data",
      "https://10.0.0.5/x.png",
      "https://[::1]/x.png",
      "https://localhost/x.png",
      "https://db.internal/x.png",
      "https://intranet/x.png",
    ]) {
      expect(isPublicWebUrl(new URL(url)), url).toBe(false);
    }
  });

  it("knows which resolved addresses are inside a private network", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "::127.0.0.1", "64:ff9b::a00:1", "2002:a00:1::1", "fec0::1", "2001:0:4136:e378::1", "2001::1"]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    for (const ip of ["8.8.8.8", "172.32.0.1", "104.16.0.1", "2606:4700::1111", "::ffff:8.8.8.8", "2001:4860::8888"]) {
      expect(isPrivateAddress(ip), ip).toBe(false);
    }
  });
});

describe("PDF render queue", () => {
  it("never lets a newcomer slip in while a place is handed to the one waiting", async () => {
    const first = await renderSlot();
    const second = await renderSlot();
    let thirdIn = false;
    const third = renderSlot().then((release) => { thirdIn = true; return release; });
    await Promise.resolve();
    expect(thirdIn).toBe(false);
    first(); // hands the place to the third
    let fourthIn = false;
    const fourth = renderSlot().then((release) => { fourthIn = true; return release; });
    const releaseThird = await third;
    await Promise.resolve();
    expect(thirdIn).toBe(true);
    expect(fourthIn).toBe(false); // still two running: second and third
    second();
    const releaseFourth = await fourth;
    expect(fourthIn).toBe(true);
    releaseThird();
    releaseFourth();
    releaseFourth(); // a second release is ignored
  });
});
