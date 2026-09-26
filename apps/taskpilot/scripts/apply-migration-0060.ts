/**
 * Apply drizzle/0060_catalogue_collections.sql
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";
import * as dotenv from "dotenv";

dotenv.config({ path: resolve(__dirname, "../.env.local") });

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const sqlPath = resolve(__dirname, "../drizzle/0060_catalogue_collections.sql");
  const body = readFileSync(sqlPath, "utf8");
  const sql = postgres(url, { max: 1, ssl: { rejectUnauthorized: false } });
  try {
    await sql.unsafe(body);
    const [row] = await sql`
      SELECT
        (SELECT COUNT(*)::int FROM catalogue_collections WHERE kind = 'category') AS categories,
        (SELECT COUNT(*)::int FROM catalogue_collections WHERE kind = 'group') AS groups,
        (SELECT COUNT(*)::int FROM catalogue_collections WHERE kind = 'price_list') AS price_lists
    `;
    console.log("Applied 0060_catalogue_collections.sql", row);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
