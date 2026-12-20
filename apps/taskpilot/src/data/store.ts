import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "@/db/schema";

/**
 * Reuse one postgres.js client across Next.js / Turbopack HMR reloads.
 * Without this, each reload opens a new pool and quickly hits the DB
 * connection limit (EMAXCONN).
 */
const globalForDb = globalThis as typeof globalThis & {
  __taskpilotPostgres?: ReturnType<typeof postgres>;
  __taskpilotPostgresV2?: ReturnType<typeof postgres>;
  __taskpilotPostgresV3?: ReturnType<typeof postgres>;
};

type PostgresClientOptions = postgres.Options<Record<string, never>> & {
  /**
   * Supported at runtime by postgres@3.4.9, but omitted from its TS definitions.
   * Set to 0 to disable query pipelining behind Supabase Supavisor transaction mode (:6543),
   * where pipelined mixed queries can silently deadlock sockets.
   */
  max_pipeline?: number;
};

function createClient() {
  const isProd = process.env.NODE_ENV === "production";
  const url = process.env.DATABASE_URL || "";

  const queryOptions: PostgresClientOptions = {
    prepare: false,
    // Disable pipelining on top-level queries: Supavisor transaction mode deadlocks on pipelined bursts.
    max_pipeline: 0,
    max: isProd ? 8 : 4,
    idle_timeout: 20,
    connect_timeout: 10,
    max_lifetime: 60 * 30,
  };
  const queryClient = postgres(url, queryOptions);

  // postgres@3.4.9 skips q.options.onexecute(connection) when max_pipeline === 0,
  // which breaks sql.begin() (db.transaction). Route transactions through a dedicated
  // pool where BEGIN immediately reserves its own connection and never pipelines top-level queries.
  const txClient = postgres(url, {
    prepare: false,
    max: isProd ? 4 : 3,
    idle_timeout: 20,
    connect_timeout: 10,
    max_lifetime: 60 * 30,
  });

  // drizzle() turns off postgres-js's own JSON and date (de)serialisation by editing these objects
  // in place on the client it is given (queryClient). Share them, or values written inside
  // db.transaction() are serialised twice (jsonb stored as a JSON string).
  txClient.options.parsers = queryClient.options.parsers;
  txClient.options.serializers = queryClient.options.serializers;

  queryClient.begin = txClient.begin.bind(txClient);

  const endQuery = queryClient.end.bind(queryClient);
  const endTx = txClient.end.bind(txClient);
  queryClient.end = async (options) => {
    await Promise.all([endQuery(options), endTx(options)]);
  };

  return queryClient;
}

if (process.env.NODE_ENV !== "production") {
  for (const key of ["__taskpilotPostgres", "__taskpilotPostgresV2"] as const) {
    const stale = globalForDb[key];
    if (stale) {
      delete globalForDb[key];
      void stale.end({ timeout: 1 }).catch(() => {});
    }
  }
}

const client = globalForDb.__taskpilotPostgresV3 ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForDb.__taskpilotPostgresV3 = client;
}

export const db = drizzle(client, { schema });
