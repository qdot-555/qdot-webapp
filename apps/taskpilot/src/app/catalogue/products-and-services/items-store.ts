"use client";

/**
 * The Products & Services catalogue, kept on the server (`/api/catalogue/entries`)
 * and held in memory here, read through `useSyncExternalStore` so the snapshot
 * stays referentially stable and hydration matches the server render.
 *
 * Writes keep the synchronous shape the screens were built around: the change
 * shows at once, and a diff against what was there goes to the server behind
 * it. If the server refuses, a toast says so and the list is reloaded, so the
 * screen never keeps showing something that was not saved.
 *
 * Deleting an item stamps it with `deletedAt` and leaves it in the same list
 * rather than dropping it, so the Deleted tab can offer it back. Everything that
 * shows the catalogue — this page, the shop, the module count — reads
 * `useItems()` and never sees the stamped ones.
 *
 * Every save carries the workspace it was loaded for and, per record, the
 * `updatedAt` last seen (`baseUpdatedAt`; null for a new one), so the server can
 * refuse a save meant for another workspace or made from a stale copy. The
 * rules shared with the categories store are in `@/lib/catalogue/sync-client`.
 *
 * The catalogue used to live in this browser's localStorage. What is still
 * there is only copied up when someone with edit rights says so, from the
 * banner on the Items tab — see `importLegacyItems`.
 */

import { useMemo, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { API } from "@/lib/api-paths";
import {
  CatalogueSync,
  CONFLICT_MESSAGE,
  legacyDecided,
  markLegacy,
  readBatchResult,
  readJson,
  readLegacyList,
  WORKSPACE_SWITCHED_EVENT,
} from "@/lib/catalogue/sync-client";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";

export { WORKSPACE_SWITCHED_EVENT };

/** Where the catalogue lived before it moved to the server. Read, never written. */
const LEGACY_KEY = "taskpilot:goods-services:v1";
/**
 * Set by the automatic copy an earlier version made, to the workspace it went
 * to. Still honoured, so that workspace is not offered the same items again.
 */
const LEGACY_IMPORTED_KEY = "taskpilot:goods-services:v1:imported-to";
/** Per workspace: whether the browser's list was imported there or dismissed. */
const LEGACY_DECISIONS_KEY = "taskpilot:goods-services:v1:legacy-decisions";

/** Keeps each request under the server's limit, with room for the JSON around it. */
const BATCH_BYTES = 3 * 1024 * 1024;
/** Under the server's 5000 records a save, however small each one is. */
const BATCH_RECORDS = 2000;

export type ItemsStatus = "idle" | "loading" | "ready" | "error";

export interface CataloguePermissions {
  view: boolean;
  edit: boolean;
  purge: boolean;
}

/** Items only this browser has, offered for import into the workspace on screen. */
export interface LegacyItemsOffer {
  workspaceId: string;
  workspaceName: string;
  records: GoodsServiceRecord[];
}

const EMPTY: GoodsServiceRecord[] = [];
const NO_PERMISSIONS: CataloguePermissions = { view: false, edit: false, purge: false };
const listeners = new Set<() => void>();

let status: ItemsStatus = "idle";
let workspaceId: string | null = null;
let workspaceName = "";
let permissions: CataloguePermissions = NO_PERMISSIONS;
let cachedAll: GoodsServiceRecord[] = EMPTY;
let cachedLive: GoodsServiceRecord[] = EMPTY;
let cachedDeleted: GoodsServiceRecord[] = EMPTY;
/** Each item's `updatedAt` on the server, sent back as `baseUpdatedAt`. */
const versions = new Map<string, string>();
let legacyOffer: LegacyItemsOffer | null = null;
let listening = false;

const sync = new CatalogueSync(fetchItems);

function notify() {
  listeners.forEach((l) => l());
}

/** In the bin, as opposed to in the catalogue. */
function isDeleted(record: GoodsServiceRecord) {
  return typeof record.deletedAt === "string" && record.deletedAt !== "";
}

/**
 * Replace the list and re-split it.
 *
 * The split is done here, once per write, rather than in the hooks:
 * `useSyncExternalStore` compares snapshots by identity, so a `filter()` per
 * render would hand it a new array every time and never settle.
 */
function setAll(records: GoodsServiceRecord[]) {
  cachedAll = records.length === 0 ? EMPTY : records;
  const live = cachedAll.filter((r) => !isDeleted(r));
  // An empty bin is the normal case; reuse the array rather than copy it.
  cachedLive = live.length === cachedAll.length ? cachedAll : live;
  cachedDeleted = live.length === cachedAll.length ? EMPTY : cachedAll.filter(isDeleted);
  notify();
}

function setStatus(next: ItemsStatus) {
  status = next;
  notify();
}

/** Drop everything that belonged to the workspace on screen, saves included. */
function forgetWorkspace() {
  sync.reset();
  status = "idle";
  workspaceId = null;
  workspaceName = "";
  permissions = NO_PERMISSIONS;
  versions.clear();
  legacyOffer = null;
  setAll(EMPTY);
}

function startListening() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener(WORKSPACE_SWITCHED_EVENT, () => {
    // The old workspace's items must not show, or be saved, under the new one.
    // Queued saves are dropped; one already on its way carries the old
    // workspace's id, so the server refuses it.
    forgetWorkspace();
    void reloadItems();
  });
  // Someone else may have changed the catalogue while this tab was in the
  // background; pick it up when the tab comes back, unless a save is in flight.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && status === "ready" && sync.pending === 0) {
      void reloadItems({ quiet: true });
    }
  });
}

async function fetchItems(gen: number, quiet: boolean) {
  if (!quiet) setStatus("loading");
  const writesAtStart = sync.writes;
  try {
    const body = await readJson(
      await fetch(API.CATALOGUE_ITEMS, { credentials: "same-origin", cache: "no-store" })
    );
    // Started before a workspace switch, so this is the old workspace's list.
    if (!sync.isCurrent(gen)) return;
    // A save queued while this was in flight is newer than what came back,
    // whether it is still going or already done.
    if (sync.pending > 0 || sync.writes !== writesAtStart) return;
    workspaceId = body.workspaceId ?? null;
    workspaceName = typeof body.workspaceName === "string" ? body.workspaceName : "";
    permissions = body.permissions ?? NO_PERMISSIONS;
    versions.clear();
    for (const [id, at] of Object.entries(body.versions ?? {})) {
      if (typeof at === "string") versions.set(id, at);
    }
    setAll(Array.isArray(body.items) ? body.items : EMPTY);
    status = "ready";
    refreshLegacyOffer();
  } catch (e) {
    if (!sync.isCurrent(gen)) return;
    if (!quiet) {
      setAll(EMPTY);
      setStatus("error");
      toast.error(e instanceof Error ? e.message : "Could not load the catalogue");
    }
  }
}

/** Load the catalogue if it has not been yet. Resolves once it is ready (or failed). */
export function ensureItemsLoaded(): Promise<void> {
  startListening();
  if (status === "ready") return Promise.resolve();
  return sync.load();
}

/** Fetch it again — after a workspace switch, or when a save was refused. */
export function reloadItems({ quiet = false }: { quiet?: boolean } = {}): Promise<void> {
  return sync.load(quiet);
}

/**
 * Items were saved by something other than this store (the invoice editor
 * adds products straight to the server). Pick them up if the list is loaded;
 * if not, the next visit loads it anyway.
 */
export function itemsChangedElsewhere(): void {
  if (status === "ready") void reloadItems({ quiet: true });
}

/** Start over, as a fresh page load would. Only for tests. */
export function __resetItemsStoreForTests() {
  forgetWorkspace();
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  void ensureItemsLoaded();
  return () => {
    listeners.delete(onChange);
  };
}

function liveSnapshot(): GoodsServiceRecord[] {
  return cachedLive;
}

function deletedSnapshot(): GoodsServiceRecord[] {
  return cachedDeleted;
}

function serverSnapshot(): GoodsServiceRecord[] {
  return EMPTY;
}

/** The catalogue: every item that has not been deleted. */
export function useItems(): GoodsServiceRecord[] {
  return useSyncExternalStore(subscribe, liveSnapshot, serverSnapshot);
}

/** Whether the catalogue has arrived, so a screen can tell "loading" from "empty". */
export function useItemsStatus(): ItemsStatus {
  return useSyncExternalStore(
    subscribe,
    () => status,
    () => "idle" as ItemsStatus
  );
}

/** Items this browser still has from before, when there are any to offer. */
export function useLegacyItemsOffer(): LegacyItemsOffer | null {
  return useSyncExternalStore(
    subscribe,
    () => legacyOffer,
    () => null
  );
}

/**
 * The same list, read outside React.
 *
 * For code that has to look at the catalogue without rendering it — the
 * assistant, which checks a name is free before it offers to add an item and
 * needs the whole list to write one back. Call `ensureItemsLoaded()` first.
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

interface Batch {
  upserts?: GoodsServiceRecord[];
  order?: string[];
  purge?: string[];
  /** Ids being taken out of the Deleted tab, so the server knows it is meant. */
  restore?: string[];
  importOnly?: boolean;
}

/** Split the upserts so no one request carries more than `BATCH_BYTES` or `BATCH_RECORDS`. */
function chunk(upserts: GoodsServiceRecord[], sizes: number[]): GoodsServiceRecord[][] {
  const chunks: GoodsServiceRecord[][] = [];
  let current: GoodsServiceRecord[] = [];
  let bytes = 0;
  upserts.forEach((record, i) => {
    if (current.length > 0 && (bytes + sizes[i] > BATCH_BYTES || current.length >= BATCH_RECORDS)) {
      chunks.push(current);
      current = [];
      bytes = 0;
    }
    current.push(record);
    bytes += sizes[i];
  });
  if (current.length > 0) chunks.push(current);
  return chunks;
}

/**
 * Send one save, split as needed, tagged with the workspace it was made in.
 *
 * `baseUpdatedAt` is read as each chunk goes rather than when the save was
 * queued: a save behind another one has to name the version that one produced.
 */
async function send(
  batch: Batch,
  gen: number,
  tag: string | null,
  serialized?: Map<GoodsServiceRecord, string>
) {
  const upserts = batch.upserts ?? [];
  // In bytes, as the server counts them: Hindi or Tamil text is 3 bytes a letter.
  const encoder = new TextEncoder();
  const sizes = upserts.map((r) => encoder.encode(serialized?.get(r) ?? JSON.stringify(r)).length);
  const chunks = upserts.length > 0 ? chunk(upserts, sizes) : [[]];
  let conflicted = false;

  for (let i = 0; i < chunks.length; i++) {
    // Switched part way through: the rest belonged to the old workspace.
    if (!sync.isCurrent(gen)) return;
    const first = i === 0;
    const last = i === chunks.length - 1;
    const payload = {
      workspaceId: tag ?? undefined,
      upserts: chunks[i],
      baseUpdatedAt: Object.fromEntries(chunks[i].map((r) => [r.id, versions.get(r.id) ?? null])),
      importOnly: batch.importOnly,
      ...(batch.restore?.length ? { restore: batch.restore } : {}),
      ...(first && batch.purge?.length ? { purge: batch.purge } : {}),
      // Positions go with the last chunk, once every row they name exists. An
      // import's are its own order, which every chunk needs to place its rows.
      ...((last || batch.importOnly) && batch.order ? { order: batch.order } : {}),
    };
    const result = readBatchResult(
      await readJson(
        await fetch(API.CATALOGUE_ITEMS_BATCH, {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        })
      )
    );
    if (!sync.isCurrent(gen)) return;
    for (const [id, at] of Object.entries(result.saved)) versions.set(id, at);
    if (first) batch.purge?.forEach((id) => versions.delete(id));
    if (result.conflicts.length > 0) conflicted = true;
  }

  if (conflicted) {
    toast.error(CONFLICT_MESSAGE);
    sync.markStale();
  }
}

function enqueue(batch: Batch, serialized?: Map<GoodsServiceRecord, string>) {
  // The workspace the change was made in, not whichever is active when it goes.
  const tag = workspaceId;
  return sync.enqueue((gen) => send(batch, gen, tag, serialized));
}

/**
 * Show `next` now and send the difference from what was there.
 * Returns false — after a toast — when nothing could be saved.
 */
function commit(next: GoodsServiceRecord[], extra: Pick<Batch, "restore"> = {}): boolean {
  if (status !== "ready") {
    toast.error(
      status === "error"
        ? "The catalogue did not load, so nothing was saved. Refresh the page and try again."
        : "The catalogue is still loading. Try again in a moment."
    );
    return false;
  }

  const prev = new Map(cachedAll.map((r) => [r.id, r]));
  const nextIds = new Set(next.map((r) => r.id));
  const serialized = new Map<GoodsServiceRecord, string>();
  const upserts: GoodsServiceRecord[] = [];
  for (const record of next) {
    const before = prev.get(record.id);
    if (before === record) continue;
    const json = JSON.stringify(record);
    if (before && JSON.stringify(before) === json) continue;
    serialized.set(record, json);
    upserts.push(record);
  }
  const purge = cachedAll.filter((r) => !nextIds.has(r.id)).map((r) => r.id);
  const orderChanged =
    next.length !== cachedAll.length || next.some((r, i) => cachedAll[i]?.id !== r.id);

  if (upserts.length === 0 && purge.length === 0 && !orderChanged) return true;

  setAll(next);
  void enqueue(
    { upserts, purge, order: orderChanged ? next.map((r) => r.id) : undefined, ...extra },
    serialized
  );
  return true;
}

/**
 * Save the catalogue.
 *
 * `records` is the live list as the page has it — what is in the bin is added
 * back on the way, so the Items tab never has to carry deleted rows around just
 * to avoid losing them.
 */
export function writeRecords(records: GoodsServiceRecord[]) {
  const deleted = cachedDeleted;
  const live = records.filter((r) => !isDeleted(r));
  return commit(deleted.length === 0 ? live : [...live, ...deleted]);
}

/** Move items to the Deleted tab, where they can be restored or removed for good. */
export function softDeleteItems(ids: string[]) {
  const target = new Set(ids);
  const deletedAt = new Date().toISOString();
  return commit(cachedAll.map((r) => (target.has(r.id) ? { ...r, deletedAt } : r)));
}

/** Put items back in the catalogue, with everything they had when they left. */
export function restoreItems(ids: string[]) {
  const target = new Set(ids);
  return commit(
    cachedAll.map((r) => {
      if (!target.has(r.id)) return r;
      const next = { ...r };
      delete next.deletedAt;
      return next;
    }),
    { restore: ids }
  );
}

/** Remove items for good — the one delete that cannot be undone. */
export function purgeItems(ids: string[]) {
  const target = new Set(ids);
  return commit(cachedAll.filter((r) => !target.has(r.id)));
}

// --- What this browser kept before the catalogue moved to the server ----------

function computeLegacyOffer(): LegacyItemsOffer | null {
  if (status !== "ready" || !workspaceId || !permissions.edit || typeof window === "undefined") {
    return null;
  }
  if (legacyDecided(LEGACY_DECISIONS_KEY, workspaceId)) return null;
  try {
    if (window.localStorage.getItem(LEGACY_IMPORTED_KEY) === workspaceId) return null;
  } catch {
    return null;
  }
  const here = new Set(cachedAll.map((r) => r.id));
  const records = readLegacyList<GoodsServiceRecord>(LEGACY_KEY).filter((r) => !here.has(r.id));
  return records.length > 0 ? { workspaceId, workspaceName, records } : null;
}

function refreshLegacyOffer() {
  legacyOffer = computeLegacyOffer();
  notify();
}

/**
 * Copy the items this browser kept into the workspace on screen — only ever
 * because someone asked to, from the banner on the Items tab.
 *
 * They keep the order they had and go after what is already there.
 * `importOnly` means an id already on the server is left alone, so an older
 * copy cannot overwrite newer edits. The browser's copy is never deleted.
 */
export async function importLegacyItems(): Promise<boolean> {
  const offer = legacyOffer;
  if (!offer || status !== "ready" || offer.workspaceId !== workspaceId) return false;
  const { records, workspaceId: target, workspaceName: name } = offer;

  legacyOffer = null;
  setAll([...cachedAll, ...records]);
  const ok = await enqueue({ upserts: records, order: records.map((r) => r.id), importOnly: true });
  if (!ok) return false;

  markLegacy(LEGACY_DECISIONS_KEY, target, "imported");
  toast.success(
    `Imported ${records.length} item${records.length === 1 ? "" : "s"} into ${name || "this workspace"}`
  );
  // Some may have been there already, from another device; show the server's copy.
  if (workspaceId === target && sync.pending === 0) await reloadItems({ quiet: true });
  return true;
}

/** Stop offering the browser's items to this workspace. They stay in the browser. */
export function dismissLegacyItems() {
  if (!legacyOffer) return;
  markLegacy(LEGACY_DECISIONS_KEY, legacyOffer.workspaceId, "dismissed");
  refreshLegacyOffer();
}

export function generateId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
}
