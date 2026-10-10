/**
 * Apply drizzle/0060_org_chat_grant_harden.sql
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";
import * as dotenv from "dotenv";

dotenv.config({ path: resolve(__dirname, "../.env.local") });

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const sqlPath = resolve(__dirname, "../drizzle/0060_org_chat_grant_harden.sql");
  const body = readFileSync(sqlPath, "utf8");
  const sql = postgres(url, { max: 1, ssl: { rejectUnauthorized: false } });
  try {
    await sql.unsafe(body);
    const grants = await sql`
      SELECT grantee, table_name, privilege_type
      FROM information_schema.role_table_grants
      WHERE table_schema = 'public'
        AND table_name IN (
          'org_chat_threads',
          'org_chat_participants',
          'org_chat_messages',
          'org_chat_presence'
        )
        AND grantee IN ('anon', 'authenticated')
      ORDER BY table_name, grantee, privilege_type
    `;
    console.log("Applied 0060_org_chat_grant_harden.sql", grants);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
