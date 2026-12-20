import { afterAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { jsonb, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";
import { openTestDb } from "./race-db";

// The app's db sends transactions through a second postgres pool. Drizzle turns off postgres-js's
// own JSON and date serialisation only on the pool it was given, so values written inside a
// transaction were serialised twice: jsonb was stored as a JSON string, not an object.
const raw = openTestDb();
afterAll(() => raw.end());
const probe = pgTable("tx_probe", { id: uuid("id").primaryKey(), details: jsonb("details"), at: timestamp("at", { withTimezone: true }) });

describe("db.transaction writes values like db does (real PostgreSQL)", () => {
  it("stores jsonb as an object and timestamps correctly, inside and outside a transaction", async () => {
    const { db } = await import("@/data/store");
    await db.execute(sql`create table if not exists tx_probe (id uuid primary key, details jsonb, at timestamptz)`);
    const at = new Date("2026-01-02T03:04:05.000Z");
    const outside = crypto.randomUUID();
    const inside = crypto.randomUUID();
    await db.insert(probe).values({ id: outside, details: { a: 1 }, at });
    await db.transaction(async (tx) => {
      await tx.insert(probe).values({ id: inside, details: { a: 1 }, at });
    });
    const rows = await raw.raw`select id, jsonb_typeof(details) as kind, at from tx_probe where id in (${outside}, ${inside})`;
    for (const r of rows) {
      expect(r.kind, r.id === inside ? "inside a transaction" : "outside").toBe("object");
      expect(new Date(r.at).toISOString()).toBe(at.toISOString());
    }
    const [read] = await db.transaction((tx) => tx.select().from(probe).where(sql`id = ${inside}`));
    expect(read.details).toEqual({ a: 1 });
    expect(read.at).toBeInstanceOf(Date);
  });
});
