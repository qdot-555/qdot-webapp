/**
 * Apply drizzle/0058_org_chat_presence.sql
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";
import * as dotenv from "dotenv";

dotenv.config({ path: resolve(__dirname, "../.env.local") });

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const sqlPath = resolve(__dirname, "../drizzle/0058_org_chat_presence.sql");
  const body = readFileSync(sqlPath, "utf8");
  const sql = postgres(url, { max: 1, ssl: { rejectUnauthorized: false } });
  try {
    await sql.unsafe(body);
    const [row] = await sql`
      SELECT COUNT(*)::int AS cols
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'org_chat_presence'
    `;
    console.log("Applied 0058_org_chat_presence.sql", row);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
