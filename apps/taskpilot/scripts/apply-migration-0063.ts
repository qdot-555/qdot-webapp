/**
 * Apply migration 0063_task_conversation_audience
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";
import * as dotenv from "dotenv";

dotenv.config({ path: resolve(__dirname, "../.env.local") });

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const sql = postgres(url, { max: 1, ssl: { rejectUnauthorized: false } });

  try {
    const file = "0063_task_conversation_audience.sql";
    const sqlPath = resolve(__dirname, `../drizzle/${file}`);
    const body = readFileSync(sqlPath, "utf8");
    console.log(`Applying ${file}...`);
    await sql.unsafe(body);
    console.log(`Applied ${file} successfully.`);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
