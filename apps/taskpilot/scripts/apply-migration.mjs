import path from "node:path";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import postgres from "postgres";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(__dirname, "..");

config({ path: path.resolve(appRoot, ".env.local") });
config({ path: path.resolve(appRoot, ".env") });

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("Missing DATABASE_URL in environment");
  process.exit(1);
}

const fileArg = process.argv[2];
if (!fileArg) {
  console.error("Usage: node scripts/apply-migration.mjs <migration_file.sql>");
  process.exit(1);
}

const fileName = path.basename(fileArg);
const sqlPath = path.isAbsolute(fileArg) ? fileArg : path.resolve(appRoot, "drizzle", fileName);

async function main() {
  const sql = postgres(databaseUrl, { max: 1 });
  try {
    await sql`create table if not exists _applied_migrations(name text primary key, applied_at timestamptz not null default now())`;
    await sql.begin(async (tx) => {
      const existing = await tx`select 1 from _applied_migrations where name = ${fileName}`;
      if (existing.length > 0) {
        console.log(`Migration ${fileName} already applied, skipping.`);
        return;
      }
      const fileContent = readFileSync(sqlPath, "utf8");
      await tx.unsafe(fileContent);
      await tx`insert into _applied_migrations(name) values (${fileName})`;
      console.log(`Successfully applied migration ${fileName}`);
    });
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(`Migration ${fileName} failed:`, err);
  process.exit(1);
});
