/**
 * Apply drizzle/0057_org_chat_lifecycle.sql
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";
import * as dotenv from "dotenv";

dotenv.config({ path: resolve(__dirname, "../.env.local") });

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const sqlPath = resolve(__dirname, "../drizzle/0057_org_chat_lifecycle.sql");
  const body = readFileSync(sqlPath, "utf8");
  const sql = postgres(url, { max: 1, ssl: { rejectUnauthorized: false } });
  try {
    await sql.unsafe(body);
    const [row] = await sql`
      SELECT
        (SELECT COUNT(*)::int FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'org_chat_participants'
            AND column_name IN ('archived_at', 'hidden_at')) AS participant_cols,
        (SELECT COUNT(*)::int FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'org_chat_messages'
            AND column_name = 'deleted_at') AS message_deleted
    `;
    console.log("Applied 0057_org_chat_lifecycle.sql", row);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
