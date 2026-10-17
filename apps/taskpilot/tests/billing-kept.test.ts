/**
 * What an issued document keeps from when it was issued, so editing it later
 * does not quietly change an invoice already sent.
 */

import { describe, expect, it, vi } from "vitest";

vi.mock("@/data/store", () => ({ db: {} }));

import { keptCustomer, keptSeller } from "@/lib/billing/server";
import { keptRoundOff } from "@/lib/billing/calc";
import type { DocumentRow } from "@/lib/billing/read";
import type { BillingDocumentInput } from "@/lib/billing/validation";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";

const doc = (over: Partial<DocumentRow>) => ({ roundOff: "0.00", total: "0.00", ...over }) as DocumentRow;
const input = (customerId: string) => ({ customerId }) as BillingDocumentInput;
const party = (name: string) => ({ name }) as NonNullable<Parameters<typeof keptCustomer>[2]>;

describe("keptCustomer", () => {
  const issuedTo = doc({ customerId: A, customer: party("As issued") });

  it("keeps the snapshot while the customer stays the same, even once they are removed", () => {
    expect(keptCustomer(issuedTo, input(A), party("Renamed since"))).toEqual(party("As issued"));
    expect(keptCustomer(issuedTo, input(A), null)).toEqual(party("As issued"));
  });

  it("takes a different customer as they are today, and refuses one not found", () => {
    expect(keptCustomer(issuedTo, input(B), party("Other"))).toEqual(party("Other"));
    expect(() => keptCustomer(issuedTo, input(B), null)).toThrow("That customer was not found");
  });
});

describe("keptSeller", () => {
  const seller = (over: Record<string, unknown>) =>
    doc({ seller: { name: "As issued", gstin: null, signatureUrl: null, ...over } as DocumentRow["seller"] });

  it("keeps the state the document was issued with", () => {
    expect(keptSeller(seller({ stateCode: "29" })).stateCode).toBe("29");
  });

  it("reads a missing state from the snapshot's own GSTIN", () => {
    expect(keptSeller(seller({ gstin: "27ABCDE1234F1Z5" })).stateCode).toBe("27");
  });

  it("never fills one in from today's settings", () => {
    expect(keptSeller(seller({})).stateCode).toBeNull();
  });
});

describe("keptRoundOff", () => {
  it("is on when a round-off was recorded, whatever the setting is now", () => {
    expect(keptRoundOff(doc({ roundOff: "-0.18", total: "17.00" }), false)).toBe(true);
  });

  it("is off when the total has paise in it", () => {
    expect(keptRoundOff(doc({ total: "11.92" }), true)).toBe(false);
  });

  it("follows today's setting on a whole-rupee total, which it leaves as it is either way", () => {
    expect(keptRoundOff(doc({ total: "100.00" }), true)).toBe(true);
    expect(keptRoundOff(doc({ total: "100.00" }), false)).toBe(false);
  });
});
