"use client";

/**
 * localStorage-backed item store, read through `useSyncExternalStore` so the
 * snapshot stays referentially stable and hydration matches the server render.
 *
 * Deleting an item stamps it with `deletedAt` and leaves it in the same list
 * rather than dropping it, so the Deleted tab can offer it back. Everything that
 * shows the catalogue — this page, the shop, the module count — reads
 * `useItems()` and never sees the stamped ones.
 */

import { useMemo, useSyncExternalStore } from "react";
import { toast } from "sonner";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";

const STORAGE_KEY = "taskpilot:goods-services:v1";

const EMPTY: GoodsServiceRecord[] = [];
const listeners = new Set<() => void>();

let cachedRaw: string | null = null;
let cachedAll: GoodsServiceRecord[] = EMPTY;
let cachedLive: GoodsServiceRecord[] = EMPTY;
let cachedDeleted: GoodsServiceRecord[] = EMPTY;

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** In the bin, as opposed to in the catalogue. */
function isDeleted(record: GoodsServiceRecord) {
  return typeof record.deletedAt === "string" && record.deletedAt !== "";
}

/**
 * Everything in storage, live and deleted alike.
 *
 * The split is done here, once per write, rather than in the hooks:
 * `useSyncExternalStore` compares snapshots by identity, so a `filter()` per
 * render would hand it a new array every time and never settle.
 */
function readAll(): GoodsServiceRecord[] {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return EMPTY;
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    let parsed: unknown = null;
    try {
      parsed = raw ? JSON.parse(raw) : null;
    } catch {
      parsed = null;
    }
    cachedAll = Array.isArray(parsed) ? (parsed as GoodsServiceRecord[]) : EMPTY;
    const live = cachedAll.filter((r) => !isDeleted(r));
    // An empty bin is the normal case; reuse the array rather than copy it.
    cachedLive = live.length === cachedAll.length ? cachedAll : live;
    cachedDeleted =
      live.length === cachedAll.length ? EMPTY : cachedAll.filter(isDeleted);
  }
  return cachedAll;
}

function liveSnapshot(): GoodsServiceRecord[] {
  readAll();
  return cachedLive;
}

function deletedSnapshot(): GoodsServiceRecord[] {
  readAll();
  return cachedDeleted;
}

function serverSnapshot(): GoodsServiceRecord[] {
  return EMPTY;
}

/** The catalogue: every item that has not been deleted. */
export function useItems(): GoodsServiceRecord[] {
  return useSyncExternalStore(subscribe, liveSnapshot, serverSnapshot);
}

/**
 * The same list, read outside React.
 *
 * For code that has to look at the catalogue without rendering it — the
 * assistant, which checks a name is free before it offers to add an item and
 * needs the whole list to write one back.
 */
export function readLiveItems(): GoodsServiceRecord[] {
  return liveSnapshot();
}

/** What the Deleted tab shows, newest deletion first. */
export function useDeletedItems(): GoodsServiceRecord[] {
  const deleted = useSyncExternalStore(subscribe, deletedSnapshot, serverSnapshot);
  // Sorted on the way out rather than in the snapshot, so the cached array keeps
  // the identity `useSyncExternalStore` needs.
  return useMemo(
    () => [...deleted].sort((a, b) => ((a.deletedAt ?? "") < (b.deletedAt ?? "") ? 1 : -1)),
    [deleted]
  );
}

/** Quota errors are named inconsistently across browsers. */
function isQuotaError(e: unknown) {
  if (!(e instanceof Error)) return false;
  // Chrome/Safari use the standard name; Firefox uses its own.
  return e.name === "QuotaExceededError" || e.name === "NS_ERROR_DOM_QUOTA_REACHED";
}

/** Persist and notify. Returns false — after a toast — when the write failed. */
function persist(records: GoodsServiceRecord[]) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch (e) {
    toast.error(
      isQuotaError(e)
        ? "Browser storage full — remove some files or use smaller ones"
        : "Could not save changes"
    );
    return false;
  }
  listeners.forEach((l) => l());
  return true;
}

/**
 * Persist the catalogue.
 *
 * `records` is the live list as the page has it — what is in the bin is added
 * back on the way to storage, so the Items tab never has to carry deleted rows
 * around just to avoid losing them.
 */
export function writeRecords(records: GoodsServiceRecord[]) {
  const deleted = deletedSnapshot();
  const live = records.filter((r) => !isDeleted(r));
  return persist(deleted.length === 0 ? live : [...live, ...deleted]);
}

/** Move items to the Deleted tab, where they can be restored or removed for good. */
export function softDeleteItems(ids: string[]) {
  const target = new Set(ids);
  const deletedAt = new Date().toISOString();
  return persist(
    readAll().map((r) => (target.has(r.id) ? { ...r, deletedAt } : r))
  );
}

/** Put items back in the catalogue, with everything they had when they left. */
export function restoreItems(ids: string[]) {
  const target = new Set(ids);
  return persist(
    readAll().map((r) => {
      if (!target.has(r.id)) return r;
      const next = { ...r };
      delete next.deletedAt;
      return next;
    })
  );
}

/** Remove items from storage for good — the one delete that cannot be undone. */
export function purgeItems(ids: string[]) {
  const target = new Set(ids);
  return persist(readAll().filter((r) => !target.has(r.id)));
}

export function generateId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
}
