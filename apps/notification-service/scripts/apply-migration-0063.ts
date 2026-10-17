import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";
import * as dotenv from "dotenv";

dotenv.config({ path: resolve(__dirname, "../../taskpilot/.env.local") });
dotenv.config({ path: resolve(__dirname, "../.env.local") });

/**
 * SSL: reject unauthorized certs by default.
 * Set DATABASE_SSL_REJECT_UNAUTHORIZED=false only for local/dev proxies with
 * self-signed certs.
 */
function sslOption(): boolean | { rejectUnauthorized: boolean } {
  const url = process.env.DATABASE_URL ?? "";
  if (!/sslmode=require|ssl=true/i.test(url) && !process.env.DATABASE_SSL) {
    return false;
  }
  const rejectUnauthorized =
    process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "false";
  return { rejectUnauthorized };
}

async function applyFile(
  sql: ReturnType<typeof postgres>,
  relativePath: string,
  label: string
) {
  const sqlPath = resolve(__dirname, relativePath);
  const body = readFileSync(sqlPath, "utf8");
  await sql.unsafe(body);
  console.log(`Applied ${label}`);
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const sql = postgres(url, { max: 1, ssl: sslOption() });
  try {
    await applyFile(
      sql,
      "../drizzle/0063_notification_outbox.sql",
      "0063_notification_outbox.sql"
    );
    await applyFile(
      sql,
      "../drizzle/0064_notification_dedupe.sql",
      "0064_notification_dedupe.sql"
    );
    await applyFile(
      sql,
      "../drizzle/0065_notification_outbox_lease.sql",
      "0065_notification_outbox_lease.sql"
    );
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
