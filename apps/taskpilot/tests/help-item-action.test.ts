// @vitest-environment jsdom
/**
 * Adding a product or a service by asking.
 *
 * The catalogue is the one place the assistant writes that is not an API route —
 * its writes go through the client store to the catalogue API — so these tests
 * stand a small copy of that API in for `fetch` and read the store back
 * afterwards.
 *
 * What they are really pinning down is what is *not* filled in. An item carries
 * an HSN code, a tax rate and a price that end up on invoices, and a sentence
 * rarely says all three. Anything unsaid has to stay blank and be reported as
 * blank rather than defaulted into a figure somebody will later trust.
 */

import { afterEach, describe, expect, it } from "vitest";
import { parseAction } from "@/lib/help/actions";
import { isProblem, planAction, runPlan } from "@/lib/help/run-action";
import type { CreateItemPlan } from "@/lib/help/item-action";
import { readLiveItems } from "@/app/catalogue/products-and-services/items-store";
import {
  goodsServiceFormDefaults,
  type GoodsServiceRecord,
} from "@/lib/validations/goods-service";
import { installCatalogueServer, putItemsOnServer, seedItems } from "./helpers/catalogue-server";

installCatalogueServer();

/** One item, the way the item form would have saved it. */
function seeded(name: string): GoodsServiceRecord[] {
  return [
    {
      ...goodsServiceFormDefaults,
      id: "seeded-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      item: name,
      hsn: "2523",
    } as GoodsServiceRecord,
  ];
}

/** Puts an item in the catalogue and loads it, ready to plan against. */
function seed(name: string) {
  return seedItems(seeded(name));
}

/** Plans the sentence, insisting it produced a plan rather than a refusal. */
async function plan(said: string): Promise<CreateItemPlan> {
  const request = parseAction(said);
  expect(request?.kind, said).toBe("create-item");
  const planned = await planAction(request!);
  if (isProblem(planned)) throw new Error(`refused: ${planned.problem}`);
  expect(planned.kind).toBe("create-item");
  return planned as CreateItemPlan;
}

function row(planned: CreateItemPlan, label: string): string | undefined {
  return planned.rows.find((r) => r.label === label)?.value;
}

afterEach(() => {
  window.localStorage.clear();
});

describe("parseAction, for the catalogue", () => {
  it("reads a product and its figures out of one sentence", () => {
    expect(
      parseAction("add a product called Cement Bag at ₹450 per bag, hsn 2523, 18% gst")
    ).toEqual({
      kind: "create-item",
      type: "product",
      name: "Cement Bag",
      price: "450",
      taxRate: "18",
      unit: "bag",
      hsn: "2523",
    });
  });

  it("reads a service, and the price it takes per hour", () => {
    expect(
      parseAction("create a service Deep Cleaning for 1500 per hour")
    ).toEqual({
      kind: "create-item",
      type: "service",
      name: "Deep Cleaning",
      price: "1500",
      unit: "hour",
    });
  });

  it("reads a bare item as a product, with nothing else claimed", () => {
    expect(parseAction("add an item called Steel Rod")).toEqual({
      kind: "create-item",
      type: "product",
      name: "Steel Rod",
    });
  });

  it("notices when the price already has the tax in it", () => {
    const parsed = parseAction("add a product Paint at ₹236 inclusive of tax, 18% gst");
    expect(parsed).toMatchObject({
      name: "Paint",
      price: "236",
      priceIncludesTax: true,
      taxRate: "18",
    });
  });

  it("does not read a percentage as the price it comes after", () => {
    // "at 18" is a price by the shape of it, so the percentage has to be taken
    // out of the sentence before the price is looked for.
    expect(parseAction("add a product Rebar at 320 at 18% gst")).toMatchObject({
      price: "320",
      taxRate: "18",
    });
  });

  it("keeps the category and the unit when they are spelt out", () => {
    expect(
      parseAction("add a product Ceiling Fan, price 2400, category Electricals, unit: piece")
    ).toMatchObject({
      name: "Ceiling Fan",
      price: "2400",
      category: "Electricals",
      unit: "piece",
    });
  });

  it("leaves the questions about the catalogue alone", () => {
    for (const question of [
      "how do i add a product",
      "where do i add a service",
      "can i add a product with no hsn",
      "add a product",
      "what is the hsn code for cement",
    ]) {
      expect(parseAction(question), question).toBeNull();
    }
  });
});

describe("planItem", () => {
  it("shows the figures it has, and says which it has not", async () => {
    const planned = await plan("add a product called Cement Bag at ₹450, hsn 2523, 18% gst");

    expect(planned.title).toBe("Add a product");
    expect(row(planned, "Type")).toBe("Product");
    expect(row(planned, "Name")).toBe("Cement Bag");
    expect(row(planned, "Selling price")).toBe("₹450.00 before tax");
    expect(row(planned, "Tax rate")).toBe("18%");
    expect(row(planned, "HSN code")).toBe("2523");
    // The catalogue is per-browser and a new item is not in the shop. Both are
    // things a seller would otherwise assume the other way round.
    expect(planned.note).toContain("saved to your workspace");
    expect(planned.note).toContain("Show in online store");
    expect(planned.note).toContain("Nothing is saved until you confirm");
  });

  it("says outright that an unsaid price, tax and code are unsaid", async () => {
    const planned = await plan("add a product called Steel Rod");

    expect(row(planned, "Selling price")).toBe("Not given");
    expect(row(planned, "Tax rate")).toBe("0% — you did not say");
    expect(row(planned, "HSN code")).toBe("Not given — add it before you invoice this");
    expect(planned.missingCode).toBe(true);
    // Blank, not zero and not a guess.
    expect(planned.record.sellingPrice).toBe("");
    expect(planned.record.hsn).toBe("");
    expect(planned.record.taxableValue).toBe("");
  });

  it("asks a service for a SAC code rather than an HSN one", async () => {
    const planned = await plan("add a service called Deep Cleaning for 1500 per hour");
    expect(planned.title).toBe("Add a service");
    expect(row(planned, "SAC code")).toContain("Not given");
    expect(row(planned, "Unit")).toBe("hour");
  });

  it("works out the invoice figures the same way the item form does", async () => {
    const planned = await plan("add a product Rebar at 100, 18% gst, hsn 7214");
    expect(planned.record.taxableValue).toBe("100.00");
    expect(planned.record.tax).toBe("18.00");
    expect(planned.record.total).toBe("118.00");
  });

  it("backs the tax out of a price that already includes it", async () => {
    const planned = await plan("add a product Paint at ₹118 inclusive of tax, 18% gst");
    expect(planned.record.sellingPriceTaxMode).toBe("with");
    expect(planned.record.taxableValue).toBe("100.00");
    expect(planned.record.tax).toBe("18.00");
    // The buyer's figure is left exactly as it was quoted.
    expect(planned.record.total).toBe("118.00");
  });

  it("leaves a new item out of the shop until it is promoted", async () => {
    const planned = await plan("add a product called Steel Rod");
    expect(planned.record.showInOnlineStore).toBe(false);
    expect(planned.record.notForSale).toBe(false);
  });

  it("refuses a name the catalogue already uses", async () => {
    await seed("Cement Bag");
    const request = parseAction("add a product called Cement Bag at ₹450");
    const planned = await planAction(request!);

    expect(isProblem(planned)).toBe(true);
    if (!isProblem(planned)) return;
    expect(planned.problem).toContain("already in your catalogue");
    expect(planned.href).toBe("/catalogue/products-and-services");
  });

  it("refuses a tax rate the app does not offer, and lists the ones it does", async () => {
    const request = parseAction("add a product Rebar at 320, 15% gst");
    const planned = await planAction(request!);

    expect(isProblem(planned)).toBe(true);
    if (!isProblem(planned)) return;
    expect(planned.problem).toContain("15% is not one of the tax rates");
    expect(planned.problem).toContain("18%");
    // 12 and 28 are still on the picker for older items, and the list says so
    // rather than offering them as though they were current.
    expect(planned.problem).toContain("12%, 28% (deprecated)");
  });
});

describe("runPlan, for the catalogue", () => {
  it("saves nothing while the plan is only on screen", async () => {
    await plan("add a product called Cement Bag at ₹450");
    expect(readLiveItems()).toEqual([]);
  });

  it("checks the name again at the moment of saving, not only when planning", async () => {
    // The plan is on screen for as long as it takes to read it. Another tab can
    // add the same name in that time, and the catalogue treats two items with one
    // name as the same listing.
    const planned = await plan("add a product called Cement Bag at ₹450");
    putItemsOnServer(seeded("Cement Bag"));

    const result = await runPlan(planned);

    expect(result.ok).toBe(false);
    expect(result.message).toContain("waiting to be confirmed");
    // The one that was already there, and nothing beside it.
    expect(readLiveItems()).toHaveLength(1);
  });

  it("stamps the id and the created time when it saves, not when it plans", async () => {
    const planned = await plan("add a product called Cement Bag at ₹450");
    expect(planned.record).not.toHaveProperty("id");
    expect(planned.record).not.toHaveProperty("createdAt");

    const before = Date.now();
    await runPlan(planned);

    const [saved] = readLiveItems();
    expect(saved.id).toBeTruthy();
    expect(new Date(saved.createdAt).getTime()).toBeGreaterThanOrEqual(before);
  });

  it("puts the item in the catalogue once confirmed", async () => {
    const planned = await plan("add a product called Cement Bag at ₹450, hsn 2523, 18% gst");
    const result = await runPlan(planned);

    expect(result.ok).toBe(true);
    expect(result.message).toContain("Added the product “Cement Bag”");
    expect(result.href).toBe("/catalogue/products-and-services");

    const saved = readLiveItems();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      type: "product",
      item: "Cement Bag",
      sellingPrice: "450",
      taxRate: "18",
      hsn: "2523",
      showInOnlineStore: false,
    });
    expect(saved[0].id).toBeTruthy();
    expect(saved[0].createdAt).toBeTruthy();
  });

  it("keeps what is already in the catalogue", async () => {
    await seed("Steel Rod");
    const planned = await plan("add a product called Cement Bag at ₹450");
    await runPlan(planned);

    expect(readLiveItems().map((r) => r.item)).toEqual(["Steel Rod", "Cement Bag"]);
  });

  it("reminds you the code is still missing, after saving it anyway", async () => {
    // Saved without an HSN code on purpose: an item is worth having in the
    // catalogue before the code has been looked up, as long as nobody is left
    // thinking it is ready to invoice.
    const planned = await plan("add a service called Deep Cleaning");
    const result = await runPlan(planned);

    expect(result.ok).toBe(true);
    expect(result.message).toContain("no SAC code yet");
    expect(readLiveItems()).toHaveLength(1);
  });
});
