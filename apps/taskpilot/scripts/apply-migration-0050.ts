/**
 * Apply drizzle/0050_ensure_todo_columns.sql
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";
import * as dotenv from "dotenv";

dotenv.config({ path: resolve(__dirname, "../.env.local") });

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const sqlPath = resolve(__dirname, "../drizzle/0050_ensure_todo_columns.sql");
  const body = readFileSync(sqlPath, "utf8");
  const sql = postgres(url, { max: 1, ssl: { rejectUnauthorized: false } });
  try {
    await sql.unsafe(body);
    const missing = await sql`
      SELECT b.id, b.name
      FROM boards b
      WHERE NOT EXISTS (
        SELECT 1 FROM columns c
        WHERE c.board_id = b.id AND c.column_kind = 'backlog'
      )
    `;
    if (missing.length > 0) {
      throw new Error(
        `Migration applied but ${missing.length} board(s) still lack a To Do column`
      );
    }
    const counts = await sql`
      SELECT
        (SELECT COUNT(*)::int FROM boards) AS boards,
        (SELECT COUNT(*)::int FROM columns WHERE column_kind = 'backlog') AS todo_columns
    `;
    console.log("Applied 0050_ensure_todo_columns.sql", counts[0]);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
