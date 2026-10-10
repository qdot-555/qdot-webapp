/**
 * A stand-in for the catalogue API, for suites that used to seed the
 * Products & Services lists straight into localStorage.
 *
 * `installCatalogueServer()` swaps `fetch` for a handler that answers the four
 * catalogue routes from memory — the GETs return what was seeded, the batch
 * POSTs apply the save and answer the way the real routes do — and starts both
 * client stores over before each test, so one test's list never leaks into the
 * next.
 *
 * `seedItems()` / `seedCollection()` put rows on the "server" and load the
 * stores, so a test can render and assert straight away, the way it could when
 * the lists were read synchronously from storage. `putItemsOnServer()` changes
 * the server alone, for a test about what another tab did behind this one's
 * back. `storedItems()` / `storedCollection()` read the server's copy back.
 */

import { afterEach, beforeEach } from "vitest";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";
import { parseCollectionRecords, parseItemRecords } from "@/lib/catalogue/records";
import { isConflict } from "@/lib/catalogue/server";
import {
  __resetItemsStoreForTests,
  ensureItemsLoaded,
} from "@/app/catalogue/products-and-services/items-store";
import {
  __resetCollectionsStoreForTests,
  ensureCollectionsLoaded,
  type CollectionKind,
} from "@/app/catalogue/products-and-services/collections-store";

export const TEST_WORKSPACE = { id: "ws-test", name: "Test workspace" };

type Row = { id: string } & Record<string, unknown>;

interface ServerState {
  items: Row[];
  collections: Record<CollectionKind, Row[]>;
  versions: Map<string, string>;
  clock: number;
}

let server: ServerState = emptyServer();

function emptyServer(): ServerState {
  return {
    items: [],
    collections: { category: [], group: [], price_list: [] },
    versions: new Map(),
    clock: 0,
  };
}

/** A new, later `updatedAt` each time, like the server's clock. */
function tick() {
  server.clock++;
  return new Date(Date.UTC(2026, 0, 1) + server.clock * 1000).toISOString();
}

function copy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

function reply(body: unknown, status = 200) {
  return { ok: status < 400, status, json: async () => copy(body) } as unknown as Response;
}

interface BatchBody {
  workspaceId?: string;
  kind?: CollectionKind;
  upserts?: Row[];
  baseUpdatedAt?: Record<string, string | null>;
  restore?: string[];
  order?: string[];
  purge?: string[];
  remove?: string[];
  importOnly?: boolean;
}

/** A row as `isConflict` sees it: its version, and whether it is in the bin. */
function current(row: Row | undefined) {
  if (!row) return undefined;
  const deletedAt = typeof row.deletedAt === "string" && row.deletedAt ? new Date(row.deletedAt) : null;
  return { updatedAt: new Date(server.versions.get(row.id) ?? 0), deletedAt };
}

/**
 * The batch routes' rules, through the same `isConflict` they use: no base is
 * a create and conflicts with a row already there; an edit conflicts when the
 * row is gone, has changed since, or is in the bin and the write neither
 * deletes nor restores it. An import skips what is there instead. A purge only
 * takes binned items, and a removal from a stale copy is refused; both report
 * the row as a conflict. `upserts` has already been through the routes' own
 * validation (`parseRecords`).
 */
function applyBatch(list: Row[], body: BatchBody, upserts: Row[]) {
  const saved: Record<string, string> = {};
  const conflicts: string[] = [];
  const next = [...list];
  const restore = new Set(body.restore ?? []);
  for (const record of upserts) {
    const base = body.baseUpdatedAt?.[record.id] ?? null;
    const at = next.findIndex((r) => r.id === record.id);
    const stale = isConflict(current(next[at]), base, {
      deleting: typeof record.deletedAt === "string" && !!record.deletedAt,
      restoring: restore.has(record.id),
    });
    if (stale) {
      if (!body.importOnly) conflicts.push(record.id);
      continue;
    }
    if (at >= 0) next[at] = copy(record);
    else next.push(copy(record));
    const version = tick();
    server.versions.set(record.id, version);
    saved[record.id] = version;
  }
  const gone = new Set<string>();
  for (const id of body.purge ?? []) {
    const row = next.find((r) => r.id === id);
    if (row && !current(row)?.deletedAt) conflicts.push(id);
    else gone.add(id);
  }
  for (const id of body.remove ?? []) {
    const base = body.baseUpdatedAt?.[id];
    const row = current(next.find((r) => r.id === id));
    if (row && typeof base === "string" && !(row.updatedAt.getTime() <= Date.parse(base))) conflicts.push(id);
    else gone.add(id);
  }
  let result = next.filter((r) => !gone.has(r.id));
  if (body.order && !body.importOnly) {
    const position = new Map(body.order.map((id, i) => [id, i]));
    result = [...result].sort(
      (a, b) => (position.get(a.id) ?? Infinity) - (position.get(b.id) ?? Infinity)
    );
  }
  return { list: result, saved, conflicts };
}

function versionsOf(rows: Row[]) {
  return Object.fromEntries(rows.map((r) => [r.id, server.versions.get(r.id) ?? ""]));
}

async function handle(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const path = new URL(url, "http://localhost").pathname;
  const method = (init?.method ?? "GET").toUpperCase();
  const permissions = { view: true, edit: true, purge: true };
  const workspace = { workspaceId: TEST_WORKSPACE.id, workspaceName: TEST_WORKSPACE.name };

  if (path === "/api/catalogue/entries" && method === "GET") {
    return reply({ ok: true, ...workspace, items: server.items, versions: versionsOf(server.items), permissions });
  }
  if (path === "/api/catalogue/collections" && method === "GET") {
    const all = Object.values(server.collections).flat();
    return reply({ ok: true, ...workspace, collections: server.collections, versions: versionsOf(all), permissions });
  }

  const isItems = path === "/api/catalogue/entries/batch";
  const isCollections = path === "/api/catalogue/collections/batch";
  if ((isItems || isCollections) && method === "POST") {
    const body = JSON.parse(String(init?.body ?? "{}")) as BatchBody;
    if (body.workspaceId && body.workspaceId !== TEST_WORKSPACE.id) {
      return reply({ ok: false, code: "workspace_mismatch", error: "Workspace changed" }, 409);
    }
    // The same validation and duplicate-id check as the real routes, which
    // store what it returns (unknown keys dropped) rather than what was sent.
    const kind = body.kind as CollectionKind;
    const parsed = isItems
      ? parseItemRecords(body.upserts ?? [])
      : parseCollectionRecords(kind, body.upserts ?? []);
    if (!parsed.ok) return reply({ ok: false, error: parsed.error }, 400);
    const upserts = parsed.records as Row[];
    if (isItems) {
      const { list, saved, conflicts } = applyBatch(server.items, body, upserts);
      server.items = list;
      return reply({ ok: true, saved, conflicts });
    }
    const { list, saved, conflicts } = applyBatch(server.collections[kind], body, upserts);
    server.collections[kind] = list;
    return reply({ ok: true, saved, conflicts });
  }

  return reply({ ok: false, error: `No mock for ${method} ${path}` }, 404);
}

/** Put the catalogue API in front of this suite's tests. Call once, at the top level. */
export function installCatalogueServer() {
  let original: typeof fetch | undefined;
  beforeEach(() => {
    server = emptyServer();
    __resetItemsStoreForTests();
    __resetCollectionsStoreForTests();
    original = globalThis.fetch;
    globalThis.fetch = handle as typeof fetch;
  });
  afterEach(() => {
    if (original) globalThis.fetch = original;
  });
}

/** Replace the items on the server only; the store keeps whatever it had. */
export function putItemsOnServer(records: GoodsServiceRecord[]) {
  server.items = copy(records) as unknown as Row[];
  for (const r of server.items) server.versions.set(r.id, tick());
}

/** Put items on the server and load them into the store, ready to render. */
export async function seedItems(records: GoodsServiceRecord[]) {
  putItemsOnServer(records);
  __resetItemsStoreForTests();
  await ensureItemsLoaded();
}

/** Put one of the three lists on the server and load them all, ready to render. */
export async function seedCollection(kind: CollectionKind, rows: { id: string }[]) {
  server.collections[kind] = copy(rows) as Row[];
  for (const r of rows) server.versions.set(r.id, tick());
  __resetCollectionsStoreForTests();
  await ensureCollectionsLoaded();
}

/** The items as the server has them, the deleted ones included. */
export function storedItems(): GoodsServiceRecord[] {
  return copy(server.items) as unknown as GoodsServiceRecord[];
}

export function storedCollection<T = Row>(kind: CollectionKind): T[] {
  return copy(server.collections[kind]) as unknown as T[];
}
