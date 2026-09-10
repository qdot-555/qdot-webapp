import { describe, expect, it } from "vitest";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";
import { buildCartLines, type CartLine } from "@/app/marketplace/shop/cart-math";
import {
  buildOrder,
  deliveryEstimate,
  orderId,
  orderText,
  paymentLabel,
  PAYMENT_OPTIONS,
} from "@/app/marketplace/shop/orders";
import {
  EMPTY_ADDRESS,
  type DeliveryAddress,
} from "@/app/marketplace/shop/checkout/address";

interface SeedItem {
  id?: string;
  item: string;
  total?: string;
  taxableValue?: string;
  tax?: string;
  primaryUnit?: string;
  discount?: string;
  discountMode?: "percentage" | "amount";
}

function record(
  { item, total = "118.00", ...rest }: SeedItem,
  index = 0
): GoodsServiceRecord {
  return {
    id: `id-${index + 1}`,
    createdAt: "2026-01-01T00:00:00.000Z",
    item,
    type: "product",
    hsn: "7304",
    category: "Pipes",
    barcode: "",
    media: [],
    taxableValue: "100.00",
    tax: "18.00",
    invoiceValue: total,
    total,
    sellingPrice: "",
    taxRate: "18",
    // Promoted, so the item could have been ordered in the first place.
    showInOnlineStore: true,
    ...rest,
  } as GoodsServiceRecord;
}

/** Cart lines built the way the shop builds them, so the maths is the real maths. */
function lines(items: SeedItem[], quantities: number[]): CartLine[] {
  const records = items.map((item, index) => record(item, index));
  const cart: Record<string, number> = {};
  records.forEach((r, index) => {
    cart[r.id] = quantities[index] ?? 1;
  });
  return buildCartLines(records, cart);
}

const ADDRESS: DeliveryAddress = {
  ...EMPTY_ADDRESS,
  id: "addr-1",
  createdAt: "2026-09-01T00:00:00.000Z",
  name: "Asha Rao",
  phone: "9876543210",
  pincode: "560001",
  line1: "Flat 4B, Sunrise Apartments",
  line2: "MG Road",
  city: "Bengaluru",
  state: "Karnataka",
};

const STAMP = { id: "TP-20260904-A1B2", placedAt: "2026-09-04T10:30:00.000Z" };

describe("payment options", () => {
  it("offers the four ways an Indian buyer pays, each with its own label", () => {
    expect(PAYMENT_OPTIONS.map((option) => option.value)).toEqual([
      "upi",
      "card",
      "netbanking",
      "cod",
    ]);
    for (const option of PAYMENT_OPTIONS) {
      expect(option.label).toBeTruthy();
      expect(option.hint).toBeTruthy();
    }
  });

  it("names a method for the order record", () => {
    expect(paymentLabel("upi")).toBe("UPI");
    expect(paymentLabel("cod")).toBe("Cash on delivery");
  });
});

describe("buildOrder", () => {
  it("copies the names and the amounts out, rather than pointing at the items", () => {
    const order = buildOrder(
      lines([{ item: "Pipe", primaryUnit: "NOS" }], [2]),
      ADDRESS,
      { method: "upi", detail: "PhonePe" },
      STAMP
    );

    expect(order.lines).toEqual([
      {
        itemId: "id-1",
        item: "Pipe",
        quantity: 2,
        unitCode: "NOS",
        unitTotal: 118,
        taxable: 200,
        tax: 36,
        total: 236,
      },
    ]);
    expect(order.id).toBe(STAMP.id);
    expect(order.placedAt).toBe(STAMP.placedAt);
    expect(order.payment).toEqual({
      method: "upi",
      label: "UPI",
      detail: "PhonePe",
    });
  });

  it("adds the lines up into one set of totals", () => {
    const order = buildOrder(
      lines([{ item: "Pipe" }, { item: "Valve", total: "236.00" }], [2, 1]),
      ADDRESS,
      { method: "cod", detail: "" },
      STAMP
    );

    expect(order.totals).toEqual({
      items: 2,
      units: 3,
      taxable: 300,
      tax: 54,
      total: 472,
    });
  });

  it("keeps its own copy of the address, so editing the saved one cannot rewrite it", () => {
    const address = { ...ADDRESS };
    const order = buildOrder(
      lines([{ item: "Pipe" }], [1]),
      address,
      { method: "card", detail: "Visa ending 1111" },
      STAMP
    );

    address.line1 = "Somewhere else entirely";
    expect(order.address.line1).toBe("Flat 4B, Sunrise Apartments");
  });

  it("charges the seller's price, discount or no discount", () => {
    // The discount is something the seller gives when they raise the invoice, so
    // the order records the price they set. Taking 20% off here would have the
    // order disagree with the cart the buyer agreed to.
    const order = buildOrder(
      lines([{ item: "Pipe", total: "800.00", discount: "20" }], [1]),
      ADDRESS,
      { method: "upi", detail: "PhonePe" },
      STAMP
    );

    expect(order.totals.total).toBe(800);
    expect(order.totals).not.toHaveProperty("saved");
  });
});

describe("orderId", () => {
  it("reads as the date it was placed and a short tail", () => {
    expect(orderId("2026-09-04T10:30:00.000Z", "a1b2")).toMatch(
      /^TP-2026090[45]-A1B2$/
    );
  });

  it("still makes an id when the timestamp is unusable", () => {
    expect(orderId("not a date", "a1b2")).toBe("TP-00000000-A1B2");
  });
});

describe("deliveryEstimate", () => {
  it("is four days after the order, said the way a delivery date is said", () => {
    // 4 September plus four days.
    expect(deliveryEstimate("2026-09-04T10:30:00.000Z")).toMatch(/8 Sep/);
  });

  it("counts from the order's own date, so it reads the same next week", () => {
    expect(deliveryEstimate("2026-01-30T10:30:00.000Z", 3)).toMatch(/2 Feb/);
  });

  it("says nothing at all rather than “Invalid Date” when the stamp is broken", () => {
    expect(deliveryEstimate("not a date")).toBe("");
  });
});

describe("orderText", () => {
  it("spells the order out for sending to the seller", () => {
    const order = buildOrder(
      lines([{ item: "Pipe", primaryUnit: "NOS" }], [2]),
      { ...ADDRESS, landmark: "Cauvery Emporium" },
      { method: "cod", detail: "" },
      STAMP
    );
    const text = orderText(order);

    expect(text).toContain("Order TP-20260904-A1B2");
    expect(text).toContain("2 × Pipe @ 118.00 — 236.00");
    expect(text).toContain("Total: 236.00");
    expect(text).toContain("Payment: Cash on delivery");
    expect(text).toContain("Asha Rao");
    expect(text).toContain("Near Cauvery Emporium");
    expect(text).toContain("Bengaluru, Karnataka 560001");
    expect(text).toContain("Phone: 9876543210");
  });

  it("leaves out the landmark line when there is no landmark", () => {
    const order = buildOrder(
      lines([{ item: "Pipe" }], [1]),
      ADDRESS,
      { method: "upi", detail: "PhonePe" },
      STAMP
    );
    expect(orderText(order)).not.toContain("Near ");
  });
});
