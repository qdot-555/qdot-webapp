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
  const sql = postgres(databaseUrl, { max: 1, prepare: false });
  const rlsPath = path.resolve(process.cwd(), "src/db/rls.sql");
  const rls = await fs.readFile(rlsPath, "utf8");
  console.log("Applying RLS policies...");
  await sql.unsafe(rls);
  await sql.end({ timeout: 1 });
  console.log("RLS applied successfully.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

