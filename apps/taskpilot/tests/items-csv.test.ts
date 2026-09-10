import { describe, expect, it } from "vitest";

import {
  itemsToCsv,
  itemsToTsv,
  parseItemsCsv,
} from "@/app/catalogue/products-and-services/items-csv";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";

const record = (over: Partial<GoodsServiceRecord> = {}): GoodsServiceRecord => ({
  id: "id-1",
  createdAt: "2026-01-01T00:00:00.000Z",
  type: "product",
  item: "Copper Pipe",
  hsn: "7411",
  barcode: "8901234567890",
  category: "Pipes, fittings",
  primaryUnit: "PCS",
  sellingPrice: "200",
  sellingPriceTaxMode: "without",
  taxRate: "18",
  taxableValue: "200.00",
  tax: "36.00",
  invoiceValue: "236.00",
  total: "236.00",
  media: [],
  ...over,
});

describe("items CSV", () => {
  it("round trips a download back into item values", () => {
    const { items, errors } = parseItemsCsv(itemsToCsv([record()]));

    expect(errors).toEqual([]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      item: "Copper Pipe",
      type: "product",
      hsn: "7411",
      barcode: "8901234567890",
      // The comma survives because the field was quoted.
      category: "Pipes, fittings",
      primaryUnit: "PCS",
      sellingPrice: "200",
      taxRate: "18",
      taxableValue: "200.00",
      tax: "36.00",
      total: "236.00",
    });
  });

  it("recomputes the amounts from the price instead of trusting them", () => {
    const csv = [
      "Item,HSN,Selling Price,Tax %,Total",
      "Copper Pipe,7411,200,18,0.00",
    ].join("\n");

    expect(parseItemsCsv(csv).items[0]).toMatchObject({
      taxableValue: "200.00",
      tax: "36.00",
      total: "236.00",
    });
  });

  it("skips rows without a name or a usable HSN", () => {
    const csv = [
      "Item,HSN",
      ",7411",
      "Bad HSN,74",
      "Good Item,7411",
    ].join("\n");
    const { items, errors } = parseItemsCsv(csv);

    expect(items.map((i) => i.item)).toEqual(["Good Item"]);
    expect(errors).toEqual([
      "Line 2: item name is missing.",
      "Line 3: “Bad HSN” needs a 4–8 digit HSN, got “74”.",
    ]);
  });

  it("warns and falls back when the tax rate is not a GST rate", () => {
    const { items, errors } = parseItemsCsv(
      "Item,HSN,Tax %\nCopper Pipe,7411,17"
    );

    expect(items[0].taxRate).toBe("0");
    expect(errors[0]).toContain("not a GST rate");
  });

  it("rejects a file with no Item column", () => {
    const { items, errors } = parseItemsCsv("Name,HSN\nCopper Pipe,7411");

    expect(items).toEqual([]);
    expect(errors[0]).toContain("No “Item” column found");
  });

  it("writes tab separated cells for the Google Sheets clipboard", () => {
    const lines = itemsToTsv([record()]).split("\n");

    expect(lines[0].split("\t")[1]).toBe("Item");
    // Unquoted, so a comma inside a cell must not split it.
    expect(lines[1].split("\t")[5]).toBe("Pipes, fittings");
  });
});
