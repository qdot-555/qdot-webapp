/**
 * Apply drizzle/0059_billing_org_numbers.sql
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";
import * as dotenv from "dotenv";

dotenv.config({ path: resolve(__dirname, "../.env.local") });

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const sqlPath = resolve(__dirname, "../drizzle/0059_billing_org_numbers.sql");
  const body = readFileSync(sqlPath, "utf8");
  const sql = postgres(url, { max: 1, ssl: { rejectUnauthorized: false } });
  try {
    await sql.unsafe(body);
    const [row] = await sql`
      SELECT
        (SELECT COUNT(*)::int FROM billing_org_sequences) AS org_sequences,
        (SELECT COUNT(*)::int FROM billing_documents WHERE org_id IS NULL) AS documents_without_org,
        EXISTS (
          SELECT 1 FROM pg_indexes
          WHERE schemaname = 'public' AND indexname = 'idx_billing_documents_org_number'
        ) AS org_number_index
    `;
    console.log("Applied 0059_billing_org_numbers.sql", row);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
