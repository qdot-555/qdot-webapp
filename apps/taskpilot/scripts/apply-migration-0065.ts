/**
 * Apply drizzle/0065_billing_org_numbers.sql
 *
 * The SQL skips idx_billing_documents_org_number (with a notice) when two
 * workspaces of one organization already share a number, so it stays
 * re-runnable. This script then fails loudly: it lists the duplicates and
 * exits with code 1 until they are renumbered and the script is re-run.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";
import * as dotenv from "dotenv";

dotenv.config({ path: resolve(__dirname, "../.env.local") });

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const sqlPath = resolve(__dirname, "../drizzle/0065_billing_org_numbers.sql");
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
    console.log("Applied 0065_billing_org_numbers.sql", row);

    if (!row?.org_number_index) {
      const duplicates = await sql`
        SELECT d.org_id, d.doc_type, d.number, d.id AS document_id, d.workspace_id, d.issue_date
        FROM billing_documents d
        JOIN (
          SELECT org_id, doc_type, number
          FROM billing_documents
          WHERE org_id IS NOT NULL
          GROUP BY org_id, doc_type, number
          HAVING COUNT(*) > 1
        ) dup
          ON dup.org_id = d.org_id AND dup.doc_type = d.doc_type AND dup.number = d.number
        ORDER BY d.org_id, d.doc_type, d.number, d.created_at
      `;
      console.error(
        "ERROR: idx_billing_documents_org_number was NOT created. " +
          "These documents share a number within one organization:",
      );
      console.table(duplicates);
      console.error("Renumber the duplicates, then re-run this script.");
      process.exitCode = 1;
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
