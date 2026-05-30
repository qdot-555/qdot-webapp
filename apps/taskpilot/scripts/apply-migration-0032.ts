import dotenv from "dotenv";
import fs from "node:fs/promises";
import path from "node:path";
import postgres from "postgres";

dotenv.config({ path: ".env.local" });

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("DATABASE_URL is not set. Please set it in .env.local");
    process.exit(1);
  }
  const migrationPath = path.resolve(
    process.cwd(),
    "drizzle/0032_company_gst_identity_verification.sql"
  );
  const raw = await fs.readFile(migrationPath, "utf8");
  const statements = raw.replace(/-->\s*statement-breakpoint\s*/g, "\n").trim();

  const sql = postgres(databaseUrl, { max: 1, prepare: false });
  try {
    console.log("Applying migration 0032_company_gst_identity_verification...");
    await sql.unsafe(statements);
    console.log("Done.");
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
