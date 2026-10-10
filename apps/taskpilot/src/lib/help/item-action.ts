/**
 * "Add a product called Cement Bag at ₹450" — the catalogue half of the
 * assistant's actions.
 *
 * Kept out of `run-action.ts` for two reasons. One, that file calls the API
 * routes directly, and this does not: Products & Services writes go through the
 * catalogue's client store (which saves to the server behind the screen), and
 * the store is imported when it is needed rather than at the top of a module
 * that also runs on the server. Two, an item
 * has twenty-odd fields and only a handful of them can honestly come out of a
 * sentence — the rules about which is which are worth their own file.
 *
 * What is filled in is what was said. A price nobody quoted, a tax rate nobody
 * picked and an HSN code nobody looked up are left blank, and the plan says so in
 * as many words, because a catalogue that quietly invented an HSN code would put
 * a wrong figure on a real invoice. Everything else comes from the item form's own
 * defaults, including `showInOnlineStore: false` — a new item belongs in the
 * catalogue and nowhere else until the seller promotes it.
 */

import { deriveAmounts, TAX_RATE_GROUPS, TAX_RATE_VALUES } from "@/lib/tax-rates";
import {
  goodsServiceFormDefaults,
  type GoodsServiceRecord,
} from "@/lib/validations/goods-service";
import type { CreateItemRequest } from "@/lib/help/actions";
import type { ActionResult, ActionRow, PlanProblem } from "@/lib/help/run-action";

export interface CreateItemPlan {
  kind: "create-item";
  title: string;
  rows: ActionRow[];
  note: string;
  confirmLabel: string;
  /**
   * The item as it would be saved, minus the two fields that are only true at the
   * moment of saving. `createdAt` has to be when it was created, not when it was
   * described, and the id is minted next to the write so a plan that is never
   * confirmed never spends one.
   */
  record: Omit<GoodsServiceRecord, "id" | "createdAt">;
  /** Pulled out for the message afterwards, which reads better with them. */
  itemName: string;
  itemType: "product" | "service";
  /** True when no HSN or SAC code was said, which the result mentions again. */
  missingCode: boolean;
}

const CATALOGUE = {
  href: "/catalogue/products-and-services",
  linkLabel: "Open Products & Services",
};

/**
 * The rates the Tax % picker offers, in the order it offers them.
 *
 * The deprecated ones are named as deprecated. They are still on the picker
 * because older items carry them, but a list that offers "12%" flat alongside
 * the current rates reads as advice to use it, and this ends up on invoices.
 */
function ratesOnOffer(): string {
  const say = (group: (typeof TAX_RATE_GROUPS)[number]) => {
    const rates = group.rates.map((rate) => `${rate}%`).join(", ");
    return /deprecated/i.test(group.label) ? `${rates} (deprecated)` : rates;
  };
  return TAX_RATE_GROUPS.map(say).join(", ");
}

const NOT_GIVEN = "Not given";

/** Rupees the way the catalogue prints them, so the plan matches the page. */
function rupees(amount: string): string {
  return `₹${Number(amount).toFixed(2)}`;
}

/** The store, loaded when it is wanted — it only exists in a browser. */
async function store() {
  return import("@/app/catalogue/products-and-services/items-store");
}

async function duplicates() {
  return import("@/app/catalogue/products-and-services/duplicates");
}

/**
 * What would be saved, and what would be left blank.
 *
 * Reads the catalogue to check the name is free, and nothing else. Two items
 * with one name are the same listing to a buyer, and the catalogue already
 * flags them as duplicates — so it refuses here rather than making one.
 */
export async function planItem(
  request: CreateItemRequest
): Promise<CreateItemPlan | PlanProblem> {
  const { ensureItemsLoaded, readLiveItems } = await store();
  const { nameTaken } = await duplicates();

  await ensureItemsLoaded();
  const existing = readLiveItems();
  if (nameTaken(existing, request.name)) {
    return {
      problem: `“${request.name}” is already in your catalogue. Open Products & Services to change the one that is there, or give this one a different name.`,
      ...CATALOGUE,
    };
  }

  // A rate that is not on the picker cannot be set on an item, and rounding it
  // to the nearest one it does have would change what the buyer is charged.
  if (request.taxRate && !TAX_RATE_VALUES.includes(request.taxRate)) {
    return {
      problem: `${request.taxRate}% is not one of the tax rates this app offers. They are: ${ratesOnOffer()}. Say one of those, or leave the tax out and set it on the item.`,
      ...CATALOGUE,
    };
  }

  const taxRate = request.taxRate ?? goodsServiceFormDefaults.taxRate;
  const taxMode = request.priceIncludesTax ? "with" : "without";
  const price = request.price ?? "";
  const amounts = price ? deriveAmounts(price, taxMode, taxRate) : null;

  const record: Omit<GoodsServiceRecord, "id" | "createdAt"> = {
    ...goodsServiceFormDefaults,
    type: request.type,
    item: request.name,
    sellingPrice: price,
    sellingPriceTaxMode: taxMode,
    taxRate,
    primaryUnit: request.unit ?? "",
    hsn: request.hsn ?? "",
    category: request.category ?? "",
    ...(amounts ?? {}),
  };

  const rows: ActionRow[] = [
    { label: "Type", value: request.type === "service" ? "Service" : "Product" },
    { label: "Name", value: request.name },
    {
      label: "Selling price",
      value: price
        ? `${rupees(price)} ${request.priceIncludesTax ? "including tax" : "before tax"}`
        : NOT_GIVEN,
    },
    {
      label: "Tax rate",
      value: request.taxRate ? `${request.taxRate}%` : "0% — you did not say",
    },
    {
      label: request.type === "service" ? "SAC code" : "HSN code",
      value: request.hsn ?? `${NOT_GIVEN} — add it before you invoice this`,
    },
  ];
  if (request.unit) rows.push({ label: "Unit", value: request.unit });
  if (request.category) rows.push({ label: "Category", value: request.category });

  return {
    kind: "create-item",
    title: request.type === "service" ? "Add a service" : "Add a product",
    rows,
    note:
      "This saves it in Catalogue → Products & Services, which is saved to your workspace, so everyone with access to the catalogue sees it. It stays out of the online shop until you switch on Show in online store. Everything not listed above is left blank. Nothing is saved until you confirm.",
    confirmLabel: request.type === "service" ? "Add service" : "Add product",
    record,
    itemName: request.name,
    itemType: request.type,
    missingCode: !request.hsn,
  };
}

/** Saves it. Called only after Confirm. */
export async function runItem(plan: CreateItemPlan): Promise<ActionResult> {
  const { ensureItemsLoaded, reloadItems, readLiveItems, writeRecords, generateId } = await store();
  const { nameTaken } = await duplicates();

  await ensureItemsLoaded();
  // Fetched again rather than trusting the copy the plan saw: someone else may
  // have added to the catalogue while the plan was on screen.
  await reloadItems({ quiet: true });
  const existing = readLiveItems();

  // Checked again, against the catalogue as it is now. The plan checked it when it
  // was written, and in between somebody could have added the same name in another
  // tab — the plan is on screen for as long as it takes to read it.
  if (nameTaken(existing, plan.itemName)) {
    return {
      ok: false,
      message: `“${plan.itemName}” is in your catalogue now — it was added while this was waiting to be confirmed. Nothing was saved, so there is still only one of it.`,
      ...CATALOGUE,
    };
  }

  const record: GoodsServiceRecord = {
    ...plan.record,
    id: generateId(),
    createdAt: new Date().toISOString(),
  };

  const saved = writeRecords([...existing, record]);
  if (!saved) {
    return {
      ok: false,
      message:
        "The catalogue has not loaded, so nothing was saved. Refresh the page and try again.",
      ...CATALOGUE,
    };
  }

  const noun = plan.itemType === "service" ? "service" : "product";
  const code = plan.itemType === "service" ? "SAC" : "HSN";
  return {
    ok: true,
    message: plan.missingCode
      ? `Added the ${noun} “${plan.itemName}” to Products & Services. It has no ${code} code yet, so fill that in before you put it on an invoice.`
      : `Added the ${noun} “${plan.itemName}” to Products & Services.`,
    ...CATALOGUE,
  };
}
