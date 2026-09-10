import { DEFAULT_TAX_RATE, deriveAmounts } from "@/lib/tax-rates";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";
import type { CartLines } from "./cart-store";

export interface Amounts {
  taxable: number;
  tax: number;
  total: number;
}

/**
 * A money field as it was saved. Null for a field left blank, which is not the
 * same as a zero: `Number("")` is `0`, and taking that at face value is how a
 * price breakdown ends up reading "₹0.00 + ₹0.00 = ₹200.00".
 */
function amount(value: string | undefined): number | null {
  if (!value || !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * What one unit costs a buyer.
 *
 * Records saved through the form already carry the invoice amounts, so those
 * are used as-is; older records only have a selling price and tax rate, which
 * the same helper the form uses can split. Null means the seller never put a
 * price on it — the shop says so rather than showing a zero.
 *
 * The total is what the buyer pays, so the parts are made to add up to it: a
 * taxable value that was never filled in is worked back out of the total rather
 * than shown as nothing.
 */
export function unitAmounts(record: GoodsServiceRecord): Amounts | null {
  const total = amount(record.total);
  if (total !== null) {
    const tax = amount(record.tax) ?? 0;
    const taxable = amount(record.taxableValue);
    return {
      // A zero taxable value on a priced item is the form's default left
      // untouched, not a seller saying the goods are worth nothing.
      taxable: taxable !== null && (taxable > 0 || total === 0) ? taxable : total - tax,
      tax,
      total,
    };
  }

  const derived = deriveAmounts(
    record.sellingPrice ?? "",
    record.sellingPriceTaxMode ?? "without",
    record.taxRate ?? DEFAULT_TAX_RATE
  );
  if (!derived) return null;

  return {
    taxable: Number(derived.taxableValue),
    tax: Number(derived.tax),
    total: Number(derived.total),
  };
}

/** A discount as the seller set it: a percentage, or a flat rupee amount. */
export interface InvoiceDiscount {
  value: number;
  mode: "percentage" | "amount";
}

/**
 * The discount the seller recorded against an item. Null when there is none.
 *
 * It is stated, never applied. The price on a record is what the buyer is asked
 * for, and the discount is what the seller takes off when they raise the
 * invoice — so there is no earlier, higher price on the record to strike
 * through. Dividing one back out of the price, as this used to, put an M.R.P. on
 * the card that the seller never set and a saving beside it that the buyer was
 * never actually given.
 */
export function invoiceDiscount(
  record: GoodsServiceRecord
): InvoiceDiscount | null {
  const value = Number(record.discount ?? "");
  if (!Number.isFinite(value) || value <= 0) return null;
  return {
    value,
    mode: record.discountMode === "amount" ? "amount" : "percentage",
  };
}

/**
 * Whether a buyer gets to see an item at all.
 *
 * Reaching the shop is opt-in: an item stays in the catalogue until the seller
 * promotes it, so a half-priced draft cannot be bought by accident. Marking it
 * not for sale overrides the promotion rather than competing with it.
 *
 * The flag is read strictly, so a record from before promotion existed counts as
 * unpromoted — the seller decides what goes on the shelf, not the migration.
 */
export function isBuyable(record: GoodsServiceRecord): boolean {
  return record.showInOnlineStore === true && record.notForSale !== true;
}

/**
 * Why an item is missing from the shop, for the catalogue to show beside it.
 * Null when it is on sale, which needs no label — that is the normal case.
 */
export function shopStatusLabel(record: GoodsServiceRecord): string | null {
  if (record.notForSale === true) return "Not for sale";
  if (record.showInOnlineStore !== true) return "Not promoted";
  return null;
}

export interface CartLine {
  record: GoodsServiceRecord;
  quantity: number;
  /** What one unit costs, so a line can show "2 × ₹118.00". */
  unit: Amounts;
  /** The unit amounts times the quantity. */
  amounts: Amounts;
}

/**
 * Cart contents in catalogue order, so the list does not reshuffle as
 * quantities change. Ids whose item has since been deleted are dropped.
 */
export function buildCartLines(
  records: GoodsServiceRecord[],
  lines: CartLines
): CartLine[] {
  const cart: CartLine[] = [];
  for (const record of records) {
    const quantity = lines[record.id];
    if (!quantity || !isBuyable(record)) continue;
    const unit = unitAmounts(record) ?? { taxable: 0, tax: 0, total: 0 };
    cart.push({
      record,
      quantity,
      unit,
      amounts: {
        taxable: unit.taxable * quantity,
        tax: unit.tax * quantity,
        total: unit.total * quantity,
      },
    });
  }
  return cart;
}

export interface CartTotals extends Amounts {
  /** Distinct items, e.g. "3 items" in the cart. */
  items: number;
  /** Every unit across those items. */
  units: number;
}

export function cartTotals(lines: CartLine[]): CartTotals {
  return lines.reduce<CartTotals>(
    (sum, line) => ({
      items: sum.items + 1,
      units: sum.units + line.quantity,
      taxable: sum.taxable + line.amounts.taxable,
      tax: sum.tax + line.amounts.tax,
      total: sum.total + line.amounts.total,
    }),
    { items: 0, units: 0, taxable: 0, tax: 0, total: 0 }
  );
}

/**
 * Plain-text order, for a buyer who wants to send it on to the seller.
 *
 * The unit price is spelled out beside the quantity so the seller can check the
 * arithmetic without opening the catalogue.
 */
export function orderSummary(lines: CartLine[]): string {
  const totals = cartTotals(lines);
  const rows = lines.map(
    (line) =>
      `${line.quantity} × ${line.record.item} @ ${line.unit.total.toFixed(2)} — ${line.amounts.total.toFixed(2)}`
  );
  return [
    ...rows,
    `Taxable value: ${totals.taxable.toFixed(2)}`,
    `Tax: ${totals.tax.toFixed(2)}`,
    `Total: ${totals.total.toFixed(2)}`,
  ].join("\n");
}

/** How the buyer can reorder the grid. */
export type ShopSort = "newest" | "price-asc" | "price-desc" | "name";

export const shopSortOptions: { value: ShopSort; label: string }[] = [
  { value: "newest", label: "Newest first" },
  { value: "price-asc", label: "Price: low to high" },
  { value: "price-desc", label: "Price: high to low" },
  { value: "name", label: "Name: A to Z" },
];

/**
 * Reorder the grid without touching the stored catalogue.
 *
 * Unpriced items sort last in both price directions — they have no number to
 * compare, and burying them keeps the priced ones where a buyer looks first.
 */
export function sortShopItems(
  records: GoodsServiceRecord[],
  sort: ShopSort
): GoodsServiceRecord[] {
  const copy = [...records];
  switch (sort) {
    case "name":
      return copy.sort((a, b) =>
        a.item.localeCompare(b.item, undefined, { sensitivity: "base" })
      );
    case "price-asc":
    case "price-desc":
      return copy.sort((a, b) => {
        const left = unitAmounts(a)?.total;
        const right = unitAmounts(b)?.total;
        if (left === undefined || right === undefined) {
          if (left === right) return 0;
          return left === undefined ? 1 : -1;
        }
        return sort === "price-asc" ? left - right : right - left;
      });
    default:
      // Compared rather than tested, so two items saved in the same millisecond
      // come out equal and keep catalogue order. Answering -1 both ways round,
      // as `a < b ? 1 : -1` does, lets the sort put them in any order it likes.
      return copy.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
}
