/**
 * A Drizzle-shaped stand-in for the database, for authorization tests that need
 * to drive real library and route code without Postgres.
 *
 * `makeFakeDb(handler)` returns an executor with `select`/`insert`/`update`/
 * `delete`/`transaction`. Every terminal query is rendered to SQL with the real
 * Postgres dialect and handed to `handler`, which answers with rows. The query
 * is also appended to `db.log`, so a test can assert what was (or was not) run:
 * which tables were read, whether a WHERE clause carries a status predicate,
 * whether a transaction was opened.
 *
 * Rows are returned as given — the fake does not evaluate SQL. Pick rows in the
 * handler by `q.table`, `q.op`, `q.sql` and `q.params`.
 */

import { PgDialect } from "drizzle-orm/pg-core";
import { getTableName, is, Table, type SQL } from "drizzle-orm";
import type { DbExecutor } from "@/lib/clone/db-executor";

export type FakeQuery = {
  op: "select" | "insert" | "update" | "delete" | "execute";
  /** Table name, or "(raw-sql)" for `.from(sql\`...\`)` subqueries. */
  table: string;
  sql: string;
  params: unknown[];
  set?: Record<string, unknown>;
  values?: unknown;
};

export type FakeHandler = (q: FakeQuery) => unknown[] | Promise<unknown[]>;

/** Typed as the executor the library expects; the runtime object is the chainable fake below. */
export type FakeDb = DbExecutor & {
  execute(query: SQL): Promise<unknown[]>;
  log: FakeQuery[];
  readonly transactions: number;
  transaction<T>(fn: (tx: FakeDb) => Promise<T> | T): Promise<T>;
};

const dialect = new PgDialect();
const render = (c: unknown) => (c ? dialect.sqlToQuery(c as SQL) : { sql: "", params: [] as unknown[] });
const nameOf = (t: unknown) => (is(t as never, Table) ? getTableName(t as never) : "(raw-sql)");

export function makeFakeDb(handler: FakeHandler): FakeDb {
  const log: FakeQuery[] = [];
  let transactions = 0;
  const run = (q: FakeQuery) => {
    log.push(q);
    return Promise.resolve().then(() => handler(q));
  };

  const chain = (q: FakeQuery) => {
    const p: Record<string, unknown> = {
      from(t: unknown) { q.table = nameOf(t); return p; },
      where(c: unknown) { const r = render(c); q.sql = r.sql; q.params = r.params; return p; },
      set(v: Record<string, unknown>) { q.set = v; return p; },
      values(v: unknown) { q.values = v; return p; },
      limit() { return p; },
      offset() { return p; },
      orderBy() { return p; },
      groupBy() { return p; },
      innerJoin() { return p; },
      leftJoin() { return p; },
      returning() { return p; },
      onConflictDoNothing() { return p; },
      onConflictDoUpdate() { return p; },
      then(res: (v: unknown) => unknown, rej: (e: unknown) => unknown) { return run(q).then(res, rej); },
    };
    return p;
  };

  const db = {
    log,
    get transactions() { return transactions; },
    select: () => chain({ op: "select", table: "", sql: "", params: [] }),
    insert: (t: unknown) => chain({ op: "insert", table: nameOf(t), sql: "", params: [] }),
    update: (t: unknown) => chain({ op: "update", table: nameOf(t), sql: "", params: [] }),
    delete: (t: unknown) => chain({ op: "delete", table: nameOf(t), sql: "", params: [] }),
    /** Raw statements (e.g. advisory locks): logged with table "(raw-sql)". */
    execute: (s: unknown) => { const r = render(s); return run({ op: "execute", table: "(raw-sql)", sql: r.sql, params: r.params }); },
    transaction: async (fn: (tx: FakeDb) => unknown) => { transactions++; return fn(db as unknown as FakeDb); },
  };
  return db as unknown as FakeDb;
}
