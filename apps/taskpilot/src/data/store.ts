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
};

function createClient() {
  return postgres(process.env.DATABASE_URL || "", {
    prepare: false,
    max: 15,
    idle_timeout: 30,
    connect_timeout: 10,
    max_lifetime: 60 * 30,
  });
}

const client = globalForDb.__taskpilotPostgres ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForDb.__taskpilotPostgres = client;
}

export const db = drizzle(client, { schema });
