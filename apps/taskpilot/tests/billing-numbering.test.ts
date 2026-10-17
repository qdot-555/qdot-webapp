import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Document numbering, with a stand-in for the database: each awaited query
 * takes the next result from `queue`, and every call is written to `calls`,
 * so a test can say what was asked and in what order.
 */
const fake = vi.hoisted(() => {
  const queue: unknown[][] = [];
  const calls: { op: string; args: unknown[] }[] = [];
  const chain = (): unknown => {
    const proxy: unknown = new Proxy(
      {},
      {
        get(_t, prop) {
          if (prop === "then") {
            const result = queue.shift() ?? [];
            return (resolve: (v: unknown) => void) => resolve(result);
          }
          return (...args: unknown[]) => {
            calls.push({ op: String(prop), args });
            return proxy;
          };
        },
      }
    );
    return proxy;
  };
  const start =
    (op: string) =>
    (...args: unknown[]) => {
      calls.push({ op, args });
      return chain();
    };
  const db = {
    select: start("select"),
    insert: start("insert"),
    update: start("update"),
    delete: start("delete"),
    execute: async (...args: unknown[]) => {
      calls.push({ op: "execute", args });
      return [];
    },
  };
  return { queue, calls, db };
});

vi.mock("@/data/store", () => ({ db: fake.db }));

import {
  BillingInputError,
  MAX_SKIPS,
  claimCustomNumber,
  fyOf,
  PRIMARY_REGISTRATION,
  numberFor,
  seriesFor,
  seriesNumber,
  setNextNumber,
  typedSequence,
  type Tx,
} from "@/lib/billing/numbering";
import { DEFAULT_BILLING_SETTINGS, SUFFIX_NONE, type BillingSettings } from "@/lib/billing/settings";
import { allocatePaise } from "@/lib/billing/calc";
import { customNumberSchema } from "@/lib/billing/validation";

const tx = fake.db as unknown as Tx;
const scope = { orgId: "org-1", workspaceId: "ws-1" };
const settings = DEFAULT_BILLING_SETTINGS;
const ops = () => fake.calls.map((c) => c.op).filter((op) => ["execute", "select", "insert", "update"].includes(op));

beforeEach(() => {
  fake.queue.length = 0;
  fake.calls.length = 0;
});

describe("fyOf", () => {
  it("turns over on 1 April, IST", () => {
    expect(fyOf("2026-03-31")).toBe("2025-26");
    expect(fyOf("2026-04-01")).toBe("2026-27");
    expect(fyOf("2027-01-15")).toBe("2026-27");
  });
});

describe("seriesNumber", () => {
  it("allows up to the 16 characters GST allows, and no more", () => {
    expect(seriesNumber("ABCDE", "2026-27", 9999)).toBe("ABCDE/26-27/9999");
    expect(() => seriesNumber("ABCDE", "2026-27", 10000)).toThrow(BillingInputError);
    expect(() => seriesNumber("ACMEBILLS", "2026-27", 1)).toThrow(/longer than the 16 characters/);
  });
});

describe("customNumberSchema (GST Rule 46(b))", () => {
  const ok = (v: string) => customNumberSchema.safeParse(v).success;
  it("takes letters, digits, - and / up to 16 characters", () => {
    expect(ok("INV/26-27/0042")).toBe(true);
    expect(ok("A-1")).toBe(true);
    expect(ok("ABCDEFGHIJKLMNOP")).toBe(true);
    expect(ok("ABCDEFGHIJKLMNOPQ")).toBe(false);
  });
  it("refuses anything else", () => {
    expect(ok("INV 1")).toBe(false);
    expect(ok("INV#1")).toBe(false);
    expect(ok("INV_1")).toBe(false);
    expect(ok("/INV1")).toBe(false);
    expect(ok("DRAFT-1")).toBe(false);
  });
});

describe("typedSequence", () => {
  it("places a number written the series' way in this year, and nothing else", () => {
    expect(typedSequence("INV", "2026-27", "INV/26-27/0042")).toBe(42);
    expect(typedSequence("INV", "2026-27", "INV/25-26/0042")).toBe(0);
    expect(typedSequence("INV", "2026-27", "SPECIAL-1")).toBe(0);
  });
});

const invoiceSeries = seriesFor("invoice", settings);

describe("seriesFor", () => {
  it("keeps invoices on the INV counter they numbered from before prefix lists", () => {
    expect(invoiceSeries).toMatchObject({ key: "primary|INV", prefix: "INV", suffix: "", legacy: true });
  });

  it("numbers notes from their own prefixes, apart from invoices", () => {
    expect(seriesFor("credit_note", settings)).toMatchObject({ key: "primary|CN", prefix: "CN", legacy: false });
    expect(seriesFor("debit_note", settings)).toMatchObject({ key: "primary|DN", prefix: "DN", legacy: false });
  });

  it("takes the prefix and suffix asked for, the defaults otherwise, and none when told", () => {
    const withLists: BillingSettings = {
      ...settings,
      prefixes: {
        ...settings.prefixes,
        invoice: [
          { id: "px_invoice", value: "INV", registrationId: null, isDefault: true },
          { id: "px_shop", value: "SHOP", registrationId: null, isDefault: false },
          { id: "px_ka", value: "KA", registrationId: "reg-ka", isDefault: true },
        ],
      },
      suffixes: { ...settings.suffixes, invoice: [{ id: "sx_a", value: "-A", isDefault: true }] },
    };
    expect(seriesFor("invoice", withLists)).toMatchObject({ key: "primary|INV", suffix: "-A" });
    expect(seriesFor("invoice", withLists, PRIMARY_REGISTRATION, { prefixId: "px_shop", suffixId: SUFFIX_NONE }))
      .toMatchObject({ key: "primary|SHOP", prefix: "SHOP", suffix: "", legacy: false });
    expect(seriesFor("invoice", withLists, { id: "reg-ka", label: "29ABCDE1234F1Z5" })).toMatchObject({
      key: "reg-ka|KA",
      prefix: "KA",
    });
  });

  it("asks for a prefix when a GSTIN has none", () => {
    expect(() => seriesFor("invoice", settings, { id: "reg-x", label: "27ABCDE1234F1Z5" })).toThrow(
      "Add an invoice prefix for 27ABCDE1234F1Z5 under Prefixes in invoice settings."
    );
  });

  it("gives quotations their one prefix", () => {
    expect(seriesFor("quotation", settings)).toMatchObject({ key: "primary|QT", prefix: "QT" });
  });
});

describe("numberFor", () => {
  it("locks the series, then takes the next number", async () => {
    fake.queue.push([{ lastValue: 7 }], [], []);
    await expect(numberFor(tx, scope, invoiceSeries, "2026-27", null)).resolves.toEqual({
      number: "INV/26-27/0007",
      sequence: 7,
    });
    expect(ops()).toEqual(["execute", "insert", "select", "insert"]);
    expect(JSON.stringify(fake.calls[0].args)).toContain("pg_advisory_xact_lock");
  });

  it("prints the suffix after the number", async () => {
    fake.queue.push([{ lastValue: 12 }], []);
    const series = { ...seriesFor("credit_note", settings), suffix: "-R" };
    await expect(numberFor(tx, scope, series, "2026-27", null)).resolves.toEqual({
      number: "CN/26-27/0012-R",
      sequence: 12,
    });
  });

  it("skips a number already typed by hand instead of failing on it", async () => {
    // 0003 was typed onto another invoice, so the series moves past it.
    fake.queue.push([{ lastValue: 3 }], [{ id: "typed" }], [{ lastValue: 4 }], [], []);
    await expect(numberFor(tx, scope, invoiceSeries, "2026-27", null)).resolves.toEqual({
      number: "INV/26-27/0004",
      sequence: 4,
    });
    expect(ops()).toEqual(["execute", "insert", "select", "insert", "select", "insert"]);
  });

  it("gives up after MAX_SKIPS taken numbers", async () => {
    for (let i = 1; i <= MAX_SKIPS; i++) fake.queue.push([{ lastValue: i }], [{ id: `x${i}` }]);
    await expect(numberFor(tx, scope, invoiceSeries, "2026-27", null)).rejects.toThrow(
      /Could not find a free number/
    );
  });

  it("refuses a prefix too long for GST before touching the counter", async () => {
    const long = { ...invoiceSeries, prefix: "ACMEBILLS" };
    await expect(numberFor(tx, scope, long, "2026-27", null)).rejects.toThrow(BillingInputError);
    expect(fake.calls).toEqual([]);
  });

  it("refuses a suffix that takes the number past 16 characters before touching the counter", async () => {
    const long = { ...invoiceSeries, suffix: "-ABC" };
    await expect(numberFor(tx, scope, long, "2026-27", null)).rejects.toThrow(/longer than the 16 characters/);
    expect(fake.calls).toEqual([]);
  });
});

describe("claimCustomNumber", () => {
  it("uses a free typed number without moving the series", async () => {
    fake.queue.push([]);
    await expect(
      claimCustomNumber(tx, scope, invoiceSeries, "2026-27", "INV/26-27/0042")
    ).resolves.toEqual({ number: "INV/26-27/0042", sequence: 42 });
    // Locked and checked; no counter written.
    expect(ops()).toEqual(["execute", "select"]);
  });

  it("refuses a number already used in the org", async () => {
    fake.queue.push([{ id: "other" }]);
    await expect(
      claimCustomNumber(tx, scope, invoiceSeries, "2026-27", "SPECIAL-1")
    ).rejects.toThrow("SPECIAL-1 is already used");
  });
});

describe("setNextNumber", () => {
  it("refuses a next number at or below one already issued", async () => {
    fake.queue.push([{ number: "INV/26-27/0041" }, { number: "INV/26-27/0040-A" }, { number: "INV/25-26/0900" }]);
    await expect(setNextNumber(tx, "org-1", invoiceSeries, "2026-27", 41)).rejects.toThrow(
      "INV/26-27/0041 is already issued. The next number must be 42 or more."
    );
    expect(ops()).toEqual(["execute", "select"]);
  });

  it("moves the counter so the next document gets the number set", async () => {
    fake.queue.push([{ number: "INV/26-27/0041" }], []);
    await expect(setNextNumber(tx, "org-1", invoiceSeries, "2026-27", 42)).resolves.toBe("INV/26-27/0042");
    expect(ops()).toEqual(["execute", "select", "insert"]);
    const values = fake.calls.find((c) => c.op === "values")?.args[0] as { lastValue: number; seriesKey: string };
    expect(values).toMatchObject({ lastValue: 41, seriesKey: "primary|INV" });
  });

  it("refuses a next number below 1 or one that would print longer than 16 characters", async () => {
    await expect(setNextNumber(tx, "org-1", invoiceSeries, "2026-27", 0)).rejects.toThrow(
      "The next number must be 1 or more."
    );
    await expect(setNextNumber(tx, "org-1", invoiceSeries, "2026-27", 1.5)).rejects.toThrow(BillingInputError);
    await expect(
      setNextNumber(tx, "org-1", { ...invoiceSeries, prefix: "ABCDE" }, "2026-27", 10000)
    ).rejects.toThrow(/longer than the 16 characters/);
    expect(fake.calls).toEqual([]);
  });
});

describe("allocatePaise", () => {
  it("adds up exactly, by largest remainder, earlier first on a tie", () => {
    expect(allocatePaise(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocatePaise(1000, [10000, 20000, 3333])).toEqual([300, 600, 100]);
    const parts = allocatePaise(9999, [123, 4567, 89, 1011]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(9999);
  });

  it("gives nothing when there is nothing to split", () => {
    expect(allocatePaise(0, [5, 5])).toEqual([0, 0]);
    expect(allocatePaise(10, [0, 0])).toEqual([0, 0]);
  });
});
