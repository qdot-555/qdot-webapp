/**
 * Apply drizzle/0067_billing_catalogue_rls.sql
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";
import * as dotenv from "dotenv";

dotenv.config({ path: resolve(__dirname, "../.env.local") });

const TABLES = [
  "billing_documents",
  "billing_document_lines",
  "billing_payments",
  "billing_sequences",
  "billing_org_sequences",
  "catalogue_entries",
  "catalogue_collections",
];

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const sqlPath = resolve(__dirname, "../drizzle/0067_billing_catalogue_rls.sql");
  const body = readFileSync(sqlPath, "utf8");
  const sql = postgres(url, { max: 1, ssl: { rejectUnauthorized: false } });
  try {
    await sql.unsafe(body);
    const rows = await sql<{ table: string; rls: boolean; force: boolean; policies: number }[]>`
      SELECT
        c.relname AS table,
        c.relrowsecurity AS rls,
        c.relforcerowsecurity AS force,
        (SELECT COUNT(*)::int FROM pg_policies p
          WHERE p.schemaname = 'public' AND p.tablename = c.relname) AS policies
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname IN ${sql(TABLES)}
      ORDER BY c.relname
    `;
    console.log("Applied 0067_billing_catalogue_rls.sql");
    console.table(rows);
    const missing = TABLES.filter((t) => !rows.some((r) => r.table === t));
    if (missing.length > 0) console.log("Tables not present (skipped):", missing.join(", "));
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
