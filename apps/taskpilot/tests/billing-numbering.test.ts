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
  numberFor,
  seriesNumber,
  typedSequence,
  type Tx,
} from "@/lib/billing/numbering";
import { DEFAULT_BILLING_SETTINGS } from "@/lib/billing/settings";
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

describe("numberFor", () => {
  it("locks the series, then takes the next number", async () => {
    fake.queue.push([{ lastValue: 7 }], [], []);
    await expect(numberFor(tx, scope, "invoice", "2026-27", settings, null)).resolves.toEqual({
      number: "INV/26-27/0007",
      sequence: 7,
    });
    expect(ops()).toEqual(["execute", "insert", "select", "insert"]);
    expect(JSON.stringify(fake.calls[0].args)).toContain("pg_advisory_xact_lock");
  });

  it("skips a number already typed by hand instead of failing on it", async () => {
    // 0003 was typed onto another invoice, so the series moves past it.
    fake.queue.push([{ lastValue: 3 }], [{ id: "typed" }], [{ lastValue: 4 }], [], []);
    await expect(numberFor(tx, scope, "invoice", "2026-27", settings, null)).resolves.toEqual({
      number: "INV/26-27/0004",
      sequence: 4,
    });
    expect(ops()).toEqual(["execute", "insert", "select", "insert", "select", "insert"]);
  });

  it("gives up after MAX_SKIPS taken numbers", async () => {
    for (let i = 1; i <= MAX_SKIPS; i++) fake.queue.push([{ lastValue: i }], [{ id: `x${i}` }]);
    await expect(numberFor(tx, scope, "invoice", "2026-27", settings, null)).rejects.toThrow(
      /Could not find a free number/
    );
  });

  it("refuses a prefix too long for GST before touching the counter", async () => {
    const long = { ...settings, invoicePrefix: "ACMEBILLS" };
    await expect(numberFor(tx, scope, "invoice", "2026-27", long, null)).rejects.toThrow(BillingInputError);
    expect(fake.calls).toEqual([]);
  });
});

describe("claimCustomNumber", () => {
  it("uses a free typed number without moving the series", async () => {
    fake.queue.push([]);
    await expect(
      claimCustomNumber(tx, scope, "invoice", "2026-27", settings, "INV/26-27/0042")
    ).resolves.toEqual({ number: "INV/26-27/0042", sequence: 42 });
    // Locked and checked; no counter written.
    expect(ops()).toEqual(["execute", "select"]);
  });

  it("refuses a number already used in the org", async () => {
    fake.queue.push([{ id: "other" }]);
    await expect(
      claimCustomNumber(tx, scope, "invoice", "2026-27", settings, "SPECIAL-1")
    ).rejects.toThrow("SPECIAL-1 is already used");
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
