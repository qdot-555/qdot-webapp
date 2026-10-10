/**
 * The catalogue batch routes' rules: what counts as a conflict, what is
 * refused as invalid, and that a batch naming one id twice is refused before
 * it reaches Postgres (which would fail the whole upsert).
 *
 * The pure parts are tested directly; the routes run against a small fake of
 * the transaction that only knows each row's id, version and bin stamp.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { goodsServiceFormDefaults, type GoodsServiceRecord } from "@/lib/validations/goods-service";

const WS = "11111111-1111-4111-8111-111111111111";
const OTHER_WS = "22222222-2222-4222-8222-222222222222";
const T0 = new Date("2026-03-01T10:00:00.000Z");
const T1 = new Date("2026-03-01T11:00:00.000Z");

interface FakeRow {
  id: string;
  kind?: string;
  updatedAt: Date;
  deletedAt: Date | null;
}

const fake = vi.hoisted(() => ({
  rows: new Map<string, FakeRow>(),
  written: [] as { op: string; values: { id: string; data?: unknown }[] }[],
}));

vi.mock("@/lib/auth", () => ({
  getServerUser: async () => ({ id: "user-1" }),
  getUserContext: async () => ({
    email: "owner@example.com",
    activeWorkspace: { id: WS, name: "Test", orgId: null, role: "owner" },
  }),
}));

vi.mock("@/data/store", () => {
  /** A drizzle-ish chain: every call returns the chain, awaiting it gives `result()`. */
  function chain(result: () => unknown, extra: Record<string, unknown> = {}) {
    const c: Record<string, unknown> = {
      from: () => c,
      where: () => c,
      for: () => c,
      set: () => c,
      then: (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) =>
        Promise.resolve().then(result).then(ok, fail),
      ...extra,
    };
    return c;
  }

  function insert() {
    let values: { id: string; data?: unknown }[] = [];
    const c = chain(() => undefined, {
      values: (v: { id: string }[]) => {
        values = v;
        return c;
      },
      // A create: rows already there are skipped, like ON CONFLICT DO NOTHING.
      onConflictDoNothing: () => ({
        returning: async () => {
          fake.written.push({ op: "create", values });
          const made = values.filter((v) => !fake.rows.has(v.id));
          for (const v of made) fake.rows.set(v.id, { id: v.id, updatedAt: new Date(), deletedAt: null });
          return made.map((v) => ({ id: v.id }));
        },
      }),
      // What Postgres does when one statement names a row twice.
      onConflictDoUpdate: async () => {
        const ids = values.map((v) => v.id);
        if (new Set(ids).size !== ids.length) {
          throw new Error("ON CONFLICT DO UPDATE command cannot affect row a second time");
        }
        fake.written.push({ op: "edit", values });
      },
    });
    return c;
  }

  const tx = {
    select: (shape: Record<string, unknown>) =>
      chain(() => ("max" in shape ? [{ max: fake.rows.size - 1 }] : [...fake.rows.values()])),
    insert,
    // A purge: only binned rows go (the fake ignores which ids were named).
    delete: () =>
      chain(() => undefined, {
        returning: async () => {
          const gone = [...fake.rows.values()].filter((r) => r.deletedAt !== null);
          for (const r of gone) fake.rows.delete(r.id);
          fake.written.push({ op: "purge", values: gone.map((r) => ({ id: r.id })) });
          return gone.map((r) => ({ id: r.id }));
        },
      }),
    update: () => {
      const c = chain(() => undefined, {
        set: (values: Record<string, unknown>) => {
          if ("deletedAt" in values) fake.written.push({ op: "remove", values: [] });
          return c;
        },
      });
      return c;
    },
    execute: async () => [],
  };
  return { db: { transaction: async (fn: (t: typeof tx) => unknown) => fn(tx) } };
});

import { POST as postItems } from "@/app/api/catalogue/entries/batch/route";
import { POST as postCollections } from "@/app/api/catalogue/collections/batch/route";
import { isConflict, planUpserts } from "@/lib/catalogue/server";
import {
  MAX_ITEM_RECORD_BYTES,
  parseCollectionRecords,
  parseItemRecords,
} from "@/lib/catalogue/records";
import { createMockRequest } from "./helpers/request";

function item(id: string, extra: Partial<GoodsServiceRecord> = {}): GoodsServiceRecord {
  return { ...goodsServiceFormDefaults, item: `Item ${id}`, hsn: "1234", id, createdAt: T0.toISOString(), ...extra };
}

async function post(route: typeof postItems, url: string, body: unknown) {
  const res = await route(createMockRequest(url, { method: "POST", body }));
  return { status: res.status, body: await res.json() };
}

const saveItems = (body: unknown) => post(postItems, "/api/catalogue/entries/batch", body);
const saveCollections = (body: unknown) =>
  post(postCollections, "/api/catalogue/collections/batch", body);

beforeEach(() => {
  fake.rows.clear();
  fake.written = [];
});

describe("isConflict", () => {
  const live = { updatedAt: T0, deletedAt: null };
  const binned = { updatedAt: T0, deletedAt: T0 };
  const plain = { deleting: false, restoring: false };

  it("a create conflicts with any row already there, binned ones included", () => {
    expect(isConflict(undefined, null, plain)).toBe(false);
    expect(isConflict(live, null, plain)).toBe(true);
    expect(isConflict(binned, null, plain)).toBe(true);
  });

  it("an edit conflicts when the row changed after the base, or is gone", () => {
    expect(isConflict(live, T0.toISOString(), plain)).toBe(false);
    expect(isConflict(live, T1.toISOString(), plain)).toBe(false);
    expect(isConflict({ updatedAt: T1, deletedAt: null }, T0.toISOString(), plain)).toBe(true);
    expect(isConflict(undefined, T0.toISOString(), plain)).toBe(true);
  });

  it("an unreadable base counts as stale", () => {
    expect(isConflict(live, "not a date", plain)).toBe(true);
  });

  it("an edit to a binned row conflicts unless it deletes or restores", () => {
    const base = T0.toISOString();
    expect(isConflict(binned, base, plain)).toBe(true);
    expect(isConflict(binned, base, { deleting: true, restoring: false })).toBe(false);
    expect(isConflict(binned, base, { deleting: false, restoring: true })).toBe(false);
  });
});

describe("planUpserts", () => {
  const current = new Map([
    ["a", { updatedAt: T0, deletedAt: null }],
    ["b", { updatedAt: T1, deletedAt: null }],
  ]);
  const bases = new Map<string, string | null>([
    ["a", T0.toISOString()],
    ["b", T0.toISOString()],
    ["a2", null],
  ]);
  const rows = [{ id: "a" }, { id: "b" }, { id: "a2" }, { id: "c" }];

  it("splits into edits, creates and conflicts", () => {
    const plan = planUpserts(rows, current, bases, { importOnly: false });
    expect(plan.edits.map((r) => r.id)).toEqual(["a"]);
    expect(plan.creates.map((r) => r.id)).toEqual(["a2", "c"]);
    expect(plan.conflicts).toEqual(["b"]);
  });

  it("an import skips what is stale without reporting it", () => {
    const plan = planUpserts(rows, current, bases, { importOnly: true });
    expect(plan.conflicts).toEqual([]);
    expect(plan.edits.map((r) => r.id)).toEqual(["a"]);
  });

  it("a route's own stale rule refuses a row the base would allow", () => {
    const plan = planUpserts([{ id: "a" }], current, bases, {
      importOnly: false,
      stale: (row) => row.id === "a",
    });
    expect(plan.conflicts).toEqual(["a"]);
    expect(plan.edits).toEqual([]);
  });
});

describe("parseItemRecords", () => {
  it("accepts a record the form writes, and one saved before later fields existed", () => {
    const legacy = { id: "old", item: "Old thing", hsn: "", createdAt: T0.toISOString(), imageDataUrl: null };
    const parsed = parseItemRecords([item("a"), legacy]);
    expect(parsed.ok).toBe(true);
  });

  it("drops keys the app does not know about", () => {
    const parsed = parseItemRecords([{ ...item("a"), injected: "<script>" }]);
    expect(parsed.ok && parsed.records[0]).not.toHaveProperty("injected");
  });

  it("refuses wrong types, overlong fields and media that is not an inline image or video", () => {
    expect(parseItemRecords([{ ...item("a"), item: 5 }]).ok).toBe(false);
    expect(parseItemRecords([{ ...item("a"), item: "x".repeat(201) }]).ok).toBe(false);
    expect(parseItemRecords([{ ...item("a"), showInOnlineStore: "yes" }]).ok).toBe(false);
    const media = (dataUrl: string) => [{ id: "m", kind: "image", name: "m.png", dataUrl }];
    expect(parseItemRecords([{ ...item("a"), media: media("data:image/png;base64,iVBORw0KGgo=") }]).ok).toBe(true);
    expect(parseItemRecords([{ ...item("a"), media: media("javascript:alert(1)") }]).ok).toBe(false);
    expect(parseItemRecords([{ ...item("a"), media: media("data:text/html;base64,PHA+") }]).ok).toBe(false);
    expect(parseItemRecords([{ ...item("a"), imageDataUrl: "https://evil.example/x.png" }]).ok).toBe(false);
  });

  it("refuses one record over the per-item size cap", () => {
    const big = { ...item("a"), description: "x".repeat(MAX_ITEM_RECORD_BYTES) };
    const parsed = parseItemRecords([big]);
    expect(parsed).toEqual({ ok: false, error: expect.stringMatching(/too large/) });
  });

  it("refuses the same id twice", () => {
    expect(parseItemRecords([item("a"), item("a")])).toEqual({
      ok: false,
      error: "Duplicate item id in one save.",
    });
  });
});

describe("parseCollectionRecords", () => {
  it("checks each kind against its own shape", () => {
    expect(parseCollectionRecords("category", [{ id: "c", name: "Tea", description: "" }]).ok).toBe(true);
    expect(parseCollectionRecords("group", [{ id: "g", name: "G", itemIds: ["a", 7] }]).ok).toBe(false);
    const list = { id: "p", name: "Retail", direction: "increase", mode: "percentage", value: "10" };
    expect(parseCollectionRecords("price_list", [list]).ok).toBe(true);
    expect(parseCollectionRecords("price_list", [{ ...list, direction: "sideways" }]).ok).toBe(false);
    expect(parseCollectionRecords("price_list", [{ id: "p", name: "No rule" }]).ok).toBe(false);
  });

  it("refuses the same id twice", () => {
    const parsed = parseCollectionRecords("category", [
      { id: "c", name: "A" },
      { id: "c", name: "B" },
    ]);
    expect(parsed).toEqual({ ok: false, error: "Duplicate category id in one save." });
  });
});

describe("POST /api/catalogue/entries/batch", () => {
  it("saves a create and an up-to-date edit", async () => {
    fake.rows.set("a", { id: "a", updatedAt: T0, deletedAt: null });
    const { status, body } = await saveItems({
      workspaceId: WS,
      upserts: [item("a", { item: "Renamed" }), item("new")],
      baseUpdatedAt: { a: T0.toISOString(), new: null },
    });
    expect(status).toBe(200);
    expect(Object.keys(body.saved).sort()).toEqual(["a", "new"]);
    expect(body.conflicts).toEqual([]);
  });

  it("reports an edit made from a stale copy as a conflict and does not write it", async () => {
    fake.rows.set("a", { id: "a", updatedAt: T1, deletedAt: null });
    const { status, body } = await saveItems({
      workspaceId: WS,
      upserts: [item("a")],
      baseUpdatedAt: { a: T0.toISOString() },
    });
    expect(status).toBe(200);
    expect(body).toMatchObject({ ok: true, saved: {}, conflicts: ["a"] });
    expect(fake.written).toEqual([]);
  });

  it("reports a create of an id that is already there as a conflict", async () => {
    fake.rows.set("a", { id: "a", updatedAt: T0, deletedAt: null });
    const { body } = await saveItems({ upserts: [item("a")], baseUpdatedAt: { a: null } });
    expect(body.conflicts).toEqual(["a"]);
  });

  it("an import skips an id that is already there without calling it a conflict", async () => {
    fake.rows.set("a", { id: "a", updatedAt: T0, deletedAt: null });
    const { body } = await saveItems({ upserts: [item("a"), item("b")], importOnly: true });
    expect(body.conflicts).toEqual([]);
    expect(Object.keys(body.saved)).toEqual(["b"]);
  });

  it("refuses an edit to a binned item unless it restores or deletes it", async () => {
    fake.rows.set("a", { id: "a", updatedAt: T0, deletedAt: T0 });
    const base = { a: T0.toISOString() };

    const stale = await saveItems({ upserts: [item("a")], baseUpdatedAt: base });
    expect(stale.body.conflicts).toEqual(["a"]);

    const restored = await saveItems({ upserts: [item("a")], baseUpdatedAt: base, restore: ["a"] });
    expect(restored.body.conflicts).toEqual([]);
    expect(Object.keys(restored.body.saved)).toEqual(["a"]);

    const deleted = await saveItems({
      upserts: [item("a", { deletedAt: T1.toISOString() })],
      baseUpdatedAt: base,
    });
    expect(deleted.body.conflicts).toEqual([]);
  });

  it("refuses a save made for another workspace with a 409", async () => {
    const { status, body } = await saveItems({ workspaceId: OTHER_WS, upserts: [item("a")] });
    expect(status).toBe(409);
    expect(body.code).toBe("workspace_mismatch");
    expect(fake.written).toEqual([]);
  });

  it("purges a binned item but not one restored since, which comes back as a conflict", async () => {
    fake.rows.set("binned", { id: "binned", updatedAt: T0, deletedAt: T0 });
    fake.rows.set("restored", { id: "restored", updatedAt: T1, deletedAt: null });
    const { status, body } = await saveItems({ workspaceId: WS, purge: ["binned", "restored"] });
    expect(status).toBe(200);
    expect(body.conflicts).toEqual(["restored"]);
    expect([...fake.rows.keys()]).toEqual(["restored"]);
  });

  it("takes the whole order of a catalogue bigger than one save's 5000 records", async () => {
    const order = Array.from({ length: 6000 }, (_, i) => `id-${i}`);
    const { status } = await saveItems({ workspaceId: WS, upserts: [item("new")], baseUpdatedAt: { new: null }, order });
    expect(status).toBe(200);
    const tooMany = await saveItems({ workspaceId: WS, upserts: Array.from({ length: 5001 }, (_, i) => item(`n${i}`)) });
    expect(tooMany.status).toBe(413);
  });

  it("refuses a body that is not an object with a 400", async () => {
    for (const body of [null, [], "x"]) {
      expect((await saveItems(body)).status).toBe(400);
      expect((await saveCollections(body)).status).toBe(400);
    }
  });

  it("refuses the same id twice with a 400 instead of failing in Postgres", async () => {
    fake.rows.set("a", { id: "a", updatedAt: T0, deletedAt: null });
    const { status, body } = await saveItems({
      upserts: [item("a", { item: "One" }), item("a", { item: "Two" })],
      baseUpdatedAt: { a: T0.toISOString() },
    });
    expect(status).toBe(400);
    expect(body.error).toBe("Duplicate item id in one save.");
    expect(fake.written).toEqual([]);
  });

  it("refuses an invalid record with a 400 and saves nothing", async () => {
    const { status, body } = await saveItems({
      upserts: [item("ok"), { ...item("bad"), media: [{ id: "m", kind: "image", name: "x", dataUrl: "javascript:1" }] }],
    });
    expect(status).toBe(400);
    expect(body.error).toMatch(/not valid/);
    expect(fake.written).toEqual([]);
  });

  it("stores the validated record, not what was sent", async () => {
    await saveItems({ upserts: [{ ...item("a"), injected: "x" }] });
    const [create] = fake.written;
    expect(create.op).toBe("create");
    expect(create.values[0].data).not.toHaveProperty("injected");
  });
});

describe("POST /api/catalogue/collections/batch", () => {
  const category = (id: string, name = id) => ({ id, name, description: "", createdAt: T0.toISOString() });

  it("reports a stale edit and a create over an existing id as conflicts", async () => {
    fake.rows.set("c1", { id: "c1", kind: "category", updatedAt: T1, deletedAt: null });
    fake.rows.set("c2", { id: "c2", kind: "category", updatedAt: T0, deletedAt: null });
    const { status, body } = await saveCollections({
      workspaceId: WS,
      kind: "category",
      upserts: [category("c1"), category("c2"), category("c3")],
      baseUpdatedAt: { c1: T0.toISOString(), c2: null, c3: null },
    });
    expect(status).toBe(200);
    expect(body.conflicts.sort()).toEqual(["c1", "c2"]);
    expect(Object.keys(body.saved)).toEqual(["c3"]);
  });

  it("refuses an edit to a removed row", async () => {
    fake.rows.set("c1", { id: "c1", kind: "category", updatedAt: T0, deletedAt: T0 });
    const { body } = await saveCollections({
      kind: "category",
      upserts: [category("c1")],
      baseUpdatedAt: { c1: T0.toISOString() },
    });
    expect(body.conflicts).toEqual(["c1"]);
  });

  it("keeps a row edited since the remover last saw it, and reports it", async () => {
    fake.rows.set("c1", { id: "c1", kind: "category", updatedAt: T1, deletedAt: null });
    const { body } = await saveCollections({
      kind: "category",
      remove: ["c1"],
      baseUpdatedAt: { c1: T0.toISOString() },
    });
    expect(body.conflicts).toEqual(["c1"]);
    expect(fake.written).toEqual([]);
  });

  it("removes an up-to-date row, and one sent without a base by an older tab", async () => {
    fake.rows.set("c1", { id: "c1", kind: "category", updatedAt: T0, deletedAt: null });
    const { body } = await saveCollections({
      kind: "category",
      remove: ["c1"],
      baseUpdatedAt: { c1: T0.toISOString() },
    });
    expect(body.conflicts).toEqual([]);
    expect(fake.written).toEqual([{ op: "remove", values: [] }]);

    fake.written = [];
    const old = await saveCollections({ kind: "category", remove: ["c1"] });
    expect(old.body.conflicts).toEqual([]);
    expect(fake.written).toEqual([{ op: "remove", values: [] }]);
  });

  it("an id belongs to one kind: a group cannot overwrite a category", async () => {
    fake.rows.set("x", { id: "x", kind: "category", updatedAt: T0, deletedAt: null });
    const { body } = await saveCollections({
      kind: "group",
      upserts: [{ id: "x", name: "G", description: "", itemIds: [] }],
      baseUpdatedAt: { x: T0.toISOString() },
    });
    expect(body.conflicts).toEqual(["x"]);
  });

  it("refuses a save made for another workspace with a 409", async () => {
    const { status } = await saveCollections({ workspaceId: OTHER_WS, kind: "category", upserts: [category("c")] });
    expect(status).toBe(409);
  });

  it("refuses the same id twice, and a row that does not fit its kind, with a 400", async () => {
    const dup = await saveCollections({ kind: "category", upserts: [category("c"), category("c", "Again")] });
    expect(dup).toEqual({ status: 400, body: expect.objectContaining({ error: "Duplicate category id in one save." }) });

    const bad = await saveCollections({
      kind: "price_list",
      upserts: [{ id: "p", name: "P", direction: "up", mode: "percentage", value: "5" }],
    });
    expect(bad.status).toBe(400);
    expect(fake.written).toEqual([]);
  });
});
