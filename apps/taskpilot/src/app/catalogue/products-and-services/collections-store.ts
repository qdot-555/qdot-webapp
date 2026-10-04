"use client";

/**
 * Categories, groups and price lists — the three tabs beside Items.
 *
 * Kept on the server (`/api/catalogue/collections`) beside the items, and held
 * in memory here the same way `items-store.ts` holds those: one load brings all
 * three, a write shows at once and its difference goes to the server behind it,
 * tagged with the workspace it was made in and the `updatedAt` last seen of
 * each row. The rules the two stores share are in `@/lib/catalogue/sync-client`.
 *
 * Each list used to live in its own localStorage key. What is still there is
 * only copied up when someone with edit rights says so, from the banner above
 * the tabs — see `importLegacyCollections`.
 */

import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { API } from "@/lib/api-paths";
import {
  CatalogueSync,
  legacyDecided,
  markLegacy,
  readBatchResult,
  readJson,
  readLegacyList,
  WORKSPACE_SWITCHED_EVENT,
} from "@/lib/catalogue/sync-client";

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

/** The server's name for each list (`catalogue_collections.kind`). */
export type CollectionKind = "category" | "group" | "price_list";
const KINDS: CollectionKind[] = ["category", "group", "price_list"];

type Row = { id: string };
type Lists = Record<CollectionKind, Row[]>;

/** Where each list lived before it moved to the server. Read, never written. */
const LEGACY_KEYS: Record<CollectionKind, string> = {
  category: "taskpilot:goods-services:categories:v1",
  group: "taskpilot:goods-services:groups:v1",
  price_list: "taskpilot:goods-services:price-lists:v1",
};
/** Per workspace: whether the browser's lists were imported there or dismissed. */
const LEGACY_DECISIONS_KEY = "taskpilot:goods-services:collections:legacy-decisions";

const CONFLICT_MESSAGE = "Someone else changed this list; showing the latest.";

export type CollectionsStatus = "idle" | "loading" | "ready" | "error";

/** Lists only this browser has, offered for import into the workspace on screen. */
export interface LegacyCollectionsOffer {
  workspaceId: string;
  workspaceName: string;
  lists: Lists;
  count: number;
}

const EMPTY: Row[] = [];
const NO_LISTS: Lists = { category: EMPTY, group: EMPTY, price_list: EMPTY };
const listeners = new Set<() => void>();

let status: CollectionsStatus = "idle";
let workspaceId: string | null = null;
let workspaceName = "";
let canEdit = false;
let lists: Lists = NO_LISTS;
/** Each row's `updatedAt` on the server, sent back as `baseUpdatedAt`. */
const versions = new Map<string, string>();
let legacyOffer: LegacyCollectionsOffer | null = null;
let listening = false;

const sync = new CatalogueSync(fetchCollections);

function notify() {
  listeners.forEach((l) => l());
}

function setList(kind: CollectionKind, rows: Row[]) {
  lists = { ...lists, [kind]: rows.length === 0 ? EMPTY : rows };
  notify();
}

function forgetWorkspace() {
  sync.reset();
  status = "idle";
  workspaceId = null;
  workspaceName = "";
  canEdit = false;
  lists = NO_LISTS;
  versions.clear();
  legacyOffer = null;
  notify();
}

function startListening() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener(WORKSPACE_SWITCHED_EVENT, () => {
    // As with the items: nothing of the old workspace's shows or saves here.
    forgetWorkspace();
    void sync.load();
  });
}

async function fetchCollections(gen: number, quiet: boolean) {
  if (!quiet) {
    status = "loading";
    notify();
  }
  const writesAtStart = sync.writes;
  try {
    const body = await readJson(
      await fetch(API.CATALOGUE_COLLECTIONS, { credentials: "same-origin", cache: "no-store" })
    );
    // Older than a save made while it was in flight, finished or not.
    if (!sync.isCurrent(gen) || sync.pending > 0 || sync.writes !== writesAtStart) return;
    workspaceId = body.workspaceId ?? null;
    workspaceName = typeof body.workspaceName === "string" ? body.workspaceName : "";
    canEdit = body.permissions?.edit === true;
    versions.clear();
    for (const [id, at] of Object.entries(body.versions ?? {})) {
      if (typeof at === "string") versions.set(id, at);
    }
    const next = { ...NO_LISTS };
    for (const kind of KINDS) {
      const rows = body.collections?.[kind];
      if (Array.isArray(rows) && rows.length > 0) next[kind] = rows;
    }
    lists = next;
    status = "ready";
    legacyOffer = computeLegacyOffer();
    notify();
  } catch (e) {
    if (!sync.isCurrent(gen) || quiet) return;
    lists = NO_LISTS;
    status = "error";
    notify();
    toast.error(e instanceof Error ? e.message : "Could not load categories, groups and price lists");
  }
}

/** Load the three lists if they have not been yet. */
export function ensureCollectionsLoaded(): Promise<void> {
  startListening();
  if (status === "ready") return Promise.resolve();
  return sync.load();
}

/** Start over, as a fresh page load would. Only for tests. */
export function __resetCollectionsStoreForTests() {
  forgetWorkspace();
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  void ensureCollectionsLoaded();
  return () => {
    listeners.delete(onChange);
  };
}

interface Batch {
  upserts?: Row[];
  remove?: string[];
  order?: string[];
  importOnly?: boolean;
}

async function send(kind: CollectionKind, batch: Batch, gen: number, tag: string | null) {
  const upserts = batch.upserts ?? [];
  const remove = batch.remove ?? [];
  const result = readBatchResult(
    await readJson(
      await fetch(API.CATALOGUE_COLLECTIONS_BATCH, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: tag ?? undefined,
          kind,
          upserts,
          // Removes carry the version too, so one from a stale tab is refused.
          baseUpdatedAt: Object.fromEntries([
            ...upserts.map((r) => [r.id, versions.get(r.id) ?? null]),
            ...remove.filter((id) => versions.has(id)).map((id) => [id, versions.get(id)]),
          ]),
          remove,
          order: batch.order,
          importOnly: batch.importOnly,
        }),
      })
    )
  );
  if (!sync.isCurrent(gen)) return;
  for (const [id, at] of Object.entries(result.saved)) versions.set(id, at);
  remove.forEach((id) => {
    if (!result.conflicts.includes(id)) versions.delete(id);
  });
  if (result.conflicts.length > 0) {
    toast.error(CONFLICT_MESSAGE);
    sync.markStale();
  }
}

function enqueue(kind: CollectionKind, batch: Batch) {
  // The workspace the change was made in, not whichever is active when it goes.
  const tag = workspaceId;
  return sync.enqueue((gen) => send(kind, batch, gen, tag));
}

/** Show `rows` now and send the difference. False — after a toast — when nothing could be saved. */
function write(kind: CollectionKind, rows: Row[]): boolean {
  if (status !== "ready") {
    toast.error(
      status === "error"
        ? "This list did not load, so nothing was saved. Refresh the page and try again."
        : "Still loading. Try again in a moment."
    );
    return false;
  }
  const prevRows = lists[kind];
  const prev = new Map(prevRows.map((r) => [r.id, r]));
  const nextIds = new Set(rows.map((r) => r.id));
  const upserts = rows.filter((r) => {
    const before = prev.get(r.id);
    return before !== r && (!before || JSON.stringify(before) !== JSON.stringify(r));
  });
  const remove = prevRows.filter((r) => !nextIds.has(r.id)).map((r) => r.id);
  const orderChanged =
    rows.length !== prevRows.length || rows.some((r, i) => prevRows[i]?.id !== r.id);
  if (upserts.length === 0 && remove.length === 0 && !orderChanged) return true;

  setList(kind, rows);
  void enqueue(kind, { upserts, remove, order: orderChanged ? rows.map((r) => r.id) : undefined });
  return true;
}

function listStore<T extends Row>(kind: CollectionKind) {
  const snapshot = () => lists[kind] as T[];
  const serverSnapshot = () => EMPTY as T[];
  // Declared, rather than an inline arrow, so the hook rules can see it is one.
  function useRows(): T[] {
    return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  }
  return { use: useRows, write: (rows: T[]) => write(kind, rows), read: snapshot };
}

const categories = listStore<Category>("category");
const groups = listStore<Group>("group");
const priceLists = listStore<PriceList>("price_list");

export const useCategories = categories.use;
export const writeCategories = categories.write;

export const useGroups = groups.use;
export const writeGroups = groups.write;

export const usePriceLists = priceLists.use;
export const writePriceLists = priceLists.write;

// --- What this browser kept before the lists moved to the server --------------

function computeLegacyOffer(): LegacyCollectionsOffer | null {
  if (status !== "ready" || !workspaceId || !canEdit || typeof window === "undefined") return null;
  if (legacyDecided(LEGACY_DECISIONS_KEY, workspaceId)) return null;
  const offered = { ...NO_LISTS };
  let count = 0;
  for (const kind of KINDS) {
    const here = new Set(lists[kind].map((r) => r.id));
    offered[kind] = readLegacyList<Row>(LEGACY_KEYS[kind]).filter((r) => !here.has(r.id));
    count += offered[kind].length;
  }
  return count > 0 ? { workspaceId, workspaceName, lists: offered, count } : null;
}

/** Categories, groups and price lists this browser still has, when there are any. */
export function useLegacyCollectionsOffer(): LegacyCollectionsOffer | null {
  return useSyncExternalStore(
    subscribe,
    () => legacyOffer,
    () => null
  );
}

/**
 * Copy the lists this browser kept into the workspace on screen — only because
 * someone asked to. Each keeps its order and goes after what is there; a row
 * already on the server is left alone. The browser's copy is never deleted.
 */
export async function importLegacyCollections(): Promise<boolean> {
  const offer = legacyOffer;
  if (!offer || status !== "ready" || offer.workspaceId !== workspaceId) return false;
  legacyOffer = null;

  const saves: Promise<boolean>[] = [];
  for (const kind of KINDS) {
    const rows = offer.lists[kind];
    if (rows.length === 0) continue;
    setList(kind, [...lists[kind], ...rows]);
    saves.push(enqueue(kind, { upserts: rows, order: rows.map((r) => r.id), importOnly: true }));
  }
  const ok = (await Promise.all(saves)).every(Boolean);
  if (!ok) return false;

  markLegacy(LEGACY_DECISIONS_KEY, offer.workspaceId, "imported");
  toast.success(`Imported into ${offer.workspaceName || "this workspace"}`);
  if (workspaceId === offer.workspaceId && sync.pending === 0) await sync.load(true);
  return true;
}

/** Stop offering the browser's lists to this workspace. They stay in the browser. */
export function dismissLegacyCollections() {
  if (!legacyOffer) return;
  markLegacy(LEGACY_DECISIONS_KEY, legacyOffer.workspaceId, "dismissed");
  legacyOffer = computeLegacyOffer();
  notify();
}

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
