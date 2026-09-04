/**
 * Apply drizzle/0048_task_conversation.sql
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const sqlPath = resolve(__dirname, "../drizzle/0048_task_conversation.sql");
  const body = readFileSync(sqlPath, "utf8");
  const sql = postgres(url, { max: 1 });
  try {
    await sql.unsafe(body);
    console.log("Applied 0048_task_conversation.sql");
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
