import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "./schema";

const globalForDb = globalThis as typeof globalThis & {
  __notifyPostgres?: ReturnType<typeof postgres>;
};

function createClient() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is required");
  }
  return postgres(url, {
    prepare: false,
    max: process.env.NODE_ENV === "production" ? 10 : 3,
    idle_timeout: 20,
    max_lifetime: 60 * 30,
  });
}

const client = globalForDb.__notifyPostgres ?? createClient();
if (process.env.NODE_ENV !== "production") {
  globalForDb.__notifyPostgres = client;
}

export const db = drizzle(client, { schema });
