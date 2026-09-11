"use client";

/**
 * Categories, groups and price lists — the three tabs beside Items.
 *
 * Each is a small named list kept in its own localStorage key, read the same way
 * the items are so the tabs update together without a reload. They are separate
 * keys rather than one blob so a long list of groups cannot push the catalogue
 * itself over the storage quota.
 */

import { createListStore } from "@/lib/marketplace/local-list-store";

/** A label for items, shared with the `category` field on an item. */
export interface Category {
  id: string;
  name: string;
  /** Optional note, the way the reference lists one beside each category. */
  description: string;
  createdAt: string;
}

/** A named bundle of items, for things sold or listed together. */
export interface Group {
  id: string;
  name: string;
  /** Optional note, listed beside the group the way the reference does. */
  description: string;
  /** Items in the group, by item id. Ids of deleted items are ignored on read. */
  itemIds: string[];
  createdAt: string;
}

/** A named adjustment applied to every item's selling price. */
export interface PriceList {
  id: string;
  name: string;
  /** Which way the adjustment moves the price. */
  direction: "increase" | "decrease";
  /** Off the selling price, or a flat rupee amount. */
  mode: "percentage" | "amount";
  /** The number itself, kept as typed so a half-entered value survives. */
  value: string;
  createdAt: string;
}

// ---------------------------------------------------------------------------

// All three tabs keep the same shape of list, so the subscription, the parse
// cache and the quota handling come from one place.
const categories = createListStore<Category>("taskpilot:goods-services:categories:v1");
const groups = createListStore<Group>("taskpilot:goods-services:groups:v1");
const priceLists = createListStore<PriceList>(
  "taskpilot:goods-services:price-lists:v1"
);

export const useCategories = categories.use;
export const writeCategories = categories.write;

export const useGroups = groups.use;
export const writeGroups = groups.write;

export const usePriceLists = priceLists.use;
export const writePriceLists = priceLists.write;

// ---------------------------------------------------------------------------

/** Whether a name is already taken, ignoring case and surrounding spaces. */
export function nameExists(
  rows: { id: string; name: string }[],
  name: string,
  exceptId?: string | null
) {
  const wanted = name.trim().toLowerCase();
  return rows.some(
    (row) => row.id !== exceptId && row.name.trim().toLowerCase() === wanted
  );
}

/**
 * What a price list makes of one selling price. Null when the list has no usable
 * number in it, so a half-filled rule shows nothing rather than a wrong price.
 *
 * A decrease stops at zero: an 80% cut off a small price is a discount, not a
 * debt the seller owes the buyer.
 */
export function adjustedPrice(base: number, list: PriceList): number | null {
  const value = Number(list.value);
  if (!Number.isFinite(value) || list.value.trim() === "") return null;
  const delta = list.mode === "percentage" ? (base * value) / 100 : value;
  const next = list.direction === "increase" ? base + delta : base - delta;
  return Math.max(0, next);
}

/** The rule in words, e.g. "10% above selling price". */
export function priceListRule(list: PriceList): string {
  const amount = list.mode === "percentage" ? `${list.value || "0"}%` : `₹${list.value || "0"}`;
  return `${amount} ${list.direction === "increase" ? "above" : "below"} selling price`;
}
