// Writes tests/pg/.schema/schema-public.sql: a schema-only dump of the `public`
// schema from the database in apps/taskpilot/.env.local (DATABASE_URL), or the
// env file named by TASKPILOT_ENV_FILE.
// Read-only: pg_dump takes a read-only snapshot, the session is forced
// read-only, and no data rows are dumped. pg_dump runs inside postgres:17 so
// its version matches the server. Connection values are passed as environment
// variables, never on the command line.
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, "../../..");
const outDir = path.resolve(here, "../.schema");
const require = createRequire(path.join(appRoot, "package.json"));
const envFile = process.env.TASKPILOT_ENV_FILE ?? path.join(appRoot, ".env.local");
require("dotenv").config({ path: envFile, quiet: true });
if (!process.env.DATABASE_URL) { console.error(`DATABASE_URL missing in ${envFile}`); process.exit(1); }

const u = new URL(process.env.DATABASE_URL);
const env = {
  ...process.env,
  PGHOST: u.hostname, PGPORT: u.port || "5432", PGUSER: decodeURIComponent(u.username),
  PGPASSWORD: decodeURIComponent(u.password), PGDATABASE: u.pathname.slice(1) || "postgres",
  PGSSLMODE: "require", PGOPTIONS: "-c default_transaction_read_only=on",
};
delete env.DATABASE_URL;
mkdirSync(outDir, { recursive: true });
const pass = ["PGHOST", "PGPORT", "PGUSER", "PGPASSWORD", "PGDATABASE", "PGSSLMODE", "PGOPTIONS"].flatMap((k) => ["-e", k]);
const r = spawnSync("docker", ["run", "--rm", "-v", `${outDir}:/out`, ...pass, "postgres:17",
  "pg_dump", "--schema-only", "--schema=public", "--no-owner", "--no-privileges", "--no-comments", "-f", "/out/schema-public.sql"],
  { env, stdio: "inherit" });
process.exit(r.status ?? 1);
