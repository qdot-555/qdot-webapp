import { describe, expect, it } from "vitest";
import {
  addressErrors,
  addressLines,
  addressOneLine,
  digitsOnly,
  EMPTY_ADDRESS,
  INDIAN_STATES,
  isDeliverable,
  normalizePhone,
  type AddressDraft,
} from "@/app/marketplace/shop/checkout/address";

/** A deliverable address, so each case can spoil exactly one thing. */
function good(overrides: Partial<AddressDraft> = {}): AddressDraft {
  return {
    ...EMPTY_ADDRESS,
    name: "Asha Rao",
    phone: "9876543210",
    pincode: "560001",
    line1: "Flat 4B, Sunrise Apartments",
    line2: "MG Road",
    city: "Bengaluru",
    state: "Karnataka",
    ...overrides,
  };
}

describe("digitsOnly", () => {
  it("keeps the digits and nothing else", () => {
    expect(digitsOnly("+91 98765-43210")).toBe("919876543210");
    expect(digitsOnly("no digits here")).toBe("");
  });
});

describe("normalizePhone", () => {
  it("drops a country code and the spacing a contacts app added", () => {
    expect(normalizePhone("+91 98765 43210")).toBe("9876543210");
    // Stored with the trunk prefix, which is how a lot of contact lists have it.
    expect(normalizePhone("091-9876543210")).toBe("9876543210");
    expect(normalizePhone("09876543210")).toBe("9876543210");
  });

  it("keeps ten digits as they are", () => {
    expect(normalizePhone("9876543210")).toBe("9876543210");
  });

  it("never returns more than the ten digits that get dialled", () => {
    expect(normalizePhone("98765432109999")).toHaveLength(10);
  });

  it("leaves a half-typed number alone rather than guessing", () => {
    expect(normalizePhone("98765")).toBe("98765");
  });
});

describe("addressErrors", () => {
  it("finds nothing wrong with a deliverable address", () => {
    expect(addressErrors(good())).toEqual({});
    expect(isDeliverable(good())).toBe(true);
  });

  it("names every missing field on an empty form", () => {
    expect(Object.keys(addressErrors(EMPTY_ADDRESS)).sort()).toEqual([
      "city",
      "line1",
      "line2",
      "name",
      "phone",
      "pincode",
      "state",
    ]);
  });

  it("turns down a mobile number no Indian series uses", () => {
    // Ten digits, but a landline-style leading digit is not a mobile.
    expect(addressErrors(good({ phone: "1234567890" })).phone).toBeTruthy();
    expect(addressErrors(good({ phone: "987654321" })).phone).toBeTruthy();
  });

  it("accepts a number typed with its country code, since it is cleaned first", () => {
    expect(addressErrors(good({ phone: "+91 98765 43210" }))).toEqual({});
  });

  it("turns down a PIN code that is not six digits starting one to nine", () => {
    for (const pincode of ["", "56000", "0560001", "056001", "abcdef"]) {
      expect(addressErrors(good({ pincode })).pincode).toBeTruthy();
    }
  });

  it("does not accept spaces in place of a name or a street", () => {
    expect(addressErrors(good({ name: "   " })).name).toBeTruthy();
    expect(addressErrors(good({ line1: "   " })).line1).toBeTruthy();
  });

  it("leaves the landmark optional, because most addresses have none", () => {
    expect(addressErrors(good({ landmark: "" }))).toEqual({});
  });
});

describe("addressLines", () => {
  it("reads the way a courier label reads", () => {
    expect(addressLines(good({ landmark: "Cauvery Emporium" }))).toEqual([
      "Asha Rao",
      "Flat 4B, Sunrise Apartments",
      "MG Road",
      "Near Cauvery Emporium",
      "Bengaluru, Karnataka 560001",
      "Phone: 9876543210",
    ]);
  });

  it("leaves out the lines the buyer did not fill", () => {
    expect(addressLines(good())).not.toContain("Near ");
    expect(addressLines(good({ landmark: "" }))).toHaveLength(5);
  });
});

describe("addressOneLine", () => {
  it("fits the address on one line, without repeating the name or phone", () => {
    const line = addressOneLine(good());
    expect(line).toBe(
      "Flat 4B, Sunrise Apartments, MG Road, Bengaluru, Karnataka 560001"
    );
    expect(line).not.toContain("Asha Rao");
  });
});

describe("INDIAN_STATES", () => {
  it("covers every state and union territory, once each", () => {
    expect(INDIAN_STATES).toHaveLength(36);
    expect(new Set(INDIAN_STATES).size).toBe(INDIAN_STATES.length);
  });

  it("is sorted, so a long list can be scanned", () => {
    expect([...INDIAN_STATES]).toEqual([...INDIAN_STATES].sort());
  });
});
